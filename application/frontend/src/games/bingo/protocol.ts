import type { GridSize } from './sheet';

export type Phase = 'lobby' | 'running' | 'ended';
export type VerdictResult = 'ok' | 'no-line' | 'not-called' | 'not-running';

export interface Call {
    number: number;
    expression: string;
}

// StateMessage is the public state of a round. The answers of the calls are
// not part of it: players work them out.
export interface StateMessage {
    type: 'state';
    phase: Phase;
    gridSize: GridSize;
    called: Call[];
    remaining: number;
    winnerId: string;
}

export interface CardMessage {
    type: 'card';
    gridSize: GridSize;
    cells: number[];
}

export interface VerdictMessage {
    type: 'verdict';
    result: VerdictResult;
    // Marked cells whose answer was not called yet.
    wrong: number[];
}

export type HostMessage = StateMessage | CardMessage | VerdictMessage;

export type PlayerMessage = { type: 'hello' } | { type: 'claim'; marks: number[] };

const phases: readonly string[] = ['lobby', 'running', 'ended'];
const results: readonly string[] = ['ok', 'no-line', 'not-called', 'not-running'];
const gridSizes: readonly number[] = [3, 4, 5];

// parseHostMessage reads a message that came over the network. Anything that
// does not have the expected shape is dropped.
export function parseHostMessage(value: unknown): HostMessage | null {
    if (!isRecord(value)) return null;

    if (value.type === 'state') {
        if (!isPhase(value.phase) || !isGridSize(value.gridSize)) return null;
        if (!Array.isArray(value.called) || !value.called.every(isCall)) return null;
        if (!isCount(value.remaining) || typeof value.winnerId !== 'string') return null;
        return {
            type: 'state',
            phase: value.phase,
            gridSize: value.gridSize,
            called: value.called,
            remaining: value.remaining,
            winnerId: value.winnerId,
        };
    }
    if (value.type === 'card') {
        if (!isGridSize(value.gridSize) || !Array.isArray(value.cells)) return null;
        if (value.cells.length !== value.gridSize * value.gridSize || !value.cells.every(Number.isInteger)) return null;
        return { type: 'card', gridSize: value.gridSize, cells: value.cells };
    }
    if (value.type === 'verdict') {
        if (typeof value.result !== 'string' || !results.includes(value.result)) return null;
        if (!Array.isArray(value.wrong) || !value.wrong.every(isCount)) return null;
        return { type: 'verdict', result: value.result as VerdictResult, wrong: value.wrong };
    }
    return null;
}

export function parsePlayerMessage(value: unknown): PlayerMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'hello') return { type: 'hello' };
    if (value.type === 'claim' && Array.isArray(value.marks) && value.marks.every(isCount)) {
        return { type: 'claim', marks: value.marks };
    }
    return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isPhase(value: unknown): value is Phase {
    return typeof value === 'string' && phases.includes(value);
}

function isGridSize(value: unknown): value is GridSize {
    return typeof value === 'number' && gridSizes.includes(value);
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isCall(value: unknown): value is Call {
    return isRecord(value) && isCount(value.number) && typeof value.expression === 'string';
}
