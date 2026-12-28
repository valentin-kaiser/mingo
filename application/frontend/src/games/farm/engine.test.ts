import { describe, expect, it } from 'vitest';
import { BONUS_SECONDS, COST_GROWTH, FarmEngine, GOAL, MAX_STREAK_BONUS, SOLVE_REWARD, STREAK_STEP, serverSpecs } from './engine';

const SECOND_MS = 1000;

describe('FarmEngine', () => {
    it('pays for a solved task', () => {
        const farm = new FarmEngine();
        expect(farm.solve()).toBe(SOLVE_REWARD);
        expect(farm.getPower()).toBe(SOLVE_REWARD);
    });

    it('pays a bonus for a streak and loses it on a miss', () => {
        const farm = new FarmEngine();
        for (let i = 0; i < STREAK_STEP; i++) farm.solve();
        expect(farm.solve()).toBe(SOLVE_REWARD + 1);
        farm.miss();
        expect(farm.solve()).toBe(SOLVE_REWARD);
    });

    it('caps the streak bonus', () => {
        const farm = new FarmEngine();
        for (let i = 0; i < STREAK_STEP * (MAX_STREAK_BONUS + 5); i++) farm.solve();
        expect(farm.solve()).toBe(SOLVE_REWARD + MAX_STREAK_BONUS);
    });

    it('cannot buy without enough power', () => {
        const farm = new FarmEngine();
        expect(farm.buy('rack')).toBe(false);
        expect(farm.count('rack')).toBe(0);
    });

    it('buys a server that then makes power every second and gets dearer', () => {
        const farm = new FarmEngine();
        while (farm.getPower() < serverSpecs.rack.cost) farm.solve();
        expect(farm.buy('rack')).toBe(true);
        expect(farm.rate()).toBe(serverSpecs.rack.rate);
        const before = farm.getPower();
        farm.tick(SECOND_MS);
        expect(farm.getPower()).toBe(before + serverSpecs.rack.rate);
        expect(farm.cost('rack')).toBe(Math.ceil(serverSpecs.rack.cost * COST_GROWTH));
    });

    it('is done when the goal was produced, not when it is held', () => {
        const farm = new FarmEngine();
        while (farm.getPower() < serverSpecs.cluster.cost) farm.solve();
        farm.buy('cluster');
        expect(farm.isDone()).toBe(false);
        farm.tick((GOAL / serverSpecs.cluster.rate + 1) * SECOND_MS);
        expect(farm.isDone()).toBe(true);
    });

    it('scores the produced power and more for a fast finish', () => {
        const farm = new FarmEngine();
        farm.solve();
        expect(farm.score()).toBe(SOLVE_REWARD);
        while (farm.getPower() < serverSpecs.cluster.cost) farm.solve();
        farm.buy('cluster');
        farm.tick((GOAL / serverSpecs.cluster.rate + 1) * SECOND_MS);
        expect(farm.score()).toBeGreaterThan(GOAL);
        expect(farm.score()).toBeLessThanOrEqual(GOAL + BONUS_SECONDS);
    });
});
