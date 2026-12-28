import type { Params } from '../../core/i18n';
import type { Answer, Message } from '../../problems/problem';

export type TowerPhase = 'lobby' | 'playing' | 'paused' | 'won' | 'lost';

export const MAX_ANSWER_LENGTH = 40;

export interface EnemyView {
    id: number;
    lane: number;
    // Distance walked, 0 at the spawn and 1 at the base.
    progress: number;
    prompt: Message;
}

// Miss describes the enemy that reached the base, so the round teaches what went wrong.
export interface Miss {
    id: number;
    prompt: Message;
    answer: Answer;
    explanation: Message;
}

export interface KillEntry {
    id: string;
    kills: number;
}

// StateMessage never carries the answers of living enemies.
export interface StateMessage {
    type: 'tower-state';
    phase: TowerPhase;
    wave: number;
    waves: number;
    lanes: number;
    baseHp: number;
    maxBaseHp: number;
    score: number;
    enemies: EnemyView[];
    kills: KillEntry[];
    lastMiss: Miss | null;
}

export interface ResultMessage {
    type: 'tower-result';
    hit: boolean;
}

export type TowerHostMessage = StateMessage | ResultMessage;

export type TowerPlayerMessage = { type: 'tower-answer'; text: string };

const phases: readonly string[] = ['lobby', 'playing', 'paused', 'won', 'lost'];

export function parseTowerHostMessage(value: unknown): TowerHostMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'tower-result') {
        return typeof value.hit === 'boolean' ? { type: 'tower-result', hit: value.hit } : null;
    }
    if (value.type !== 'tower-state') return null;
    if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (![value.wave, value.waves, value.lanes, value.baseHp, value.maxBaseHp, value.score].every(isCount)) return null;
    if (!Array.isArray(value.enemies) || !value.enemies.every(isEnemy)) return null;
    if (!Array.isArray(value.kills) || !value.kills.every(isKill)) return null;
    if (value.lastMiss !== null && !isMiss(value.lastMiss)) return null;
    return {
        type: 'tower-state',
        phase: value.phase as TowerPhase,
        wave: value.wave as number,
        waves: value.waves as number,
        lanes: value.lanes as number,
        baseHp: value.baseHp as number,
        maxBaseHp: value.maxBaseHp as number,
        score: value.score as number,
        enemies: value.enemies,
        kills: value.kills,
        lastMiss: value.lastMiss,
    };
}

export function parseTowerPlayerMessage(value: unknown): TowerPlayerMessage | null {
    if (!isRecord(value) || value.type !== 'tower-answer') return null;
    if (typeof value.text !== 'string' || value.text.length > MAX_ANSWER_LENGTH) return null;
    return { type: 'tower-answer', text: value.text };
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

function isAnswer(value: unknown): value is Answer {
    if (!isRecord(value)) return false;
    if (value.kind === 'number') return typeof value.value === 'number' && Number.isFinite(value.value);
    return value.kind === 'fraction' && Number.isInteger(value.numerator) && Number.isInteger(value.denominator) && typeof value.mustBeReduced === 'boolean';
}

function isEnemy(value: unknown): value is EnemyView {
    return (
        isRecord(value) &&
        isCount(value.id) &&
        isCount(value.lane) &&
        typeof value.progress === 'number' &&
        value.progress >= 0 &&
        value.progress <= 1 &&
        isMessage(value.prompt)
    );
}

function isKill(value: unknown): value is KillEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.kills);
}

function isMiss(value: unknown): value is Miss {
    return isRecord(value) && isCount(value.id) && isMessage(value.prompt) && isAnswer(value.answer) && isMessage(value.explanation);
}
