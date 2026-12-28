import type { Rng } from '../../core/rng';
import type { Params } from '../../core/i18n';

export const ROUNDS = 5;
export const MAX_CLUES = 12;
export const BASE_POINTS = 300;
export const WRONG_PENALTY = 60;
export const MIN_POINTS = 50;
const DIGITS = 10;
const DIVISORS = [3, 4, 5, 6, 8, 9];

export interface Clue {
    key: string;
    params: Params;
    holds: (code: number[]) => boolean;
}

export interface Puzzle {
    code: number[];
    clues: Clue[];
}

// digitCount grows with the grade: two digits at first, four in the upper grades.
export function digitCount(grade: number): number {
    if (grade <= 3) return 2;
    return grade <= 6 ? 3 : 4;
}

export function toNumber(code: number[]): number {
    return code.reduce((value, digit) => value * DIGITS + digit, 0);
}

function allCodes(length: number): number[][] {
    const first = DIGITS ** (length - 1);
    const codes: number[][] = [];
    for (let value = first; value < first * DIGITS; value++) {
        codes.push(String(value).split('').map(Number));
    }
    return codes;
}

// candidates lists every clue that is true for the code, so a puzzle only
// ever shows true statements.
function candidates(code: number[]): Clue[] {
    const list: Clue[] = [];
    const sum = code.reduce((total, digit) => total + digit, 0);
    list.push({ key: 'code.clue-sum', params: { sum }, holds: (c) => c.reduce((t, d) => t + d, 0) === sum });
    for (let i = 0; i < code.length; i++) {
        const even = code[i] % 2 === 0;
        list.push({ key: even ? 'code.clue-even' : 'code.clue-odd', params: { pos: i + 1 }, holds: (c) => c[i] % 2 === code[i] % 2 });
        for (let j = i + 1; j < code.length; j++) {
            const a = i + 1;
            const b = j + 1;
            if (code[i] !== code[j]) {
                const [big, small] = code[i] > code[j] ? [i, j] : [j, i];
                list.push({ key: 'code.clue-greater', params: { a: big + 1, b: small + 1 }, holds: (c) => c[big] > c[small] });
            }
            const pair = code[i] + code[j];
            list.push({ key: 'code.clue-pair-sum', params: { a, b, sum: pair }, holds: (c) => c[i] + c[j] === pair });
            const diff = Math.abs(code[i] - code[j]);
            list.push({ key: 'code.clue-diff', params: { a, b, diff }, holds: (c) => Math.abs(c[i] - c[j]) === diff });
        }
    }
    const number = toNumber(code);
    for (const k of DIVISORS) {
        if (number % k === 0) list.push({ key: 'code.clue-divisible', params: { k }, holds: (c) => toNumber(c) % k === 0 });
    }
    return list;
}

// createPuzzle picks a secret code and adds true clues until exactly one code
// is left that fits all of them.
export function createPuzzle(length: number, rng: Rng): Puzzle {
    const all = allCodes(length);
    const code = rng.pick(all);
    const pool = rng.shuffle(candidates(code));
    const clues: Clue[] = [];
    let left = all;
    for (const clue of pool) {
        if (left.length === 1 || clues.length >= MAX_CLUES) break;
        const next = left.filter((entry) => clue.holds(entry));
        if (next.length === left.length) continue;
        clues.push(clue);
        left = next;
    }
    for (let i = 0; left.length > 1; i++) {
        const digit = code[i];
        const pos = i + 1;
        clues.push({ key: 'code.clue-digit', params: { pos, digit }, holds: (c) => c[i] === digit });
        left = left.filter((entry) => entry[i] === digit);
    }
    return { code, clues };
}

export interface GuessResult {
    // How many digits are on the right place.
    right: number;
    correct: boolean;
}

export interface Stats {
    score: number;
    round: number;
    rounds: number;
    wrong: number;
}

// CodeEngine is the code breaker: find the secret number from the clues. A
// wrong guess only tells how many digits are in place.
export class CodeEngine {
    private puzzle: Puzzle;
    private score = 0;
    private round = 1;
    private wrong = 0;
    private ended = false;

    constructor(
        private readonly length: number,
        private readonly rng: Rng,
    ) {
        this.puzzle = createPuzzle(length, rng);
    }

    getClues(): readonly Clue[] {
        return this.puzzle.clues;
    }

    getLength(): number {
        return this.length;
    }

    getStats(): Stats {
        return { score: this.score, round: this.round, rounds: ROUNDS, wrong: this.wrong };
    }

    isDone(): boolean {
        return this.ended;
    }

    // secret is revealed to the player only after they gave up a puzzle.
    secret(): number[] {
        return this.puzzle.code;
    }

    guess(text: string): GuessResult | null {
        if (this.ended || !new RegExp(`^\\d{${this.length}}$`).test(text)) return null;
        const digits = text.split('').map(Number);
        const right = digits.filter((digit, i) => digit === this.puzzle.code[i]).length;
        if (right < this.length) {
            this.wrong++;
            return { right, correct: false };
        }
        this.score += Math.max(BASE_POINTS - WRONG_PENALTY * this.wrong, MIN_POINTS);
        this.wrong = 0;
        if (this.round === ROUNDS) this.ended = true;
        else {
            this.round++;
            this.puzzle = createPuzzle(this.length, this.rng);
        }
        return { right, correct: true };
    }
}
