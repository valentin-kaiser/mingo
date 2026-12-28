import type { Rng } from '../../core/rng';
import type { Level, Problem } from '../problem';
import { between, decimal, message, numberAnswer, retry } from './helpers';

const PERCENT = 100;
const EXACT_CENTS = 100;

function byLevel<T>(level: Level, easy: T, medium: T, hard: T): T {
    return level === 1 ? easy : level === 2 ? medium : hard;
}

export function percentOf(rng: Rng, level: Level): Problem {
    const percent = byLevel(level, rng.pick([10, 20, 25, 50]), between(rng, 1, 19) * 5, between(rng, 1, 99));
    const base = byLevel(level, between(rng, 2, 20) * 10, between(rng, 2, 20) * 20, between(rng, 2, 40) * 50);
    const answer = decimal(base * percent);
    return {
        skill: 'percent-of',
        prompt: message('prompt.percent-of', { percent, base }),
        answer: numberAnswer(answer),
        explanation: message('explain.percent-of', { base, percent, onePercent: base / PERCENT, answer }),
    };
}

// Base values are multiples of 20 and rates multiples of 5, so the part is always whole.
function wholePercentValues(rng: Rng): { base: number; percent: number; part: number } {
    const base = between(rng, 1, 20) * 20;
    const percent = between(rng, 1, 19) * 5;
    return { base, percent, part: (base * percent) / PERCENT };
}

export function percentRate(rng: Rng, level: Level): Problem {
    const { base, percent, part } = wholePercentValues(rng);
    const shown = level === 1 ? { base, percent, part } : wholePercentValues(rng);
    return {
        skill: 'percent-rate',
        prompt: message('prompt.percent-rate', { part: shown.part, base: shown.base }),
        answer: numberAnswer(shown.percent),
        explanation: message('explain.percent-rate', { part: shown.part, base: shown.base, answer: shown.percent }),
    };
}

export function percentBase(rng: Rng): Problem {
    const { base, percent, part } = wholePercentValues(rng);
    return {
        skill: 'percent-base',
        prompt: message('prompt.percent-base', { percent, part }),
        answer: numberAnswer(base),
        explanation: message('explain.percent-base', { percent, part, onePercent: part / percent, answer: base }),
    };
}

export function percentChange(rng: Rng, level: Level): Problem {
    const percent = rng.pick([5, 10, 15, 20, 25, 50]);
    const base = between(rng, 1, 20) * 20;
    const delta = (base * percent) / PERCENT;
    const increase = level === 1 ? true : rng.int(2) === 0;
    if (level < 3) {
        const answer = increase ? base + delta : base - delta;
        return {
            skill: 'percent-change',
            prompt: message(increase ? 'prompt.percent-increase' : 'prompt.percent-decrease', { base, percent }),
            answer: numberAnswer(answer),
            explanation: message('explain.percent-change', { delta, answer }),
        };
    }
    const factor = increase ? PERCENT + percent : PERCENT - percent;
    const value = (base * factor) / PERCENT;
    return {
        skill: 'percent-change',
        prompt: message(increase ? 'prompt.percent-original-increase' : 'prompt.percent-original-decrease', { value, percent }),
        answer: numberAnswer(base),
        explanation: message('explain.percent-original', { value, factor, onePercent: value / factor, answer: base }),
    };
}

export function interestSimple(rng: Rng, level: Level): Problem {
    const rate = between(rng, 1, level === 1 ? 6 : 12);
    if (level === 3) {
        // 1200 is divisible by 12 months and 100 percent, so every result is whole.
        const capital = between(rng, 1, 5) * 1200;
        const months = rng.pick([3, 6, 9]);
        const answer = (capital * rate * months) / (PERCENT * 12);
        return {
            skill: 'interest-simple',
            prompt: message('prompt.interest-months', { capital, rate, months }),
            answer: numberAnswer(answer),
            explanation: message('explain.interest-months', { capital, rate, months, answer }),
        };
    }
    const capital = between(rng, 1, level === 1 ? 10 : 50) * PERCENT;
    const answer = (capital * rate) / PERCENT;
    return {
        skill: 'interest-simple',
        prompt: message('prompt.interest-year', { capital, rate }),
        answer: numberAnswer(answer),
        explanation: message('explain.interest-simple', { capital, rate, answer }),
    };
}

export function interestCompound(rng: Rng, level: Level): Problem {
    return retry(() => {
        const capital = between(rng, 1, 50) * PERCENT;
        const rate = rng.pick([2, 4, 5, 10]);
        const years = level === 1 ? 2 : between(rng, 2, 3);
        const grown = capital * Math.pow(PERCENT + rate, years);
        const scale = Math.pow(PERCENT, years);
        // The result has to be a whole number of cents.
        if ((grown * EXACT_CENTS) % scale !== 0) return null;
        const answer = decimal((grown * EXACT_CENTS) / scale);
        return {
            skill: 'interest-compound',
            prompt: message('prompt.interest-compound', { capital, rate, years }),
            answer: numberAnswer(answer),
            explanation: message('explain.interest-compound', { capital, rate, years, factor: (PERCENT + rate) / PERCENT }),
        };
    });
}

export function areaPerimeter(rng: Rng, level: Level): Problem {
    const a = between(rng, 2, level === 1 ? 10 : 20);
    const b = between(rng, 2, level === 1 ? 10 : 20);
    const choice = rng.int(2);

    if (level === 1) {
        return choice === 0
            ? shape('prompt.rect-area', { a, b }, a * b, message('explain.rect-area', { a, b, answer: a * b }))
            : shape('prompt.rect-perimeter', { a, b }, 2 * (a + b), message('explain.rect-perimeter', { a, b, answer: 2 * (a + b) }));
    }
    if (level === 2) {
        if (choice === 0) {
            const height = between(rng, 1, 10) * 2;
            return shape('prompt.triangle-area', { base: a, height }, (a * height) / 2, message('explain.triangle-area', { base: a, height, answer: (a * height) / 2 }));
        }
        return shape('prompt.square-area', { a }, a * a, message('explain.rect-area', { a, b: a, answer: a * a }));
    }
    return choice === 0
        ? shape('prompt.rect-side-from-area', { area: a * b, a }, b, message('explain.rect-side', { area: a * b, a, answer: b }))
        : shape('prompt.rect-side-from-perimeter', { perimeter: 2 * (a + b), a }, b, message('explain.rect-side-perimeter', { perimeter: 2 * (a + b), a, answer: b }));
}

function shape(key: string, params: Problem['prompt']['params'], answer: number, explanation: Problem['explanation']): Problem {
    return { skill: 'area-perimeter', prompt: message(key, params), answer: numberAnswer(answer), explanation };
}

const PYTHAGOREAN_TRIPLES: readonly (readonly [number, number, number])[] = [
    [3, 4, 5],
    [5, 12, 13],
    [8, 15, 17],
    [7, 24, 25],
    [20, 21, 29],
];

export function pythagoras(rng: Rng, level: Level): Problem {
    const [a, b, c] = rng.pick(level === 1 ? PYTHAGOREAN_TRIPLES.slice(0, 2) : PYTHAGOREAN_TRIPLES);
    const scale = level === 3 ? between(rng, 2, 5) : 1;
    const [legA, legB, hypotenuse] = [a * scale, b * scale, c * scale];
    const findHypotenuse = level === 1 || rng.int(2) === 0;
    if (findHypotenuse) {
        return {
            skill: 'pythagoras',
            prompt: message('prompt.pythagoras-hypotenuse', { a: legA, b: legB }),
            answer: numberAnswer(hypotenuse),
            explanation: message('explain.pythagoras-hypotenuse', { a: legA, b: legB, sum: legA * legA + legB * legB, answer: hypotenuse }),
        };
    }
    return {
        skill: 'pythagoras',
        prompt: message('prompt.pythagoras-leg', { a: legA, c: hypotenuse }),
        answer: numberAnswer(legB),
        explanation: message('explain.pythagoras-leg', { a: legA, c: hypotenuse, difference: hypotenuse * hypotenuse - legA * legA, answer: legB }),
    };
}
