import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { createPairProblems, PairBoard } from '../games/pairs/board';
import type { RoomClient } from '../net/room-client';
import { formatAnswer } from '../problems/problem';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { otherGameOpen, syncStage } from './game-switch';

const DEFAULT_GRADE = 3;
const SMALL_BOARD_MAX_GRADE = 3;
const MEDIUM_BOARD_MAX_GRADE = 6;
const SMALL_PAIRS = 6;
const MEDIUM_PAIRS = 8;
const LARGE_PAIRS = 10;

export interface PairsGameDeps {
    client: RoomClient;
    i18n: I18n;
    celebration: { play(): void };
}

function pairCount(grade: number): number {
    if (grade <= SMALL_BOARD_MAX_GRADE) return SMALL_PAIRS;
    return grade <= MEDIUM_BOARD_MAX_GRADE ? MEDIUM_PAIRS : LARGE_PAIRS;
}

// setupPairsGame runs the number puzzle on one device: connect every task
// with its result. There is no clock; fewer moves just mean a better round.
export function setupPairsGame(deps: PairsGameDeps): void {
    const { client, i18n, celebration } = deps;
    const view = elements.pairs;

    let active = false;
    let board: PairBoard | null = null;
    let buttons: HTMLButtonElement[] = [];

    const tileText = (index: number): string => {
        const tile = board?.tiles[index];
        const problem = board?.problems[tile?.pair ?? 0];
        if (tile === undefined || problem === undefined) return '';
        if (tile.kind === 'answer') return formatAnswer(problem.answer, i18n.dateLocale);
        return i18n.t(problem.prompt.key, problem.prompt.params);
    };

    const render = (): void => {
        view.root.hidden = !active;
        syncStage();
        if (!active) return;
        const playing = board !== null;
        view.setup.hidden = playing && !board?.isWon();
        view.play.hidden = !playing;
        view.status.textContent = i18n.t(playing ? 'pairs.status-playing' : 'pairs.status-idle');
        if (board === null) return;
        const found = board.problems.filter((_, pair) => board?.tiles.some((tile, index) => tile.pair === pair && board?.isMatched(index))).length;
        view.moves.textContent = i18n.t('pairs.moves', { moves: board.getMoves(), found, total: board.problems.length });
        buttons.forEach((button, index) => {
            button.disabled = board?.isMatched(index) === true;
            button.classList.toggle('is-matched', board?.isMatched(index) === true);
            button.classList.toggle('is-selected', board?.getSelected() === index);
            button.setAttribute('aria-pressed', String(board?.getSelected() === index));
        });
        view.result.hidden = !board.isWon();
        view.result.textContent = board.isWon() ? i18n.t('pairs.won', { moves: board.getMoves(), best: board.problems.length }) : '';
    };

    const pick = (index: number): void => {
        if (board === null) return;
        const first = board.getSelected();
        const result = board.select(index);
        view.explanation.hidden = result !== 'match';
        view.feedback.dataset.kind = result === 'match' ? 'hit' : result === 'mismatch' ? 'wrong' : '';
        view.feedback.textContent = result === 'match' ? i18n.t('pairs.match') : result === 'mismatch' ? i18n.t('pairs.mismatch') : '';
        if (result === 'match') {
            const problem = board.problems[board.tiles[index].pair];
            view.explanation.textContent = i18n.t(problem.explanation.key, problem.explanation.params);
        }
        if (result === 'match' && board.isWon()) celebration.play();
        if (first === -1 && result === 'selected') view.feedback.textContent = '';
        render();
    };

    const startRound = (): void => {
        const grade = Number(view.grade.value);
        const rng = createRng(randomSeed());
        board = new PairBoard(createPairProblems(presetForGrade(grade), pairCount(grade), rng), rng);
        view.feedback.textContent = '';
        view.explanation.hidden = true;
        buttons = board.tiles.map((tile, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `pairs-tile is-${tile.kind}`;
            button.textContent = tileText(index);
            button.setAttribute('aria-label', i18n.t(tile.kind === 'prompt' ? 'pairs.tile-prompt' : 'pairs.tile-answer', { text: tileText(index) }));
            button.addEventListener('click', () => pick(index));
            return button;
        });
        view.grid.replaceChildren(...buttons);
        render();
    };

    for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
        const option = document.createElement('option');
        option.value = String(grade);
        option.textContent = i18n.t('rhythm.grade-option', { grade });
        view.grade.append(option);
    }
    view.grade.value = String(DEFAULT_GRADE);

    view.open.addEventListener('click', () => {
        const status = client.state().status;
        if (active || status === 'connected' || status === 'reconnecting' || otherGameOpen(view.root)) return;
        active = true;
        board = null;
        render();
    });
    view.leave.addEventListener('click', () => {
        active = false;
        board = null;
        render();
    });
    view.start.addEventListener('click', startRound);
}
