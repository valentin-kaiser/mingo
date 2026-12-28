import type { Rng } from '../../core/rng';
import type { Message } from '../../problems/problem';
import { parseExpression } from './expression';
import { expressionRarity, numberRarity } from './rarity';

export const PROMPTS = 7;
export const MAX_POINTS = 100;
export const METERS_PER_POINT = 10;
export const MIN_POINTS = 5;

const MIN_PROPERTY_SOLUTIONS = 3;
const MAX_WIDENINGS = 6;
const MAX_NUMBER_DIGITS = 7;
const FIRST_SQUARE_GRADE = 4;
const FIRST_PRIME_GRADE = 5;
const FIRST_DIGIT_SUM_GRADE = 3;
const SMALL_GRADE = 2;
const MIDDLE_GRADE = 4;
const UPPER_GRADE = 6;
const TARGET_RANGES = { small: [6, 20], middle: [12, 100], upper: [24, 200], high: [40, 500] } as const;
const SPREAD_START = 6;
const MAX_DIVISOR = 9;
const MIN_DIVISOR = 2;
const MAX_DIGIT_SUM = 18;
const MIN_DIGIT_SUM = 6;
const PRIME_CEILING = 100;

export type Verdict =
    // The text is not a usable answer; the player may try again.
    | { kind: 'unreadable' }
    // A number alone is no calculation.
    | { kind: 'no-operator' }
    | { kind: 'wrong' }
    | { kind: 'scored'; points: number; rarity: number; crowd: number };

export interface DivePrompt {
    kind: 'expression' | 'property';
    message: Message;
    // evaluate returns the key of a correct answer with its model rarity, or null.
    evaluate(text: string): Evaluation;
}

type Evaluation = { kind: 'unreadable' } | { kind: 'no-operator' } | { kind: 'wrong' } | { kind: 'right'; key: string; rarity: number };

// DiveEngine runs one dive: a fixed number of prompts where the rarer the
// answer, the more points and the deeper the dive.
export class DiveEngine {
    private readonly prompts: DivePrompt[];
    private readonly chosen: string[] = [];
    private index = 0;
    private score = 0;

    constructor(
        rng: Rng,
        grade: number,
        private readonly othersWith: (pick: string) => number,
    ) {
        this.prompts = createPrompts(rng, grade);
    }

    getPrompt(): DivePrompt {
        return this.prompts[Math.min(this.index, PROMPTS - 1)];
    }

    getIndex(): number {
        return this.index;
    }

    getScore(): number {
        return this.score;
    }

    getDepth(): number {
        return this.score * METERS_PER_POINT;
    }

    picks(): string[] {
        return [...this.chosen];
    }

    isDone(): boolean {
        return this.index >= PROMPTS;
    }

    // submit scores an answer. Only a readable answer ends the prompt.
    submit(text: string): Verdict {
        if (this.isDone()) return { kind: 'wrong' };
        const result = this.getPrompt().evaluate(text);
        if (result.kind === 'unreadable' || result.kind === 'no-operator') return { kind: result.kind };
        if (result.kind === 'wrong') {
            this.index++;
            return { kind: 'wrong' };
        }
        const pick = `${this.index}|${result.key}`;
        const crowd = this.othersWith(pick);
        const points = Math.max(Math.round((MAX_POINTS * result.rarity) / (1 + crowd)), MIN_POINTS);
        this.chosen.push(pick);
        this.score += points;
        this.index++;
        return { kind: 'scored', points, rarity: result.rarity, crowd };
    }

    // skip ends the prompt without an answer, for example when the time is up.
    skip(): void {
        if (!this.isDone()) this.index++;
    }
}

export function createPrompts(rng: Rng, grade: number): DivePrompt[] {
    const prompts: DivePrompt[] = [];
    for (let i = 0; i < PROMPTS; i++) {
        prompts.push(i % 2 === 0 ? expressionPrompt(rng, grade) : propertyPrompt(rng, grade));
    }
    return prompts;
}

function expressionPrompt(rng: Rng, grade: number): DivePrompt {
    const [low, high] = targetRange(grade);
    const target = low + rng.int(high - low + 1);
    return {
        kind: 'expression',
        message: { key: 'dive.prompt-expression', params: { target } },
        evaluate(text) {
            const expression = parseExpression(text);
            if (expression === null) return { kind: 'unreadable' };
            if (expression.operators.length === 0) return { kind: 'no-operator' };
            if (Math.abs(expression.value - target) > Number.EPSILON * Math.max(target, 1) * 8) return { kind: 'wrong' };
            return { kind: 'right', key: expression.key, rarity: expressionRarity(expression) };
        },
    };
}

function targetRange(grade: number): readonly [number, number] {
    if (grade <= SMALL_GRADE) return TARGET_RANGES.small;
    if (grade <= MIDDLE_GRADE) return TARGET_RANGES.middle;
    if (grade <= UPPER_GRADE) return TARGET_RANGES.upper;
    return TARGET_RANGES.high;
}

interface Property {
    key: string;
    accepts(value: number): boolean;
    params: Record<string, number>;
}

function propertyPrompt(rng: Rng, grade: number): DivePrompt {
    const property = pickProperty(rng, grade);
    const [low, high] = pickRange(rng, grade, property);
    return {
        kind: 'property',
        message: { key: property.key, params: { ...property.params, low, high } },
        evaluate(text) {
            const trimmed = text.trim();
            const pattern = new RegExp(`^\\d{1,${MAX_NUMBER_DIGITS}}$`);
            if (!pattern.test(trimmed)) return { kind: 'unreadable' };
            const value = Number(trimmed);
            if (value < low || value > high || !property.accepts(value)) return { kind: 'wrong' };
            return { kind: 'right', key: String(value), rarity: numberRarity(value) };
        },
    };
}

function pickProperty(rng: Rng, grade: number): Property {
    const options: Property[] = [];
    const divisor = MIN_DIVISOR + rng.int(MAX_DIVISOR - MIN_DIVISOR + 1);
    options.push({ key: 'dive.prompt-multiple', params: { divisor }, accepts: (value) => value % divisor === 0 });
    if (grade >= FIRST_SQUARE_GRADE) {
        options.push({ key: 'dive.prompt-square', params: {}, accepts: (value) => Number.isInteger(Math.sqrt(value)) });
    }
    if (grade >= FIRST_PRIME_GRADE) {
        options.push({ key: 'dive.prompt-prime', params: {}, accepts: isPrime });
    }
    if (grade >= FIRST_DIGIT_SUM_GRADE) {
        const sum = MIN_DIGIT_SUM + rng.int(MAX_DIGIT_SUM - MIN_DIGIT_SUM + 1);
        options.push({ key: 'dive.prompt-digit-sum', params: { sum }, accepts: (value) => digitSum(value) === sum });
    }
    return rng.pick(options);
}

// pickRange widens the range until it holds enough correct numbers to choose from.
function pickRange(rng: Rng, grade: number, property: Property): readonly [number, number] {
    const [, ceiling] = targetRange(grade);
    const limit = property.key === 'dive.prompt-prime' ? Math.min(ceiling, PRIME_CEILING) : ceiling;
    let spread = SPREAD_START;
    let low = 1;
    let high = spread * 2;
    for (let attempt = 0; attempt <= MAX_WIDENINGS; attempt++) {
        const middle = 1 + rng.int(limit);
        low = Math.max(1, middle - spread);
        high = middle + spread;
        if (countMatches(property, low, high) >= MIN_PROPERTY_SOLUTIONS) return [low, high];
        spread *= 2;
    }
    return [1, Math.max(high, limit)];
}

function countMatches(property: Property, low: number, high: number): number {
    let count = 0;
    for (let value = low; value <= high; value++) {
        if (property.accepts(value)) count++;
    }
    return count;
}

function isPrime(value: number): boolean {
    if (value < 2) return false;
    for (let divisor = 2; divisor * divisor <= value; divisor++) {
        if (value % divisor === 0) return false;
    }
    return true;
}

function digitSum(value: number): number {
    return String(value)
        .split('')
        .reduce((sum, digit) => sum + Number(digit), 0);
}
