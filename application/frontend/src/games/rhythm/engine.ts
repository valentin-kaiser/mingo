import type { TimePressure } from '../../a11y/effects';
import type { Rng } from '../../core/rng';
import type { Answer, Problem } from '../../problems/problem';
import type { ProblemSource } from '../../problems/source';

export const LANES = 4;
export const BASE_POINTS = 100;
export const TIMING_BONUS_POINTS = 50;
export const MAX_NOTE_POINTS = 300;
// A wave can be hit once it has travelled this far; earlier presses do nothing.
export const HIT_FROM = 0.55;
// A wave that passed the hit line by this much is missed.
export const MISS_AT = 1.12;
export const PERFECT_DISTANCE = 0.08;
export const GOOD_DISTANCE = 0.2;

const COMBO_STEP = 0.1;
const MAX_COMBO_STEPS = 10;
const DISTRACTORS = LANES - 1;
const DISTRACTOR_STEPS = [1, 2, 3, 10, 5];
const DECIMAL_STEP = 0.1;
const ROUNDING = 10000;

interface Pace {
    // Time between two new waves.
    spawnMs: number;
    // Time a wave needs from the top to the hit line.
    travelMs: number;
}

// "off" has no entry: without time pressure nothing falls and nothing is missed.
const paces: Record<'relaxed' | 'normal', Pace> = {
    relaxed: { spawnMs: 5500, travelMs: 12000 },
    normal: { spawnMs: 3800, travelMs: 8000 },
};

// Choice is the number on one lane of a wave. Exactly one is the answer.
export interface Choice {
    lane: number;
    answer: Answer;
    correct: boolean;
}

// Wave is one exercise: its answer and three wrong numbers fall down the lanes
// together, and the player hits the lane of the right one on the beat.
export interface Wave {
    id: number;
    problem: Problem;
    choices: Choice[];
    // 0 at the top, 1 on the hit line.
    progress: number;
}

export type Accuracy = 'perfect' | 'good' | 'early';

export type Outcome =
    | { kind: 'early' }
    | { kind: 'wrong'; wave: Wave }
    | { kind: 'hit'; wave: Wave; points: number; accuracy: Accuracy };

export interface Stats {
    score: number;
    combo: number;
    maxCombo: number;
    correct: number;
    missed: number;
    wrong: number;
    total: number;
}

export interface RhythmOptions {
    source: ProblemSource;
    // Only used to place and invent the wrong numbers; it does not need to match between players.
    laneRng: Rng;
    noteCount: number;
    pace: TimePressure;
}

// distractors invents wrong answers that are close to the right one, so the
// player has to calculate instead of guessing by size.
export function distractors(answer: Answer, rng: Rng, count: number): Answer[] {
    const seen = new Set([JSON.stringify(answer)]);
    const result: Answer[] = [];
    let attempts = 0;
    while (result.length < count && attempts < count * DISTRACTOR_STEPS.length * 4) {
        attempts++;
        const candidate = nearby(answer, rng);
        const key = JSON.stringify(candidate);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(candidate);
    }
    return result;
}

function nearby(answer: Answer, rng: Rng): Answer {
    const sign = rng.pick([-1, 1]);
    const step = rng.pick(DISTRACTOR_STEPS);
    if (answer.kind === 'number') {
        const unit = Number.isInteger(answer.value) ? 1 : DECIMAL_STEP;
        return { kind: 'number', value: Math.round((answer.value + sign * step * unit) * ROUNDING) / ROUNDING };
    }
    const changeNumerator = rng.pick([true, false]);
    return {
        kind: 'fraction',
        numerator: answer.numerator + (changeNumerator ? sign : 0),
        denominator: Math.max(answer.denominator + (changeNumerator ? 0 : sign), 1),
        mustBeReduced: answer.mustBeReduced,
    };
}

// RhythmEngine runs one round: waves of numbers fall towards a hit line and the
// player hits the lane of the right number. Time is passed in by the caller,
// so the engine has no clock and is deterministic.
export class RhythmEngine {
    private readonly source: ProblemSource;
    private readonly laneRng: Rng;
    private readonly noteCount: number;
    private readonly pace: Pace | null;
    private active: Wave[] = [];
    private spawned = 0;
    private spawnTimer = 0;
    private nextId = 1;
    private missedProblems: Problem[] = [];
    private stats: Stats;

    constructor(options: RhythmOptions) {
        this.source = options.source;
        this.laneRng = options.laneRng;
        this.noteCount = options.noteCount;
        this.pace = options.pace === 'off' ? null : paces[options.pace];
        this.stats = { score: 0, combo: 0, maxCombo: 0, correct: 0, missed: 0, wrong: 0, total: options.noteCount };
        this.fill();
    }

    waves(): readonly Wave[] {
        return this.active;
    }

    getStats(): Stats {
        return { ...this.stats };
    }

    // mistakes lists the problems that were missed or skipped, for the review.
    mistakes(): readonly Problem[] {
        return this.missedProblems;
    }

    isDone(): boolean {
        return this.spawned >= this.noteCount && this.active.length === 0;
    }

    tick(elapsedMs: number): void {
        if (this.isDone() || this.pace === null) return;
        for (const wave of this.active) wave.progress += elapsedMs / this.pace.travelMs;
        for (const wave of this.active.filter((candidate) => candidate.progress >= MISS_AT)) this.miss(wave);
        this.spawnTimer -= elapsedMs;
        this.fill();
    }

    // hit presses a lane. It counts for the wave that is nearest to the line.
    hit(lane: number): Outcome {
        const wave = this.nearest();
        if (wave === undefined || wave.progress < HIT_FROM) return { kind: 'early' };
        const choice = wave.choices.find((candidate) => candidate.lane === lane);
        if (choice === undefined || !choice.correct) {
            this.stats.wrong++;
            this.miss(wave);
            this.fill();
            return { kind: 'wrong', wave };
        }
        const distance = Math.abs(1 - wave.progress);
        const points = this.pointsFor(distance);
        this.remove(wave);
        this.stats.score += points;
        this.stats.correct++;
        this.stats.combo++;
        this.stats.maxCombo = Math.max(this.stats.maxCombo, this.stats.combo);
        this.fill();
        return { kind: 'hit', wave, points, accuracy: accuracyOf(distance) };
    }

    // skip gives up the wave nearest to the line, so a stuck player can go on.
    skip(): Wave | null {
        const wave = this.nearest();
        if (wave === undefined) return null;
        this.miss(wave);
        this.fill();
        return wave;
    }

    private nearest(): Wave | undefined {
        return [...this.active].sort((a, b) => b.progress - a.progress)[0];
    }

    private pointsFor(distance: number): number {
        const share = this.pace === null ? 0 : Math.max(1 - distance / (1 - HIT_FROM), 0);
        const timing = Math.round(TIMING_BONUS_POINTS * share);
        const comboSteps = Math.min(this.stats.combo, MAX_COMBO_STEPS);
        return Math.round((BASE_POINTS + timing) * (1 + comboSteps * COMBO_STEP));
    }

    private miss(wave: Wave): void {
        this.remove(wave);
        this.stats.missed++;
        this.stats.combo = 0;
        this.missedProblems.push(wave.problem);
    }

    private remove(wave: Wave): void {
        this.active = this.active.filter((candidate) => candidate !== wave);
    }

    private fill(): void {
        if (this.pace === null) {
            if (this.active.length === 0) this.spawn(1);
            return;
        }
        while (this.spawned < this.noteCount && this.spawnTimer <= 0) {
            this.spawn(0);
            this.spawnTimer += this.pace.spawnMs;
        }
        this.spawnTimer = Math.max(this.spawnTimer, 0);
    }

    private spawn(progress: number): void {
        if (this.spawned >= this.noteCount) return;
        this.spawned++;
        const problem = this.source.next();
        const wrong = distractors(problem.answer, this.laneRng, DISTRACTORS);
        const answers: { answer: Answer; correct: boolean }[] = [{ answer: problem.answer, correct: true }, ...wrong.map((answer) => ({ answer, correct: false }))];
        const lanes = Array.from({ length: LANES }, (_, lane) => lane);
        const choices = answers.map((entry) => {
            const lane = this.laneRng.pick(lanes);
            lanes.splice(lanes.indexOf(lane), 1);
            return { lane, answer: entry.answer, correct: entry.correct };
        });
        this.active.push({ id: this.nextId++, problem, choices: choices.sort((a, b) => a.lane - b.lane), progress });
    }
}

function accuracyOf(distance: number): Accuracy {
    if (distance <= PERFECT_DISTANCE) return 'perfect';
    return distance <= GOOD_DISTANCE ? 'good' : 'early';
}
