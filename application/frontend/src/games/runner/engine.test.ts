import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createProblemSource } from '../../problems/source';
import { JUMP_POINTS, LIVES, ROUNDS, RunnerEngine } from './engine';
import { TICK_COUNT, lineFor } from './line';

const SEED = 4;
const SKILL = { skill: 'add-20', level: 1 } as const;
const format = (value: number): string => String(value);

function engine(): RunnerEngine {
    return new RunnerEngine(createProblemSource([SKILL], createRng(SEED)), createRng(SEED), format);
}

function wrongTick(game: RunnerEngine): number {
    return (game.getLine().correct + 1) % TICK_COUNT;
}

describe('lineFor', () => {
    it('puts a whole number on one of eleven marks', () => {
        for (const value of [7, -4, 350, 1200]) {
            const line = lineFor({ kind: 'number', value }, createRng(SEED), format);
            expect(line?.ticks).toHaveLength(TICK_COUNT);
            expect(line?.ticks[line.correct].value).toBe(value);
        }
    });

    it('uses small steps for decimals', () => {
        const line = lineFor({ kind: 'number', value: 3.4 }, createRng(SEED), format);
        expect(line?.ticks[line.correct].value).toBe(3.4);
        expect(Math.abs((line?.ticks[1].value ?? 0) - (line?.ticks[0].value ?? 0))).toBeCloseTo(0.1);
    });

    it('splits a whole into the parts of the fraction', () => {
        const line = lineFor({ kind: 'fraction', numerator: 3, denominator: 4, mustBeReduced: true }, createRng(SEED), format);
        expect(line?.ticks.map((tick) => tick.label)).toEqual(['0', '1/4', '1/2', '3/4', '1']);
        expect(line?.correct).toBe(3);
    });

    it('gives up on fractions with huge denominators', () => {
        expect(lineFor({ kind: 'fraction', numerator: 1, denominator: 97, mustBeReduced: true }, createRng(SEED), format)).toBeNull();
    });
});

describe('RunnerEngine', () => {
    it('scores a hit and builds a combo', () => {
        const game = engine();
        game.jump(game.getLine().correct);
        game.jump(game.getLine().correct);
        expect(game.getStats().score).toBe(JUMP_POINTS + JUMP_POINTS * 2);
        expect(game.getStats().combo).toBe(2);
    });

    it('loses a life and the combo on a miss', () => {
        const game = engine();
        game.jump(game.getLine().correct);
        game.jump(wrongTick(game));
        expect(game.getStats()).toMatchObject({ lives: LIVES - 1, combo: 0 });
    });

    it('ends without a win when the lives are gone', () => {
        const game = engine();
        for (let i = 0; i < LIVES; i++) game.jump(wrongTick(game));
        expect(game.isDone()).toBe(true);
        expect(game.won()).toBe(false);
    });

    it('is won after all rounds', () => {
        const game = engine();
        for (let i = 0; i < ROUNDS; i++) game.jump(game.getLine().correct);
        expect(game.isDone()).toBe(true);
        expect(game.won()).toBe(true);
    });
});
