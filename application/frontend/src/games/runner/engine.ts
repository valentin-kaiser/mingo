import type { Rng } from '../../core/rng';
import { type Problem } from '../../problems/problem';
import type { ProblemSource } from '../../problems/source';
import { lineFor, type Format, type NumberLine } from './line';

export const ROUNDS = 10;
export const LIVES = 3;
export const JUMP_POINTS = 100;
export const MAX_COMBO = 5;
const MAX_ATTEMPTS = 50;

export interface Jump {
    tick: number;
    hit: boolean;
}

export interface Stats {
    score: number;
    combo: number;
    lives: number;
    round: number;
    rounds: number;
}

// RunnerEngine is the number line run: the runner has to jump to the mark that
// is the result of the task. A miss costs a life; the round ends when all
// tasks are done or the lives are gone.
export class RunnerEngine {
    private problem: Problem;
    private line: NumberLine;
    private score = 0;
    private combo = 0;
    private lives = LIVES;
    private round = 1;
    private ended = false;

    constructor(
        private readonly source: ProblemSource,
        private readonly rng: Rng,
        private readonly format: Format,
    ) {
        [this.problem, this.line] = this.draw();
    }

    getProblem(): Problem {
        return this.problem;
    }

    getLine(): NumberLine {
        return this.line;
    }

    getStats(): Stats {
        return { score: this.score, combo: this.combo, lives: this.lives, round: this.round, rounds: ROUNDS };
    }

    isDone(): boolean {
        return this.ended;
    }

    // won tells whether the runner got through all tasks alive.
    won(): boolean {
        return this.ended && this.lives > 0;
    }

    jump(tick: number): Jump {
        if (this.ended) return { tick, hit: false };
        const hit = tick === this.line.correct;
        if (hit) {
            this.combo = Math.min(this.combo + 1, MAX_COMBO);
            this.score += JUMP_POINTS * this.combo;
        } else {
            this.combo = 0;
            this.lives--;
        }
        if (this.lives === 0 || this.round === ROUNDS) this.ended = true;
        else {
            this.round++;
            [this.problem, this.line] = this.draw();
        }
        return { tick, hit };
    }

    private draw(): [Problem, NumberLine] {
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const problem = this.source.next();
            const line = lineFor(problem.answer, this.rng, this.format);
            if (line !== null && line.correct >= 0) return [problem, line];
        }
        throw new Error('drawing a number line task failed: no task fits a line');
    }
}
