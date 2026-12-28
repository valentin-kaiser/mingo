import type { TimePressure } from '../../a11y/effects';
import type { Rng } from '../../core/rng';
import { checkAnswer, type Problem } from '../../problems/problem';
import type { ProblemSource } from '../../problems/source';

export const LANES = 3;
export const MAX_ACTIVE_NOTES = 3;
export const BASE_POINTS = 100;
export const TIMING_BONUS_POINTS = 50;
export const MAX_NOTE_POINTS = 300;

const COMBO_STEP = 0.1;
const MAX_COMBO_STEPS = 10;
const FRESH_LANE_PROGRESS = 0.25;

interface Pace {
    // Time between two new notes.
    spawnMs: number;
    // Time a note needs from its lane start to the hit line.
    travelMs: number;
}

// "off" has no entry: without time pressure nothing falls and nothing is missed.
const paces: Record<'relaxed' | 'normal', Pace> = {
    relaxed: { spawnMs: 6000, travelMs: 16000 },
    normal: { spawnMs: 4000, travelMs: 10000 },
};

export interface Note {
    id: number;
    lane: number;
    problem: Problem;
    // 0 at the start of the lane, 1 on the hit line.
    progress: number;
}

export type Outcome =
    | { kind: 'empty' }
    | { kind: 'wrong' }
    | { kind: 'hit'; note: Note; points: number };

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
    // Only used to choose lanes; it does not need to match between players.
    laneRng: Rng;
    noteCount: number;
    pace: TimePressure;
}

// RhythmEngine runs one round: exercises move towards a hit line and the
// player types the result. Time is passed in by the caller, so the engine has
// no clock and is deterministic.
export class RhythmEngine {
    private readonly source: ProblemSource;
    private readonly laneRng: Rng;
    private readonly noteCount: number;
    private readonly pace: Pace | null;
    private active: Note[] = [];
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

    notes(): readonly Note[] {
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
        for (const note of this.active) note.progress += elapsedMs / this.pace.travelMs;
        const reached = this.active.filter((note) => note.progress >= 1);
        for (const note of reached) this.miss(note);
        this.spawnTimer -= elapsedMs;
        this.fill();
    }

    // submit checks the typed text against the notes, the nearest to the line first.
    submit(input: string): Outcome {
        if (input.trim() === '') return { kind: 'empty' };
        const nearestFirst = [...this.active].sort((a, b) => b.progress - a.progress);
        const note = nearestFirst.find((candidate) => checkAnswer(candidate.problem.answer, input));
        if (!note) {
            this.stats.wrong++;
            this.stats.combo = 0;
            return { kind: 'wrong' };
        }
        const points = this.pointsFor(note);
        this.remove(note);
        this.stats.score += points;
        this.stats.correct++;
        this.stats.combo++;
        this.stats.maxCombo = Math.max(this.stats.maxCombo, this.stats.combo);
        this.fill();
        return { kind: 'hit', note, points };
    }

    // skip gives up the note nearest to the line, so a stuck player can go on.
    skip(): Note | null {
        const note = [...this.active].sort((a, b) => b.progress - a.progress)[0];
        if (!note) return null;
        this.miss(note);
        this.fill();
        return note;
    }

    private pointsFor(note: Note): number {
        const timing = this.pace === null ? 0 : Math.round(TIMING_BONUS_POINTS * note.progress);
        const comboSteps = Math.min(this.stats.combo, MAX_COMBO_STEPS);
        return Math.round((BASE_POINTS + timing) * (1 + comboSteps * COMBO_STEP));
    }

    private miss(note: Note): void {
        this.remove(note);
        this.stats.missed++;
        this.stats.combo = 0;
        this.missedProblems.push(note.problem);
    }

    private remove(note: Note): void {
        this.active = this.active.filter((candidate) => candidate !== note);
    }

    private fill(): void {
        if (this.pace === null) {
            if (this.active.length === 0) this.spawn();
            return;
        }
        while (this.spawned < this.noteCount && this.active.length < MAX_ACTIVE_NOTES && this.spawnTimer <= 0) {
            this.spawn();
            this.spawnTimer += this.pace.spawnMs;
        }
        this.spawnTimer = Math.max(this.spawnTimer, 0);
    }

    private spawn(): void {
        if (this.spawned >= this.noteCount) return;
        this.spawned++;
        this.active.push({ id: this.nextId++, lane: this.chooseLane(), problem: this.source.next(), progress: 0 });
    }

    private chooseLane(): number {
        const lanes = Array.from({ length: LANES }, (_, lane) => lane);
        const free = lanes.filter((lane) => !this.active.some((note) => note.lane === lane && note.progress < FRESH_LANE_PROGRESS));
        return this.laneRng.pick(free.length > 0 ? free : lanes);
    }
}
