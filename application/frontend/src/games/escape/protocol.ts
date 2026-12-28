import type { Params } from '../../core/i18n';
import type { Message } from '../../problems/problem';

export type EscapePhase = 'lobby' | 'playing' | 'won';

export const MAX_ANSWER_LENGTH = 40;

export interface LockView {
    index: number;
    // The participant who has to open this lock.
    owner: string;
    prompt: Message;
    solved: boolean;
    // The worked solution, only present after a hint was given.
    hint: Message | null;
}

export interface SolvedEntry {
    id: string;
    solved: number;
}

export interface StateMessage {
    type: 'escape-state';
    phase: EscapePhase;
    room: number;
    rooms: number;
    locks: LockView[];
    solvedBy: SolvedEntry[];
}

export interface ResultMessage {
    type: 'escape-result';
    room: number;
    lock: number;
    correct: boolean;
}

export type EscapeHostMessage = StateMessage | ResultMessage;

export type EscapePlayerMessage = { type: 'escape-answer'; room: number; lock: number; text: string };

const phases: readonly string[] = ['lobby', 'playing', 'won'];

export function parseEscapeHostMessage(value: unknown): EscapeHostMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'escape-result') {
        if (!isCount(value.room) || !isCount(value.lock) || typeof value.correct !== 'boolean') return null;
        return { type: 'escape-result', room: value.room, lock: value.lock, correct: value.correct };
    }
    if (value.type !== 'escape-state') return null;
    if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (!isCount(value.room) || !isCount(value.rooms)) return null;
    if (!Array.isArray(value.locks) || !value.locks.every(isLock)) return null;
    if (!Array.isArray(value.solvedBy) || !value.solvedBy.every(isSolved)) return null;
    return { type: 'escape-state', phase: value.phase as EscapePhase, room: value.room, rooms: value.rooms, locks: value.locks, solvedBy: value.solvedBy };
}

export function parseEscapePlayerMessage(value: unknown): EscapePlayerMessage | null {
    if (!isRecord(value) || value.type !== 'escape-answer') return null;
    if (!isCount(value.room) || !isCount(value.lock)) return null;
    if (typeof value.text !== 'string' || value.text.length > MAX_ANSWER_LENGTH) return null;
    return { type: 'escape-answer', room: value.room, lock: value.lock, text: value.text };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isParams(value: unknown): value is Params {
    return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string' || (typeof entry === 'number' && Number.isFinite(entry)));
}

function isMessage(value: unknown): value is Message {
    return isRecord(value) && typeof value.key === 'string' && isParams(value.params);
}

function isLock(value: unknown): value is LockView {
    return (
        isRecord(value) &&
        isCount(value.index) &&
        typeof value.owner === 'string' &&
        isMessage(value.prompt) &&
        typeof value.solved === 'boolean' &&
        (value.hint === null || isMessage(value.hint))
    );
}

function isSolved(value: unknown): value is SolvedEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.solved);
}
