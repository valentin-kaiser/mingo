import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { BASE_POINTS, CodeEngine, MIN_POINTS, ROUNDS, WRONG_PENALTY, createPuzzle, digitCount, toNumber } from './engine';

const SEED = 8;
const SEEDS = [1, 2, 3, 4, 5, 6];

function solve(game: CodeEngine): void {
    game.guess(game.secret().join(''));
}

describe('digitCount', () => {
    it('grows with the grade', () => {
        expect([digitCount(1), digitCount(5), digitCount(9)]).toEqual([2, 3, 4]);
    });
});

describe('createPuzzle', () => {
    it('has clues that are all true for the code and fit only that code', () => {
        for (const length of [2, 3, 4]) {
            for (const seed of SEEDS) {
                const puzzle = createPuzzle(length, createRng(seed));
                expect(puzzle.clues.every((clue) => clue.holds(puzzle.code))).toBe(true);
                const first = 10 ** (length - 1);
                const fits: number[] = [];
                for (let value = first; value < first * 10; value++) {
                    const digits = String(value).split('').map(Number);
                    if (puzzle.clues.every((clue) => clue.holds(digits))) fits.push(value);
                }
                expect(fits).toEqual([toNumber(puzzle.code)]);
            }
        }
    });
});

describe('CodeEngine', () => {
    it('ignores a guess with the wrong length', () => {
        const game = new CodeEngine(3, createRng(SEED));
        expect(game.guess('12')).toBeNull();
        expect(game.guess('abc')).toBeNull();
    });

    it('tells how many digits are in place after a wrong guess', () => {
        const game = new CodeEngine(3, createRng(SEED));
        const secret = game.secret();
        const wrong = [(secret[0] + 1) % 10, secret[1], secret[2]].join('');
        expect(game.guess(wrong)).toEqual({ right: 2, correct: false });
        expect(game.getStats().wrong).toBe(1);
    });

    it('pays less after wrong guesses', () => {
        const game = new CodeEngine(3, createRng(SEED));
        const secret = game.secret();
        game.guess([(secret[0] + 1) % 10, secret[1], secret[2]].join(''));
        solve(game);
        expect(game.getStats().score).toBe(BASE_POINTS - WRONG_PENALTY);
    });

    it('never pays less than the minimum', () => {
        const game = new CodeEngine(2, createRng(SEED));
        const secret = game.secret();
        const wrong = [(secret[0] % 9) + 1, secret[1]].join('');
        for (let i = 0; i < 10 && wrong !== secret.join(''); i++) game.guess(wrong);
        solve(game);
        expect(game.getStats().score).toBe(MIN_POINTS);
    });

    it('ends after all puzzles', () => {
        const game = new CodeEngine(2, createRng(SEED));
        for (let i = 0; i < ROUNDS; i++) solve(game);
        expect(game.isDone()).toBe(true);
    });
});
