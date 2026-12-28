import { describe, expect, it } from 'vitest';
import type { TimePressure } from '../../a11y/effects';
import { createRng } from '../../core/rng';
import type { Problem } from '../../problems/problem';
import { createProblemSource } from '../../problems/source';
import { BASE_POINTS, MAX_ACTIVE_NOTES, RhythmEngine, TIMING_BONUS_POINTS } from './engine';

const SEED = 3;
const NOTE_COUNT = 5;
const SPAWN_NORMAL_MS = 4000;
const TRAVEL_NORMAL_MS = 10000;
const SKILL = { skill: 'add-20', level: 1 } as const;

function setup(pace: TimePressure, noteCount = NOTE_COUNT) {
    const engine = new RhythmEngine({
        source: createProblemSource([SKILL], createRng(SEED)),
        laneRng: createRng(SEED),
        noteCount,
        pace,
    });
    return engine;
}

function answerOf(problem: Problem): string {
    if (problem.answer.kind !== 'number') throw new Error('expected a number answer');
    return String(problem.answer.value);
}

describe('RhythmEngine', () => {
    it('starts with the first note on a lane', () => {
        const engine = setup('normal');
        expect(engine.notes()).toHaveLength(1);
        expect(engine.notes()[0].progress).toBe(0);
    });

    it('moves notes towards the line and adds the next one on the beat', () => {
        const engine = setup('normal');
        engine.tick(SPAWN_NORMAL_MS);
        expect(engine.notes()).toHaveLength(2);
        expect(engine.notes()[0].progress).toBeCloseTo(SPAWN_NORMAL_MS / TRAVEL_NORMAL_MS);
    });

    it('never shows more than the allowed notes at once', () => {
        const engine = setup('normal');
        for (let i = 0; i < 6; i++) engine.tick(SPAWN_NORMAL_MS / 2);
        expect(engine.notes().length).toBeLessThanOrEqual(MAX_ACTIVE_NOTES);
    });

    it('scores a hit with a timing bonus', () => {
        const engine = setup('normal');
        engine.tick(SPAWN_NORMAL_MS);
        const note = engine.notes()[0];
        const outcome = engine.submit(answerOf(note.problem));
        const bonus = Math.round(TIMING_BONUS_POINTS * note.progress);
        expect(outcome).toMatchObject({ kind: 'hit', points: BASE_POINTS + bonus });
        expect(engine.getStats()).toMatchObject({ correct: 1, combo: 1 });
    });

    it('raises the points with the combo', () => {
        const engine = setup('off');
        const first = engine.submit(answerOf(engine.notes()[0].problem));
        const second = engine.submit(answerOf(engine.notes()[0].problem));
        expect(first).toMatchObject({ points: BASE_POINTS });
        expect(second).toMatchObject({ points: Math.round(BASE_POINTS * 1.1) });
    });

    it('resets the combo on a wrong answer and keeps the score', () => {
        const engine = setup('off');
        engine.submit(answerOf(engine.notes()[0].problem));
        const score = engine.getStats().score;
        expect(engine.submit('abc')).toEqual({ kind: 'wrong' });
        expect(engine.getStats()).toMatchObject({ combo: 0, wrong: 1, score, maxCombo: 1 });
    });

    it('ignores an empty answer', () => {
        const engine = setup('off');
        expect(engine.submit('  ')).toEqual({ kind: 'empty' });
        expect(engine.getStats().wrong).toBe(0);
    });

    it('misses a note that reaches the line and remembers its problem', () => {
        const engine = setup('normal');
        const problem = engine.notes()[0].problem;
        engine.tick(TRAVEL_NORMAL_MS);
        expect(engine.getStats().missed).toBe(1);
        expect(engine.mistakes()).toContain(problem);
    });

    it('lets nothing fall without time pressure', () => {
        const engine = setup('off');
        engine.tick(TRAVEL_NORMAL_MS * 10);
        expect(engine.getStats().missed).toBe(0);
        expect(engine.notes()).toHaveLength(1);
    });

    it('skips the nearest note', () => {
        const engine = setup('off');
        const note = engine.notes()[0];
        expect(engine.skip()).toBe(note);
        expect(engine.getStats().missed).toBe(1);
        expect(engine.notes()[0]).not.toBe(note);
    });

    it('is done after every note was answered or missed', () => {
        const engine = setup('off', 3);
        while (!engine.isDone()) engine.submit(answerOf(engine.notes()[0].problem));
        expect(engine.getStats()).toMatchObject({ correct: 3, total: 3 });
        expect(engine.notes()).toHaveLength(0);
    });

    it('finishes a timed round by itself', () => {
        const engine = setup('relaxed', 3);
        for (let i = 0; i < 100 && !engine.isDone(); i++) engine.tick(1000);
        expect(engine.isDone()).toBe(true);
        expect(engine.getStats().missed).toBe(3);
    });

    it('gives the same problems for the same seed', () => {
        const first = setup('off');
        const second = setup('off');
        expect(first.notes()[0].problem).toEqual(second.notes()[0].problem);
    });
});
