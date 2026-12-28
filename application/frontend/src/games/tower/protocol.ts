import type { Params } from '../../core/i18n';
import type { Answer, Message } from '../../problems/problem';
import { PADS } from './map';
import { enemyKinds, towerKinds, type EnemyKind, type TowerKind } from './specs';

export type TowerPhase = 'lobby' | 'playing' | 'paused' | 'won' | 'lost';

export const MAX_ANSWER_LENGTH = 40;

export interface EnemyView {
    id: number;
    kind: EnemyKind;
    // Distance walked, 0 at the spawn and 1 at the fortress.
    progress: number;
    hp: number;
    maxHp: number;
    slowed: boolean;
}

export interface TowerView {
    pad: number;
    kind: TowerKind;
    level: number;
}

// Shot is one tower fire in the tick that this state describes.
export interface Shot {
    pad: number;
    kind: TowerKind;
    enemy: number;
}

export interface SolvedEntry {
    id: string;
    solved: number;
}

export interface StateMessage {
    type: 'tower-state';
    phase: TowerPhase;
    wave: number;
    waves: number;
    baseHp: number;
    maxBaseHp: number;
    score: number;
    coins: number;
    enemies: EnemyView[];
    towers: TowerView[];
    shots: Shot[];
    solved: SolvedEntry[];
}

// TaskMessage is the task of one player; the answer is never part of it.
export interface TaskMessage {
    type: 'tower-task';
    prompt: Message | null;
}

export interface Reveal {
    answer: Answer;
    explanation: Message;
}

export interface ResultMessage {
    type: 'tower-result';
    correct: boolean;
    gained: number;
    // The solution of a missed task, so a mistake teaches something.
    reveal: Reveal | null;
}

export type TowerHostMessage = StateMessage | TaskMessage | ResultMessage;

export type TowerPlayerMessage =
    | { type: 'tower-answer'; text: string }
    | { type: 'tower-build'; pad: number; kind: TowerKind };

const phases: readonly string[] = ['lobby', 'playing', 'paused', 'won', 'lost'];

export function parseTowerHostMessage(value: unknown): TowerHostMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'tower-task') {
        if (value.prompt !== null && !isMessage(value.prompt)) return null;
        return { type: 'tower-task', prompt: value.prompt };
    }
    if (value.type === 'tower-result') {
        if (typeof value.correct !== 'boolean' || !isCount(value.gained)) return null;
        if (value.reveal !== null && !isReveal(value.reveal)) return null;
        return { type: 'tower-result', correct: value.correct, gained: value.gained, reveal: value.reveal };
    }
    if (value.type !== 'tower-state') return null;
    if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    const counts = [value.wave, value.waves, value.baseHp, value.maxBaseHp, value.score, value.coins];
    if (!counts.every(isCount)) return null;
    if (!Array.isArray(value.enemies) || !value.enemies.every(isEnemy)) return null;
    if (!Array.isArray(value.towers) || !value.towers.every(isTower)) return null;
    if (!Array.isArray(value.shots) || !value.shots.every(isShot)) return null;
    if (!Array.isArray(value.solved) || !value.solved.every(isSolved)) return null;
    return {
        type: 'tower-state',
        phase: value.phase as TowerPhase,
        wave: value.wave as number,
        waves: value.waves as number,
        baseHp: value.baseHp as number,
        maxBaseHp: value.maxBaseHp as number,
        score: value.score as number,
        coins: value.coins as number,
        enemies: value.enemies,
        towers: value.towers,
        shots: value.shots,
        solved: value.solved,
    };
}

export function parseTowerPlayerMessage(value: unknown): TowerPlayerMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'tower-answer') {
        if (typeof value.text !== 'string' || value.text.length > MAX_ANSWER_LENGTH) return null;
        return { type: 'tower-answer', text: value.text };
    }
    if (value.type === 'tower-build' && isPad(value.pad) && isTowerKind(value.kind)) {
        return { type: 'tower-build', pad: value.pad, kind: value.kind };
    }
    return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPad(value: unknown): value is number {
    return isCount(value) && value < PADS.length;
}

function isTowerKind(value: unknown): value is TowerKind {
    return typeof value === 'string' && (towerKinds as readonly string[]).includes(value);
}

function isEnemyKind(value: unknown): value is EnemyKind {
    return typeof value === 'string' && (enemyKinds as readonly string[]).includes(value);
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

function isReveal(value: unknown): value is Reveal {
    return isRecord(value) && isAnswer(value.answer) && isMessage(value.explanation);
}

function isEnemy(value: unknown): value is EnemyView {
    return (
        isRecord(value) &&
        isCount(value.id) &&
        isEnemyKind(value.kind) &&
        typeof value.progress === 'number' &&
        value.progress >= 0 &&
        value.progress <= 1 &&
        isCount(value.hp) &&
        isCount(value.maxHp) &&
        typeof value.slowed === 'boolean'
    );
}

function isTower(value: unknown): value is TowerView {
    return isRecord(value) && isPad(value.pad) && isTowerKind(value.kind) && isCount(value.level);
}

function isShot(value: unknown): value is Shot {
    return isRecord(value) && isPad(value.pad) && isTowerKind(value.kind) && isCount(value.enemy);
}

function isSolved(value: unknown): value is SolvedEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.solved);
}
