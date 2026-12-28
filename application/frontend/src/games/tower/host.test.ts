import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createProblemSource } from '../../problems/source';
import {
    BASE_TRAVEL_SECONDS,
    FIRE_INTERVAL_MS,
    FIRST_SPAWN_GAP_MS,
    FIRST_WAVE_ENEMIES,
    KILL_POINTS,
    SOLVE_REWARD,
    START_COINS,
    STREAK_STEP,
    TOWER_COST,
    TowerHost,
    UPGRADE_COST,
    WAVE_PAUSE_MS,
    type TowerSetup,
} from './host';
import type { ResultMessage, StateMessage, TaskMessage, TowerHostMessage } from './protocol';

const SEED = 5;
const STEP_MS = 100;
const MS_PER_SECOND = 1000;
const SELECTION = [{ skill: 'add-20', level: 1 as const }];
const SETUP: TowerSetup = { selection: SELECTION, waves: 2, lanes: 3, baseHp: 3, pace: 1 };
const PLAYER = 'a';

function setup(withPlayer = true) {
    const sent: { to: string | null; message: TowerHostMessage }[] = [];
    const host = new TowerHost({ send: (to, message) => sent.push({ to, message }), rng: createRng(SEED) });
    if (withPlayer) host.join(PLAYER);
    // The same seed gives the same tasks, so the tests know the right answers.
    const oracle = createProblemSource(SELECTION, createRng(SEED));
    const state = (): StateMessage => {
        const found = [...sent].reverse().find((entry) => entry.message.type === 'tower-state');
        if (!found) throw new Error('no state sent');
        return found.message as StateMessage;
    };
    const lastResult = (): ResultMessage => {
        const found = [...sent].reverse().find((entry) => entry.message.type === 'tower-result');
        if (!found) throw new Error('no result sent');
        return found.message as ResultMessage;
    };
    const lastTask = (): TaskMessage => {
        const found = [...sent].reverse().find((entry) => entry.message.type === 'tower-task');
        if (!found) throw new Error('no task sent');
        return found.message as TaskMessage;
    };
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
        const result = env.lastResult();
        expect(result).toMatchObject({ correct: false, gained: 0 });
        expect(result.reveal).not.toBeNull();
        expect(env.state().coins).toBe(START_COINS);
    });

    it('sends the task and state to a late participant', () => {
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
        env.host.build(0, 0);
        expect(env.state().towers).toEqual([{ lane: 0, slot: 0, level: 1 }]);
        expect(env.state().coins).toBe(START_COINS - TOWER_COST);
        env.host.build(1, 0);
        expect(env.state().towers).toHaveLength(1);
    });

    it('upgrades a tower once it has the coins', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(0, 0);
        env.host.build(0, 0);
        expect(env.state().towers[0].level).toBe(1);
        while (env.state().coins < UPGRADE_COST) env.solve();
        const before = env.state().coins;
        env.host.build(0, 0);
        expect(env.state().towers[0].level).toBe(2);
        expect(env.state().coins).toBe(before - UPGRADE_COST);
        env.host.build(0, 0);
        expect(env.state().towers[0].level).toBe(2);
    });

    it('ignores slots that do not exist', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(9, 0);
        env.host.build(0, 9);
        expect(env.state().towers).toHaveLength(0);
    });

    it('shoots an enemy in its lane and scores the kill', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(0, 0);
        let shots = 0;
        for (let i = 0; i < (BASE_TRAVEL_SECONDS * MS_PER_SECOND) / STEP_MS && env.state().score === 0; i++) {
            env.host.tick(STEP_MS);
            shots += env.state().shots.length;
        }
        expect(shots).toBeGreaterThan(0);
        expect(env.state().score).toBe(KILL_POINTS);
        expect(FIRE_INTERVAL_MS).toBeGreaterThan(0);
    });

    it('does not shoot enemies in other lanes', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.build(2, 0);
        env.run(FIRST_SPAWN_GAP_MS + MS_PER_SECOND);
        expect(env.state().enemies.every((enemy) => enemy.lane !== 2)).toBe(true);
        expect(env.state().enemies.every((enemy) => enemy.hp === enemy.maxHp)).toBe(true);
        expect(env.state().score).toBe(0);
    });
});

describe('TowerHost waves', () => {
    it('spawns enemies that walk towards the fortress', () => {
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
        env.host.start({ ...SETUP, waves: 2, baseHp: 100 });
        const perWave = (FIRST_WAVE_ENEMIES + 2) * FIRST_SPAWN_GAP_MS + BASE_TRAVEL_SECONDS * MS_PER_SECOND;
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
