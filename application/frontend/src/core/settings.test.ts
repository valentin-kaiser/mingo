import { describe, expect, it } from 'vitest';
import { allOperators, createDefaultSettings, maxRangeLimit, minRange, normalizeSettings } from './settings';

const aboveLimit = 1000;
const belowMinimum = -5;
const fractionalRange = 12.9;

describe('normalizeSettings', () => {
    it('returns defaults for missing data', () => {
        expect(normalizeSettings(null)).toEqual(createDefaultSettings());
        expect(normalizeSettings(undefined)).toEqual(createDefaultSettings());
        expect(normalizeSettings('text')).toEqual(createDefaultSettings());
    });

    it('keeps valid data', () => {
        const input = {
            operations: ['+', '*'],
            maxRange: 20,
            noNegative: false,
            wholeDivision: false,
            duplicates: true,
        };
        expect(normalizeSettings(input)).toEqual(input);
    });

    it('clamps the range', () => {
        expect(normalizeSettings({ maxRange: aboveLimit }).maxRange).toBe(maxRangeLimit);
        expect(normalizeSettings({ maxRange: belowMinimum }).maxRange).toBe(minRange);
    });

    it('truncates a fractional range', () => {
        expect(normalizeSettings({ maxRange: fractionalRange }).maxRange).toBe(Math.trunc(fractionalRange));
    });

    it('ignores unknown operators and falls back to all when none is left', () => {
        expect(normalizeSettings({ operations: ['x', '%'] }).operations).toEqual([...allOperators]);
        expect(normalizeSettings({ operations: ['+', '%'] }).operations).toEqual(['+']);
    });

    it('replaces values of the wrong type by defaults', () => {
        const settings = normalizeSettings({ maxRange: '10', noNegative: 'yes', duplicates: 1 });
        expect(settings).toEqual(createDefaultSettings());
    });

    it('does not share state between default copies', () => {
        const a = createDefaultSettings();
        a.operations.pop();
        expect(createDefaultSettings().operations).toEqual([...allOperators]);
    });
});
