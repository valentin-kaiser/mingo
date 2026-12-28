import type { Rng } from '../../core/rng';
import { gcd, type Answer, type Message } from '../problem';

const MAX_ATTEMPTS = 1000;
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const DECIMAL_SCALE = 100;
export const MINUS = '\u2212';

// between returns a random integer from min to max, both included.
export function between(rng: Rng, min: number, max: number): number {
    return min + rng.int(max - min + 1);
}

// retry calls produce until it returns a value. It fails loudly so a
// generator with impossible limits is found by the tests.
export function retry<T>(produce: () => T | null): T {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const value = produce();
        if (value !== null) return value;
    }
    throw new Error('generating a problem failed: no valid values found');
}

export function message(key: string, params: Message['params'] = {}): Message {
    return { key, params };
}

export function numberAnswer(value: number): Answer {
    return { kind: 'number', value };
}

// fractionAnswer reduces the fraction first.
export function fractionAnswer(numerator: number, denominator: number, mustBeReduced: boolean): Answer {
    const divisor = gcd(Math.abs(numerator), denominator) || 1;
    return { kind: 'fraction', numerator: numerator / divisor, denominator: denominator / divisor, mustBeReduced };
}

export function superscript(exponent: number): string {
    return String(exponent)
        .split('')
        .map((digit) => SUPERSCRIPT_DIGITS[Number(digit)])
        .join('');
}

// signed writes a number with the real minus sign.
export function signed(value: number): string {
    return value < 0 ? `${MINUS}${Math.abs(value)}` : String(value);
}

// decimal turns a count of hundredths into a number without float noise.
export function decimal(hundredths: number): number {
    return Math.round(hundredths) / DECIMAL_SCALE;
}
