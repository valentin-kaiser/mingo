import { describe, expect, it } from 'vitest';
import { createRng, randomSeed, seedFromString } from './rng';

const testSeed = 42;
const sampleSize = 1000;
const listSize = 20;

describe('createRng', () => {
    it('produces the same sequence for the same seed', () => {
        const a = createRng(testSeed);
        const b = createRng(testSeed);
        for (let i = 0; i < sampleSize; i++) {
            expect(a.next()).toBe(b.next());
        }
    });

    it('produces different sequences for different seeds', () => {
        const a = createRng(testSeed);
        const b = createRng(testSeed + 1);
        expect(a.next()).not.toBe(b.next());
    });

    it('keeps next() within [0, 1)', () => {
        const rng = createRng(testSeed);
        for (let i = 0; i < sampleSize; i++) {
            const value = rng.next();
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThan(1);
        }
    });

    it('keeps int() within [0, max)', () => {
        const rng = createRng(testSeed);
        const max = 7;
        for (let i = 0; i < sampleSize; i++) {
            const value = rng.int(max);
            expect(Number.isInteger(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThan(max);
        }
    });

    it('shuffles without losing or duplicating elements', () => {
        const rng = createRng(testSeed);
        const items = Array.from({ length: listSize }, (_, i) => i);
        const shuffled = rng.shuffle([...items]);
        expect([...shuffled].sort((x, y) => x - y)).toEqual(items);
        expect(shuffled).not.toEqual(items);
    });

    it('shuffles reproducibly', () => {
        const items = Array.from({ length: listSize }, (_, i) => i);
        const a = createRng(testSeed).shuffle([...items]);
        const b = createRng(testSeed).shuffle([...items]);
        expect(a).toEqual(b);
    });

    it('picks an element of the list', () => {
        const rng = createRng(testSeed);
        const items = ['a', 'b', 'c'];
        for (let i = 0; i < sampleSize; i++) {
            expect(items).toContain(rng.pick(items));
        }
    });

    it('rejects picking from an empty list', () => {
        expect(() => createRng(testSeed).pick([])).toThrow();
    });
});

describe('seedFromString', () => {
    it('is stable for the same text', () => {
        expect(seedFromString('2026-12-28')).toBe(seedFromString('2026-12-28'));
    });

    it('differs for different texts', () => {
        expect(seedFromString('2026-12-28')).not.toBe(seedFromString('2026-12-29'));
    });
});

describe('randomSeed', () => {
    it('returns an unsigned 32 bit integer', () => {
        const seed = randomSeed();
        expect(Number.isInteger(seed)).toBe(true);
        expect(seed).toBeGreaterThanOrEqual(0);
    });
});
