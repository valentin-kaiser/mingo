import { describe, expect, it } from 'vitest';
import { parseHostMessage, parsePlayerMessage } from './protocol';

const state = { type: 'state', phase: 'running', gridSize: 3, called: [{ number: 1, expression: '2 + 3' }], remaining: 5, winnerId: '' };
const card = { type: 'card', gridSize: 3, cells: [1, 2, 3, 4, 5, 6, 7, 8, 9] };
const verdict = { type: 'verdict', result: 'not-called', wrong: [2, 4] };

describe('parseHostMessage', () => {
    it('accepts the three message types', () => {
        expect(parseHostMessage(state)).toEqual(state);
        expect(parseHostMessage(card)).toEqual(card);
        expect(parseHostMessage(verdict)).toEqual(verdict);
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['a string', 'state'],
        ['an unknown type', { type: 'cheat' }],
        ['an unknown phase', { ...state, phase: 'paused' }],
        ['an invalid grid size', { ...state, gridSize: 7 }],
        ['a call without text', { ...state, called: [{ number: 1 }] }],
        ['a negative remainder', { ...state, remaining: -1 }],
        ['a card with the wrong cell count', { ...card, cells: [1, 2, 3] }],
        ['a card with text cells', { ...card, cells: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }],
        ['an unknown verdict', { ...verdict, result: 'maybe' }],
        ['a verdict with negative cells', { ...verdict, wrong: [-1] }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseHostMessage(value)).toBeNull();
        });
    }
});

describe('parsePlayerMessage', () => {
    it('accepts hello and claim', () => {
        expect(parsePlayerMessage({ type: 'hello' })).toEqual({ type: 'hello' });
        expect(parsePlayerMessage({ type: 'claim', marks: [0, 1, 2] })).toEqual({ type: 'claim', marks: [0, 1, 2] });
    });

    it('drops anything else', () => {
        expect(parsePlayerMessage(undefined)).toBeNull();
        expect(parsePlayerMessage({ type: 'claim' })).toBeNull();
        expect(parsePlayerMessage({ type: 'claim', marks: [1.5] })).toBeNull();
        expect(parsePlayerMessage({ type: 'draw' })).toBeNull();
    });
});
