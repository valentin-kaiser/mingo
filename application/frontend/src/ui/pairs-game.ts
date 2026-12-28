import type { WinKind } from './celebration';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { createPairProblems, PairBoard } from '../games/pairs/board';
import { parseRaceHostMessage, parseRacePlayerMessage, type RaceState, type Variant } from '../games/pairs/protocol';
import { PairsRace } from '../games/pairs/race';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { formatAnswer } from '../problems/problem';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const DEFAULT_GRADE = 3;
const SMALL_BOARD_MAX_GRADE = 3;
const MEDIUM_BOARD_MAX_GRADE = 6;
const SMALL_PAIRS = 6;
const MEDIUM_PAIRS = 8;
const LARGE_PAIRS = 10;
// A wrong pair stays face up this long so it can be remembered.
const PEEK_MS = 1200;

export interface PairsGameDeps {
    client: RoomClient;
    i18n: I18n;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

function pairCount(grade: number): number {
    if (grade <= SMALL_BOARD_MAX_GRADE) return SMALL_PAIRS;
    return grade <= MEDIUM_BOARD_MAX_GRADE ? MEDIUM_PAIRS : LARGE_PAIRS;
}

// setupPairsGame runs the number puzzle: connect every task with its result.
// Alone there is no clock; in a room everybody gets the same board from a
// shared seed and the fewest moves win.
export function setupPairsGame(deps: PairsGameDeps): void {
    const { client, i18n, celebration, gameSwitch } = deps;
    const view = elements.pairs;

    let soloActive = false;
    let board: PairBoard | null = null;
    let buttons: HTMLButtonElement[] = [];
    let race: PairsRace | null = null;
    let raceState: RaceState | null = null;
    let boardSeed = -1;
    let variant: Variant = 'match';
    let peeking = false;
    let lastPeek: number[] = [];

    const liveMode = (): Mode | null => {
        const current = client.state();
        if (current.status !== 'connected' && current.status !== 'reconnecting') return null;
        if (current.role === Role.ROLE_HOST) return 'host';
        return current.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === 'pairs');
    const isLeader = (): boolean => mode() === 'solo' || mode() === 'host';
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);
    const ownId = (): string => (mode() === 'solo' ? SOLO_ID : client.state().participantId);

    const applyVisibility = (): void => {
        view.root.hidden = !isVisible();
        syncStage();
        render();
    };

    const nameOf = (id: string): string => {
        const known = client.state().roster.find((entry) => entry.id === id);
        return known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
    };

    const tileText = (index: number): string => {
        const tile = board?.tiles[index];
        const problem = board?.problems[tile?.pair ?? 0];
        if (tile === undefined || problem === undefined) return '';
        if (tile.kind === 'answer') return formatAnswer(problem.answer, i18n.dateLocale);
        return i18n.t(problem.prompt.key, problem.prompt.params);
    };

    const buildBoard = (seed: number, grade: number, chosen: Variant): void => {
        variant = chosen;
        peeking = false;
        lastPeek = [];
        const rng = createRng(seed);
        board = new PairBoard(createPairProblems(presetForGrade(grade), pairCount(grade), rng), rng);
        boardSeed = seed;
        view.feedback.textContent = '';
        view.explanation.hidden = true;
        buttons = board.tiles.map((tile, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `pairs-tile is-${tile.kind}`;
            button.addEventListener('click', () => pick(index));
            return button;
        });
        view.grid.replaceChildren(...buttons);
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const racing = raceState?.phase === 'playing';
        view.roomOpen.hidden = current === 'solo';
        view.kind.hidden = current !== 'host';
        view.kind.value = gameSwitch.current();
        view.leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        view.setup.hidden = !(isLeader() && !racing && !(current === 'solo' && board !== null && !board.isWon()));
        view.play.hidden = board === null || !plays();
        view.status.textContent = statusText(current);
        if (board !== null && plays()) renderBoard(board);
        renderStandings();
    };

    const statusText = (current: Mode): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (board !== null && plays()) return i18n.t(variant === 'memory' ? 'pairs.status-memory' : 'pairs.status-playing');
        if (current === 'host') return i18n.t('pairs.status-lobby-host', { count: client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length });
        if (current === 'solo') return i18n.t('pairs.status-idle');
        return i18n.t(current === 'player' ? 'pairs.status-lobby-player' : 'pairs.status-watch');
    };

    const renderBoard = (active: PairBoard): void => {
        view.moves.textContent = i18n.t('pairs.moves', { moves: active.getMoves(), found: active.getFound(), total: active.problems.length });
        buttons.forEach((button, index) => {
            const faceUp = isFaceUp(active, index);
            button.classList.toggle('is-face-down', !faceUp);
            button.textContent = faceUp ? tileText(index) : '?';
            const tile = active.tiles[index];
            button.setAttribute('aria-label', faceUp ? i18n.t(tile.kind === 'prompt' ? 'pairs.tile-prompt' : 'pairs.tile-answer', { text: tileText(index) }) : i18n.t('memory.hidden', { number: index + 1 }));
            button.disabled = active.isMatched(index);
            button.classList.toggle('is-matched', active.isMatched(index));
            button.classList.toggle('is-selected', active.getSelected() === index);
            button.setAttribute('aria-pressed', String(active.getSelected() === index));
        });
        view.result.hidden = !active.isWon();
        view.result.textContent = active.isWon() ? i18n.t('pairs.won', { moves: active.getMoves(), best: active.problems.length }) : '';
    };

    const isFaceUp = (active: PairBoard, index: number): boolean => variant === 'match' || active.isMatched(index) || active.getSelected() === index || lastPeek.includes(index);

    const renderStandings = (): void => {
        const entries = raceState?.entries ?? [];
        view.standingsWrap.hidden = entries.length === 0 || mode() === 'solo';
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            const own = entry.id === ownId() ? ` (${i18n.t('rhythm.you')})` : '';
            const progress = entry.done ? i18n.t('pairs.standing-done', { moves: entry.moves }) : i18n.t('pairs.standing-progress', { found: entry.found, total: raceState?.total ?? 0 });
            item.textContent = `${index + 1}. ${nameOf(entry.id)}${own} \u2013 ${progress}`;
            return item;
        });
        view.standings.replaceChildren(...items);
    };

    const reportProgress = (active: PairBoard): void => {
        if (mode() === 'host') race?.report(ownId(), active.getFound(), active.getMoves(), active.isWon());
        else if (mode() === 'player') client.sendJson({ type: 'pairs-progress', found: active.getFound(), moves: active.getMoves(), done: active.isWon() });
    };

    const pick = (index: number): void => {
        if (board === null || peeking) return;
        const before = board.getSelected();
        const result = board.select(index);
        if (result === 'mismatch' && variant === 'memory') peekAt(before, index);
        view.explanation.hidden = result !== 'match';
        view.feedback.dataset.kind = result === 'match' ? 'hit' : result === 'mismatch' ? 'wrong' : '';
        view.feedback.textContent = result === 'match' ? i18n.t('pairs.match') : result === 'mismatch' ? i18n.t('pairs.mismatch') : '';
        if (result === 'match') {
            const problem = board.problems[board.tiles[index].pair];
            view.explanation.textContent = i18n.t(problem.explanation.key, problem.explanation.params);
            if (board.isWon()) celebration.play('cards');
        }
        if (result === 'match' || result === 'mismatch') reportProgress(board);
        render();
    };

    const peekAt = (first: number, second: number): void => {
        peeking = true;
        lastPeek = [first, second];
        window.setTimeout(() => {
            peeking = false;
            lastPeek = [];
            render();
        }, PEEK_MS);
    };

    const sendFromHost = (to: string | null, message: RaceState): void => {
        raceState = message;
        client.sendJson(message, to ?? '');
        render();
    };

    const startRound = (): void => {
        const grade = Number(view.grade.value);
        const chosen = view.variant.value === 'memory' ? 'memory' : 'match';
        const seed = randomSeed();
        if (mode() === 'solo') {
            buildBoard(seed, grade, chosen);
            render();
            return;
        }
        if (race === null) return;
        if (hostPlays(client)) {
            race.join(ownId());
            buildBoard(seed, grade, chosen);
        }
        race.start(seed, grade, chosen, pairCount(grade));
    };

    const receive = (state: RaceState): void => {
        raceState = state;
        if (state.phase === 'playing' && mode() === 'player' && state.seed !== boardSeed) buildBoard(state.seed, state.grade, state.variant);
        render();
    };

    const leaveSolo = (): void => {
        soloActive = false;
        board = null;
        render();
        applyVisibility();
    };

    client.onMessage((from, value) => {
        if (liveMode() === 'host') {
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') {
                race?.join(from);
                race?.hello(from);
            }
            const message = parseRacePlayerMessage(value);
            if (message !== null) race?.report(from, message.found, message.moves, message.done);
            return;
        }
        const message = parseRaceHostMessage(value);
        if (message !== null) receive(message);
    });

    client.subscribe(() => {
        const current = client.state();
        if (current.status === 'closed' || current.status === 'idle') {
            race = null;
            raceState = null;
            if (!soloActive) board = null;
        }
        if (current.status === 'connected' && current.role === Role.ROLE_HOST) {
            race ??= new PairsRace(sendFromHost);
            for (const entry of current.roster) {
                if (entry.role !== Role.ROLE_PLAYER) continue;
                if (entry.isConnected) race.join(entry.id);
                else race.leave(entry.id);
            }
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
        board = null;
        applyVisibility();
    });
    view.leave.addEventListener('click', () => (mode() === 'solo' ? leaveSolo() : client.leave()));
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.start.addEventListener('click', startRound);
}
