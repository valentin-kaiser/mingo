import type { Params } from '../core/i18n';

export type Level = 1 | 2 | 3;
export const levels: readonly Level[] = [1, 2, 3];

// Message is a text of the locale files with its values. Problems carry
// messages instead of texts so every language can show them.
export interface Message {
    key: string;
    params: Params;
}

export type Answer =
    | { kind: 'number'; value: number }
    // A fraction answer accepts every equal value, unless it has to be reduced.
    | { kind: 'fraction'; numerator: number; denominator: number; mustBeReduced: boolean };

export interface Problem {
    skill: string;
    prompt: Message;
    answer: Answer;
    explanation: Message;
}

const DECIMAL_PLACES = 6;
const MINUS_SIGN = '\u2212';

interface Parsed {
    numerator: number;
    denominator: number;
}

// checkAnswer tells whether the typed text is a correct answer. It accepts a
// decimal comma or point, the real minus sign, fractions such as 3/4 and mixed
// numbers such as 1 1/4.
export function checkAnswer(answer: Answer, input: string): boolean {
    const parsed = parseInput(input);
    if (parsed === null) return false;

    if (answer.kind === 'number') {
        return round(parsed.numerator / parsed.denominator) === round(answer.value);
    }
    if (answer.mustBeReduced && gcd(Math.abs(parsed.numerator), parsed.denominator) !== 1) {
        return false;
    }
    return parsed.numerator * answer.denominator === answer.numerator * parsed.denominator;
}

// formatAnswer writes the answer for display in the given language.
export function formatAnswer(answer: Answer, dateLocale: string): string {
    const numbers = new Intl.NumberFormat(dateLocale, { useGrouping: false, maximumFractionDigits: DECIMAL_PLACES });
    if (answer.kind === 'number') return numbers.format(answer.value);
    if (answer.denominator === 1) return numbers.format(answer.numerator);
    return `${numbers.format(answer.numerator)}/${numbers.format(answer.denominator)}`;
}

function parseInput(input: string): Parsed | null {
    const text = input.trim().replace(MINUS_SIGN, '-');

    const mixed = /^(-?)(\d+)\s+(\d+)\/(\d+)$/.exec(text);
    if (mixed) {
        const [, sign, whole, numerator, denominator] = mixed;
        const d = Number(denominator);
        if (d === 0) return null;
        const total = Number(whole) * d + Number(numerator);
        return { numerator: sign ? -total : total, denominator: d };
    }

    const fraction = /^(-?\d+)\/(\d+)$/.exec(text);
    if (fraction) {
        const d = Number(fraction[2]);
        return d === 0 ? null : { numerator: Number(fraction[1]), denominator: d };
    }

    if (/^-?\d+([.,]\d+)?$/.test(text)) {
        return { numerator: Number(text.replace(',', '.')), denominator: 1 };
    }
    return null;
}

function round(value: number): number {
    return Number(value.toFixed(DECIMAL_PLACES));
}

export function gcd(a: number, b: number): number {
    return b === 0 ? a : gcd(b, a % b);
}
