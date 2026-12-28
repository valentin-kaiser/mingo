import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createDefaultSettings, normalizeSettings } from '../../core/settings';
import { enumerateExercises } from '../../problems/exercise';
import { BingoHost, checkDeal } from './host';
import type { CardMessage, HostMessage, StateMessage, VerdictMessage } from './protocol';

const SEED = 7;
const PLAYER = 'p1';
const OTHER = 'p2';

interface Sent {
    to: string | null;
    message: HostMessage;
}

function setup(gridSize: 3 | 4 | 5 = 3) {
    const sent: Sent[] = [];
    const host = new BingoHost({
        settings: createDefaultSettings(),
        rng: createRng(SEED),
        gridSize,
        send: (to, message) => sent.push({ to, message }),
    });
    const last = <T extends HostMessage>(type: T['type'], to: string | null): T => {
        const found = [...sent].reverse().find((entry) => entry.to === to && entry.message.type === type);
        if (!found) throw new Error(`no ${type} message for ${to}`);
        return found.message as T;
    };
    return { host, sent, last };
}

// cellsFor returns the card cells of a player.
function cardOf(env: ReturnType<typeof setup>, playerId: string): number[] {
    return env.last<CardMessage>('card', playerId).cells;
}

// answerOf finds the answer of the call with the given number by replaying the deck.
function calledAnswerCells(env: ReturnType<typeof setup>, playerId: string, answers: Set<number>): number[] {
    return cardOf(env, playerId).flatMap((value, cell) => (answers.has(value) ? [cell] : []));
}

describe('BingoHost', () => {
    it('deals a card and the state on hello', () => {
        const env = setup();
        env.host.hello(PLAYER);
        expect(cardOf(env, PLAYER)).toHaveLength(9);
        expect(new Set(cardOf(env, PLAYER)).size).toBe(9);
        expect(env.last<StateMessage>('state', PLAYER)).toMatchObject({ phase: 'lobby', gridSize: 3, called: [] });
    });

    it('gives a returning player the same card', () => {
        const env = setup();
        env.host.hello(PLAYER);
        const first = cardOf(env, PLAYER);
        env.host.hello(PLAYER);
        expect(cardOf(env, PLAYER)).toEqual(first);
    });

    it('deals different cards to different players', () => {
        const env = setup(5);
        env.host.hello(PLAYER);
        env.host.hello(OTHER);
        expect(cardOf(env, PLAYER)).not.toEqual(cardOf(env, OTHER));
    });

    it('changes the card size in the lobby and redeals', () => {
        const env = setup(3);
        env.host.hello(PLAYER);
        expect(env.host.setGridSize(4)).toEqual({ ok: true });
        expect(cardOf(env, PLAYER)).toHaveLength(16);
        expect(env.host.getGridSize()).toBe(4);
    });

    it('keeps the card size once the round runs', () => {
        const env = setup(3);
        env.host.start();
        env.host.setGridSize(5);
        expect(env.host.getGridSize()).toBe(3);
    });

    it('refuses a card size the settings cannot fill', () => {
        const settings = normalizeSettings({ ...createDefaultSettings(), operations: ['+'], maxRange: 3 });
        const check = checkDeal(settings, 5, createRng(SEED));
        expect(check.ok).toBe(false);
        if (!check.ok) expect(check.needed).toBe(25);
    });

    it('calls nothing before the round starts', () => {
        const env = setup();
        expect(env.host.draw()).toBeNull();
    });

    it('calls numbered exercises without their answers', () => {
        const env = setup();
        env.host.start();
        const first = env.host.draw();
        const second = env.host.draw();
        expect(first?.number).toBe(1);
        expect(second?.number).toBe(2);
        const state = env.last<StateMessage>('state', null);
        expect(state.called).toHaveLength(2);
        expect(JSON.stringify(state)).not.toContain('answer');
    });

    it('counts down the remaining exercises', () => {
        const env = setup();
        env.host.start();
        const before = env.last<StateMessage>('state', null).remaining;
        env.host.draw();
        expect(env.last<StateMessage>('state', null).remaining).toBe(before - 1);
    });

    it('accepts a full line of called cells', () => {
        const env = setup();
        env.host.hello(PLAYER);
        env.host.start();
        const answers = new Set<number>();
        // Draw until the first row of the card is covered by called answers.
        const row = cardOf(env, PLAYER).slice(0, 3);
        const answerOfCall = new Map<string, number>();
        for (const exerciseAnswer of exercisesAnswers()) answerOfCall.set(exerciseAnswer.expression, exerciseAnswer.answer);
        for (let i = 0; i < 500 && !row.every((value) => answers.has(value)); i++) {
            const call = env.host.draw();
            if (!call) break;
            answers.add(answerOfCall.get(call.expression) ?? -1);
        }
        const marks = calledAnswerCells(env, PLAYER, answers);

        expect(env.host.claim(PLAYER, marks)).toBe('ok');
        expect(env.last<VerdictMessage>('verdict', PLAYER).result).toBe('ok');
        expect(env.host.getPhase()).toBe('ended');
        expect(env.host.getWinnerId()).toBe(PLAYER);
        expect(env.last<StateMessage>('state', null)).toMatchObject({ phase: 'ended', winnerId: PLAYER });
    });

    it('tells which marked cells were not called', () => {
        const env = setup();
        env.host.hello(PLAYER);
        env.host.start();
        env.host.draw();
        const verdict = env.host.claim(PLAYER, [0, 1, 2]);
        expect(verdict).toBe('not-called');
        expect(env.last<VerdictMessage>('verdict', PLAYER).wrong.length).toBeGreaterThan(0);
        expect(env.host.getPhase()).toBe('running');
    });

    it('refuses a claim without a full line', () => {
        const env = setup();
        env.host.hello(PLAYER);
        env.host.start();
        expect(env.host.claim(PLAYER, [])).toBe('no-line');
        expect(env.host.getPhase()).toBe('running');
    });

    it('ignores cells outside the card', () => {
        const env = setup();
        env.host.hello(PLAYER);
        env.host.start();
        expect(env.host.claim(PLAYER, [99])).toBe('no-line');
    });

    it('refuses claims outside a running round and from unknown players', () => {
        const env = setup();
        env.host.hello(PLAYER);
        expect(env.host.claim(PLAYER, [0, 1, 2])).toBe('not-running');
        env.host.start();
        expect(env.host.claim('stranger', [0, 1, 2])).toBe('not-running');
    });

    it('starts a new round in the lobby with fresh cards', () => {
        const env = setup();
        env.host.hello(PLAYER);
        const before = cardOf(env, PLAYER);
        env.host.start();
        env.host.draw();
        env.host.newRound();
        expect(env.host.getPhase()).toBe('lobby');
        expect(env.host.getCalled()).toEqual([]);
        expect(env.host.getWinnerId()).toBe('');
        expect(cardOf(env, PLAYER)).not.toEqual(before);
    });

    it('forgets a player that left', () => {
        const env = setup();
        env.host.hello(PLAYER);
        env.host.removePlayer(PLAYER);
        env.host.start();
        expect(env.host.claim(PLAYER, [0, 1, 2])).toBe('not-running');
    });

    it('stops drawing when the deck is empty', () => {
        const env = setup();
        env.host.start();
        let calls = 0;
        while (env.host.draw()) calls++;
        expect(calls).toBeGreaterThan(0);
        expect(env.last<StateMessage>('state', null).remaining).toBe(0);
    });
});

// exercisesAnswers lists every exercise the default settings allow, so a test can
// look up the answer of a call by its text.
function exercisesAnswers() {
    return enumerateExercises(createDefaultSettings());
}
