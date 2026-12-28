import { describe, expect, it } from 'vitest';
import { parseTowerHostMessage, parseTowerPlayerMessage } from './protocol';

const state = {
    type: 'tower-state',
    phase: 'playing',
    wave: 1,
    waves: 3,
    lanes: 3,
    baseHp: 4,
    maxBaseHp: 5,
    score: 20,
    coins: 3,
    enemies: [{ id: 1, lane: 0, progress: 0.4, hp: 2, maxHp: 2 }],
    towers: [{ lane: 0, slot: 1, level: 1 }],
    shots: [{ lane: 0, slot: 1, enemy: 1 }],
    solved: [{ id: 'a', solved: 2 }],
};

describe('parseTowerHostMessage', () => {
    it('accepts a state, a task and a result', () => {
        expect(parseTowerHostMessage(state)).toEqual(state);
        const task = { type: 'tower-task', prompt: { key: 'p', params: { a: 1 } } };
        expect(parseTowerHostMessage(task)).toEqual(task);
        expect(parseTowerHostMessage({ type: 'tower-task', prompt: null })).toEqual({ type: 'tower-task', prompt: null });
        const result = { type: 'tower-result', correct: false, gained: 0, reveal: { answer: { kind: 'number', value: 4 }, explanation: { key: 'e', params: {} } } };
        expect(parseTowerHostMessage(result)).toEqual(result);
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['an unknown phase', { ...state, phase: 'idle' }],
        ['progress above one', { ...state, enemies: [{ ...state.enemies[0], progress: 2 }] }],
        ['negative coins', { ...state, coins: -1 }],
        ['a tower without a slot', { ...state, towers: [{ lane: 0, level: 1 }] }],
        ['a task with nested params', { type: 'tower-task', prompt: { key: 'p', params: { a: {} } } }],
        ['a result with an unknown answer', { type: 'tower-result', correct: false, gained: 0, reveal: { answer: { kind: 'x' }, explanation: { key: 'e', params: {} } } }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseTowerHostMessage(value)).toBeNull();
        });
    }
});

describe('parseTowerPlayerMessage', () => {
    it('accepts an answer and a build request', () => {
        expect(parseTowerPlayerMessage({ type: 'tower-answer', text: '7' })).toEqual({ type: 'tower-answer', text: '7' });
        expect(parseTowerPlayerMessage({ type: 'tower-build', lane: 1, slot: 0 })).toEqual({ type: 'tower-build', lane: 1, slot: 0 });
    });

    it('drops the rest', () => {
        expect(parseTowerPlayerMessage({ type: 'tower-answer', text: 'x'.repeat(500) })).toBeNull();
        expect(parseTowerPlayerMessage({ type: 'tower-build', lane: -1, slot: 0 })).toBeNull();
        expect(parseTowerPlayerMessage({ type: 'quiz-answer', text: '1' })).toBeNull();
    });
});
