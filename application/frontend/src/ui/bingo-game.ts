import type { WinKind } from './celebration';
import type { EffectsController, TimePressure } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed, type Rng } from '../core/rng';
import type { Settings } from '../core/settings';
import type { Storage } from '../core/storage';
import { BingoHost, checkDeal } from '../games/bingo/host';
import {
    parseHostMessage,
    parsePlayerMessage,
    type Call,
    type HostMessage,
    type Phase,
    type VerdictMessage,
} from '../games/bingo/protocol';
import type { GridSize } from '../games/bingo/sheet';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { elements } from './dom';
import { isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

const SOLO_ID = 'me';
const MILLISECONDS = 1000;
const DEFAULT_GRID_SIZE: GridSize = 4;
const FALLBACK_GRID_SIZE: GridSize = 3;
const AUTO_SECONDS: Record<TimePressure, number> = { off: 30, relaxed: 20, normal: 10 };
const GRID_SIZES: readonly GridSize[] = [3, 4, 5];

type Mode = 'solo' | 'host' | 'player' | 'board';

export interface BingoGameDeps {
    client: RoomClient;
    i18n: I18n;
    storage: Storage;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

// setupBingoGame runs bingo on the game screen. The same screen serves a solo
// game against the computer and the three views of a live room: the host
// console, the card of a player and the board.
export function setupBingoGame(deps: BingoGameDeps): void {
    const { client, i18n, storage, effects, celebration, gameSwitch } = deps;
    const view = elements.game;

    let mode: Mode | null = null;
    let host: BingoHost | null = null;
    let stopListening: (() => void)[] = [];
    let autoTimer = 0;

    let phase: Phase = 'lobby';
    let gridSize: GridSize = DEFAULT_GRID_SIZE;
    let called: Call[] = [];
    let remaining = 0;
    let winnerId = '';
    let cells: number[] = [];
    let marks = new Set<number>();
    let wrong = new Set<number>();
    let verdict: VerdictMessage | null = null;
    let errorText = '';
    let liveStatus = client.state().status;

    const ownId = (): string => (mode === 'solo' ? SOLO_ID : client.state().participantId);
    const isLeader = (): boolean => mode === 'solo' || mode === 'host';
    const hasCard = (): boolean => mode === 'solo' || mode === 'player';

    const receive = (message: HostMessage): void => {
        if (message.type === 'state') {
            const wasEnded = phase === 'ended';
            phase = message.phase;
            gridSize = message.gridSize;
            called = message.called;
            remaining = message.remaining;
            winnerId = message.winnerId;
            if (phase === 'lobby') clearMarks();
            if (phase === 'ended' && !wasEnded && winnerId === ownId()) celebration.play();
        } else if (message.type === 'card') {
            if (message.cells.join() !== cells.join()) clearMarks();
            cells = message.cells;
            gridSize = message.gridSize;
        } else {
            verdict = message;
            wrong = new Set(message.wrong);
        }
        render();
    };

    // The game screen is shown for a solo game and while the room plays bingo.
    const applyVisibility = (): void => {
        const shown = mode !== null && (mode === 'solo' || gameSwitch.current() === 'bingo');
        view.root.hidden = !shown;
        if (!shown) stopAuto();
        syncStage();
    };

    const clearMarks = (): void => {
        marks = new Set();
        wrong = new Set();
        verdict = null;
    };

    const render = (): void => {
        if (mode === null) return;
        view.leave.textContent = i18n.t(mode === 'solo' ? 'game.leave' : 'game.leave-room');
        view.roomOpen.hidden = mode === 'solo';
        view.kind.hidden = mode !== 'host';
        view.kind.value = gameSwitch.current();
        view.error.hidden = errorText === '';
        view.error.textContent = errorText;
        view.controls.hidden = !isLeader();
        view.cardWrap.hidden = !hasCard();
        view.status.textContent = statusText();
        renderCall();
        renderControls();
        renderCard();
        renderFeedback();
        renderCalled();
    };

    const playerCount = (): number => client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length;

    const winnerName = (): string => {
        const entry = client.state().roster.find((candidate) => candidate.id === winnerId);
        return entry ? participantName(entry, i18n) : '';
    };

    const statusText = (): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (phase === 'ended') {
            if (winnerId === ownId()) return i18n.t('game.status-won');
            return i18n.t('game.status-winner', { name: winnerName() });
        }
        if (phase === 'running') return i18n.t(hasCard() ? 'game.status-running-player' : 'game.status-running', { count: called.length });
        if (mode === 'host') return i18n.t('game.status-lobby-host', { count: playerCount() });
        if (mode === 'solo') return i18n.t('game.status-lobby-solo');
        return i18n.t('game.status-lobby-player');
    };

    const renderCall = (): void => {
        const last = called.at(-1);
        view.call.textContent = last ? last.expression : '? ? ?';
        view.call.classList.toggle('placeholder', !last);
    };

    const renderControls = (): void => {
        if (!isLeader()) return;
        view.gridSize.value = String(gridSize);
        view.gridSize.disabled = phase !== 'lobby';
        view.start.disabled = phase !== 'lobby';
        view.draw.disabled = phase !== 'running' || remaining === 0;
        view.newRound.disabled = phase === 'lobby';
        view.auto.disabled = phase !== 'running';
    };

    const renderCard = (): void => {
        if (!hasCard()) return;
        view.card.className = `card-grid cols-${gridSize}`;
        const buttons = cells.map((value, index) => cellButton(value, index));
        view.card.replaceChildren(...buttons);
        view.bingo.disabled = phase !== 'running' || marks.size < gridSize;
    };

    const cellButton = (value: number, index: number): HTMLButtonElement => {
        const isMarked = marks.has(index);
        const isWrong = wrong.has(index);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'card-cell';
        button.classList.toggle('is-marked', isMarked);
        button.classList.toggle('is-wrong', isWrong);
        button.disabled = phase !== 'running';
        button.setAttribute('aria-pressed', String(isMarked));
        // The state is drawn as a badge by the stylesheet and written in the label, never by color alone.
        button.textContent = String(value);
        button.setAttribute('aria-label', i18n.t(isWrong ? 'game.cell-wrong' : isMarked ? 'game.cell-marked' : 'game.cell-open', { number: value }));
        button.addEventListener('click', () => toggle(index));
        return button;
    };

    const toggle = (index: number): void => {
        if (phase !== 'running') return;
        wrong.delete(index);
        if (marks.has(index)) marks.delete(index);
        else marks.add(index);
        render();
    };

    const renderFeedback = (): void => {
        if (!hasCard() || verdict === null || verdict.result === 'ok') {
            view.feedback.textContent = '';
            return;
        }
        const numbers = verdict.wrong.map((index) => cells[index]).join(', ');
        view.feedback.textContent = i18n.t(`game.verdict-${verdict.result}`, { numbers });
    };

    const renderCalled = (): void => {
        const items = called.map((call) => {
            const item = document.createElement('li');
            item.value = call.number;
            item.textContent = call.expression;
            return item;
        });
        view.called.replaceChildren(...items.reverse());
    };

    const claim = (): void => {
        const list = [...marks];
        verdict = null;
        if (mode === 'solo') host?.claim(SOLO_ID, list);
        else client.sendJson({ type: 'claim', marks: list });
    };

    const draw = (): void => {
        if (host?.draw() === null && phase === 'running') stopAuto();
    };

    const stopAuto = (): void => {
        window.clearInterval(autoTimer);
        autoTimer = 0;
        view.auto.checked = false;
    };

    const updateAuto = (): void => {
        window.clearInterval(autoTimer);
        autoTimer = 0;
        if (!view.auto.checked) return;
        autoTimer = window.setInterval(draw, Number(view.interval.value) * MILLISECONDS);
    };

    const sendFromHost = (to: string | null, message: HostMessage): void => {
        if (mode === 'solo') {
            receive(message);
            return;
        }
        if (message.type === 'state') receive(message);
        client.sendJson(message, to ?? '');
    };

    const createHost = (settings: Settings, rng: Rng): BingoHost | null => {
        const size = [DEFAULT_GRID_SIZE, FALLBACK_GRID_SIZE].find((candidate) => checkDeal(settings, candidate, rng).ok);
        if (size === undefined) {
            const check = checkDeal(settings, FALLBACK_GRID_SIZE, rng);
            if (!check.ok) {
                errorText = i18n.t('sheet.error-pool', { size: FALLBACK_GRID_SIZE, found: check.found, needed: check.needed });
            }
            return null;
        }
        return new BingoHost({ settings, rng, gridSize: size as GridSize, send: sendFromHost });
    };

    const open = (next: Mode): void => {
        mode = next;
        errorText = '';
        phase = 'lobby';
        called = [];
        remaining = 0;
        winnerId = '';
        cells = [];
        clearMarks();
        applyVisibility();
        view.auto.checked = false;
        view.interval.value = String(AUTO_SECONDS[effects.get().timePressure]);
    };

    const close = (): void => {
        stopAuto();
        stopListening.forEach((stop) => stop());
        stopListening = [];
        host = null;
        mode = null;
        applyVisibility();
    };

    const startSolo = (): void => {
        if (mode !== null || otherGameOpen(elements.game.root)) return;
        open('solo');
        host = createHost(storage.loadSettings(), createRng(randomSeed()));
        if (host === null) {
            close();
            return;
        }
        host.hello(SOLO_ID);
        render();
    };

    const startLive = (): void => {
        const state = client.state();
        if (state.role === Role.ROLE_HOST) startHostView();
        else if (state.role === Role.ROLE_PLAYER) startPlayerView(Role.ROLE_PLAYER);
        else startPlayerView(Role.ROLE_BOARD);
        elements.room.dialog.close();
    };

    const startHostView = (): void => {
        open('host');
        host = createHost(storage.loadSettings(), createRng(randomSeed()));
        if (host === null) {
            client.leave();
            return;
        }
        const known = new Set<string>();
        stopListening.push(
            client.onMessage((from, value) => {
                const message = parsePlayerMessage(value);
                if (message?.type === 'hello') host?.hello(from);
                else if (message?.type === 'claim') host?.claim(from, message.marks);
            }),
            client.subscribe(() => {
                if (mode !== 'host') return;
                const present = client.state().roster.filter((entry) => entry.role !== Role.ROLE_HOST && entry.isConnected);
                const isNew = present.some((entry) => !known.has(entry.id));
                known.clear();
                present.forEach((entry) => known.add(entry.id));
                if (isNew) host?.announce();
                render();
            }),
        );
        host.announce();
        render();
    };

    const startPlayerView = (role: Role): void => {
        open(role === Role.ROLE_PLAYER ? 'player' : 'board');
        stopListening.push(
            client.onMessage((_from, value) => {
                const message = parseHostMessage(value);
                if (message) receive(message);
            }),
            client.subscribe(render),
        );
        if (mode === 'player') client.sendJson({ type: 'hello' });
        render();
    };

    // The room client reports every change of the connection. A player says hello
    // again after each reconnect so the host sends the card and the state.
    client.subscribe(() => {
        const state = client.state();
        const previous = liveStatus;
        liveStatus = state.status;
        if (state.status === 'connected' && mode === null) startLive();
        else if (state.status === 'connected' && previous === 'reconnecting' && mode === 'player') client.sendJson({ type: 'hello' });
        else if (state.status === 'closed' && mode !== null && mode !== 'solo') close();
    });

    gameSwitch.subscribe(applyVisibility);
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.solo.addEventListener('click', startSolo);
    view.leave.addEventListener('click', () => {
        if (mode === 'solo') close();
        else client.leave();
    });
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.bingo.addEventListener('click', claim);
    view.start.addEventListener('click', () => host?.start());
    view.draw.addEventListener('click', draw);
    view.newRound.addEventListener('click', () => {
        stopAuto();
        host?.newRound();
    });
    view.gridSize.addEventListener('change', () => {
        const size = Number(view.gridSize.value) as GridSize;
        if (!GRID_SIZES.includes(size) || host === null) return;
        const check = host.setGridSize(size);
        errorText = check.ok ? '' : i18n.t('sheet.error-pool', { size, found: check.found, needed: check.needed });
        render();
    });
    view.auto.addEventListener('change', updateAuto);
    view.interval.addEventListener('change', updateAuto);
}
