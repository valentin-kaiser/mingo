import { describe, expect, it } from 'vitest';
import { isSelectionList, parseQuizHostMessage, parseQuizPlayerMessage } from './protocol';

const state = {
    type: 'quiz-state',
    phase: 'revealed',
    mode: 'boss',
    index: 1,
    total: 10,
    prompt: { key: 'prompt.add', params: { a: 1, b: 2 } },
    seconds: 20,
    turnId: '',
    scores: [{ id: 'a', score: 100, correct: 1 }],
    boss: { hp: 5, maxHp: 10, shield: 2, maxShield: 3 },
    reveal: { answer: { kind: 'number', value: 3 }, explanation: { key: 'explain.add', params: {} }, correctIds: ['a'] },
    outcome: '',
};

describe('parseQuizHostMessage', () => {
    it('accepts a state and a result', () => {
        expect(parseQuizHostMessage(state)).toEqual(state);
        const result = { type: 'quiz-result', index: 0, correct: true };
        expect(parseQuizHostMessage(result)).toEqual(result);
    });

    it('accepts a lobby state without prompt, boss and reveal', () => {
        const lobby = { ...state, phase: 'lobby', mode: 'arena', prompt: null, boss: null, reveal: null };
        expect(parseQuizHostMessage(lobby)).toEqual(lobby);
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['an unknown type', { type: 'cheat' }],
        ['an unknown phase', { ...state, phase: 'paused' }],
        ['an unknown mode', { ...state, mode: 'war' }],
        ['a prompt with nested params', { ...state, prompt: { key: 'x', params: { a: { b: 1 } } } }],
        ['a boss with text values', { ...state, boss: { hp: 'a', maxHp: 1, shield: 1, maxShield: 1 } }],
        ['a reveal with an unknown answer kind', { ...state, reveal: { ...state.reveal, answer: { kind: 'text' } } }],
        ['scores without an id', { ...state, scores: [{ score: 1, correct: 1 }] }],
        ['a negative index', { ...state, index: -1 }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseQuizHostMessage(value)).toBeNull();
        });
    }
});

describe('parseQuizPlayerMessage', () => {
    it('accepts an answer and a profile', () => {
        expect(parseQuizPlayerMessage({ type: 'quiz-answer', index: 2, text: '12' })).toEqual({ type: 'quiz-answer', index: 2, text: '12' });
        expect(parseQuizPlayerMessage({ type: 'quiz-profile', exempt: true })).toEqual({ type: 'quiz-profile', exempt: true });
    });

    it('drops an overlong answer and unknown messages', () => {
        expect(parseQuizPlayerMessage({ type: 'quiz-answer', index: 0, text: 'x'.repeat(500) })).toBeNull();
        expect(parseQuizPlayerMessage({ type: 'quiz-answer', index: -1, text: '1' })).toBeNull();
        expect(parseQuizPlayerMessage({ type: 'draw' })).toBeNull();
    });
});

describe('isSelectionList', () => {
    it('accepts known skills with a level', () => {
        expect(isSelectionList([{ skill: 'add-20', level: 1 }])).toBe(true);
    });

    it('rejects unknown skills, levels and empty lists', () => {
        expect(isSelectionList([{ skill: 'nope', level: 1 }])).toBe(false);
        expect(isSelectionList([{ skill: 'add-20', level: 7 }])).toBe(false);
        expect(isSelectionList([])).toBe(false);
    });
});
