import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { FLASH_WINDOW_MS, FlashLimiter, MAX_FLASHES_PER_WINDOW } from './flash-limiter';

const testSeed = 3;
const attempts = 2000;
const maxGapMs = 400;
const justOverWindowMs = FLASH_WINDOW_MS + 1;

describe('FlashLimiter', () => {
    it('allows the first flashes', () => {
        const limiter = new FlashLimiter();
        for (let i = 0; i < MAX_FLASHES_PER_WINDOW; i++) {
            expect(limiter.allow(0)).toBe(true);
        }
    });

    it('blocks further flashes inside the window', () => {
        const limiter = new FlashLimiter();
        for (let i = 0; i < MAX_FLASHES_PER_WINDOW; i++) limiter.allow(0);
        expect(limiter.allow(FLASH_WINDOW_MS - 1)).toBe(false);
    });

    it('allows flashes again after the window', () => {
        const limiter = new FlashLimiter();
        for (let i = 0; i < MAX_FLASHES_PER_WINDOW; i++) limiter.allow(0);
        expect(limiter.allow(justOverWindowMs)).toBe(true);
    });

    it('never lets more than three flashes through in any second', () => {
        const rng = createRng(testSeed);
        const limiter = new FlashLimiter();
        const accepted: number[] = [];
        let now = 0;
        for (let i = 0; i < attempts; i++) {
            now += rng.int(maxGapMs);
            if (limiter.allow(now)) accepted.push(now);
        }
        for (const start of accepted) {
            const inWindow = accepted.filter((time) => time >= start && time < start + FLASH_WINDOW_MS);
            expect(inWindow.length).toBeLessThan(3);
        }
    });
});
