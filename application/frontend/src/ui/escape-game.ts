import type { WinKind } from './celebration';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { EscapeHost, type EscapeSetup } from '../games/escape/host';
import { parseEscapeHostMessage, parseEscapePlayerMessage, type EscapeHostMessage, type LockView, type StateMessage } from '../games/escape/protocol';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { doorSprite, objectKinds, objectSprite, type ObjectKind } from './escape-sprites';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const SOLO_LOCKS = 3;
const MIN_LOCKS = 2;
const MAX_LOCKS = 6;
const DEFAULT_GRADE = 3;
const ESCAPE_KEY = 'Escape';
const SLOTS: readonly { x: number; y: number }[] = [
    { x: 12, y: 46 },
    { x: 30, y: 76 },
    { x: 48, y: 46 },
    { x: 64, y: 76 },
    { x: 78, y: 46 },
    { x: 46, y: 90 },
];
const DOOR_POSITION = { x: 92, y: 62 };
const ROOM_THEMES = ['library', 'cellar', 'lab'];

export interface EscapeGameDeps {
    client: RoomClient;
    i18n: I18n;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

// setupEscapeGame runs the escape puzzle: every room has locks that belong to
// different participants, and the door opens when the whole team opened theirs.
export function setupEscapeGame(deps: EscapeGameDeps): void {
    const { client, i18n, celebration, gameSwitch } = deps;
    const view = elements.escape;

    let soloActive = false;
    let host: EscapeHost | null = null;
    let state: StateMessage | null = null;
    let shownRoom = 0;
    let feedback = '';
    let openLock: number | null = null;
    let sceneKey = '';
    const objects = new Map<number, HTMLButtonElement>();
    let door: HTMLElement | null = null;
    let panel: HTMLFormElement | null = null;
    let panelTitle: HTMLElement | null = null;
    let panelStatus: HTMLElement | null = null;
    let panelHint: HTMLElement | null = null;
    let panelFeedback: HTMLElement | null = null;
    let panelInput: HTMLInputElement | null = null;

    const liveMode = (): Mode | null => {
        const current = client.state();
        if (current.status !== 'connected' && current.status !== 'reconnecting') return null;
        if (current.role === Role.ROLE_HOST) return 'host';
        return current.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === 'escape');
    const isLeader = (): boolean => mode() === 'solo' || mode() === 'host';
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);
    const ownId = (): string => (mode() === 'solo' ? SOLO_ID : client.state().participantId);

    const applyVisibility = (): void => {
        view.root.hidden = !isVisible();
        syncStage();
        render();
    };

    const nameOf = (id: string): string => {
        if (id === SOLO_ID) return i18n.t('tower.you');
        const known = client.state().roster.find((entry) => entry.id === id);
        return known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
    };

    const receive = (message: EscapeHostMessage): void => {
        if (message.type === 'escape-result') {
            if (message.room === shownRoom) feedback = i18n.t(message.correct ? 'escape.right' : 'escape.wrong');
            if (message.correct) openLock = null;
            render();
            return;
        }
        const previous = state;
        state = message;
        if (message.room !== previous?.room) feedback = previous !== null && previous.phase === 'playing' && message.phase === 'playing' ? i18n.t('escape.next-room') : '';
        if (message.phase === 'won' && previous?.phase !== 'won' && mode() !== 'board') celebration.play('sparkles');
        render();
    };

    const sendFromHost = (to: string | null, message: EscapeHostMessage): void => {
        if (mode() === 'solo') {
            receive(message);
            return;
        }
        if (message.type === 'escape-state') receive(message);
        if (to === ownId()) {
            if (message.type === 'escape-result') receive(message);
            return;
        }
        client.sendJson(message, to ?? '');
    };

    const submit = (lock: LockView, input: HTMLInputElement): void => {
        const text = input.value.trim();
        if (state === null || text === '') return;
        input.value = '';
        if (mode() === 'solo' || mode() === 'host') host?.answer(ownId(), state.room, lock.index, text);
        else client.sendJson({ type: 'escape-answer', room: state.room, lock: lock.index, text });
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const phase = state?.phase ?? 'lobby';
        const playing = phase === 'playing';
        view.roomOpen.hidden = current === 'solo';
        view.kind.hidden = current !== 'host';
        view.kind.value = gameSwitch.current();
        view.leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        view.setup.hidden = !(isLeader() && !playing);
        view.hintAll.hidden = !(isLeader() && playing);
        view.status.textContent = statusText(current, phase);
        view.play.hidden = state === null || phase === 'lobby';
        view.result.hidden = phase !== 'won';
        view.result.textContent = phase === 'won' ? i18n.t('escape.won') : '';
        if (state !== null) renderLocks(state);
        renderScores();
    };

    const statusText = (current: Mode, phase: string): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (phase === 'playing') return i18n.t(plays() ? 'escape.status-playing' : 'escape.status-playing-watch');
        if (phase === 'won') return '';
        if (current === 'host') return i18n.t('escape.status-lobby-host', { count: client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length });
        return i18n.t(current === 'solo' ? 'escape.status-solo' : 'escape.status-lobby-player');
    };

    const kindOf = (index: number): ObjectKind => objectKinds[index % objectKinds.length];

    const renderLocks = (message: StateMessage): void => {
        view.room.textContent = i18n.t('escape.room', { room: message.room, rooms: message.rooms });
        const key = `${message.room}:${message.locks.length}`;
        if (key !== sceneKey) {
            sceneKey = key;
            openLock = null;
            buildScene(message);
        }
        for (const lock of message.locks) updateObject(lock);
        const allOpen = message.locks.every((lock) => lock.solved);
        if (door !== null) {
            door.innerHTML = doorSprite(allOpen);
            door.setAttribute('aria-label', i18n.t(allOpen ? 'escape.door-open' : 'escape.door-locked'));
            door.classList.toggle('is-open', allOpen);
        }
        renderPanel();
    };

    const place = (node: HTMLElement, point: { x: number; y: number }): void => {
        node.style.setProperty('--x', String(point.x));
        node.style.setProperty('--y', String(point.y));
    };

    const buildScene = (message: StateMessage): void => {
        objects.clear();
        view.locks.dataset.theme = ROOM_THEMES[(message.room - 1) % ROOM_THEMES.length];
        const nodes: HTMLElement[] = message.locks.map((lock) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'escape-object';
            button.dataset.kind = kindOf(lock.index);
            place(button, SLOTS[lock.index % SLOTS.length]);
            button.insertAdjacentHTML('beforeend', `<span class="escape-badge" aria-hidden="true">${lock.index + 1}</span>`);
            button.addEventListener('click', () => openObject(lock.index));
            objects.set(lock.index, button);
            return button;
        });
        door = document.createElement('div');
        door.className = 'escape-object escape-door';
        place(door, DOOR_POSITION);
        panel = document.createElement('form');
        panel.className = 'escape-panel';
        panel.hidden = true;
        panel.autocomplete = 'off';
        panelTitle = document.createElement('strong');
        panelStatus = document.createElement('span');
        panelHint = document.createElement('p');
        panelHint.className = 'escape-hint';
        panelFeedback = document.createElement('p');
        panelFeedback.className = 'game-feedback';
        panelInput = document.createElement('input');
        panelInput.type = 'text';
        panelInput.maxLength = 40;
        const submitButton = document.createElement('button');
        submitButton.type = 'submit';
        submitButton.className = 'btn primary';
        submitButton.textContent = i18n.t('escape.try');
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn ghost';
        close.textContent = i18n.t('escape.close');
        close.addEventListener('click', closePanel);
        panel.append(panelTitle, panelStatus, panelHint, panelInput, submitButton, close, panelFeedback);
        panel.addEventListener('submit', (event) => {
            event.preventDefault();
            const lock = openLock === null ? undefined : state?.locks[openLock];
            if (lock !== undefined && !lock.solved && panelInput !== null) submit(lock, panelInput);
        });
        view.locks.replaceChildren(...nodes, door, panel);
    };

    const updateObject = (lock: LockView): void => {
        const button = objects.get(lock.index);
        if (button === undefined) return;
        const wasOpen = button.dataset.open === 'yes';
        button.dataset.open = lock.solved ? 'yes' : 'no';
        const badge = button.querySelector('.escape-badge')?.outerHTML ?? '';
        if (wasOpen !== lock.solved || button.querySelector('.pixel') === null) button.innerHTML = objectSprite(kindOf(lock.index), lock.solved) + badge;
        const kind = i18n.t(`escape.kind-${kindOf(lock.index)}`);
        const status = lock.solved ? '' : i18n.t('escape.owner', { name: nameOf(lock.owner) });
        button.setAttribute('aria-label', lock.solved ? i18n.t('escape.object-open', { kind, number: lock.index + 1 }) : i18n.t('escape.object-locked', { kind, number: lock.index + 1, status }));
        button.classList.toggle('is-open', lock.solved);
        button.classList.toggle('is-mine', !lock.solved && lock.owner === ownId() && plays());
    };

    const openObject = (index: number): void => {
        openLock = openLock === index ? null : index;
        if (panelFeedback !== null) panelFeedback.textContent = '';
        renderPanel();
    };

    const closePanel = (): void => {
        openLock = null;
        renderPanel();
    };

    const renderPanel = (): void => {
        if (panel === null || panelTitle === null || panelStatus === null || panelHint === null || panelInput === null || panelFeedback === null) return;
        const lock = openLock === null ? undefined : state?.locks[openLock];
        if (lock === undefined || lock.solved) {
            openLock = null;
            panel.hidden = true;
            return;
        }
        const mine = lock.owner === ownId() && plays();
        panelTitle.textContent = i18n.t(lock.prompt.key, lock.prompt.params);
        panelStatus.textContent = i18n.t('escape.owner', { name: nameOf(lock.owner) });
        panelHint.hidden = lock.hint === null;
        panelHint.textContent = lock.hint ? `${i18n.t('escape.hint')}: ${i18n.t(lock.hint.key, lock.hint.params)}` : '';
        panelInput.hidden = !mine;
        panel.querySelector<HTMLElement>('button[type="submit"]')!.hidden = !mine;
        panelFeedback.textContent = feedback;
        const wasHidden = panel.hidden;
        panel.hidden = false;
        if (wasHidden && mine) panelInput.focus();
    };

    const renderScores = (): void => {
        const entries = state?.solvedBy ?? [];
        view.scoresWrap.hidden = entries.length === 0 || mode() === 'solo';
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            item.textContent = `${index + 1}. ${nameOf(entry.id)} \u2013 ${i18n.t('escape.solved-count', { solved: entry.solved })}`;
            return item;
        });
        view.scores.replaceChildren(...items);
    };

    const setupFromForm = (players: number): EscapeSetup => ({
        selection: presetForGrade(Number(view.grade.value)),
        rooms: Number(view.rooms.value),
        locksPerRoom: mode() === 'solo' ? SOLO_LOCKS : Math.min(Math.max(players, MIN_LOCKS), MAX_LOCKS),
    });

    const syncRoster = (): void => {
        if (host === null || mode() !== 'host') return;
        for (const entry of client.state().roster) {
            if (entry.role !== Role.ROLE_PLAYER) continue;
            if (entry.isConnected) host.join(entry.id);
            else host.leave(entry.id);
        }
    };

    const startRound = (): void => {
        if (mode() === 'solo') {
            host = new EscapeHost({ send: sendFromHost, rng: createRng(randomSeed()) });
            host.join(SOLO_ID);
        }
        if (host === null) return;
        const players = client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER && entry.isConnected).length + (hostPlays(client) ? 1 : 0);
        if (hostPlays(client)) host.join(ownId());
        shownRoom = 0;
        feedback = '';
        host.start(setupFromForm(players));
    };

    const giveHint = (): void => {
        const lock = state?.locks.find((entry) => !entry.solved && entry.hint === null);
        if (lock !== undefined) host?.hint(lock.index);
    };

    const leaveSolo = (): void => {
        soloActive = false;
        host = null;
        state = null;
        feedback = '';
        sceneKey = '';
        openLock = null;
        applyVisibility();
    };

    client.onMessage((from, value) => {
        if (liveMode() === 'host') {
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') {
                host?.join(from);
                host?.hello(from);
            }
            const message = parseEscapePlayerMessage(value);
            if (message !== null) host?.answer(from, message.room, message.lock, message.text);
            return;
        }
        const message = parseEscapeHostMessage(value);
        if (message !== null) receive(message);
    });

    client.subscribe(() => {
        const current = client.state();
        if (current.status === 'closed' || current.status === 'idle') {
            host = null;
            if (!soloActive) state = null;
        }
        if (current.status === 'connected' && current.role === Role.ROLE_HOST) {
            host ??= new EscapeHost({ send: sendFromHost, rng: createRng(randomSeed()) });
            syncRoster();
        }
        applyVisibility();
    });
    gameSwitch.subscribe(applyVisibility);

    for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
        const option = document.createElement('option');
        option.value = String(grade);
        option.textContent = i18n.t('rhythm.grade-option', { grade });
        view.grade.append(option);
    }
    view.grade.value = String(DEFAULT_GRADE);

    view.open.addEventListener('click', () => {
        if (soloActive || liveMode() !== null || otherGameOpen(view.root)) return;
        soloActive = true;
        state = null;
        host = null;
        feedback = '';
        applyVisibility();
    });
    view.leave.addEventListener('click', () => (mode() === 'solo' ? leaveSolo() : client.leave()));
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.start.addEventListener('click', startRound);
    view.hintAll.addEventListener('click', giveHint);
    document.addEventListener('keydown', (event) => {
        if (view.root.hidden || view.play.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === ESCAPE_KEY) {
            closePanel();
            return;
        }
        const target = event.target as HTMLElement;
        if (target.tagName === 'INPUT') return;
        const number = Number(event.key);
        if (Number.isInteger(number) && number >= 1 && number <= objects.size) openObject(number - 1);
    });
}
