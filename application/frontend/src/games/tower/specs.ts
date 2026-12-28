export type TowerKind = 'arrow' | 'frost' | 'cannon';
export type EnemyKind = 'grunt' | 'runner' | 'brute' | 'boss';

export const towerKinds: readonly TowerKind[] = ['arrow', 'frost', 'cannon'];
export const enemyKinds: readonly EnemyKind[] = ['grunt', 'runner', 'brute', 'boss'];

export const MAX_TOWER_LEVEL = 2;

export interface TowerSpec {
    cost: number;
    upgradeCost: number;
    damage: number;
    // Extra damage per level above the first.
    damageStep: number;
    intervalMs: number;
    range: number;
    // Radius of the area damage, 0 for a single target.
    splash: number;
    slowMs: number;
    slowStep: number;
}

export const towerSpecs: Record<TowerKind, TowerSpec> = {
    arrow: { cost: 3, upgradeCost: 4, damage: 1, damageStep: 1, intervalMs: 1100, range: 17, splash: 0, slowMs: 0, slowStep: 0 },
    frost: { cost: 4, upgradeCost: 5, damage: 0, damageStep: 0, intervalMs: 1500, range: 17, splash: 0, slowMs: 2200, slowStep: 1500 },
    cannon: { cost: 6, upgradeCost: 6, damage: 3, damageStep: 2, intervalMs: 2800, range: 22, splash: 9, slowMs: 0, slowStep: 0 },
};

export interface EnemySpec {
    // Walking speed against a grunt.
    speed: number;
    points: number;
}

export const enemySpecs: Record<EnemyKind, EnemySpec> = {
    grunt: { speed: 1, points: 1 },
    runner: { speed: 1.7, points: 1 },
    brute: { speed: 0.65, points: 2 },
    boss: { speed: 0.5, points: 5 },
};

export const SLOW_FACTOR = 0.5;

// One arrow tower deals about three damage while a grunt walks past, so a
// single tower can never stop a wave and the player has to keep building.
const GRUNT_BASE_HP = 4;
const GRUNT_HP_PER_WAVE = 2;
const RUNNER_BASE_HP = 3;
const RUNNER_HP_PER_WAVE = 2;
const BRUTE_BASE_HP = 12;
const BRUTE_HP_PER_WAVE = 6;
const BOSS_BASE_HP = 50;
const BOSS_HP_PER_WAVE = 15;
const RUNNER_FIRST_WAVE = 2;
const RUNNER_EVERY = 3;
const BRUTE_FIRST_WAVE = 3;
const BRUTE_EVERY = 5;

export function enemyHp(kind: EnemyKind, wave: number): number {
    if (kind === 'runner') return RUNNER_BASE_HP + RUNNER_HP_PER_WAVE * (wave - 1);
    if (kind === 'brute') return BRUTE_BASE_HP + BRUTE_HP_PER_WAVE * wave;
    if (kind === 'boss') return BOSS_BASE_HP + BOSS_HP_PER_WAVE * wave;
    return GRUNT_BASE_HP + GRUNT_HP_PER_WAVE * (wave - 1);
}

// waveEnemies lists the enemies of a wave in the order they appear. Faster and
// tougher kinds join in later waves, and the last wave ends with a boss.
export function waveEnemies(wave: number, waves: number, size: number): EnemyKind[] {
    const list: EnemyKind[] = [];
    for (let i = 0; i < size; i++) {
        if (wave >= BRUTE_FIRST_WAVE && i % BRUTE_EVERY === BRUTE_EVERY - 1) list.push('brute');
        else if (wave >= RUNNER_FIRST_WAVE && i % RUNNER_EVERY === RUNNER_EVERY - 1) list.push('runner');
        else list.push('grunt');
    }
    if (wave === waves) list.push('boss');
    return list;
}
