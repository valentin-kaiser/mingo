import { describe, expect, it } from 'vitest';
import { checkAnswer, formatAnswer, type Answer } from './problem';

const wholeAnswer: Answer = { kind: 'number', value: 12 };
const decimalAnswer: Answer = { kind: 'number', value: 2.5 };
const reducedFraction: Answer = { kind: 'fraction', numerator: 3, denominator: 4, mustBeReduced: true };
const looseFraction: Answer = { kind: 'fraction', numerator: 3, denominator: 4, mustBeReduced: false };

describe('checkAnswer', () => {
    const cases: { name: string; answer: Answer; input: string; want: boolean }[] = [
        { name: 'whole number', answer: wholeAnswer, input: '12', want: true },
        { name: 'surrounding spaces', answer: wholeAnswer, input: ' 12 ', want: true },
        { name: 'wrong number', answer: wholeAnswer, input: '13', want: false },
        { name: 'decimal comma', answer: decimalAnswer, input: '2,5', want: true },
        { name: 'decimal point', answer: decimalAnswer, input: '2.5', want: true },
        { name: 'real minus sign', answer: { kind: 'number', value: -4 }, input: '\u22124', want: true },
        { name: 'fraction as decimal', answer: decimalAnswer, input: '5/2', want: true },
        { name: 'text', answer: wholeAnswer, input: 'abc', want: false },
        { name: 'empty', answer: wholeAnswer, input: '', want: false },
        { name: 'zero denominator', answer: wholeAnswer, input: '1/0', want: false },
        { name: 'reduced fraction', answer: reducedFraction, input: '3/4', want: true },
        { name: 'unreduced fraction when reduction is required', answer: reducedFraction, input: '6/8', want: false },
        { name: 'unreduced fraction when it is allowed', answer: looseFraction, input: '6/8', want: true },
        { name: 'wrong fraction', answer: looseFraction, input: '2/3', want: false },
        { name: 'mixed number', answer: { kind: 'fraction', numerator: 5, denominator: 4, mustBeReduced: false }, input: '1 1/4', want: true },
        { name: 'negative mixed number', answer: { kind: 'fraction', numerator: -5, denominator: 4, mustBeReduced: false }, input: '-1 1/4', want: true },
    ];
    for (const tt of cases) {
        it(tt.name, () => {
            expect(checkAnswer(tt.answer, tt.input)).toBe(tt.want);
        });
    }
});

describe('formatAnswer', () => {
    it('writes numbers the way the language does', () => {
        expect(formatAnswer(decimalAnswer, 'de-DE')).toBe('2,5');
        expect(formatAnswer(decimalAnswer, 'en-GB')).toBe('2.5');
    });

    it('writes fractions and whole fractions', () => {
        expect(formatAnswer(reducedFraction, 'de-DE')).toBe('3/4');
        expect(formatAnswer({ kind: 'fraction', numerator: 4, denominator: 1, mustBeReduced: false }, 'de-DE')).toBe('4');
    });
});
