import type { EffectsController } from '../a11y/effects';
import type { TrackName } from '../audio/tracks';
import type { I18n } from '../core/i18n';
import { randomSeed } from '../core/rng';
import { parseArcadeProgress, parseArcadeState, type ArcadeGame, type ArcadeState } from '../games/arcade/protocol';
import { ArcadeRace } from '../games/arcade/race';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { MAX_GRADE, MIN_GRADE } from '../problems/skills';
import type { WinKind } from './celebration';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, registerGameScreen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const DEFAULT_GRADE = 3;

export interface Standing {
    id: string;
    name: string;
    score: number;
    done: boolean;
    own: boolean;
}

// PlayContext is what a game gets to run one round in the play area.
export interface PlayContext {
    root: HTMLElement;
    i18n: I18n;
    effects: EffectsController;
    seed: number;
    grade: number;
    // report tells the score; done ends the round for this player.
    // picks are the choices made so far; they let the room tell which are rare.
    report(score: number, done: boolean, picks?: string[]): void;
    // crowd counts how many other players made the same pick.
    crowd(pick: string): number;
    celebrate(): void;
    // standings lists the other players of a live room, best first.
    standings(): Standing[];
    onStandings(listener: () => void): void;
}

export interface ArcadeDef {
    id: ArcadeGame;
    // Picture on the card in the game list, as inline svg.
    art: string;
    track: TrackName;
    win: WinKind;
    // mount starts a round and returns a function that stops it.
    mount(context: PlayContext): () => void;
}

export interface ArcadeDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, attributes: Record<string, string> = {}): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
}

// setupArcadeGame builds the screen and the card of a round based game and
// runs it alone, as host or as player. A player's round is the same for
// everybody in a room, because it grows from the seed of the host.
export function setupArcadeGame(deps: ArcadeDeps, def: ArcadeDef): void {
    const { client, i18n, effects, celebration, gameSwitch } = deps;
    const id = def.id;
    const text = (key: string, params?: Record<string, string | number>): string => i18n.t(`${id}.${key}`, params);

    const root = element('section', `game arcade arcade-${id}`, { id, hidden: '', 'aria-labelledby': `${id}-title` });
    const title = element('h2', '', { id: `${id}-title` });
    title.textContent = text('title');
    const kind = element('select', 'sheet-select', { id: `${id}-kind`, hidden: '', 'aria-label': i18n.t('game.kind') });
    const roomOpen = element('button', 'btn ghost', { type: 'button', hidden: '' });
    roomOpen.textContent = i18n.t('game.room');
    const leave = element('button', 'btn ghost', { type: 'button' });
    const actions = element('div', 'game-head-actions');
    actions.append(kind, roomOpen, leave);
    const head = element('div', 'game-head');
    head.append(title, actions);
    const status = element('p', 'game-status', { role: 'status' });
    const setup = element('fieldset', 'group game-controls');
    const legend = document.createElement('legend');
    legend.textContent = text('setup');
    const gradeId = `${id}-grade`;
    const gradeLabel = element('label', 'field', { for: gradeId });
    gradeLabel.textContent = i18n.t('rhythm.grade');
    const grade = element('select', 'sheet-select', { id: gradeId });
    const start = element('button', 'btn primary', { type: 'button' });
    start.textContent = text('start');
    const row = element('div', 'row');
    row.append(gradeLabel, grade, start);
    setup.append(legend, row);
    const play = element('div', 'arcade-play', { hidden: '' });
    const result = element('h3', '', { hidden: '' });
    const standingsWrap = element('div', '', { hidden: '' });
    const standingsTitle = document.createElement('h3');
    standingsTitle.textContent = i18n.t('arcade.standings');
    const standingsList = element('ol', 'rhythm-ranking');
    standingsWrap.append(standingsTitle, standingsList);
    root.append(head, status, setup, play, result, standingsWrap);
    document.querySelector('main.stage')?.before(root);
    registerGameScreen(root, def.track);

    const card = element('article', 'game-card', { 'data-game': id, 'data-tilt': '' });
    card.innerHTML = `<div class="card-art">${def.art}</div>`;
    const body = element('div', 'card-body');
    const cardTitle = document.createElement('h3');
    cardTitle.textContent = i18n.t(`hub.${id}-title`);
    const cardText = document.createElement('p');
    cardText.textContent = i18n.t(`hub.${id}-text`);
    body.append(cardTitle, cardText);
    const modes = element('div', 'card-modes');
    const soloButton = element('button', 'card-mode', { type: 'button', title: i18n.t(`toolbar.${id}-title`) });
    soloButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-solo"/></svg> ';
    const soloLabel = document.createElement('span');
    soloLabel.textContent = i18n.t('hub.mode-solo');
    soloButton.append(soloLabel);
    const liveButton = element('button', 'card-mode is-live', { type: 'button', 'data-live-game': id });
    liveButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-room"/></svg> ';
    const liveLabel = document.createElement('span');
    liveLabel.textContent = i18n.t('hub.mode-live');
    liveButton.append(liveLabel);
    modes.append(soloButton, liveButton);
    card.append(body, modes);
    document.querySelector('.hub-grid')?.append(card);

    let soloActive = false;
    let race: ArcadeRace | null = null;
    let raceState: ArcadeState | null = null;
    let stop: (() => void) | null = null;
    let mountedSeed = -1;
    let finished = false;
    let lastScore = 0;
    const standingListeners: (() => void)[] = [];

    const liveMode = (): Mode | null => {
        const current = client.state();
        if (current.status !== 'connected' && current.status !== 'reconnecting') return null;
        if (current.role === Role.ROLE_HOST) return 'host';
        return current.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === id);
    const isLeader = (): boolean => mode() === 'solo' || mode() === 'host';
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);
    const ownId = (): string => (mode() === 'solo' ? SOLO_ID : client.state().participantId);
    const racing = (): boolean => raceState?.phase === 'playing';

    const nameOf = (entryId: string): string => {
        const known = client.state().roster.find((entry) => entry.id === entryId);
        return known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
    };

    const standings = (): Standing[] =>
        (raceState?.entries ?? []).map((entry) => ({ id: entry.id, name: nameOf(entry.id), score: entry.score, done: entry.done, own: entry.id === ownId() }));

    const applyVisibility = (): void => {
        root.hidden = !isVisible();
        syncStage();
        render();
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const inRound = stop !== null && !finished;
        roomOpen.hidden = current === 'solo';
        kind.hidden = current !== 'host';
        kind.value = gameSwitch.current();
        leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        setup.hidden = !(isLeader() && !racing() && !inRound);
        play.hidden = stop === null || !plays();
        status.textContent = statusText(current, inRound);
        result.hidden = !finished;
        result.textContent = finished ? i18n.t('arcade.result', { score: lastScore }) : '';
        renderStandings();
    };

    const statusText = (current: Mode, inRound: boolean): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (inRound) return text('status-playing');
        if (current === 'host') return i18n.t('arcade.status-lobby-host', { count: client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length });
        if (current === 'solo') return text('status-idle');
        return i18n.t(current === 'player' ? 'arcade.status-lobby-player' : 'arcade.status-watch');
    };

    const renderStandings = (): void => {
        const entries = standings();
        standingsWrap.hidden = entries.length === 0 || mode() === 'solo';
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            const own = entry.own ? ` (${i18n.t('rhythm.you')})` : '';
            const progress = i18n.t(entry.done ? 'arcade.standing-done' : 'arcade.standing-score', { score: entry.score });
            item.textContent = `${index + 1}. ${entry.name}${own} \u2013 ${progress}`;
            return item;
        });
        standingsList.replaceChildren(...items);
        standingListeners.forEach((listener) => listener());
    };

    const ownPicks: string[] = [];

    const crowd = (pick: string): number => (raceState?.crowd[pick] ?? 0) - (ownPicks.includes(pick) ? 1 : 0);

    const report = (score: number, done: boolean, picks: string[] = []): void => {
        lastScore = score;
        ownPicks.splice(0, ownPicks.length, ...picks);
        if (done) finished = true;
        if (mode() === 'host') race?.report(ownId(), score, done, picks);
        else if (mode() === 'player') client.sendJson({ type: 'arcade-progress', game: id, score, done, picks });
        if (done) render();
    };

    const mount = (seed: number, level: number): void => {
        stop?.();
        finished = false;
        lastScore = 0;
        mountedSeed = seed;
        ownPicks.length = 0;
        play.replaceChildren();
        stop = def.mount({
            root: play,
            i18n,
            effects,
            seed,
            grade: level,
            report,
            crowd,
            celebrate: () => celebration.play(def.win),
            standings,
            onStandings: (listener) => standingListeners.push(listener),
        });
        render();
    };

    const unmount = (): void => {
        stop?.();
        stop = null;
        mountedSeed = -1;
        finished = false;
        play.replaceChildren();
        standingListeners.length = 0;
    };

    const sendFromHost = (to: string | null, message: ArcadeState): void => {
        raceState = message;
        client.sendJson(message, to ?? '');
        render();
    };

    const startRound = (): void => {
        const level = Number(grade.value);
        const seed = randomSeed();
        if (mode() === 'solo') {
            mount(seed, level);
            return;
        }
        if (race === null) return;
        if (hostPlays(client)) {
            race.join(ownId());
            mount(seed, level);
        }
        race.start(seed, level);
    };

    const receive = (state: ArcadeState): void => {
        raceState = state;
        if (state.phase === 'playing' && mode() === 'player' && state.seed !== mountedSeed) mount(state.seed, state.grade);
        render();
    };

    const leaveSolo = (): void => {
        soloActive = false;
        unmount();
        applyVisibility();
    };

    client.onMessage((from, value) => {
        if (liveMode() === 'host') {
            if (gameSwitch.current() !== id) return;
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') {
                race?.join(from);
                race?.hello(from);
            }
            const message = parseArcadeProgress(value);
            if (message !== null && message.game === id) race?.report(from, message.score, message.done, message.picks);
            return;
        }
        const message = parseArcadeState(value);
        if (message !== null && message.game === id) receive(message);
    });

    client.subscribe(() => {
        const current = client.state();
        if (current.status === 'closed' || current.status === 'idle') {
            race = null;
            raceState = null;
            if (!soloActive) unmount();
        }
        if (current.status === 'connected' && current.role === Role.ROLE_HOST) {
            race ??= new ArcadeRace(sendFromHost, id);
            for (const entry of current.roster) {
                if (entry.role !== Role.ROLE_PLAYER) continue;
                if (entry.isConnected) race.join(entry.id);
                else race.leave(entry.id);
            }
        }
        applyVisibility();
    });
    gameSwitch.subscribe(applyVisibility);

    for (let level = MIN_GRADE; level <= MAX_GRADE; level++) {
        const option = document.createElement('option');
        option.value = String(level);
        option.textContent = i18n.t('rhythm.grade-option', { grade: level });
        grade.append(option);
    }
    grade.value = String(DEFAULT_GRADE);

    soloButton.addEventListener('click', () => {
        if (soloActive || liveMode() !== null || otherGameOpen(root)) return;
        soloActive = true;
        applyVisibility();
    });
    leave.addEventListener('click', () => (mode() === 'solo' ? leaveSolo() : client.leave()));
    roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    kind.addEventListener('change', () => {
        if (isLiveGame(kind.value)) gameSwitch.choose(kind.value);
    });
    start.addEventListener('click', startRound);
}
