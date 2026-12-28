import { describe, expect, it } from 'vitest';
import { parseReportMessage, parseRhythmHostMessage } from './protocol';

const start = { type: 'rhythm-start', seed: 5, selection: [{ skill: 'add-20', level: 1 }], tempo: 'normal', noteCount: 20 };
const board = { type: 'rhythm-board', phase: 'running', entries: [{ id: 'p1', score: 10, correct: 1, done: false }] };

describe('parseRhythmHostMessage', () => {
    it('accepts start and board messages', () => {
        expect(parseRhythmHostMessage(start)).toEqual(start);
        expect(parseRhythmHostMessage(board)).toEqual(board);
    });

    const broken: [string, unknown][] = [
        ['null', null],
        ['an unknown type', { type: 'cheat' }],
        ['an unknown skill', { ...start, selection: [{ skill: 'nope', level: 1 }] }],
        ['an empty selection', { ...start, selection: [] }],
        ['an unknown level', { ...start, selection: [{ skill: 'add-20', level: 9 }] }],
        ['time pressure off as tempo', { ...start, tempo: 'off' }],
        ['too few notes', { ...start, noteCount: 1 }],
        ['too many notes', { ...start, noteCount: 5000 }],
        ['a fractional seed', { ...start, seed: 1.5 }],
        ['an unknown phase', { ...board, phase: 'paused' }],
        ['a broken entry', { ...board, entries: [{ id: 'p1' }] }],
    ];
    for (const [name, value] of broken) {
        it(`drops ${name}`, () => {
            expect(parseRhythmHostMessage(value)).toBeNull();
        });
    }
});

describe('parseReportMessage', () => {
    it('accepts a report', () => {
        const report = { type: 'rhythm-report', score: 10, correct: 1, done: false };
        expect(parseReportMessage(report)).toEqual(report);
    });

    it('drops broken reports', () => {
        expect(parseReportMessage({ type: 'rhythm-report', score: -1, correct: 0, done: false })).toBeNull();
        expect(parseReportMessage({ type: 'rhythm-report', score: 1, correct: 0 })).toBeNull();
        expect(parseReportMessage(undefined)).toBeNull();
    });
});
