import type { Rng } from '../../core/rng';
import type { Level, Problem } from '../problem';
import { between, message, numberAnswer, retry } from './helpers';

const TEN = 10;
const HUNDRED = 100;
const THOUSAND = 1000;

// Level 1 is the easy start of a skill, level 3 the hardest form.
function byLevel<T>(level: Level, easy: T, medium: T, hard: T): T {
    return level === 1 ? easy : level === 2 ? medium : hard;
}

function additionProblem(skill: string, a: number, b: number, explanation: Problem['explanation']): Problem {
    return { skill, prompt: message('prompt.add', { a, b }), answer: numberAnswer(a + b), explanation };
}

function subtractionProblem(skill: string, a: number, b: number, explanation: Problem['explanation']): Problem {
    return { skill, prompt: message('prompt.sub', { a, b }), answer: numberAnswer(a - b), explanation };
}

// explainAdd explains an addition: fill up to the next ten for a small
// second number, otherwise add its tens first and then its ones.
function explainAdd(a: number, b: number): Problem['explanation'] {
    const answer = a + b;
    if (b < TEN) {
        const fill = TEN - (a % TEN);
        return b > fill
            ? message('explain.add-fill-ten', { a, b, fill, rest: b - fill, answer })
            : message('explain.add-count', { a, b, answer });
    }
    const low = b % TEN;
    if (low === 0) return message('explain.add-direct', { a, b, answer });
    const high = b - low;
    return message('explain.add-steps', { a, high, mid: a + high, low, answer });
}

function explainSub(a: number, b: number): Problem['explanation'] {
    const answer = a - b;
    if (b < TEN) {
        const toTen = a % TEN;
        return b > toTen
            ? message('explain.sub-via-ten', { a, b, toTen, rest: b - toTen, answer })
            : message('explain.sub-count', { a, b, answer });
    }
    const low = b % TEN;
    if (low === 0) return message('explain.sub-direct', { a, b, answer });
    const high = b - low;
    return message('explain.sub-steps', { a, high, mid: a - high, low, answer });
}

export function add20(rng: Rng, level: Level): Problem {
    return retry(() => {
        const a = between(rng, 1, 19);
        const b = between(rng, 1, 9);
        const sum = a + b;
        const crossesTen = a < TEN && sum > TEN;
        if (sum > 2 * TEN) return null;
        if (level === 1 && (a > 9 || sum > TEN)) return null;
        if (level === 2 && (a < TEN || sum <= TEN)) return null;
        if (level === 3 && (a > 9 || !crossesTen)) return null;
        return additionProblem('add-20', a, b, explainAdd(a, b));
    });
}

export function sub20(rng: Rng, level: Level): Problem {
    return retry(() => {
        const a = between(rng, 2, 20);
        const b = between(rng, 1, 9);
        if (b >= a) return null;
        const crossesTen = a > TEN && a - b < TEN;
        if (level === 1 && a > TEN) return null;
        if (level === 2 && (a <= TEN || crossesTen)) return null;
        if (level === 3 && !crossesTen) return null;
        return subtractionProblem('sub-20', a, b, explainSub(a, b));
    });
}

export function missingAddend(rng: Rng, level: Level): Problem {
    const total = byLevel(level, TEN, between(rng, 11, 20), 20);
    const a = between(rng, 1, total - 1);
    const missing = total - a;
    return {
        skill: 'missing-addend',
        prompt: message('prompt.missing-addend', { a, total }),
        answer: numberAnswer(missing),
        explanation: message('explain.missing-addend', { a, total, answer: missing }),
    };
}

export function add100(rng: Rng, level: Level): Problem {
    return retry(() => {
        const a = between(rng, 11, 98);
        const b = level === 3 ? between(rng, 11, 89) : between(rng, 1, 9);
        const sum = a + b;
        if (sum > HUNDRED) return null;
        const crossesTen = (a % TEN) + (b % TEN) > 9;
        if (level === 1 && (b > 9 || (a % TEN) + b > 9)) return null;
        if (level === 2 && (b > 9 || !crossesTen)) return null;
        if (level === 3 && !crossesTen) return null;
        return additionProblem('add-100', a, b, explainAdd(a, b));
    });
}

export function sub100(rng: Rng, level: Level): Problem {
    return retry(() => {
        const a = between(rng, 21, 99);
        const b = level === 3 ? between(rng, 11, 89) : between(rng, 1, 9);
        if (b >= a) return null;
        const crosses = (a % TEN) < (b % TEN);
        if (level === 1 && (b > 9 || crosses)) return null;
        if (level === 2 && (b > 9 || !crosses)) return null;
        if (level === 3 && !crosses) return null;
        return subtractionProblem('sub-100', a, b, explainSub(a, b));
    });
}

export function times2510(rng: Rng, level: Level): Problem {
    const factor = rng.pick([2, 5, 10]);
    const other = between(rng, 1, byLevel(level, 5, TEN, TEN));
    const [a, b] = rng.int(2) === 0 ? [factor, other] : [other, factor];
    return timesProblem('times-2-5-10', a, b);
}

export function timesTables(rng: Rng, level: Level): Problem {
    const a = byLevel(level, between(rng, 2, 5), between(rng, 2, TEN), between(rng, 6, TEN));
    const b = byLevel(level, between(rng, 1, TEN), between(rng, 2, TEN), between(rng, 6, TEN));
    return timesProblem('times-tables', a, b);
}

function timesProblem(skill: string, a: number, b: number): Problem {
    return {
        skill,
        prompt: message('prompt.mul', { a, b }),
        answer: numberAnswer(a * b),
        explanation: message('explain.times-table', { a, b, answer: a * b }),
    };
}

export function divisionTables(rng: Rng, level: Level): Problem {
    const divisor = byLevel(level, between(rng, 2, 5), between(rng, 2, TEN), between(rng, 6, TEN));
    const quotient = byLevel(level, between(rng, 1, TEN), between(rng, 2, TEN), between(rng, 6, TEN));
    return divisionProblem('division-tables', divisor * quotient, divisor, quotient);
}

function divisionProblem(skill: string, a: number, b: number, quotient: number): Problem {
    return {
        skill,
        prompt: message('prompt.div', { a, b }),
        answer: numberAnswer(quotient),
        explanation: message('explain.division-inverse', { a, b, answer: quotient }),
    };
}

export function add1000(rng: Rng, level: Level): Problem {
    return retry(() => {
        const unit = byLevel(level, HUNDRED, TEN, 1);
        const a = between(rng, 1, THOUSAND / unit - 1) * unit;
        const b = between(rng, 1, THOUSAND / unit - 1) * unit;
        if (a + b > THOUSAND) return null;
        return additionProblem('add-1000', a, b, explainAdd(a, b));
    });
}

export function sub1000(rng: Rng, level: Level): Problem {
    return retry(() => {
        const unit = byLevel(level, HUNDRED, TEN, 1);
        const a = between(rng, 2, THOUSAND / unit) * unit;
        const b = between(rng, 1, THOUSAND / unit - 1) * unit;
        if (b >= a) return null;
        return subtractionProblem('sub-1000', a, b, explainSub(a, b));
    });
}

const LARGE_LIMITS: Record<Level, number> = { 1: 10_000, 2: 100_000, 3: 1_000_000 };
const LARGE_MIN_SHARE = 10;

export function addLarge(rng: Rng, level: Level): Problem {
    const limit = LARGE_LIMITS[level];
    return retry(() => {
        const a = between(rng, limit / LARGE_MIN_SHARE, limit - 1);
        const b = between(rng, limit / LARGE_MIN_SHARE, limit - 1);
        if (a + b > limit) return null;
        return additionProblem('add-large', a, b, message('explain.written-add', { a, b, answer: a + b }));
    });
}

export function subLarge(rng: Rng, level: Level): Problem {
    const limit = LARGE_LIMITS[level];
    return retry(() => {
        const a = between(rng, limit / LARGE_MIN_SHARE, limit);
        const b = between(rng, limit / LARGE_MIN_SHARE, limit - 1);
        if (b >= a) return null;
        return subtractionProblem('sub-large', a, b, message('explain.written-sub', { a, b, answer: a - b }));
    });
}

export function multiplyDigits(rng: Rng, level: Level): Problem {
    const a = byLevel(level, between(rng, 11, 99), between(rng, 101, 999), between(rng, 11, 99));
    const b = byLevel(level, between(rng, 2, 9), between(rng, 2, 9), between(rng, 11, 99));
    const low = a % TEN;
    const high = a - low;
    return {
        skill: 'multiply-digits',
        prompt: message('prompt.mul', { a, b }),
        answer: numberAnswer(a * b),
        explanation: message('explain.multiply-split', { a, b, high, low, p1: high * b, p2: low * b, answer: a * b }),
    };
}

export function divideDigits(rng: Rng, level: Level): Problem {
    const divisor = byLevel(level, between(rng, 2, 9), between(rng, 2, 9), between(rng, 11, 25));
    const quotient = byLevel(level, between(rng, 10, 99), between(rng, 100, 300), between(rng, 10, 99));
    return divisionProblem('divide-digits', divisor * quotient, divisor, quotient);
}
