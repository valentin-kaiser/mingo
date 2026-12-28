import { describe, expect, it } from 'vitest';
import { MAX_NOTE_POINTS } from './engine';
import { RhythmHost } from './host';
import type { BoardMessage, RhythmHostMessage, StartMessage } from './protocol';

const SEED = 99;
const NOTE_COUNT = 10;
const SETUP = { selection: [{ skill: 'add-20', level: 1 as const }], tempo: 'normal' as const, noteCount: NOTE_COUNT };

interface Sent {
    to: string | null;
    message: RhythmHostMessage;
}

function setup() {
    const sent: Sent[] = [];
    const host = new RhythmHost({ send: (to, message) => sent.push({ to, message }), newSeed: () => SEED });
    const last = <T extends RhythmHostMessage>(type: T['type'], to: string | null): T => {
        const found = [...sent].reverse().find((entry) => entry.to === to && entry.message.type === type);
        if (!found) throw new Error(`no ${type} message for ${to}`);
        return found.message as T;
    };
    return { host, sent, last };
}

describe('RhythmHost', () => {
    it('sends the setup with a shared seed to everybody', () => {
        const env = setup();
        env.host.start(SETUP);
        expect(env.last<StartMessage>('rhythm-start', null)).toMatchObject({ seed: SEED, noteCount: NOTE_COUNT, tempo: 'normal' });
        expect(env.host.getPhase()).toBe('running');
    });

    it('ranks the players by score', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.report('a', { type: 'rhythm-report', score: 200, correct: 2, done: false });
        env.host.report('b', { type: 'rhythm-report', score: 500, correct: 4, done: true });
        env.host.publish();
        const board = env.last<BoardMessage>('rhythm-board', null);
        expect(board.entries.map((entry) => entry.id)).toEqual(['b', 'a']);
    });

    it('never lowers a score and caps it at what the round allows', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.report('a', { type: 'rhythm-report', score: 400, correct: 3, done: false });
        env.host.report('a', { type: 'rhythm-report', score: 100, correct: 1, done: false });
        expect(env.host.board().entries[0]).toMatchObject({ score: 400, correct: 3 });
        env.host.report('a', { type: 'rhythm-report', score: 10_000_000, correct: 99, done: false });
        expect(env.host.board().entries[0]).toMatchObject({ score: NOTE_COUNT * MAX_NOTE_POINTS, correct: NOTE_COUNT });
    });

    it('keeps a finished player finished', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.report('a', { type: 'rhythm-report', score: 100, correct: 1, done: true });
        env.host.report('a', { type: 'rhythm-report', score: 100, correct: 1, done: false });
        expect(env.host.allDone()).toBe(true);
    });

    it('ignores reports outside a running round', () => {
        const env = setup();
        env.host.report('a', { type: 'rhythm-report', score: 100, correct: 1, done: true });
        expect(env.host.board().entries).toEqual([]);
    });

    it('ends the round and goes back to the lobby', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.end();
        expect(env.last<BoardMessage>('rhythm-board', null).phase).toBe('ended');
        env.host.newRound();
        expect(env.host.getPhase()).toBe('lobby');
        expect(env.host.board().entries).toEqual([]);
    });

    it('brings a late player up to date', () => {
        const env = setup();
        env.host.start(SETUP);
        env.host.hello('late');
        expect(env.last<StartMessage>('rhythm-start', 'late').seed).toBe(SEED);
        expect(env.last<BoardMessage>('rhythm-board', 'late').phase).toBe('running');
    });

    it('does not restart a running round', () => {
        const env = setup();
        env.host.start(SETUP);
        const count = env.sent.length;
        env.host.start(SETUP);
        expect(env.sent).toHaveLength(count);
    });
});
