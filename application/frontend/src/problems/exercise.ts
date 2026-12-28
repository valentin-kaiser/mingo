import type { Settings } from '../core/settings';

export type Operator = '+' | '-' | '*' | '/';

export interface Exercise {
    expression: string;
    operation: Operator;
    answer: number;
    a: number;
    b: number;
}

const decimalPrecision = 100;
const validOperations: readonly string[] = ['+', '-', '*', '/'];

const operatorSymbols: Record<Operator, string> = {
    '+': '+',
    '-': '-',
    '*': '×',
    '/': '÷',
};

// enumerateExercises returns every exercise the settings allow, ordered by a, b
// and operator. It is the single source for decks and bingo sheets.
export function enumerateExercises(settings: Settings): Exercise[] {
    const all: Exercise[] = [];
    for (let a = 1; a <= settings.maxRange; a++) {
        for (let b = 1; b <= settings.maxRange; b++) {
            for (const operation of settings.operations) {
                const answer = solve(operation, a, b, settings);
                if (answer === undefined) continue;
                all.push({
                    expression: `${a} ${operatorSymbols[operation]} ${b}`,
                    operation,
                    answer,
                    a,
                    b,
                });
            }
        }
    }
    return all;
}

// solve returns the result, or undefined when the settings exclude the exercise.
function solve(operation: Operator, a: number, b: number, settings: Settings): number | undefined {
    switch (operation) {
        case '+':
            return a + b;
        case '-':
            if (settings.noNegative && b > a) return undefined;
            return a - b;
        case '*':
            return a * b;
        case '/':
            if (settings.wholeDivision && a % b !== 0) return undefined;
            return Math.round((a / b) * decimalPrecision) / decimalPrecision;
    }
}

// parseExercise validates an exercise from untrusted data such as storage.
export function parseExercise(raw: unknown): Exercise | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const data = raw as Record<string, unknown>;
    if (
        typeof data.expression !== 'string' ||
        typeof data.operation !== 'string' ||
        !validOperations.includes(data.operation) ||
        !Number.isFinite(data.answer) ||
        !Number.isFinite(data.a) ||
        !Number.isFinite(data.b)
    ) {
        return null;
    }
    return {
        expression: data.expression,
        operation: data.operation as Operator,
        answer: data.answer as number,
        a: data.a as number,
        b: data.b as number,
    };
}
