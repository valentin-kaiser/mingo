import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createDefaultSettings, type Settings } from '../../core/settings';
import { enumerateExercises } from '../../problems/exercise';
import { Deck } from './deck';

const testSeed = 7;
const testRange = 6;

function settingsWith(overrides: Partial<Settings>): Settings {
    return { ...createDefaultSettings(), maxRange: testRange, ...overrides };
}

function drainAnswers(deck: Deck): number[] {
    const answers: number[] = [];
    for (let exercise = deck.next(); exercise; exercise = deck.next()) {
        answers.push(exercise.answer);
    }
    return answers;
}

describe('Deck', () => {
    it('keeps an empty collection empty', () => {
        const deck = new Deck([]);
        expect(deck.remaining()).toBe(0);
        expect(deck.next()).toBeNull();
    });

    it('contains one exercise per distinct answer without duplicates', () => {
        const settings = settingsWith({ duplicates: false });
        const distinct = new Set(enumerateExercises(settings).map((e) => e.answer));
        const answers = drainAnswers(Deck.build(settings, createRng(testSeed)));
        expect(answers).toHaveLength(distinct.size);
        expect(new Set(answers).size).toBe(distinct.size);
    });

    it('contains every exercise with duplicates', () => {
        const settings = settingsWith({ duplicates: true });
        const deck = Deck.build(settings, createRng(testSeed));
        expect(deck.remaining()).toBe(enumerateExercises(settings).length);
    });

    it('is reproducible for the same seed', () => {
        const settings = settingsWith({});
        const a = drainAnswers(Deck.build(settings, createRng(testSeed)));
        const b = drainAnswers(Deck.build(settings, createRng(testSeed)));
        expect(a).toEqual(b);
    });

    it('serializes with a collection property for stored rounds', () => {
        const deck = Deck.build(settingsWith({}), createRng(testSeed));
        const stored = JSON.parse(JSON.stringify(deck)) as { collection: unknown[] };
        expect(stored.collection).toHaveLength(deck.remaining());
    });
});
