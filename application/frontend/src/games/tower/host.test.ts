import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import {
    BASE_TRAVEL_SECONDS,
    ENEMIES_PER_WAVE_STEP,
    FIRST_SPAWN_GAP_MS,
    FIRST_WAVE_ENEMIES,
    KILL_POINTS,
    TowerHost,
    WAVE_PAUSE_MS,
    type TowerSetup,
} from './host';
import type { ResultMessage, StateMessage, TowerHostMessage } from './protocol';

const SEED = 5;
const STEP_MS = 100;
const MS_PER_SECOND = 1000;
const MAX_GUESS = 100;
const SETUP: TowerSetup = { selection: [{ skill: 'add-20', level: 1 }], waves: 2, lanes: 3, baseHp: 3, pace: 1 };

function setup() {
    const sent: { to: string | null; message: TowerHostMessage }[] = [];
    const host = new TowerHost({ send: (to, message) => sent.push({ to, message }), rng: createRng(SEED) });
    const state = (): StateMessage => {
        const found = [...sent].reverse().find((entry) => entry.message.type === 'tower-state');
        if (!found) throw new Error('no state sent');
        return found.message as StateMessage;
    };
    const lastResult = (to: string): ResultMessage | undefined =>
        [...sent].reverse().find((entry) => entry.to === to && entry.message.type === 'tower-result')?.message as ResultMessage | undefined;
    // kill answers every possible number; the answers are never part of the state.
    const kill = (id: string): boolean => {
        for (let guess = 0; guess <= MAX_GUESS; guess++) {
            host.answer(id, String(guess));
            if (lastResult(id)?.hit) return true;
        }
        return false;
    };
    const run = (ms: number): void => {
        for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) host.tick(STEP_MS);
    };
    return { host, sent, state, lastResult, kill, run };
}

describe('TowerHost', () => {
    it('spawns the first enemy at once without leaking answers', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        expect(env.state().enemies).toHaveLength(1);
        expect(JSON.stringify(env.state())).not.toContain('"answer"');
    });

    it('spawns the rest of the wave with a gap', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(FIRST_SPAWN_GAP_MS * 2);
        expect(env.state().enemies.length).toBeGreaterThanOrEqual(2);
    });

    it('lets enemies walk towards the base', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        const before = env.state().enemies[0].progress;
        env.run(MS_PER_SECOND);
        expect(env.state().enemies[0].progress).toBeGreaterThan(before);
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

    it('removes an enemy for a correct answer and scores it', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        expect(env.kill('a')).toBe(true);
        expect(env.state().enemies).toHaveLength(0);
        expect(env.state().score).toBe(KILL_POINTS);
        expect(env.state().kills).toEqual([{ id: 'a', kills: 1 }]);
    });

    it('reports a wrong answer without changing the field', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(STEP_MS);
        env.host.answer('a', 'not a number');
        expect(env.lastResult('a')).toEqual({ type: 'tower-result', hit: false });
        expect(env.state().enemies).toHaveLength(1);
    });

    it('costs base health and explains the enemy that arrived', () => {
        const env = setup();
        env.host.start(SETUP);
        env.run(BASE_TRAVEL_SECONDS * MS_PER_SECOND + FIRST_SPAWN_GAP_MS);
        expect(env.state().baseHp).toBeLessThan(SETUP.baseHp);
        expect(env.state().lastMiss).not.toBeNull();
    });

    it('is lost when the base is gone', () => {
        const env = setup();
        env.host.start({ ...SETUP, baseHp: 1 });
        env.run(BASE_TRAVEL_SECONDS * MS_PER_SECOND + FIRST_SPAWN_GAP_MS);
        expect(env.state().phase).toBe('lost');
    });

    it('starts the next wave after a pause and wins after the last', () => {
        const env = setup();
        env.host.start({ ...SETUP, waves: 2 });
        for (let wave = 1; wave <= 2; wave++) {
            const size = FIRST_WAVE_ENEMIES + (wave - 1) * ENEMIES_PER_WAVE_STEP;
            for (let enemy = 0; enemy < size; enemy++) {
                env.run(STEP_MS);
                while (env.state().enemies.length === 0) env.run(STEP_MS);
                expect(env.kill('a')).toBe(true);
            }
            if (wave === 1) {
                expect(env.state().phase).toBe('playing');
                env.run(WAVE_PAUSE_MS + STEP_MS);
                expect(env.state().wave).toBe(2);
            }
        }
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
        expect(env.state().phase).toBe('paused');
        env.host.resume();
        expect(env.state().phase).toBe('playing');
    });

    it('ignores answers when no round runs', () => {
        const env = setup();
        env.host.answer('a', '1');
        expect(env.lastResult('a')).toBeUndefined();
    });

    it('sends the current state to a late participant', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.hello('late');
        expect(env.sent.at(-1)?.to).toBe('late');
    });
});
