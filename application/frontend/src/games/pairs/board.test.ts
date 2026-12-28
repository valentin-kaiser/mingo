import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createPairProblems, PairBoard } from './board';

const SEED = 9;
const COUNT = 6;
const SELECTION = [{ skill: 'add-20', level: 1 as const }];

function board(): PairBoard {
    const rng = createRng(SEED);
    return new PairBoard(createPairProblems(SELECTION, COUNT, rng), rng);
}

function partner(b: PairBoard, index: number): number {
    return b.tiles.findIndex((tile, other) => other !== index && tile.pair === b.tiles[index].pair);
}

describe('createPairProblems', () => {
    it('draws the wanted number of problems with different prompts and answers', () => {
        const problems = createPairProblems(SELECTION, COUNT, createRng(SEED));
        expect(problems).toHaveLength(COUNT);
        expect(new Set(problems.map((p) => JSON.stringify(p.prompt))).size).toBe(COUNT);
        expect(new Set(problems.map((p) => JSON.stringify(p.answer))).size).toBe(COUNT);
    });
});

describe('PairBoard', () => {
    it('has a prompt and an answer tile for every problem', () => {
        const b = board();
        expect(b.tiles).toHaveLength(COUNT * 2);
        expect(b.tiles.filter((tile) => tile.kind === 'prompt')).toHaveLength(COUNT);
    });

    it('matches a prompt with its answer', () => {
        const b = board();
        expect(b.select(0)).toBe('selected');
        expect(b.select(partner(b, 0))).toBe('match');
        expect(b.isMatched(0)).toBe(true);
        expect(b.getMoves()).toBe(1);
    });

    it('rejects two tiles of different problems and clears the selection', () => {
        const b = board();
        const other = b.tiles.findIndex((tile) => tile.pair !== b.tiles[0].pair);
        b.select(0);
        expect(b.select(other)).toBe('mismatch');
        expect(b.getSelected()).toBe(-1);
    });

    it('lets the player take a selection back', () => {
        const b = board();
        b.select(0);
        expect(b.select(0)).toBe('ignored');
        expect(b.getSelected()).toBe(-1);
        expect(b.getMoves()).toBe(0);
    });

    it('ignores matched tiles and wins when all pairs are found', () => {
        const b = board();
        for (let i = 0; i < b.tiles.length; i++) {
            if (b.isMatched(i)) continue;
            b.select(i);
            b.select(partner(b, i));
        }
        expect(b.isWon()).toBe(true);
        expect(b.getMoves()).toBe(COUNT);
        expect(b.select(0)).toBe('ignored');
    });
});
