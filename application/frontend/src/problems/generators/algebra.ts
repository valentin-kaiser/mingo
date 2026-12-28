import type { Rng } from '../../core/rng';
import type { Level, Problem } from '../problem';
import { between, message, MINUS, numberAnswer, retry, signed, superscript } from './helpers';

const MAX_POWER_VALUE = 100_000;

function expression(skill: string, text: string, answer: number, explanation: Problem['explanation']): Problem {
    return { skill, prompt: message('prompt.expression', { expression: text }), answer: numberAnswer(answer), explanation };
}

export function orderOfOperations(rng: Rng, level: Level): Problem {
    return retry(() => {
        const a = between(rng, 2, 9);
        const b = between(rng, 2, 9);
        const c = between(rng, 2, 9);
        const d = between(rng, 2, 9);
        const choice = rng.int(3);

        if (level === 1) {
            if (choice === 0) return steps(`${a} + ${b} × ${c}`, `${b} × ${c} = ${b * c}`, `${a} + ${b * c} = ${a + b * c}`, a + b * c);
            if (choice === 1) return steps(`${a} × ${b} + ${c}`, `${a} × ${b} = ${a * b}`, `${a * b} + ${c} = ${a * b + c}`, a * b + c);
            const first = a * 5;
            if (first <= b * c) return null;
            return steps(`${first} ${MINUS} ${b} × ${c}`, `${b} × ${c} = ${b * c}`, `${first} ${MINUS} ${b * c} = ${first - b * c}`, first - b * c);
        }
        if (level === 2) {
            if (choice === 0) return steps(`(${a} + ${b}) × ${c}`, `${a} + ${b} = ${a + b}`, `${a + b} × ${c} = ${(a + b) * c}`, (a + b) * c);
            if (choice === 1) {
                if (b <= c) return null;
                return steps(`${a} × (${b} ${MINUS} ${c})`, `${b} ${MINUS} ${c} = ${b - c}`, `${a} × ${b - c} = ${a * (b - c)}`, a * (b - c));
            }
            if (a + b * c <= d) return null;
            return steps(`${a} + ${b} × ${c} ${MINUS} ${d}`, `${b} × ${c} = ${b * c}`, `${a} + ${b * c} ${MINUS} ${d} = ${a + b * c - d}`, a + b * c - d);
        }
        if (choice === 0) {
            if (c <= d) return null;
            return steps(`(${a} + ${b}) × (${c} ${MINUS} ${d})`, `${a} + ${b} = ${a + b}; ${c} ${MINUS} ${d} = ${c - d}`, `${a + b} × ${c - d} = ${(a + b) * (c - d)}`, (a + b) * (c - d));
        }
        if (choice === 1) {
            if (a * b <= c * d) return null;
            return steps(`${a} × ${b} ${MINUS} ${c} × ${d}`, `${a} × ${b} = ${a * b}; ${c} × ${d} = ${c * d}`, `${a * b} ${MINUS} ${c * d} = ${a * b - c * d}`, a * b - c * d);
        }
        return steps(`${a} × ${b} + ${c} × ${d}`, `${a} × ${b} = ${a * b}; ${c} × ${d} = ${c * d}`, `${a * b} + ${c * d} = ${a * b + c * d}`, a * b + c * d);
    });
}

function steps(text: string, first: string, second: string, answer: number): Problem {
    return expression('order-of-operations', text, answer, message('explain.order-operations', { first, second }));
}

export function negativeNumbers(rng: Rng, level: Level): Problem {
    return retry(() => {
        const x = between(rng, 2, level === 1 ? 20 : 12);
        const y = between(rng, 2, level === 1 ? 20 : 12);
        const wrap = (value: number) => (value < 0 ? `(${signed(value)})` : String(value));

        if (level === 1) {
            if (rng.int(2) === 0) {
                if (x === y) return null;
                return signedExpression('explain.negative-add', `${signed(-x)} + ${y}`, -x + y);
            }
            if (x >= y) return null;
            return signedExpression('explain.negative-sub', `${x} ${MINUS} ${y}`, x - y);
        }
        if (level === 2) {
            const choice = rng.int(3);
            if (choice === 0) return signedExpression('explain.negative-sub', `${x} ${MINUS} ${wrap(-y)}`, x + y);
            if (choice === 1) return signedExpression('explain.negative-sub', `${signed(-x)} ${MINUS} ${y}`, -x - y);
            return signedExpression('explain.negative-add', `${signed(-x)} + ${wrap(-y)}`, -x - y);
        }
        const negativeFirst = rng.int(2) === 0;
        const negativeSecond = rng.int(2) === 0;
        if (!negativeFirst && !negativeSecond) return null;
        const first = negativeFirst ? -x : x;
        const second = negativeSecond ? -y : y;
        if (rng.int(2) === 0) {
            return signedExpression('explain.negative-mul', `${wrap(first)} × ${wrap(second)}`, first * second);
        }
        const dividend = first * Math.abs(second);
        return signedExpression('explain.negative-mul', `${wrap(dividend)} ÷ ${wrap(second)}`, dividend / second);
    });
}

function signedExpression(explanationKey: string, text: string, answer: number): Problem {
    return expression('negative-numbers', text, answer, message(explanationKey, { expression: text, answer }));
}

export function linearEquationSimple(rng: Rng, level: Level): Problem {
    const x = between(rng, 1, level === 1 ? 20 : 12);
    const a = between(rng, 2, 9);
    const equation = (text: string, step: string, answer: number): Problem => ({
        skill: 'linear-eq-simple',
        prompt: message('prompt.equation', { equation: text }),
        answer: numberAnswer(answer),
        explanation: message('explain.equation-simple', { step, answer }),
    });

    if (level === 1) {
        const shift = between(rng, 1, 20);
        return rng.int(2) === 0
            ? equation(`x + ${shift} = ${x + shift}`, `${MINUS}${shift}`, x)
            : equation(`x ${MINUS} ${shift} = ${x}`, `+${shift}`, x + shift);
    }
    if (level === 2) {
        return equation(`${a}x = ${a * x}`, `÷ ${a}`, x);
    }
    if (rng.int(2) === 0) {
        return equation(`x ÷ ${a} = ${x}`, `× ${a}`, x * a);
    }
    const total = between(rng, 10, 30);
    const answer = between(rng, 1, total - 1);
    return {
        skill: 'linear-eq-simple',
        prompt: message('prompt.equation', { equation: `${total} ${MINUS} x = ${total - answer}` }),
        answer: numberAnswer(answer),
        explanation: message('explain.equation-flip', { a: total, b: total - answer, answer }),
    };
}

export function linearEquations(rng: Rng, level: Level): Problem {
    const a = between(rng, 2, level === 1 ? 6 : 9);
    const b = between(rng, 1, level === 3 ? 30 : 20);
    const x = level === 1 ? between(rng, 1, 10) : between(rng, -10, 10) || 1;
    const plus = rng.int(2) === 0;
    const right = plus ? a * x + b : a * x - b;
    const equation = `${a}x ${plus ? '+' : MINUS} ${b} = ${signed(right)}`;
    return {
        skill: 'linear-equations',
        prompt: message('prompt.equation', { equation }),
        answer: numberAnswer(x),
        explanation: message(plus ? 'explain.equation-linear-plus' : 'explain.equation-linear-minus', {
            a,
            b,
            rhs: plus ? right - b : right + b,
            answer: x,
        }),
    };
}

export function linearEquationsTwoSided(rng: Rng, level: Level): Problem {
    return retry(() => {
        const c = between(rng, 1, level === 3 ? 9 : 5);
        const a = c + between(rng, 1, level === 3 ? 9 : 6);
        const x = level === 1 ? between(rng, 1, 10) : between(rng, -10, 10) || 1;
        const b = between(rng, 1, 20);
        const d = (a - c) * x + b;
        if (d < 1) return null;
        return {
            skill: 'linear-equations-two-sided',
            prompt: message('prompt.equation', { equation: `${a}x + ${b} = ${c}x + ${d}` }),
            answer: numberAnswer(x),
            explanation: message('explain.equation-both-sides', { diffX: a - c, diffC: d - b, answer: x }),
        };
    });
}

export function powers(rng: Rng, level: Level): Problem {
    return retry(() => {
        const magnitude = level === 1 ? between(rng, 2, 5) : between(rng, 2, 10);
        const exponent = level === 1 ? between(rng, 2, 3) : between(rng, 2, level === 2 ? 4 : 5);
        const base = level === 3 && rng.int(2) === 0 ? -magnitude : magnitude;
        const value = Math.pow(base, exponent);
        if (Math.abs(value) > MAX_POWER_VALUE) return null;
        const wrapped = base < 0 ? `(${signed(base)})` : String(base);
        return expression(
            'powers',
            `${wrapped}${superscript(exponent)}`,
            value,
            message('explain.power', { product: Array(exponent).fill(wrapped).join(' × '), answer: value }),
        );
    });
}

export function squareRoots(rng: Rng, level: Level): Problem {
    if (level === 3) {
        const r1 = between(rng, 2, 12);
        const r2 = between(rng, 2, 9);
        const sum = rng.int(2) === 0;
        const answer = sum ? r1 + r2 : r1 * r2;
        return expression(
            'square-roots',
            `√${r1 * r1} ${sum ? '+' : '×'} √${r2 * r2}`,
            answer,
            message('explain.square-root-parts', { a: r1, b: r2, operator: sum ? '+' : '×', answer }),
        );
    }
    const root = level === 1 ? between(rng, 2, 12) : between(rng, 13, 25);
    return expression('square-roots', `√${root * root}`, root, message('explain.square-root', { n: root * root, answer: root }));
}

export function powerProducts(rng: Rng, level: Level): Problem {
    if (level === 3) {
        const base = between(rng, 2, 3);
        const inner = between(rng, 2, 3);
        const outer = between(rng, 2, 3);
        return expression(
            'power-products',
            `(${base}${superscript(inner)})${superscript(outer)}`,
            Math.pow(base, inner * outer),
            message('explain.power-power', { base, product: inner * outer, answer: Math.pow(base, inner * outer) }),
        );
    }
    const base = between(rng, 2, 5);
    const first = between(rng, 2, 4);
    const second = between(rng, 2, 4);
    if (level === 1) {
        return expression(
            'power-products',
            `${base}${superscript(first)} × ${base}${superscript(second)}`,
            Math.pow(base, first + second),
            message('explain.power-product', { base, sum: first + second, answer: Math.pow(base, first + second) }),
        );
    }
    const high = Math.max(first, second) + 1;
    const low = Math.min(first, second);
    return expression(
        'power-products',
        `${base}${superscript(high)} ÷ ${base}${superscript(low)}`,
        Math.pow(base, high - low),
        message('explain.power-quotient', { base, diff: high - low, answer: Math.pow(base, high - low) }),
    );
}
