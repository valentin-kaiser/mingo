import { describe, expect, it } from 'vitest';
import { createDefaultSettings, type Settings } from '../core/settings';
import { enumerateExercises } from './exercise';

const smallRange = 4;

function settingsWith(overrides: Partial<Settings>): Settings {
    return { ...createDefaultSettings(), maxRange: smallRange, ...overrides };
}

describe('enumerateExercises', () => {
    it('lists every addition of the range', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['+'] }));
        expect(exercises).toHaveLength(smallRange * smallRange);
        expect(exercises[0]).toEqual({ expression: '1 + 1', operation: '+', answer: 2, a: 1, b: 1 });
    });

    it('skips negative results when noNegative is set', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['-'], noNegative: true }));
        expect(exercises.every((e) => e.answer >= 0)).toBe(true);
        expect(exercises).toHaveLength((smallRange * (smallRange + 1)) / 2);
    });

    it('allows negative results otherwise', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['-'], noNegative: false }));
        expect(exercises).toHaveLength(smallRange * smallRange);
        expect(exercises.some((e) => e.answer < 0)).toBe(true);
    });

    it('keeps only whole divisions when wholeDivision is set', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['/'], wholeDivision: true }));
        expect(exercises.every((e) => Number.isInteger(e.answer))).toBe(true);
    });

    it('rounds fractional divisions to two decimals', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['/'], wholeDivision: false }));
        const oneThird = exercises.find((e) => e.a === 1 && e.b === 3);
        expect(oneThird?.answer).toBe(0.33);
    });

    it('writes multiplication and division with their symbols', () => {
        const exercises = enumerateExercises(settingsWith({ operations: ['*', '/'] }));
        expect(exercises.find((e) => e.operation === '*')?.expression).toContain('×');
        expect(exercises.find((e) => e.operation === '/')?.expression).toContain('÷');
    });
});
