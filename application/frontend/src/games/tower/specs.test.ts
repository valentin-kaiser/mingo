import { describe, expect, it } from 'vitest';
import { enemyHp, enemyKinds, towerSpecs, waveEnemies } from './specs';

const LAST_WAVE = 5;
const SHOTS_TO_KILL_A_GRUNT = 3;

describe('enemy health', () => {
    it('needs several arrow shots for even the first grunt', () => {
        expect(enemyHp('grunt', 1)).toBeGreaterThanOrEqual(towerSpecs.arrow.damage * SHOTS_TO_KILL_A_GRUNT);
    });

    it('grows with every wave for every kind', () => {
        for (const kind of enemyKinds) {
            expect(enemyHp(kind, LAST_WAVE)).toBeGreaterThan(enemyHp(kind, 1));
        }
    });

    it('ends the last wave with a boss that is the toughest enemy', () => {
        const list = waveEnemies(LAST_WAVE, LAST_WAVE, 6);
        expect(list[list.length - 1]).toBe('boss');
        expect(enemyHp('boss', LAST_WAVE)).toBeGreaterThan(enemyHp('brute', LAST_WAVE));
    });
});
