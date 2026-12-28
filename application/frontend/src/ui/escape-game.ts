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
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const SOLO_LOCKS = 3;
const MIN_LOCKS = 2;
const MAX_LOCKS = 6;
const DEFAULT_GRADE = 3;
const LOCK_ART =
    '<svg class="lock-art" viewBox="0 0 48 48" aria-hidden="true"><path class="lock-shackle" d="M15 22v-6a9 9 0 0 1 18 0v6"/><rect class="lock-body" x="9" y="21" width="30" height="22" rx="6"/><circle class="lock-hole" cx="24" cy="30" r="3.5"/><rect class="lock-hole" x="22.2" y="31" width="3.6" height="7" rx="1.5"/></svg>';

export interface EscapeGameDeps {
    client: RoomClient;
    i18n: I18n;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

interface LockNode {
    item: HTMLLIElement;
    status: HTMLElement;
    hint: HTMLElement;
    form: HTMLFormElement;
    input: HTMLInputElement;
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
    const nodes = new Map<number, LockNode>();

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

    const renderLocks = (message: StateMessage): void => {
        view.room.textContent = i18n.t('escape.room', { room: message.room, rooms: message.rooms }) + (feedback === '' ? '' : ` \u2013 ${feedback}`);
        if (message.room !== shownRoom || nodes.size !== message.locks.length) {
            shownRoom = message.room;
            nodes.clear();
            view.locks.replaceChildren(...message.locks.map(createLock));
        }
        for (const lock of message.locks) updateLock(lock, nodes.get(lock.index));
    };

    const createLock = (lock: LockView): HTMLLIElement => {
        const item = document.createElement('li');
        item.className = 'escape-lock';
        item.insertAdjacentHTML('afterbegin', LOCK_ART);
        const title = document.createElement('strong');
        title.textContent = i18n.t(lock.prompt.key, lock.prompt.params);
        const status = document.createElement('span');
        const hint = document.createElement('p');
        hint.className = 'escape-hint';
        const form = document.createElement('form');
        form.autocomplete = 'off';
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 40;
        input.setAttribute('aria-label', i18n.t('escape.lock', { number: lock.index + 1 }));
        const button = document.createElement('button');
        button.type = 'submit';
        button.className = 'btn primary';
        button.textContent = i18n.t('escape.try');
        form.append(input, button);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const latest = state?.locks[lock.index];
            if (latest !== undefined && !latest.solved) submit(latest, input);
        });
        item.append(title, status, hint, form);
        nodes.set(lock.index, { item, status, hint, form, input });
        return item;
    };

    const updateLock = (lock: LockView, node: LockNode | undefined): void => {
        if (node === undefined) return;
        const mine = lock.owner === ownId() && plays();
        node.item.classList.toggle('is-open', lock.solved);
        node.status.textContent = lock.solved ? i18n.t('escape.open') : i18n.t('escape.owner', { name: nameOf(lock.owner) });
        node.hint.hidden = lock.hint === null;
        node.hint.textContent = lock.hint ? `${i18n.t('escape.hint')}: ${i18n.t(lock.hint.key, lock.hint.params)}` : '';
        node.form.hidden = lock.solved || !mine;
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
        nodes.clear();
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
}
