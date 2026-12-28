export type ArcadeGame = 'farm' | 'runner' | 'code' | 'racer';
export type ArcadePhase = 'lobby' | 'playing' | 'ended';

export const arcadeGames: readonly ArcadeGame[] = ['farm', 'runner', 'code', 'racer'];

export const MAX_SEED = 0xffffffff;

export interface ArcadeEntry {
    id: string;
    score: number;
    done: boolean;
}

// ArcadeState carries the seed, because every device builds the same round from it.
export interface ArcadeState {
    type: 'arcade-state';
    game: ArcadeGame;
    phase: ArcadePhase;
    seed: number;
    grade: number;
    entries: ArcadeEntry[];
}

export interface ArcadeProgress {
    type: 'arcade-progress';
    game: ArcadeGame;
    score: number;
    done: boolean;
}

const phases: readonly string[] = ['lobby', 'playing', 'ended'];

export function parseArcadeState(value: unknown): ArcadeState | null {
    if (!isRecord(value) || value.type !== 'arcade-state') return null;
    if (!isGame(value.game) || typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (!isCount(value.seed) || value.seed > MAX_SEED || !isCount(value.grade)) return null;
    if (!Array.isArray(value.entries) || !value.entries.every(isEntry)) return null;
    return { type: 'arcade-state', game: value.game, phase: value.phase as ArcadePhase, seed: value.seed, grade: value.grade, entries: value.entries };
}

export function parseArcadeProgress(value: unknown): ArcadeProgress | null {
    if (!isRecord(value) || value.type !== 'arcade-progress') return null;
    if (!isGame(value.game) || !isCount(value.score) || typeof value.done !== 'boolean') return null;
    return { type: 'arcade-progress', game: value.game, score: value.score, done: value.done };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isGame(value: unknown): value is ArcadeGame {
    return typeof value === 'string' && (arcadeGames as readonly string[]).includes(value);
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isEntry(value: unknown): value is ArcadeEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.score) && typeof value.done === 'boolean';
}
