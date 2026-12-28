// Variant is how the board is played: tiles face up, or face down as in Memory.
export type Variant = 'match' | 'memory';

export type RacePhase = 'lobby' | 'playing' | 'ended';

export const MAX_SEED = 0xffffffff;

export interface RaceEntry {
    id: string;
    found: number;
    moves: number;
    done: boolean;
}

// RaceState carries the seed, because every device builds the same board from it.
export interface RaceState {
    type: 'pairs-state';
    phase: RacePhase;
    seed: number;
    grade: number;
    variant: Variant;
    total: number;
    entries: RaceEntry[];
}

export type RaceHostMessage = RaceState;

export type RacePlayerMessage = { type: 'pairs-progress'; found: number; moves: number; done: boolean };

const phases: readonly string[] = ['lobby', 'playing', 'ended'];
const variants: readonly string[] = ['match', 'memory'];

export function parseRaceHostMessage(value: unknown): RaceHostMessage | null {
    if (!isRecord(value) || value.type !== 'pairs-state') return null;
    if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (!isCount(value.seed) || value.seed > MAX_SEED || !isCount(value.grade) || !isCount(value.total)) return null;
    if (typeof value.variant !== 'string' || !variants.includes(value.variant)) return null;
    if (!Array.isArray(value.entries) || !value.entries.every(isEntry)) return null;
    return { type: 'pairs-state', phase: value.phase as RacePhase, seed: value.seed, grade: value.grade, variant: value.variant as Variant, total: value.total, entries: value.entries };
}

export function parseRacePlayerMessage(value: unknown): RacePlayerMessage | null {
    if (!isRecord(value) || value.type !== 'pairs-progress') return null;
    if (!isCount(value.found) || !isCount(value.moves) || typeof value.done !== 'boolean') return null;
    return { type: 'pairs-progress', found: value.found, moves: value.moves, done: value.done };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isEntry(value: unknown): value is RaceEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.found) && isCount(value.moves) && typeof value.done === 'boolean';
}
