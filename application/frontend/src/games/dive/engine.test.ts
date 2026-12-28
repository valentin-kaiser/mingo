import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createPrompts, DiveEngine, MAX_POINTS, METERS_PER_POINT, PROMPTS } from './engine';
import { parseExpression } from './expression';
import { expressionRarity, numberRarity } from './rarity';

const SEED = 5;
const GRADE = 4;
const NO_CROWD = (): number => 0;

function expression(text: string) {
    const parsed = parseExpression(text);
    if (parsed === null) throw new Error(`cannot parse ${text}`);
    return parsed;
}

describe('parseExpression', () => {
    it.each([
        { name: 'sum', text: '3+4', value: 7 },
        { name: 'precedence', text: '2+3*4', value: 14 },
        { name: 'brackets', text: '(2+3)*4', value: 20 },
        { name: 'school symbols', text: '12:4\u00d72\u22121', value: 5 },
        { name: 'decimal comma', text: '1,5*4', value: 6 },
    ])('reads $name', ({ text, value }) => {
        expect(expression(text).value).toBeCloseTo(value);
    });

    it.each(['', '3+', '(3+4', '3+4)', 'abc', '3/0', '2**3', 'alert(1)', '9999999*2'])('rejects %j', (text) => {
        expect(parseExpression(text)).toBeNull();
    });

    it('counts operators and brackets', () => {
        const parsed = expression('(2+3)*4');
        expect(parsed.operators).toEqual(['+', '*']);
        expect(parsed.hasBrackets).toBe(true);
    });
});

describe('rarity', () => {
    it('rates a table fact lower than a long mixed expression', () => {
        expect(expressionRarity(expression('4*6'))).toBeLessThan(expressionRarity(expression('(50-2)/2')));
        expect(expressionRarity(expression('(50-2)/2'))).toBeLessThan(expressionRarity(expression('7*8-3*10+(100-40)')));
    });

    it('gives padding the lowest rarity', () => {
        expect(expressionRarity(expression('24+0'))).toBe(expressionRarity(expression('4*6')));
        expect(expressionRarity(expression('24*1'))).toBe(expressionRarity(expression('4*6')));
        expect(expressionRarity(expression('24*5/5'))).toBe(expressionRarity(expression('4*6')));
        expect(expressionRarity(expression('24+7-7'))).toBe(expressionRarity(expression('4*6')));
    });

    it('rates round numbers as obvious', () => {
        expect(numberRarity(50)).toBeLessThan(numberRarity(47));
    });
});

describe('DiveEngine', () => {
    function firstExpressionTarget(engine: DiveEngine): number {
        return Number(engine.getPrompt().message.params.target);
    }

    it('creates the same prompts for the same seed', () => {
        const a = createPrompts(createRng(SEED), GRADE).map((prompt) => prompt.message);
        const b = createPrompts(createRng(SEED), GRADE).map((prompt) => prompt.message);
        expect(a).toEqual(b);
        expect(a).toHaveLength(PROMPTS);
    });

    it('scores a rare answer higher than an obvious one', () => {
        const obvious = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        const target = firstExpressionTarget(obvious);
        const rare = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        const easy = obvious.submit(`${target - 1}+1`);
        const hard = rare.submit(`(${target}-5)*2-${target - 10}`);
        expect(easy.kind).toBe('scored');
        expect(hard.kind).toBe('scored');
        if (easy.kind === 'scored' && hard.kind === 'scored') expect(hard.points).toBeGreaterThan(easy.points);
    });

    it('keeps the prompt open for unreadable text and a bare number', () => {
        const engine = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        const target = firstExpressionTarget(engine);
        expect(engine.submit('hello').kind).toBe('unreadable');
        expect(engine.submit(String(target)).kind).toBe('no-operator');
        expect(engine.getIndex()).toBe(0);
    });

    it('gives nothing for a wrong calculation and moves on', () => {
        const engine = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        const target = firstExpressionTarget(engine);
        expect(engine.submit(`${target}+1`).kind).toBe('wrong');
        expect(engine.getScore()).toBe(0);
        expect(engine.getIndex()).toBe(1);
    });

    it('lowers the points when others picked the same', () => {
        const alone = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        const crowded = new DiveEngine(createRng(SEED), GRADE, () => 3);
        const target = firstExpressionTarget(alone);
        const text = `(${target}+10)-10`;
        const first = alone.submit(text);
        const second = crowded.submit(text);
        if (first.kind !== 'scored' || second.kind !== 'scored') throw new Error('expected both to score');
        expect(second.points).toBeLessThan(first.points);
    });

    it('sinks ten metres per point and ends after all prompts', () => {
        const engine = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        for (let i = 0; i < PROMPTS; i++) engine.skip();
        expect(engine.isDone()).toBe(true);
        expect(engine.getDepth()).toBe(engine.getScore() * METERS_PER_POINT);
        expect(MAX_POINTS * PROMPTS * METERS_PER_POINT).toBe(7000);
    });

    it('only accepts correct numbers for property prompts', () => {
        const engine = new DiveEngine(createRng(SEED), GRADE, NO_CROWD);
        engine.skip();
        const prompt = engine.getPrompt();
        expect(prompt.kind).toBe('property');
        expect(prompt.evaluate('abc').kind).toBe('unreadable');
        const { low, high } = prompt.message.params;
        let found = false;
        for (let value = Number(low); value <= Number(high); value++) {
            if (prompt.evaluate(String(value)).kind === 'right') found = true;
        }
        expect(found).toBe(true);
        expect(prompt.evaluate(String(Number(high) + 1000)).kind).toBe('wrong');
    });
});
