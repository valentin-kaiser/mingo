import type { Params } from '../../core/i18n';
import type { Answer, Message } from '../../problems/problem';
import { skills, type SkillSelection } from '../../problems/skills';

export type QuizMode = 'arena' | 'boss';
export type QuizPhase = 'lobby' | 'asking' | 'revealed' | 'ended';
export type Outcome = 'won' | 'lost' | '';

export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 40;
export const MAX_ANSWER_LENGTH = 40;

export interface ScoreEntry {
    id: string;
    score: number;
    correct: number;
}

export interface Boss {
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
}

export interface Reveal {
    answer: Answer;
    explanation: Message;
    correctIds: string[];
}

// StateMessage is everything players need to show the current question. It
// never carries the answer before the reveal.
export interface StateMessage {
    type: 'quiz-state';
    phase: QuizPhase;
    mode: QuizMode;
    index: number;
    total: number;
    prompt: Message | null;
    // Seconds the players have for the question, 0 for no limit.
    seconds: number;
    // The only participant allowed to answer, empty when everybody may.
    turnId: string;
    scores: ScoreEntry[];
    boss: Boss | null;
    reveal: Reveal | null;
    outcome: Outcome;
}

export interface ResultMessage {
    type: 'quiz-result';
    index: number;
    correct: boolean;
}

export type QuizHostMessage = StateMessage | ResultMessage;

export type QuizPlayerMessage =
    | { type: 'quiz-answer'; index: number; text: string }
    // exempt: the player turned time pressure off and must not be cut off by the timer.
    | { type: 'quiz-profile'; exempt: boolean };

const phases: readonly string[] = ['lobby', 'asking', 'revealed', 'ended'];
const modes: readonly string[] = ['arena', 'boss'];
const outcomes: readonly string[] = ['won', 'lost', ''];

export function parseQuizHostMessage(value: unknown): QuizHostMessage | null {
    if (!isRecord(value)) return null;

    if (value.type === 'quiz-result') {
        if (!isCount(value.index) || typeof value.correct !== 'boolean') return null;
        return { type: 'quiz-result', index: value.index, correct: value.correct };
    }
    if (value.type !== 'quiz-state') return null;
    if (typeof value.phase !== 'string' || !phases.includes(value.phase)) return null;
    if (typeof value.mode !== 'string' || !modes.includes(value.mode)) return null;
    if (typeof value.outcome !== 'string' || !outcomes.includes(value.outcome)) return null;
    if (!isCount(value.index) || !isCount(value.total) || !isCount(value.seconds) || typeof value.turnId !== 'string') return null;
    if (!Array.isArray(value.scores) || !value.scores.every(isScore)) return null;
    if (value.prompt !== null && !isMessage(value.prompt)) return null;
    if (value.boss !== null && !isBoss(value.boss)) return null;
    if (value.reveal !== null && !isReveal(value.reveal)) return null;
    return {
        type: 'quiz-state',
        phase: value.phase as QuizPhase,
        mode: value.mode as QuizMode,
        index: value.index,
        total: value.total,
        prompt: value.prompt,
        seconds: value.seconds,
        turnId: value.turnId,
        scores: value.scores,
        boss: value.boss,
        reveal: value.reveal,
        outcome: value.outcome as Outcome,
    };
}

export function parseQuizPlayerMessage(value: unknown): QuizPlayerMessage | null {
    if (!isRecord(value)) return null;
    if (value.type === 'quiz-profile' && typeof value.exempt === 'boolean') {
        return { type: 'quiz-profile', exempt: value.exempt };
    }
    if (value.type === 'quiz-answer' && isCount(value.index) && typeof value.text === 'string' && value.text.length <= MAX_ANSWER_LENGTH) {
        return { type: 'quiz-answer', index: value.index, text: value.text };
    }
    return null;
}

// isSelectionList checks the skills a host chooses for a round.
export function isSelectionList(value: unknown): value is SkillSelection[] {
    return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((entry) => isRecord(entry) && typeof entry.skill === 'string' && skills.some((skill) => skill.id === entry.skill) && [1, 2, 3].includes(entry.level as number))
    );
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
    return (
        value.kind === 'fraction' &&
        Number.isInteger(value.numerator) &&
        Number.isInteger(value.denominator) &&
        typeof value.mustBeReduced === 'boolean'
    );
}

function isScore(value: unknown): value is ScoreEntry {
    return isRecord(value) && typeof value.id === 'string' && isCount(value.score) && isCount(value.correct);
}

function isBoss(value: unknown): value is Boss {
    return isRecord(value) && isCount(value.hp) && isCount(value.maxHp) && isCount(value.shield) && isCount(value.maxShield);
}

function isReveal(value: unknown): value is Reveal {
    return (
        isRecord(value) &&
        isAnswer(value.answer) &&
        isMessage(value.explanation) &&
        Array.isArray(value.correctIds) &&
        value.correctIds.every((id) => typeof id === 'string')
    );
}
