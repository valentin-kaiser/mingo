import type { TimePressure } from '../../a11y/effects';
import type { Level } from '../../problems/problem';
import { skills, type SkillSelection } from '../../problems/skills';

export type RhythmPhase = 'lobby' | 'running' | 'ended';
export type Tempo = Exclude<TimePressure, 'off'>;

export const MIN_NOTES = 5;
export const MAX_NOTES = 60;

export interface StartMessage {
    type: 'rhythm-start';
    seed: number;
    selection: SkillSelection[];
    // The pace the host asks for. A player with time pressure turned off keeps it off.
    tempo: Tempo;
    noteCount: number;
}

export interface BoardEntry {
    id: string;
    score: number;
    correct: number;
    done: boolean;
}

export interface BoardMessage {
    type: 'rhythm-board';
    phase: RhythmPhase;
    entries: BoardEntry[];
}

export type RhythmHostMessage = StartMessage | BoardMessage;

export interface ReportMessage {
    type: 'rhythm-report';
    score: number;
    correct: number;
    done: boolean;
}

const phases: readonly string[] = ['lobby', 'running', 'ended'];
const tempos: readonly string[] = ['relaxed', 'normal'];
const levels: readonly number[] = [1, 2, 3];

// parseRhythmHostMessage reads a message from the network and drops anything
// that does not have the expected shape.
export function parseRhythmHostMessage(value: unknown): RhythmHostMessage | null {
    if (!isRecord(value)) return null;

    if (value.type === 'rhythm-start') {
        if (!isCount(value.seed) || !isTempo(value.tempo) || !isNoteCount(value.noteCount)) return null;
        if (!Array.isArray(value.selection) || value.selection.length === 0 || !value.selection.every(isSelection)) return null;
        return { type: 'rhythm-start', seed: value.seed, selection: value.selection, tempo: value.tempo, noteCount: value.noteCount };
    }
    if (value.type === 'rhythm-board') {
        if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
        if (!Array.isArray(value.entries) || !value.entries.every(isEntry)) return null;
        return { type: 'rhythm-board', phase: value.phase as RhythmPhase, entries: value.entries };
    }
    return null;
}

export function parseReportMessage(value: unknown): ReportMessage | null {
    if (!isRecord(value) || value.type !== 'rhythm-report') return null;
    if (!isCount(value.score) || !isCount(value.correct) || typeof value.done !== 'boolean') return null;
    return { type: 'rhythm-report', score: value.score, correct: value.correct, done: value.done };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isTempo(value: unknown): value is Tempo {
    return typeof value === 'string' && tempos.includes(value);
}

function isNoteCount(value: unknown): value is number {
    return isCount(value) && value >= MIN_NOTES && value <= MAX_NOTES;
}

function isSelection(value: unknown): value is SkillSelection {
    return (
        isRecord(value) &&
        typeof value.skill === 'string' &&
        skills.some((skill) => skill.id === value.skill) &&
        typeof value.level === 'number' &&
        levels.includes(value.level as Level)
    );
}

function isEntry(value: unknown): value is BoardEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.score) && isCount(value.correct) && typeof value.done === 'boolean';
}
