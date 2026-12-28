import type { Rng } from '../../core/rng';
import { gcd, type Level, type Problem } from '../problem';
import { between, decimal, fractionAnswer, message, MINUS, numberAnswer, retry } from './helpers';

const TENTHS_PER_UNIT = 10;
const HUNDREDTHS_PER_UNIT = 100;

function lcm(a: number, b: number): number {
    return (a * b) / gcd(a, b);
}

function fractionText(numerator: number, denominator: number): string {
    return `${numerator}/${denominator}`;
}

// reducedText writes a fraction in lowest terms, as a whole number when it is one.
function reducedText(numerator: number, denominator: number): string {
    const divisor = gcd(Math.abs(numerator), denominator) || 1;
    const n = numerator / divisor;
    const d = denominator / divisor;
    return d === 1 ? String(n) : fractionText(n, d);
}

export function decimalsAddSub(rng: Rng, level: Level): Problem {
    return retry(() => {
        // Values are counted in hundredths so no float noise appears.
        const tenths = (max: number) => between(rng, 1, max) * (HUNDREDTHS_PER_UNIT / TENTHS_PER_UNIT);
        const hundredths = (max: number) => between(rng, 1, max);
        const [first, second] = level === 1
            ? [tenths(99), tenths(99)]
            : level === 2
                ? [hundredths(999), hundredths(999)]
                : [tenths(999), hundredths(999)];
        const subtract = rng.int(2) === 1;
        if (subtract && first <= second) return null;
        const a = decimal(first);
        const b = decimal(second);
        const answer = decimal(subtract ? first - second : first + second);
        return {
            skill: 'decimals-add-sub',
            prompt: message(subtract ? 'prompt.sub' : 'prompt.add', { a, b }),
            answer: numberAnswer(answer),
            explanation: message('explain.decimal-align', { a, b, answer }),
        };
    });
}

export function fractionsSimplify(rng: Rng, level: Level): Problem {
    const maxDenominator = level === 1 ? 8 : level === 2 ? 12 : 20;
    const maxFactor = level === 1 ? 4 : level === 2 ? 6 : 9;
    return retry(() => {
        const denominator = between(rng, 2, maxDenominator);
        const numerator = between(rng, 1, level === 3 ? 2 * denominator : denominator - 1);
        if (gcd(numerator, denominator) !== 1) return null;
        const factor = between(rng, 2, maxFactor);
        return {
            skill: 'fractions-simplify',
            prompt: message('prompt.simplify', { fraction: fractionText(numerator * factor, denominator * factor) }),
            answer: fractionAnswer(numerator, denominator, true),
            explanation: message('explain.fraction-simplify', {
                divisor: factor,
                fraction: fractionText(numerator * factor, denominator * factor),
                result: fractionText(numerator, denominator),
            }),
        };
    });
}

export function fractionsAdd(rng: Rng, level: Level): Problem {
    return retry(() => {
        const d1 = level === 1 ? between(rng, 3, 12) : between(rng, 2, level === 2 ? 6 : 8);
        const d2 = level === 1 ? d1 : level === 2 ? d1 * between(rng, 2, 3) : between(rng, 2, 8);
        if (level === 3 && (d1 === d2 || d1 % d2 === 0 || d2 % d1 === 0)) return null;
        const subtract = rng.int(2) === 1;
        const common = lcm(d1, d2);
        const n1 = between(rng, 1, d1 - 1) * (common / d1);
        const n2 = between(rng, 1, d2 - 1) * (common / d2);
        if (subtract && n1 <= n2) return null;
        const numerator = subtract ? n1 - n2 : n1 + n2;
        const operator = subtract ? MINUS : '+';
        const a = fractionText(n1 / (common / d1), d1);
        const b = fractionText(n2 / (common / d2), d2);
        const answerText = reducedText(numerator, common);
        const explanation = d1 === d2
            ? message('explain.fraction-same', { a, b, operator, numerator, denominator: common, answer: answerText })
            : message('explain.fraction-common', {
                common,
                a: fractionText(n1, common),
                b: fractionText(n2, common),
                operator,
                numerator,
                answer: answerText,
            });
        return {
            skill: 'fractions-add',
            prompt: message('prompt.expression', { expression: `${a} ${operator} ${b}` }),
            answer: fractionAnswer(numerator, common, false),
            explanation,
        };
    });
}

export function fractionsMul(rng: Rng, level: Level): Problem {
    const proper = (): [number, number] => {
        const d = between(rng, 2, 8);
        return [between(rng, 1, d - 1), d];
    };
    const [n1, d1] = proper();

    if (level === 1) {
        const whole = between(rng, 2, 6);
        return {
            skill: 'fractions-mul',
            prompt: message('prompt.expression', { expression: `${fractionText(n1, d1)} × ${whole}` }),
            answer: fractionAnswer(n1 * whole, d1, false),
            explanation: message('explain.fraction-mul', {
                num: n1 * whole,
                den: d1,
                result: reducedText(n1 * whole, d1),
            }),
        };
    }

    const [n2, d2] = proper();
    if (level === 2) {
        return {
            skill: 'fractions-mul',
            prompt: message('prompt.expression', { expression: `${fractionText(n1, d1)} × ${fractionText(n2, d2)}` }),
            answer: fractionAnswer(n1 * n2, d1 * d2, false),
            explanation: message('explain.fraction-mul', {
                num: n1 * n2,
                den: d1 * d2,
                result: reducedText(n1 * n2, d1 * d2),
            }),
        };
    }
    return {
        skill: 'fractions-mul',
        prompt: message('prompt.expression', { expression: `${fractionText(n1, d1)} ÷ ${fractionText(n2, d2)}` }),
        answer: fractionAnswer(n1 * d2, d1 * n2, false),
        explanation: message('explain.fraction-div', {
            a: fractionText(n1, d1),
            b: fractionText(n2, d2),
            inverse: fractionText(d2, n2),
            result: reducedText(n1 * d2, d1 * n2),
        }),
    };
}

export function decimalsMulDiv(rng: Rng, level: Level): Problem {
    if (level === 1) {
        const tenths = between(rng, 1, 99);
        const factor = between(rng, 2, 9);
        const a = decimal(tenths * (HUNDREDTHS_PER_UNIT / TENTHS_PER_UNIT));
        const answer = decimal(tenths * factor * (HUNDREDTHS_PER_UNIT / TENTHS_PER_UNIT));
        return decimalMul(a, factor, answer);
    }
    if (level === 2) {
        const t1 = between(rng, 1, 99);
        const t2 = between(rng, 1, 99);
        return decimalMul(decimal(t1 * TENTHS_PER_UNIT), decimal(t2 * TENTHS_PER_UNIT), decimal(t1 * t2));
    }
    const quotient = between(rng, 1, 99);
    const divisor = between(rng, 2, 9);
    const a = decimal(quotient * divisor * (HUNDREDTHS_PER_UNIT / TENTHS_PER_UNIT));
    const answer = decimal(quotient * (HUNDREDTHS_PER_UNIT / TENTHS_PER_UNIT));
    return {
        skill: 'decimals-mul-div',
        prompt: message('prompt.div', { a, b: divisor }),
        answer: numberAnswer(answer),
        explanation: message('explain.decimal-div', { a, b: divisor, answer }),
    };
}

function decimalMul(a: number, b: number, answer: number): Problem {
    return {
        skill: 'decimals-mul-div',
        prompt: message('prompt.mul', { a, b }),
        answer: numberAnswer(answer),
        explanation: message('explain.decimal-mul', { a, b, answer }),
    };
}
