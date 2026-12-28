import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { BASE_POINTS, MAX_STREAK_STEPS, QuizHost, STREAK_POINTS, type QuizSetup } from './host';
import type { QuizHostMessage, ResultMessage, StateMessage } from './protocol';

const SEED = 11;
const COUNT = 6;
const SELECTION = [{ skill: 'add-20', level: 1 as const }];
const ARENA: QuizSetup = { mode: 'arena', selection: SELECTION, count: COUNT, seconds: 20, turns: false, bossHp: 0, bossShield: 0 };
const BOSS: QuizSetup = { mode: 'boss', selection: SELECTION, count: COUNT, seconds: 0, turns: false, bossHp: 3, bossShield: 2 };

interface Sent {
    to: string | null;
    message: QuizHostMessage;
}

function setup(players: string[]) {
    const sent: Sent[] = [];
    const host = new QuizHost({ send: (to, message) => sent.push({ to, message }), rng: createRng(SEED) });
    players.forEach((id) => host.join(id));
    const state = (): StateMessage => {
        const found = [...sent].reverse().find((entry) => entry.to === null && entry.message.type === 'quiz-state');
        if (!found) throw new Error('no state sent');
        return found.message as StateMessage;
    };
    const result = (to: string): ResultMessage => {
        const found = [...sent].reverse().find((entry) => entry.to === to && entry.message.type === 'quiz-result');
        if (!found) throw new Error(`no result for ${to}`);
        return found.message as ResultMessage;
    };
    return { host, sent, state, result };
}

// answerText reads the correct number out of a state that was revealed.
function answerText(state: StateMessage): string {
    if (state.reveal?.answer.kind !== 'number') throw new Error('expected a number');
    return String(state.reveal.answer.value);
}

describe('QuizHost', () => {
    it('opens the first question without its answer', () => {
        const env = setup(['a']);
        env.host.start(ARENA);
        expect(env.state()).toMatchObject({ phase: 'asking', index: 0, total: COUNT, reveal: null, seconds: 20 });
        expect(env.state().prompt).not.toBeNull();
        expect(JSON.stringify(env.state())).not.toContain('"answer"');
    });

    it('answers each question once per player', () => {
        const env = setup(['a', 'b']);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 0, true);
        env.host.recordAnswer('a', 0, false);
        expect(env.result('a').correct).toBe(true);
        expect(env.state().phase).toBe('asking');
    });

    it('reveals when everybody has answered and scores the right ones', () => {
        const env = setup(['a', 'b']);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 0, true);
        env.host.recordAnswer('b', 0, false);
        const state = env.state();
        expect(state.phase).toBe('revealed');
        expect(state.reveal?.correctIds).toEqual(['a']);
        expect(state.scores).toEqual([
            { id: 'a', score: BASE_POINTS, correct: 1 },
            { id: 'b', score: 0, correct: 0 },
        ]);
    });

    it('rewards a streak up to a limit and resets it on a miss', () => {
        const env = setup(['a']);
        env.host.start({ ...ARENA, count: 10 });
        const rounds = MAX_STREAK_STEPS + 2;
        let expected = 0;
        for (let i = 0; i < rounds; i++) {
            env.host.recordAnswer('a', i, true);
            env.host.next();
            expected += BASE_POINTS + Math.min(i, MAX_STREAK_STEPS) * STREAK_POINTS;
        }
        expect(env.state().scores[0].score).toBe(expected);
        env.host.recordAnswer('a', rounds, false);
        env.host.next();
        env.host.recordAnswer('a', rounds + 1, true);
        expect(env.state().scores[0].score).toBe(expected + BASE_POINTS);
    });

    it('refuses answers for another question or from strangers', () => {
        const env = setup(['a']);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 5, true);
        env.host.recordAnswer('stranger', 0, true);
        expect(env.state().phase).toBe('asking');
    });

    it('reveals after the time is up', () => {
        const env = setup(['a', 'b']);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 0, true);
        env.host.timeUp();
        expect(env.state().phase).toBe('revealed');
    });

    it('keeps the question open for a player without time pressure', () => {
        const env = setup(['a', 'b']);
        env.host.profile('b', true);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 0, true);
        env.host.timeUp();
        expect(env.state().phase).toBe('asking');
        env.host.recordAnswer('b', 0, true);
        expect(env.state().phase).toBe('revealed');
    });

    it('does not wait for a player who left', () => {
        const env = setup(['a', 'b']);
        env.host.start(ARENA);
        env.host.recordAnswer('a', 0, true);
        env.host.leave('b');
        expect(env.state().phase).toBe('revealed');
    });

    it('gives the questions to one participant after the other', () => {
        const env = setup(['x', 'y']);
        env.host.start({ ...ARENA, turns: true });
        expect(env.state().turnId).toBe('x');
        env.host.recordAnswer('y', 0, true);
        expect(env.state().phase).toBe('asking');
        env.host.recordAnswer('x', 0, true);
        env.host.next();
        expect(env.state().turnId).toBe('y');
    });

    it('ends after the last question', () => {
        const env = setup(['a']);
        env.host.start({ ...ARENA, count: 2 });
        env.host.recordAnswer('a', 0, true);
        env.host.next();
        env.host.recordAnswer('a', 1, true);
        env.host.next();
        expect(env.state().phase).toBe('ended');
        expect(env.state().outcome).toBe('');
    });

    it('checks typed text against the answer', () => {
        const env = setup(['a', 'b']);
        env.host.start(ARENA);
        env.host.answer('a', 0, 'not a number');
        expect(env.result('a').correct).toBe(false);
        env.host.timeUp();
        const right = answerText(env.state());
        env.host.next();
        expect(right).toMatch(/^-?\d+$/);
        env.host.answer('b', 1, 'x');
        expect(env.result('b').correct).toBe(false);
    });

    it('hurts the boss with correct answers and the shield with missed questions', () => {
        const env = setup(['a', 'b']);
        env.host.start(BOSS);
        env.host.recordAnswer('a', 0, true);
        env.host.recordAnswer('b', 0, true);
        expect(env.state().boss).toMatchObject({ hp: 1, shield: 2 });
        env.host.next();
        env.host.recordAnswer('a', 1, false);
        env.host.recordAnswer('b', 1, false);
        expect(env.state().boss).toMatchObject({ hp: 1, shield: 1 });
    });

    it('wins when the boss is out of health', () => {
        const env = setup(['a']);
        env.host.start(BOSS);
        for (let i = 0; i < BOSS.bossHp; i++) {
            env.host.recordAnswer('a', i, true);
            env.host.next();
        }
        expect(env.state()).toMatchObject({ phase: 'ended', outcome: 'won' });
    });

    it('loses when the shield is gone', () => {
        const env = setup(['a']);
        env.host.start(BOSS);
        for (let i = 0; i < BOSS.bossShield; i++) {
            env.host.recordAnswer('a', i, false);
            env.host.next();
        }
        expect(env.state()).toMatchObject({ phase: 'ended', outcome: 'lost' });
    });

    it('loses when the questions run out before the boss falls', () => {
        const env = setup(['a']);
        env.host.start({ ...BOSS, count: 2, bossHp: 9, bossShield: 9 });
        env.host.recordAnswer('a', 0, true);
        env.host.next();
        env.host.recordAnswer('a', 1, true);
        env.host.next();
        expect(env.state()).toMatchObject({ phase: 'ended', outcome: 'lost' });
    });

    it('starts a new round with fresh scores', () => {
        const env = setup(['a']);
        env.host.start({ ...ARENA, count: 1 });
        env.host.recordAnswer('a', 0, true);
        env.host.next();
        env.host.start(ARENA);
        expect(env.state()).toMatchObject({ phase: 'asking', index: 0 });
        expect(env.state().scores[0].score).toBe(0);
    });
});
