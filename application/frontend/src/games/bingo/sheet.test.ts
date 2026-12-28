import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createDefaultSettings } from '../../core/settings';
import { generateSheet } from './sheet';

const testSeed = 11;
const bigRange = 20;
const tinyRange = 2;
const gridSize = 5;

describe('generateSheet', () => {
    it('fills the grid with distinct non-zero answers', () => {
        const settings = { ...createDefaultSettings(), maxRange: bigRange };
        const result = generateSheet(gridSize, settings, createRng(testSeed));
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const answers = result.grid.flat().map((cell) => cell.answer);
        expect(result.grid).toHaveLength(gridSize);
        expect(answers).toHaveLength(gridSize * gridSize);
        expect(new Set(answers).size).toBe(answers.length);
        expect(answers).not.toContain(0);
    });

    it('reports when the pool is too small', () => {
        const settings = { ...createDefaultSettings(), maxRange: tinyRange, operations: ['+' as const] };
        const result = generateSheet(gridSize, settings, createRng(testSeed));
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.needed).toBe(gridSize * gridSize);
        expect(result.found).toBeLessThan(result.needed);
    });

    it('is reproducible for the same seed', () => {
        const settings = { ...createDefaultSettings(), maxRange: bigRange };
        const a = generateSheet(gridSize, settings, createRng(testSeed));
        const b = generateSheet(gridSize, settings, createRng(testSeed));
        expect(a).toEqual(b);
    });
});
