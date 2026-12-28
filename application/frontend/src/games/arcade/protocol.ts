export type ArcadeGame = 'farm' | 'runner' | 'code' | 'racer' | 'dive';
export type ArcadePhase = 'lobby' | 'playing' | 'ended';

export const arcadeGames: readonly ArcadeGame[] = ['farm', 'runner', 'code', 'racer', 'dive'];

export const MAX_SEED = 0xffffffff;
export const MAX_PICKS = 16;
export const MAX_PICK_LENGTH = 48;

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
    // crowd counts how many players made each pick, for games that score rare picks.
    crowd: Record<string, number>;
}

export interface ArcadeProgress {
    type: 'arcade-progress';
    game: ArcadeGame;
    score: number;
    done: boolean;
    picks: string[];
}

const phases: readonly string[] = ['lobby', 'playing', 'ended'];

export function parseArcadeState(value: unknown): ArcadeState | null {
    if (!isRecord(value) || value.type !== 'arcade-state') return null;
    if (!isGame(value.game) || typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (!isCount(value.seed) || value.seed > MAX_SEED || !isCount(value.grade)) return null;
    if (!Array.isArray(value.entries) || !value.entries.every(isEntry)) return null;
    const crowd = value.crowd === undefined ? {} : value.crowd;
    if (!isCrowd(crowd)) return null;
    return { type: 'arcade-state', game: value.game, phase: value.phase as ArcadePhase, seed: value.seed, grade: value.grade, entries: value.entries, crowd };
}

export function parseArcadeProgress(value: unknown): ArcadeProgress | null {
    if (!isRecord(value) || value.type !== 'arcade-progress') return null;
    if (!isGame(value.game) || !isCount(value.score) || typeof value.done !== 'boolean') return null;
    const picks = value.picks === undefined ? [] : value.picks;
    if (!isPicks(picks)) return null;
    return { type: 'arcade-progress', game: value.game, score: value.score, done: value.done, picks };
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

function isPicks(value: unknown): value is string[] {
    return Array.isArray(value) && value.length <= MAX_PICKS && value.every((pick) => typeof pick === 'string' && pick.length <= MAX_PICK_LENGTH);
}

function isCrowd(value: unknown): value is Record<string, number> {
    return isRecord(value) && !Array.isArray(value) && Object.entries(value).every(([pick, count]) => pick.length <= MAX_PICK_LENGTH && isCount(count));
}
