import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { formatAnswer } from '../../problems/problem';
import { createProblemSource } from '../../problems/source';
import { BASE_SPEED, BOOST_STEP, FINISH_SCORE, RacerEngine, STALL_MS, TRACK_LENGTH, UNTIMED_STEP } from './engine';

const SEED = 2;
const SECOND_MS = 1000;
const STEP_MS = 100;
const SKILL = { skill: 'add-20', level: 1 } as const;

function racer(timed: boolean): RacerEngine {
    return new RacerEngine(createProblemSource([SKILL], createRng(SEED)), timed);
}

function right(car: RacerEngine): string {
    return formatAnswer(car.getTask().answer, 'en');
}

function wrong(car: RacerEngine): string {
    return `${Number(right(car)) + 1}`;
}

describe('RacerEngine timed', () => {
    it('drives at the base speed without a boost', () => {
        const car = racer(true);
        car.tick(SECOND_MS);
        expect(car.getPosition()).toBeCloseTo(BASE_SPEED);
    });

    it('is faster after a right answer', () => {
        const slow = racer(true);
        const fast = racer(true);
        fast.answer(right(fast));
        expect(fast.getBoost()).toBe(BOOST_STEP);
        slow.tick(SECOND_MS);
        fast.tick(SECOND_MS);
        expect(fast.getPosition()).toBeGreaterThan(slow.getPosition());
    });

    it('stalls on a wrong answer and loses the boost', () => {
        const car = racer(true);
        car.answer(right(car));
        expect(car.answer(wrong(car))).toBe('wrong');
        expect(car.getBoost()).toBe(0);
        expect(car.isStalled()).toBe(true);
        car.tick(STALL_MS - STEP_MS);
        expect(car.getPosition()).toBe(0);
        car.tick(STEP_MS * 2);
        car.tick(SECOND_MS);
        expect(car.getPosition()).toBeGreaterThan(0);
    });

    it('scores the progress while racing and more after the finish', () => {
        const car = racer(true);
        car.tick(SECOND_MS);
        expect(car.score()).toBeLessThan(FINISH_SCORE);
        for (let i = 0; i < TRACK_LENGTH && !car.isDone(); i++) car.tick(SECOND_MS);
        expect(car.isDone()).toBe(true);
        expect(car.score()).toBeGreaterThanOrEqual(FINISH_SCORE);
    });
});

describe('RacerEngine untimed', () => {
    it('moves only when a task is solved', () => {
        const car = racer(false);
        car.tick(SECOND_MS);
        expect(car.getPosition()).toBe(0);
        car.answer(right(car));
        expect(car.getPosition()).toBe(UNTIMED_STEP);
        car.answer(wrong(car));
        expect(car.getPosition()).toBe(UNTIMED_STEP);
    });

    it('finishes after enough right answers', () => {
        const car = racer(false);
        for (let i = 0; i < TRACK_LENGTH / UNTIMED_STEP; i++) car.answer(right(car));
        expect(car.isDone()).toBe(true);
        expect(car.answer('1')).toBe('ignored');
    });
});
