import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createProblemSource } from '../../problems/source';
import {
    BASE_TRAVEL_SECONDS,
    FIRST_SPAWN_GAP_MS,
    FIRST_WAVE_ENEMIES,
    KILL_POINTS,
    SOLVE_REWARD,
    START_COINS,
    STREAK_STEP,
    TowerHost,
    WAVE_PAUSE_MS,
    type TowerSetup,
} from './host';
import { PADS, pointAt, distance } from './map';
import type { ResultMessage, StateMessage, TaskMessage, TowerHostMessage } from './protocol';
import { enemyHp, towerSpecs, waveEnemies } from './specs';

const SEED = 5;
const STEP_MS = 100;
const MS_PER_SECOND = 1000;
const SELECTION = [{ skill: 'add-20', level: 1 as const }];
const SETUP: TowerSetup = { selection: SELECTION, waves: 2, baseHp: 3, pace: 1 };
const PLAYER = 'a';
const ARROW_COST = towerSpecs.arrow.cost;
// A pad close to the first corner of the road, so towers there see the enemies early.
const NEAR_PAD = PADS.findIndex((pad) => distance(pad, pointAt(0.1)) < towerSpecs.arrow.range);
const FAR_PAD = PADS.findIndex((pad) => distance(pad, pointAt(0.1)) > towerSpecs.cannon.range + 10);

function setup(withPlayer = true) {
    const sent: { to: string | null; message: TowerHostMessage }[] = [];
    const host = new TowerHost({ send: (to, message) => sent.push({ to, message }), rng: createRng(SEED) });
    if (withPlayer) host.join(PLAYER);
    // The same seed gives the same tasks, so the tests know the right answers.
    const oracle = createProblemSource(SELECTION, createRng(SEED));
    const last = <T extends TowerHostMessage>(type: T['type']): T => {
        const found = [...sent].reverse().find((entry) => entry.message.type === type);
        if (!found) throw new Error(`no ${type} sent`);
        return found.message as T;
    };
    const state = (): StateMessage => last<StateMessage>('tower-state');
    const lastResult = (): ResultMessage => last<ResultMessage>('tower-result');
    const lastTask = (): TaskMessage => last<TaskMessage>('tower-task');
    const solve = (): void => {
        const problem = oracle.next();
        if (problem.answer.kind !== 'number') throw new Error('expected a number');
        host.answer(PLAYER, String(problem.answer.value));
    };
    const miss = (): void => {
        oracle.next();
        host.answer(PLAYER, 'not a number');
    };
    const run = (ms: number): void => {
        for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) host.tick(STEP_MS);
    };
    return { host, state, lastResult, lastTask, solve, miss, run, oracle };
}

describe('map', () => {
    it('has pads next to the road and at least one that sees an early enemy', () => {
        expect(NEAR_PAD).toBeGreaterThanOrEqual(0);
        expect(FAR_PAD).toBeGreaterThanOrEqual(0);
        expect(pointAt(0)).toEqual({ x: 0, y: 12 });
        expect(pointAt(1)).toEqual({ x: 88, y: 48 });
    });
});

describe('waveEnemies', () => {
    it('starts with grunts, mixes in faster and tougher kinds and ends with a boss', () => {
        expect(new Set(waveEnemies(1, 3, 4))).toEqual(new Set(['grunt']));
        expect(waveEnemies(2, 3, 6)).toContain('runner');
        expect(waveEnemies(3, 3, 8)).toContain('brute');
        expect(waveEnemies(3, 3, 8).at(-1)).toBe('boss');
        expect(waveEnemies(2, 3, 6)).not.toContain('boss');
    });

    it('gives later waves more health', () => {
        expect(enemyHp('grunt', 5)).toBeGreaterThan(enemyHp('grunt', 1));
        expect(enemyHp('boss', 1)).toBeGreaterThan(enemyHp('brute', 1));
    });
});

describe('TowerHost tasks', () => {
    it('starts with coins and a task without its answer', () => {
        const env = setup();
        env.host.start(SETUP);
        expect(env.state().coins).toBe(START_COINS);
        expect(env.lastTask().prompt).not.toBeNull();
        expect(JSON.stringify(env.lastTask())).not.toContain('"answer"');
        env.oracle.next();
    });

    it('pays coins for a solved task and issues the next one', () => {
        const env = setup();
        env.host.start(SETUP);
        env.solve();
        expect(env.lastResult()).toMatchObject({ correct: true, gained: SOLVE_REWARD, reveal: null });
        expect(env.state().coins).toBe(START_COINS + SOLVE_REWARD);
        expect(env.state().solved).toEqual([{ id: PLAYER, solved: 1 }]);
    });

    it('adds a bonus for a streak and loses it on a miss', () => {
        const env = setup();
        env.host.start(SETUP);
        for (let i = 0; i < STREAK_STEP; i++) env.solve();
        expect(env.lastResult().gained).toBeGreaterThan(SOLVE_REWARD);
        env.miss();
        env.solve();
        expect(env.lastResult().gained).toBe(SOLVE_REWARD);
    });

    it('shows the solution of a missed task and pays nothing', () => {
        const env = setup();
        env.host.start(SETUP);
        env.miss();
        expect(env.lastResult()).toMatchObject({ correct: false, gained: 0 });
        expect(env.lastResult().reveal).not.toBeNull();
        expect(env.state().coins).toBe(START_COINS);
    });

    it('sends the task to a late participant', () => {
        const env = setup(false);
        env.host.start(SETUP);
        env.host.hello('late');
        expect(env.lastTask().prompt).not.toBeNull();
    });

    it('ignores answers when no round runs', () => {
        const env = setup();
        env.host.answer(PLAYER, '1');
        expect(() => env.lastResult()).toThrow();
    });
});

describe('TowerHost towers', () => {
    it('builds a tower for coins and refuses without them', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(NEAR_PAD, 'arrow');
        expect(env.state().towers).toEqual([{ pad: NEAR_PAD, kind: 'arrow', level: 1 }]);
        expect(env.state().coins).toBe(START_COINS - ARROW_COST);
        env.host.build(FAR_PAD, 'cannon');
        expect(env.state().towers).toHaveLength(1);
    });

    it('charges the price of the kind', () => {
        const env = setup();
        env.host.start(SETUP);
        while (env.state().coins < towerSpecs.cannon.cost) env.solve();
        const before = env.state().coins;
        env.host.build(NEAR_PAD, 'cannon');
        expect(env.state().coins).toBe(before - towerSpecs.cannon.cost);
    });

    it('upgrades a tower once and keeps its kind', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(NEAR_PAD, 'arrow');
        env.host.build(NEAR_PAD, 'arrow');
        expect(env.state().towers[0].level).toBe(1);
        while (env.state().coins < towerSpecs.arrow.upgradeCost) env.solve();
        env.host.build(NEAR_PAD, 'cannon');
        expect(env.state().towers[0]).toEqual({ pad: NEAR_PAD, kind: 'arrow', level: 2 });
        env.host.build(NEAR_PAD, 'arrow');
        expect(env.state().towers[0].level).toBe(2);
    });

    it('ignores pads that do not exist', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(PADS.length, 'arrow');
        expect(env.state().towers).toHaveLength(0);
    });

    it('shoots an enemy in range and scores the kill', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(NEAR_PAD, 'arrow');
        let shots = 0;
        for (let i = 0; i < (BASE_TRAVEL_SECONDS * MS_PER_SECOND) / STEP_MS && env.state().score === 0; i++) {
            env.host.tick(STEP_MS);
            shots += env.state().shots.length;
        }
        expect(shots).toBeGreaterThan(0);
        expect(env.state().score).toBe(KILL_POINTS);
    });

    it('does not shoot enemies out of range', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(FAR_PAD, 'arrow');
        env.run(FIRST_SPAWN_GAP_MS + MS_PER_SECOND);
        expect(env.state().shots).toHaveLength(0);
        expect(env.state().enemies.every((enemy) => enemy.hp === enemy.maxHp)).toBe(true);
    });

    it('slows enemies that a frost tower hits', () => {
        const env = setup();
        env.host.start(SETUP);
        while (env.state().coins < towerSpecs.frost.cost) env.solve();
        env.host.build(NEAR_PAD, 'frost');
        let slowed = false;
        for (let i = 0; i < (BASE_TRAVEL_SECONDS * MS_PER_SECOND) / STEP_MS && !slowed; i++) {
            env.host.tick(STEP_MS);
            slowed = env.state().enemies.some((enemy) => enemy.slowed);
        }
        expect(slowed).toBe(true);
    });
});

describe('TowerHost waves', () => {
    it('spawns enemies that walk along the road', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        const before = env.state().enemies[0].progress;
        env.run(MS_PER_SECOND);
        expect(env.state().enemies[0].progress).toBeGreaterThan(before);
        env.run(FIRST_SPAWN_GAP_MS * 2);
        expect(env.state().enemies.length).toBeGreaterThanOrEqual(2);
    });

    it('walks slower at a calmer pace', () => {
        const normal = setup();
        const calm = setup();
        normal.host.start(SETUP);
        calm.host.start({ ...SETUP, pace: 0.5 });
        normal.run(MS_PER_SECOND);
        calm.run(MS_PER_SECOND);
        expect(calm.state().enemies[0].progress).toBeLessThan(normal.state().enemies[0].progress);
    });

    it('costs fortress health when enemies arrive and is lost at zero', () => {
        const env = setup();
        env.host.start({ ...SETUP, baseHp: 1 });
        env.run(BASE_TRAVEL_SECONDS * MS_PER_SECOND + FIRST_SPAWN_GAP_MS);
        expect(env.state().phase).toBe('lost');
    });

    it('is won after the last wave, with a pause between waves', () => {
        const env = setup();
        env.host.start({ ...SETUP, waves: 2, baseHp: 1000 });
        const perWave = (FIRST_WAVE_ENEMIES + 3) * FIRST_SPAWN_GAP_MS + BASE_TRAVEL_SECONDS * 2 * MS_PER_SECOND;
        env.run(perWave);
        expect(env.state().wave).toBe(2);
        env.run(WAVE_PAUSE_MS + perWave);
        expect(env.state().phase).toBe('won');
    });

    it('stands still while paused', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        env.host.pause();
        const before = env.state().enemies[0].progress;
        env.run(MS_PER_SECOND);
        expect(env.state().enemies[0].progress).toBe(before);
        env.host.resume();
        expect(env.state().phase).toBe('playing');
    });
});
