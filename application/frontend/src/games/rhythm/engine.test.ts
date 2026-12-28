import { describe, expect, it } from 'vitest';
import type { TimePressure } from '../../a11y/effects';
import { createRng } from '../../core/rng';
import { createProblemSource } from '../../problems/source';
import { BASE_POINTS, HIT_FROM, LANES, MISS_AT, RhythmEngine, TIMING_BONUS_POINTS, distractors } from './engine';

const SEED = 3;
const NOTE_COUNT = 5;
const SPAWN_NORMAL_MS = 3800;
const TRAVEL_NORMAL_MS = 8000;
const SKILL = { skill: 'add-20', level: 1 } as const;

function setup(pace: TimePressure, noteCount = NOTE_COUNT) {
    return new RhythmEngine({
        source: createProblemSource([SKILL], createRng(SEED)),
        laneRng: createRng(SEED),
        noteCount,
        pace,
    });
}

function rightLane(engine: RhythmEngine): number {
    const choice = engine.waves()[0].choices.find((candidate) => candidate.correct);
    if (!choice) throw new Error('no right choice');
    return choice.lane;
}

function wrongLane(engine: RhythmEngine): number {
    const choice = engine.waves()[0].choices.find((candidate) => !candidate.correct);
    if (!choice) throw new Error('no wrong choice');
    return choice.lane;
}

describe('distractors', () => {
    it('invents different numbers close to the answer', () => {
        const wrong = distractors({ kind: 'number', value: 12 }, createRng(SEED), 3);
        expect(wrong).toHaveLength(3);
        expect(new Set(wrong.map((answer) => JSON.stringify(answer))).size).toBe(3);
        expect(wrong).not.toContainEqual({ kind: 'number', value: 12 });
    });

    it('changes fractions in the numerator or denominator', () => {
        const wrong = distractors({ kind: 'fraction', numerator: 1, denominator: 2, mustBeReduced: true }, createRng(SEED), 3);
        expect(wrong).toHaveLength(3);
        wrong.forEach((answer) => expect(answer.kind).toBe('fraction'));
    });
});

describe('RhythmEngine', () => {
    it('starts with a wave that has one number per lane and one right answer', () => {
        const engine = setup('normal');
        const wave = engine.waves()[0];
        expect(engine.waves()).toHaveLength(1);
        expect(wave.progress).toBe(0);
        expect(wave.choices.map((choice) => choice.lane)).toEqual(Array.from({ length: LANES }, (_, lane) => lane));
        expect(wave.choices.filter((choice) => choice.correct)).toHaveLength(1);
    });

    it('moves waves towards the line and adds the next one on the beat', () => {
        const engine = setup('normal');
        engine.tick(SPAWN_NORMAL_MS);
        expect(engine.waves()).toHaveLength(2);
        expect(engine.waves()[0].progress).toBeCloseTo(SPAWN_NORMAL_MS / TRAVEL_NORMAL_MS);
    });

    it('ignores a press while the wave is still far from the line', () => {
        const engine = setup('normal');
        expect(engine.hit(rightLane(engine))).toEqual({ kind: 'early' });
        expect(engine.getStats().correct).toBe(0);
    });

    it('scores the right lane and pays more for a hit on the line', () => {
        const onLine = setup('normal');
        onLine.tick(TRAVEL_NORMAL_MS);
        const lane = rightLane(onLine);
        const exact = onLine.hit(lane);
        expect(exact).toMatchObject({ kind: 'hit', accuracy: 'perfect', points: BASE_POINTS + TIMING_BONUS_POINTS });

        const early = setup('normal');
        early.tick(TRAVEL_NORMAL_MS * HIT_FROM);
        const soon = early.hit(rightLane(early));
        expect(soon.kind).toBe('hit');
        if (soon.kind === 'hit' && exact.kind === 'hit') expect(soon.points).toBeLessThan(exact.points);
    });

    it('builds a combo that raises the points', () => {
        const engine = setup('off');
        let last = 0;
        for (let i = 0; i < 3; i++) {
            const outcome = engine.hit(rightLane(engine));
            expect(outcome.kind).toBe('hit');
            if (outcome.kind === 'hit') {
                expect(outcome.points).toBeGreaterThan(last);
                last = outcome.points;
            }
        }
        expect(engine.getStats().combo).toBe(3);
    });

    it('counts a wrong lane as a miss, resets the combo and keeps the problem for review', () => {
        const engine = setup('normal');
        engine.tick(TRAVEL_NORMAL_MS);
        const outcome = engine.hit(wrongLane(engine));
        expect(outcome.kind).toBe('wrong');
        expect(engine.getStats()).toMatchObject({ wrong: 1, missed: 1, combo: 0 });
        expect(engine.mistakes()).toHaveLength(1);
    });

    it('misses a wave that passed the line', () => {
        const engine = setup('normal');
        engine.tick(TRAVEL_NORMAL_MS * MISS_AT + 1);
        expect(engine.getStats().missed).toBe(1);
        expect(engine.mistakes()).toHaveLength(1);
    });

    it('lets a stuck player skip the nearest wave', () => {
        const engine = setup('normal');
        expect(engine.skip()).not.toBeNull();
        expect(engine.getStats().missed).toBe(1);
    });

    it('waits for the player without time pressure', () => {
        const engine = setup('off');
        engine.tick(60000);
        expect(engine.waves()[0].progress).toBe(1);
        expect(engine.getStats().missed).toBe(0);
        const outcome = engine.hit(rightLane(engine));
        expect(outcome).toMatchObject({ kind: 'hit', points: BASE_POINTS });
    });

    it('is done when every wave was spawned and cleared', () => {
        const engine = setup('off', 2);
        expect(engine.isDone()).toBe(false);
        engine.hit(rightLane(engine));
        engine.hit(rightLane(engine));
        expect(engine.isDone()).toBe(true);
    });
});
