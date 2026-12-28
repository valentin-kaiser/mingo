import type { Expression } from './expression';

export const MIN_RARITY = 0.05;

const EASY_FACT_RARITY = 0.1;
const SINGLE_STEP_RARITY = 0.3;
const MULTI_STEP_BASE = 0.4;
const EXTRA_STEP_RARITY = 0.15;
const MIXED_OPERATOR_RARITY = 0.1;
const BRACKET_RARITY = 0.1;
const BIG_OPERAND_RARITY = 0.1;
const BIG_OPERAND = 100;
const MAX_EASY_SUM = 20;
const MAX_EASY_FACTOR = 10;
const MAX_EASY_DIVIDEND = 100;
const ROUND_TEN_POPULARITY = 0.8;
const ROUND_FIVE_POPULARITY = 0.6;
const SMALL_NUMBER_POPULARITY = 0.6;
const SMALL_NUMBER = 12;
const REPEAT_DIGIT_POPULARITY = 0.5;
const DEFAULT_POPULARITY = 0.15;
const BIG_NUMBER_RARITY = 0.1;
const BIG_NUMBER = 200;

// expressionRarity guesses how seldom other people would write the same
// thing: plain table facts are obvious, long mixed expressions are not.
export function expressionRarity(expression: Expression): number {
    const steps = expression.operators.length;
    if (isPadding(expression)) return EASY_FACT_RARITY;
    if (steps === 1) return isEasyFact(expression) ? EASY_FACT_RARITY : SINGLE_STEP_RARITY;

    const distinct = new Set(expression.operators).size;
    const rarity =
        MULTI_STEP_BASE +
        EXTRA_STEP_RARITY * (steps - 2) +
        MIXED_OPERATOR_RARITY * (distinct - 1) +
        (expression.hasBrackets ? BRACKET_RARITY : 0) +
        (Math.max(...expression.operands) > BIG_OPERAND ? BIG_OPERAND_RARITY : 0);
    return Math.min(rarity, 1);
}

// numberRarity guesses how seldom a number is picked: round and small numbers
// are what everybody names first.
export function numberRarity(value: number): number {
    let popularity = DEFAULT_POPULARITY;
    if (value % 10 === 0) popularity = ROUND_TEN_POPULARITY;
    else if (value % 5 === 0) popularity = ROUND_FIVE_POPULARITY;
    else if (value <= SMALL_NUMBER) popularity = SMALL_NUMBER_POPULARITY;
    else if (value % 11 === 0) popularity = REPEAT_DIGIT_POPULARITY;
    const bonus = value > BIG_NUMBER ? BIG_NUMBER_RARITY : 0;
    return Math.min(Math.max(1 - popularity + bonus, MIN_RARITY), 1);
}

const ZERO_OPERAND = /(^|[^\d.])0($|[^\d.])/;
const CANCELLING_PAIR = /\*(\d+)\/\1(?!\d)|\/(\d+)\*\2(?!\d)|\+(\d+)-\3(?!\d)|-(\d+)\+\4(?!\d)/;
const ONE_FACTOR = /(^|[^\d.])1[*/]|[*/]1($|[^\d.])/;

// isPadding catches tricks such as 24+0, 24*1 or 24*5/5 that change nothing.
function isPadding(expression: Expression): boolean {
    return ZERO_OPERAND.test(expression.key) || ONE_FACTOR.test(expression.key) || CANCELLING_PAIR.test(expression.key);
}

function isEasyFact(expression: Expression): boolean {
    const [operator] = expression.operators;
    const [a, b] = expression.operands;
    if (operator === '+' || operator === '-') return Math.max(a, b) <= MAX_EASY_SUM;
    if (operator === '*') return Math.max(a, b) <= MAX_EASY_FACTOR;
    return a <= MAX_EASY_DIVIDEND && b <= MAX_EASY_FACTOR;
}
