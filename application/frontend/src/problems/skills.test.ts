import { describe, expect, it } from 'vitest';
import de from '../locales/de.json';
import en from '../locales/en.json';
import { createRng } from '../core/rng';
import { evaluate, evaluateEquation } from './evaluator.test-support';
import { checkAnswer, levels, type Message, type Problem } from './problem';
import { createProblemSource } from './source';
import { MAX_GRADE, MIN_GRADE, getSkill, levelForGrade, presetForGrade, skills, skillsForGrade } from './skills';

const SAMPLES = 150;
const GRADE_SAMPLES = 40;
const MINUS = '\u2212';
const PLACEHOLDER = /\{(\w+)\}/g;

const catalogs: Record<string, Record<string, string>> = { de, en };

function sample(skillId: string, level: 1 | 2 | 3, seed: number): Problem {
    return getSkill(skillId).generate(createRng(seed), level);
}

function expressionOf(problem: Problem): string | null {
    const text = problem.prompt.params.expression;
    return typeof text === 'string' ? text : null;
}

function equationOf(problem: Problem): string | null {
    const text = problem.prompt.params.equation;
    return typeof text === 'string' ? text : null;
}

describe('skill tree', () => {
    it('has unique ids with a valid grade range', () => {
        const ids = skills.map((skill) => skill.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const skill of skills) {
            expect(skill.fromGrade).toBeGreaterThanOrEqual(MIN_GRADE);
            expect(skill.toGrade).toBeLessThanOrEqual(MAX_GRADE);
            expect(skill.fromGrade).toBeLessThanOrEqual(skill.toGrade);
        }
    });

    it('offers every grade at least three skills', () => {
        for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
            expect(skillsForGrade(grade).length, `grade ${grade}`).toBeGreaterThanOrEqual(3);
        }
    });

    it('gives every skill a name in both languages', () => {
        for (const skill of skills) {
            expect(de[`skill.${skill.id}` as keyof typeof de], skill.id).toBeTruthy();
            expect(en[`skill.${skill.id}` as keyof typeof en], skill.id).toBeTruthy();
        }
    });

    it('starts easy and ends hard inside a skill', () => {
        const skill = getSkill('order-of-operations');
        expect(levelForGrade(skill, skill.fromGrade)).toBe(1);
        expect(levelForGrade(skill, skill.toGrade)).toBe(3);
    });

    it('builds a preset for every grade from its own skills', () => {
        for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
            const preset = presetForGrade(grade);
            expect(preset.map((entry) => entry.skill)).toEqual(skillsForGrade(grade).map((skill) => skill.id));
        }
    });

    it('rejects an unknown skill', () => {
        expect(() => getSkill('unknown')).toThrow();
    });
});

describe.each(skills.map((skill) => [skill.id] as const))('generator %s', (skillId) => {
    it('is deterministic for a seed', () => {
        for (const level of levels) {
            expect(sample(skillId, level, 7)).toEqual(sample(skillId, level, 7));
        }
    });

    it('produces valid problems on every level', () => {
        for (const level of levels) {
            for (let seed = 1; seed <= SAMPLES; seed++) {
                const problem = sample(skillId, level, seed);
                expect(problem.skill).toBe(skillId);
                if (problem.answer.kind === 'number') {
                    expect(Number.isFinite(problem.answer.value), `seed ${seed}`).toBe(true);
                }
                expect(checkAnswer(problem.answer, answerText(problem)), `${skillId} level ${level} seed ${seed}`).toBe(true);
            }
        }
    });

    it('computes the answer of an expression independently', () => {
        for (const level of levels) {
            for (let seed = 1; seed <= SAMPLES; seed++) {
                const problem = sample(skillId, level, seed);
                const text = expressionOf(problem);
                if (text === null || problem.answer.kind !== 'number') continue;
                const expected = evaluate(text);
                expect(Math.abs(expected - problem.answer.value), `${text} (seed ${seed})`).toBeLessThan(1e-9);
            }
        }
    });

    it('solves its equation', () => {
        for (const level of levels) {
            for (let seed = 1; seed <= SAMPLES; seed++) {
                const problem = sample(skillId, level, seed);
                const text = equationOf(problem);
                if (text === null || problem.answer.kind !== 'number') continue;
                expect(Math.abs(evaluateEquation(text, problem.answer.value)), `${text} (seed ${seed})`).toBeLessThan(1e-9);
            }
        }
    });

    it('uses only existing texts with all their values', () => {
        for (const level of levels) {
            for (let seed = 1; seed <= SAMPLES; seed++) {
                const problem = sample(skillId, level, seed);
                for (const text of [problem.prompt, problem.explanation]) {
                    for (const locale of Object.keys(catalogs)) assertMessage(text, locale);
                }
            }
        }
    });
});

describe('answers that need a closer look', () => {
    it('keeps subtraction non-negative in the natural number skills', () => {
        const naturalSkills = ['sub-20', 'sub-100', 'sub-1000', 'sub-large'];
        for (const id of naturalSkills) {
            for (const level of levels) {
                for (let seed = 1; seed <= SAMPLES; seed++) {
                    const problem = sample(id, level, seed);
                    expect(problem.answer.kind === 'number' && problem.answer.value > 0, `${id} seed ${seed}`).toBe(true);
                }
            }
        }
    });

    it('keeps number-line results inside the grade range', () => {
        const limits: Record<string, number> = { 'add-20': 20, 'sub-20': 20, 'add-100': 100, 'add-1000': 1000 };
        for (const [id, limit] of Object.entries(limits)) {
            for (const level of levels) {
                for (let seed = 1; seed <= SAMPLES; seed++) {
                    const answer = sample(id, level, seed).answer;
                    expect(answer.kind === 'number' && answer.value <= limit, `${id} seed ${seed}`).toBe(true);
                }
            }
        }
    });

    it('uses whole results for percent and interest tasks', () => {
        for (const id of ['percent-rate', 'percent-base', 'interest-simple']) {
            for (const level of levels) {
                for (let seed = 1; seed <= SAMPLES; seed++) {
                    const answer = sample(id, level, seed).answer;
                    expect(answer.kind === 'number' && Number.isInteger(answer.value), `${id} seed ${seed}`).toBe(true);
                }
            }
        }
    });

    it('asks fraction simplification with a reduced answer', () => {
        for (let seed = 1; seed <= SAMPLES; seed++) {
            const answer = sample('fractions-simplify', 2, seed).answer;
            expect(answer.kind === 'fraction' && answer.mustBeReduced).toBe(true);
        }
    });

    it('writes the real minus sign in expressions', () => {
        const texts = Array.from({ length: SAMPLES }, (_, seed) => expressionOf(sample('negative-numbers', 2, seed + 1)) ?? '');
        expect(texts.some((text) => text.includes(MINUS))).toBe(true);
        expect(texts.every((text) => !text.includes('-'))).toBe(true);
    });
});

describe('problem source', () => {
    it('draws from the selected skills only', () => {
        const source = createProblemSource([{ skill: 'add-20', level: 1 }, { skill: 'times-tables', level: 2 }], createRng(3));
        for (let i = 0; i < GRADE_SAMPLES; i++) {
            expect(['add-20', 'times-tables']).toContain(source.next().skill);
        }
    });

    it('repeats for the same seed', () => {
        const selection = presetForGrade(5);
        const first = createProblemSource(selection, createRng(11));
        const second = createProblemSource(selection, createRng(11));
        for (let i = 0; i < GRADE_SAMPLES; i++) {
            expect(first.next()).toEqual(second.next());
        }
    });

    it('does not repeat a task right away', () => {
        const source = createProblemSource([{ skill: 'times-tables', level: 1 }], createRng(5));
        let previous = JSON.stringify(source.next().prompt);
        for (let i = 0; i < GRADE_SAMPLES; i++) {
            const current = JSON.stringify(source.next().prompt);
            expect(current).not.toBe(previous);
            previous = current;
        }
    });

    it('works for every grade preset', () => {
        for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
            const source = createProblemSource(presetForGrade(grade), createRng(grade));
            for (let i = 0; i < GRADE_SAMPLES; i++) source.next();
        }
    });

    it('fails without a skill', () => {
        expect(() => createProblemSource([], createRng(1))).toThrow();
    });
});

function answerText(problem: Problem): string {
    const answer = problem.answer;
    return answer.kind === 'number' ? String(answer.value) : `${answer.numerator}/${answer.denominator}`;
}

function assertMessage(text: Message, locale: string): void {
    const template = catalogs[locale][text.key];
    expect(template, `${locale}: ${text.key}`).toBeTruthy();
    for (const match of template.matchAll(PLACEHOLDER)) {
        expect(text.params, `${locale}: ${text.key} needs ${match[1]}`).toHaveProperty(match[1]);
    }
}
