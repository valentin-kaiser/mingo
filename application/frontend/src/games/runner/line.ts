import type { Rng } from '../../core/rng';
import { gcd, type Answer } from '../../problems/problem';

export interface Tick {
    value: number;
    label: string;
}

export interface NumberLine {
    ticks: Tick[];
    // Index of the tick that is the answer.
    correct: number;
}

export const TICK_COUNT = 11;
export const MAX_FRACTION_DENOMINATOR = 12;
const STEPS = [1000, 500, 100, 50, 25, 10, 5, 2, 1];
const MAX_DECIMALS = 2;
const DECIMAL_BASE = 10;
const EPSILON = 1e-9;

export type Format = (value: number) => string;

// lineFor builds a number line on which the answer is one of the marks. The
// line is placed at random, so the answer is not always in the middle.
export function lineFor(answer: Answer, rng: Rng, format: Format): NumberLine | null {
    if (answer.kind === 'fraction') return fractionLine(answer.numerator, answer.denominator);
    const decimals = decimalPlaces(answer.value);
    if (decimals > MAX_DECIMALS) return null;
    const unit = DECIMAL_BASE ** -decimals;
    const step = decimals > 0 ? unit : integerStep(answer.value);
    return buildLine(answer.value, step, rng, (value) => format(value));
}

function integerStep(value: number): number {
    const size = Math.abs(value);
    return STEPS.find((step) => size % step === 0 && step * 2 <= Math.max(size, 2)) ?? 1;
}

function fractionLine(numerator: number, denominator: number): NumberLine | null {
    const divisor = gcd(Math.abs(numerator), denominator) || 1;
    const top = numerator / divisor;
    const bottom = denominator / divisor;
    if (bottom > MAX_FRACTION_DENOMINATOR) return null;
    const whole = Math.floor(top / bottom);
    const count = bottom + 1;
    const ticks: Tick[] = Array.from({ length: count }, (_, i) => {
        const upper = whole * bottom + i;
        const shared = gcd(Math.abs(upper), bottom) || 1;
        return { value: upper / bottom, label: bottom / shared === 1 ? String(upper / shared) : `${upper / shared}/${bottom / shared}` };
    });
    return { ticks, correct: top - whole * bottom };
}

function buildLine(value: number, step: number, rng: Rng, label: Format): NumberLine {
    const offset = 1 + rng.int(TICK_COUNT - 2);
    const first = Math.round(value / step) * step - offset * step;
    const ticks: Tick[] = Array.from({ length: TICK_COUNT }, (_, i) => {
        const tick = Math.round((first + i * step) / step) * step;
        const clean = Number(tick.toFixed(MAX_DECIMALS));
        return { value: clean, label: label(clean) };
    });
    return { ticks, correct: ticks.findIndex((tick) => Math.abs(tick.value - value) < EPSILON) };
}

function decimalPlaces(value: number): number {
    let places = 0;
    while (places <= MAX_DECIMALS && Math.abs(Math.round(value * DECIMAL_BASE ** places) - value * DECIMAL_BASE ** places) > EPSILON) places++;
    return places;
}
