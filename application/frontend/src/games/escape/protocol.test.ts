import { describe, expect, it } from 'vitest';
import { parseEscapeHostMessage, parseEscapePlayerMessage } from './protocol';

const state = {
    type: 'escape-state',
    phase: 'playing',
    room: 1,
    rooms: 3,
    locks: [{ index: 0, owner: 'a', prompt: { key: 'p', params: { a: 1 } }, solved: false, hint: null }],
    solvedBy: [{ id: 'a', solved: 1 }],
};

describe('parseEscapeHostMessage', () => {
    it('accepts a state and a result', () => {
        expect(parseEscapeHostMessage(state)).toEqual(state);
        const result = { type: 'escape-result', room: 1, lock: 0, correct: false };
        expect(parseEscapeHostMessage(result)).toEqual(result);
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['an unknown phase', { ...state, phase: 'idle' }],
        ['a lock without an owner', { ...state, locks: [{ ...state.locks[0], owner: 1 }] }],
        ['a hint with nested params', { ...state, locks: [{ ...state.locks[0], hint: { key: 'h', params: { a: {} } } }] }],
        ['a negative room', { ...state, room: -1 }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseEscapeHostMessage(value)).toBeNull();
        });
    }
});

describe('parseEscapePlayerMessage', () => {
    it('accepts an answer and drops the rest', () => {
        const answer = { type: 'escape-answer', room: 1, lock: 2, text: '7' };
        expect(parseEscapePlayerMessage(answer)).toEqual(answer);
        expect(parseEscapePlayerMessage({ ...answer, text: 'x'.repeat(500) })).toBeNull();
        expect(parseEscapePlayerMessage({ ...answer, lock: -1 })).toBeNull();
    });
});
