import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { EscapeHost, type EscapeSetup } from './host';
import type { EscapeHostMessage, ResultMessage, StateMessage } from './protocol';

const SEED = 3;
const MAX_GUESS = 100;
const SETUP: EscapeSetup = { selection: [{ skill: 'add-20', level: 1 }], rooms: 2, locksPerRoom: 3 };

function setup(players: string[]) {
    const sent: { to: string | null; message: EscapeHostMessage }[] = [];
    const host = new EscapeHost({ send: (to, message) => sent.push({ to, message }), rng: createRng(SEED) });
    players.forEach((id) => host.join(id));
    const state = (): StateMessage => {
        const found = [...sent].reverse().find((entry) => entry.message.type === 'escape-state');
        if (!found) throw new Error('no state sent');
        return found.message as StateMessage;
    };
    const lastResult = (to: string): ResultMessage | undefined =>
        [...sent].reverse().find((entry) => entry.to === to && entry.message.type === 'escape-result')?.message as ResultMessage | undefined;
    // open tries every number, because answers never appear in the state.
    const open = (lock: number): void => {
        const view = state().locks[lock];
        for (let guess = 0; guess <= MAX_GUESS && !state().locks[lock]?.solved && state().room === currentRoom(); guess++) {
            host.answer(view.owner, state().room, lock, String(guess));
        }
    };
    const currentRoom = (): number => roomAtStart;
    let roomAtStart = 0;
    const openRoom = (): void => {
        roomAtStart = state().room;
        const count = state().locks.length;
        for (let lock = 0; lock < count; lock++) open(lock);
    };
    return { host, state, lastResult, openRoom };
}

describe('EscapeHost', () => {
    it('shares the locks of a room between the participants', () => {
        const env = setup(['a', 'b']);
        env.host.start(SETUP);
        expect(env.state().locks.map((lock) => lock.owner)).toEqual(['a', 'b', 'a']);
        expect(JSON.stringify(env.state())).not.toContain('"answer"');
    });

    it('does not start without participants', () => {
        const env = setup([]);
        env.host.start(SETUP);
        expect(env.host.getPhase()).toBe('lobby');
    });

    it('accepts an answer only from the owner of the lock', () => {
        const env = setup(['a', 'b']);
        env.host.start(SETUP);
        env.host.answer('b', 1, 0, '1');
        expect(env.lastResult('b')).toBeUndefined();
    });

    it('reports a wrong answer and keeps the lock closed', () => {
        const env = setup(['a']);
        env.host.start(SETUP);
        env.host.answer('a', 1, 0, 'nope');
        expect(env.lastResult('a')).toMatchObject({ correct: false, lock: 0 });
        expect(env.state().locks[0].solved).toBe(false);
    });

    it('opens the next room when every lock is open and wins after the last', () => {
        const env = setup(['a', 'b']);
        env.host.start(SETUP);
        env.openRoom();
        expect(env.state()).toMatchObject({ phase: 'playing', room: 2 });
        expect(env.state().locks.every((lock) => !lock.solved)).toBe(true);
        env.openRoom();
        expect(env.state().phase).toBe('won');
        expect(env.state().solvedBy.reduce((sum, entry) => sum + entry.solved, 0)).toBe(SETUP.rooms * SETUP.locksPerRoom);
    });

    it('ignores answers for an earlier room', () => {
        const env = setup(['a']);
        env.host.start(SETUP);
        env.openRoom();
        env.host.answer('a', 1, 0, '1');
        expect(env.lastResult('a')?.room).toBe(1);
        expect(env.state().room).toBe(2);
    });

    it('shows the worked solution only after a hint', () => {
        const env = setup(['a']);
        env.host.start(SETUP);
        expect(env.state().locks[1].hint).toBeNull();
        env.host.hint(1);
        expect(env.state().locks[1].hint).not.toBeNull();
        expect(env.state().locks[0].hint).toBeNull();
    });

    it('hands the open locks of a participant who left to the others', () => {
        const env = setup(['a', 'b']);
        env.host.start(SETUP);
        env.host.leave('b');
        expect(env.state().locks.map((lock) => lock.owner)).toEqual(['a', 'a', 'a']);
    });

    it('sends the state to a late participant', () => {
        const env = setup(['a']);
        env.host.start(SETUP);
        env.host.hello('late');
        expect(env.state().phase).toBe('playing');
    });
});
