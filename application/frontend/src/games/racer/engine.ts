import { checkAnswer, type Problem } from '../../problems/problem';
import type { ProblemSource } from '../../problems/source';

export const TRACK_LENGTH = 2000;
export const BASE_SPEED = 40;
export const BOOST_STEP = 0.5;
export const MAX_BOOST = 3;
export const BOOST_DECAY = 0.15;
export const STALL_MS = 1200;
// Without time pressure the car only moves when a task is solved.
export const UNTIMED_STEP = 200;
export const FINISH_SCORE = 1000;
export const PROGRESS_SCORE = 900;
export const BONUS_SECONDS = 90;
export const BONUS_PER_SECOND = 10;
const MS_PER_SECOND = 1000;

export type Outcome = 'right' | 'wrong' | 'ignored';

// RacerEngine drives one car: right answers give a boost, a wrong answer stalls
// the engine. Time is passed in by the caller. When timed is false the car
// moves one step per right answer, so there is no clock to beat.
export class RacerEngine {
    private position = 0;
    private boost = 0;
    private stallMs = 0;
    private elapsedMs = 0;
    private task: Problem;

    constructor(
        private readonly source: ProblemSource,
        private readonly timed: boolean,
    ) {
        this.task = source.next();
    }

    getTask(): Problem {
        return this.task;
    }

    getPosition(): number {
        return this.position;
    }

    getBoost(): number {
        return this.boost;
    }

    isStalled(): boolean {
        return this.stallMs > 0;
    }

    isDone(): boolean {
        return this.position >= TRACK_LENGTH;
    }

    // score is the progress on the track while racing and the finish score,
    // with a bonus for a fast time, once the car is over the line.
    score(): number {
        if (!this.isDone()) return Math.round((this.position / TRACK_LENGTH) * PROGRESS_SCORE);
        const seconds = this.elapsedMs / MS_PER_SECOND;
        return FINISH_SCORE + Math.round(Math.max(BONUS_SECONDS - seconds, 0) * BONUS_PER_SECOND);
    }

    answer(text: string): Outcome {
        if (this.isDone()) return 'ignored';
        if (checkAnswer(this.task.answer, text)) {
            this.boost = Math.min(this.boost + BOOST_STEP, MAX_BOOST);
            if (!this.timed) this.position = Math.min(this.position + UNTIMED_STEP, TRACK_LENGTH);
            this.task = this.source.next();
            return 'right';
        }
        this.boost = 0;
        this.stallMs = STALL_MS;
        this.task = this.source.next();
        return 'wrong';
    }

    tick(ms: number): void {
        if (this.isDone() || !this.timed) return;
        this.elapsedMs += ms;
        this.stallMs = Math.max(this.stallMs - ms, 0);
        this.boost = Math.max(this.boost - (BOOST_DECAY * ms) / MS_PER_SECOND, 0);
        if (this.stallMs > 0) return;
        this.position = Math.min(this.position + (BASE_SPEED * (1 + this.boost) * ms) / MS_PER_SECOND, TRACK_LENGTH);
    }
}
