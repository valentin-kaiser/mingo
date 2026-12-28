import type { Rng } from '../core/rng';
import { divisionTables, add100, add1000, add20, addLarge, divideDigits, missingAddend, multiplyDigits, sub100, sub1000, sub20, subLarge, times2510, timesTables } from './generators/natural';
import { decimalsAddSub, decimalsMulDiv, fractionsAdd, fractionsMul, fractionsSimplify } from './generators/fractions';
import { linearEquations, linearEquationsTwoSided, linearEquationSimple, negativeNumbers, orderOfOperations, powerProducts, powers, squareRoots } from './generators/algebra';
import { areaPerimeter, interestCompound, interestSimple, percentBase, percentChange, percentOf, percentRate, pythagoras } from './generators/applied';
import type { Level, Problem } from './problem';

export const MIN_GRADE = 1;
export const MAX_GRADE = 10;

export interface Skill {
    id: string;
    fromGrade: number;
    toGrade: number;
    generate(rng: Rng, level: Level): Problem;
}

// SkillSelection is one skill with the level the player or teacher chose.
export interface SkillSelection {
    skill: string;
    level: Level;
}

// The skill tree. A skill is taught from fromGrade to toGrade; the level of
// a grade inside that range is derived in levelForGrade.
export const skills: readonly Skill[] = [
    { id: 'add-20', fromGrade: 1, toGrade: 1, generate: add20 },
    { id: 'sub-20', fromGrade: 1, toGrade: 1, generate: sub20 },
    { id: 'missing-addend', fromGrade: 1, toGrade: 2, generate: missingAddend },
    { id: 'add-100', fromGrade: 2, toGrade: 2, generate: add100 },
    { id: 'sub-100', fromGrade: 2, toGrade: 2, generate: sub100 },
    { id: 'times-2-5-10', fromGrade: 2, toGrade: 3, generate: times2510 },
    { id: 'add-1000', fromGrade: 3, toGrade: 3, generate: add1000 },
    { id: 'sub-1000', fromGrade: 3, toGrade: 3, generate: sub1000 },
    { id: 'times-tables', fromGrade: 3, toGrade: 4, generate: timesTables },
    { id: 'division-tables', fromGrade: 3, toGrade: 4, generate: divisionTables },
    { id: 'add-large', fromGrade: 4, toGrade: 5, generate: addLarge },
    { id: 'sub-large', fromGrade: 4, toGrade: 5, generate: subLarge },
    { id: 'multiply-digits', fromGrade: 4, toGrade: 5, generate: multiplyDigits },
    { id: 'divide-digits', fromGrade: 4, toGrade: 5, generate: divideDigits },
    { id: 'order-of-operations', fromGrade: 5, toGrade: 7, generate: orderOfOperations },
    { id: 'decimals-add-sub', fromGrade: 5, toGrade: 6, generate: decimalsAddSub },
    { id: 'fractions-simplify', fromGrade: 5, toGrade: 6, generate: fractionsSimplify },
    { id: 'fractions-add', fromGrade: 5, toGrade: 7, generate: fractionsAdd },
    { id: 'fractions-mul', fromGrade: 6, toGrade: 7, generate: fractionsMul },
    { id: 'decimals-mul-div', fromGrade: 6, toGrade: 7, generate: decimalsMulDiv },
    { id: 'percent-of', fromGrade: 6, toGrade: 7, generate: percentOf },
    { id: 'negative-numbers', fromGrade: 6, toGrade: 8, generate: negativeNumbers },
    { id: 'linear-eq-simple', fromGrade: 6, toGrade: 7, generate: linearEquationSimple },
    { id: 'area-perimeter', fromGrade: 6, toGrade: 8, generate: areaPerimeter },
    { id: 'percent-rate', fromGrade: 7, toGrade: 8, generate: percentRate },
    { id: 'percent-base', fromGrade: 7, toGrade: 8, generate: percentBase },
    { id: 'interest-simple', fromGrade: 7, toGrade: 8, generate: interestSimple },
    { id: 'linear-equations', fromGrade: 8, toGrade: 9, generate: linearEquations },
    { id: 'powers', fromGrade: 8, toGrade: 9, generate: powers },
    { id: 'percent-change', fromGrade: 8, toGrade: 10, generate: percentChange },
    { id: 'square-roots', fromGrade: 9, toGrade: 10, generate: squareRoots },
    { id: 'linear-equations-two-sided', fromGrade: 9, toGrade: 10, generate: linearEquationsTwoSided },
    { id: 'interest-compound', fromGrade: 9, toGrade: 10, generate: interestCompound },
    { id: 'pythagoras', fromGrade: 9, toGrade: 10, generate: pythagoras },
    { id: 'power-products', fromGrade: 10, toGrade: 10, generate: powerProducts },
];

const LOWER_THIRD = 1 / 3;
const UPPER_THIRD = 2 / 3;

export function getSkill(id: string): Skill {
    const skill = skills.find((candidate) => candidate.id === id);
    if (!skill) throw new Error(`finding skill ${id} failed`);
    return skill;
}

export function skillsForGrade(grade: number): Skill[] {
    return skills.filter((skill) => skill.fromGrade <= grade && grade <= skill.toGrade);
}

// levelForGrade picks the level of a skill for a grade: the first year of a
// skill starts easy, the last year is the hardest form.
export function levelForGrade(skill: Skill, grade: number): Level {
    if (skill.fromGrade === skill.toGrade) return 2;
    const position = (grade - skill.fromGrade) / (skill.toGrade - skill.fromGrade);
    return position < LOWER_THIRD ? 1 : position > UPPER_THIRD ? 3 : 2;
}

// presetForGrade is the selection a class of that grade starts with.
export function presetForGrade(grade: number): SkillSelection[] {
    return skillsForGrade(grade).map((skill) => ({ skill: skill.id, level: levelForGrade(skill, grade) }));
}
