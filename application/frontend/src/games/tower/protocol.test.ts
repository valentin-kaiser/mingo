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
    enemies: [{ id: 1, lane: 0, progress: 0.4, prompt: { key: 'p', params: { a: 1 } } }],
    kills: [{ id: 'a', kills: 2 }],
    lastMiss: { id: 0, prompt: { key: 'p', params: {} }, answer: { kind: 'number', value: 4 }, explanation: { key: 'e', params: {} } },
};

describe('parseTowerHostMessage', () => {
    it('accepts a state and a result', () => {
        expect(parseTowerHostMessage(state)).toEqual(state);
        expect(parseTowerHostMessage({ ...state, lastMiss: null })).toMatchObject({ lastMiss: null });
        expect(parseTowerHostMessage({ type: 'tower-result', hit: true })).toEqual({ type: 'tower-result', hit: true });
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['an unknown phase', { ...state, phase: 'idle' }],
        ['progress above one', { ...state, enemies: [{ ...state.enemies[0], progress: 2 }] }],
        ['an enemy with a nested prompt', { ...state, enemies: [{ ...state.enemies[0], prompt: { key: 'p', params: { a: {} } } }] }],
        ['a negative score', { ...state, score: -1 }],
        ['a miss with an unknown answer kind', { ...state, lastMiss: { ...state.lastMiss, answer: { kind: 'x' } } }],
        ['a result without a verdict', { type: 'tower-result' }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseTowerHostMessage(value)).toBeNull();
        });
    }
});

describe('parseTowerPlayerMessage', () => {
    it('accepts an answer and drops the rest', () => {
        expect(parseTowerPlayerMessage({ type: 'tower-answer', text: '7' })).toEqual({ type: 'tower-answer', text: '7' });
        expect(parseTowerPlayerMessage({ type: 'tower-answer', text: 'x'.repeat(500) })).toBeNull();
        expect(parseTowerPlayerMessage({ type: 'quiz-answer', text: '1' })).toBeNull();
    });
});
