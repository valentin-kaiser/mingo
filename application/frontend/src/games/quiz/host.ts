import { checkAnswer, type Problem } from '../../problems/problem';
import type { SkillSelection } from '../../problems/skills';
import { createProblemSource, type ProblemSource } from '../../problems/source';
import type { Rng } from '../../core/rng';
import type { Boss, Outcome, QuizHostMessage, QuizMode, QuizPhase, ScoreEntry, StateMessage } from './protocol';

export const BASE_POINTS = 100;
export const STREAK_POINTS = 10;
export const MAX_STREAK_STEPS = 5;
const BOSS_LEVEL = 3;

// Send delivers a message to one participant, or to everybody when `to` is null.
export type QuizSend = (to: string | null, message: QuizHostMessage) => void;

export interface QuizSetup {
    mode: QuizMode;
    selection: SkillSelection[];
    count: number;
    // Seconds per question, 0 for no limit.
    seconds: number;
    // One participant after the other gets a question, for teams on one device.
    turns: boolean;
    bossHp: number;
    bossShield: number;
}

export interface QuizHostOptions {
    send: QuizSend;
    rng: Rng;
}

interface Player {
    score: number;
    correct: number;
    streak: number;
    present: boolean;
    exempt: boolean;
}

// QuizHost runs a quiz round: it asks questions, takes one answer per player,
// reveals the result and, in a boss round, lets the correct answers hurt the
// boss and the missed ones the shield. It has no screen, clock or network.
export class QuizHost {
    private readonly send: QuizSend;
    private readonly rng: Rng;
    private setup: QuizSetup | null = null;
    private source: ProblemSource | null = null;
    private phase: QuizPhase = 'lobby';
    private index = -1;
    private problem: Problem | null = null;
    private players = new Map<string, Player>();
    private turnOrder: string[] = [];
    private answers = new Map<string, boolean>();
    private timedOut = false;
    private boss: Boss | null = null;
    private outcome: Outcome = '';
    private correctIds: string[] = [];

    constructor(options: QuizHostOptions) {
        this.send = options.send;
        this.rng = options.rng;
    }

    getPhase(): QuizPhase {
        return this.phase;
    }

    getIndex(): number {
        return this.index;
    }

    // join registers a participant, or marks a returning one as present again.
    join(id: string): void {
        const known = this.players.get(id);
        if (known) {
            known.present = true;
            return;
        }
        this.players.set(id, { score: 0, correct: 0, streak: 0, present: true, exempt: false });
    }

    leave(id: string): void {
        const player = this.players.get(id);
        if (player) player.present = false;
        this.closeIfDone();
    }

    // profile also registers the player, because it can arrive before the roster does.
    profile(id: string, exempt: boolean): void {
        this.join(id);
        const player = this.players.get(id);
        if (player) player.exempt = exempt;
    }

    // hello brings one participant up to date.
    hello(id: string): void {
        this.send(id, this.stateMessage());
    }

    start(setup: QuizSetup): void {
        if (this.phase !== 'lobby' && this.phase !== 'ended') return;
        this.setup = setup;
        const selection = setup.mode === 'boss' ? setup.selection.map((entry) => ({ ...entry, level: BOSS_LEVEL as 3 })) : setup.selection;
        this.source = createProblemSource(selection, this.rng);
        this.index = -1;
        this.problem = null;
        this.outcome = '';
        this.boss = setup.mode === 'boss' ? { hp: setup.bossHp, maxHp: setup.bossHp, shield: setup.bossShield, maxShield: setup.bossShield } : null;
        for (const player of this.players.values()) Object.assign(player, { score: 0, correct: 0, streak: 0 });
        this.turnOrder = [...this.players.entries()].filter(([, player]) => player.present).map(([id]) => id);
        this.next();
    }

    // next opens the following question, or ends the round.
    next(): void {
        if (this.setup === null || this.source === null) return;
        if (this.phase === 'asking') return;
        if (this.index + 1 >= this.setup.count || this.outcome !== '') {
            this.finish();
            return;
        }
        this.index++;
        this.problem = this.source.next();
        this.answers = new Map();
        this.timedOut = false;
        this.correctIds = [];
        this.phase = 'asking';
        this.publish();
    }

    // answer takes the typed text of a player. Each player answers once per question.
    answer(id: string, index: number, text: string): void {
        if (this.problem === null) return;
        this.recordAnswer(id, index, checkAnswer(this.problem.answer, text));
    }

    // recordAnswer stores a verdict that was decided elsewhere, for computer players.
    recordAnswer(id: string, index: number, correct: boolean): void {
        if (this.phase !== 'asking' || index !== this.index || !this.eligible().includes(id) || this.answers.has(id)) return;
        this.answers.set(id, correct);
        this.send(id, { type: 'quiz-result', index, correct });
        this.closeIfDone();
    }

    // timeUp ends the question for everybody except players who turned time pressure off.
    timeUp(): void {
        if (this.phase !== 'asking') return;
        this.timedOut = true;
        this.closeIfDone();
    }

    // close reveals the answer now, for example when the teacher moves on.
    close(): void {
        if (this.phase !== 'asking' || this.problem === null || this.setup === null) return;
        const correctIds = [...this.answers.entries()].filter(([, correct]) => correct).map(([id]) => id);
        for (const [id, player] of this.players) {
            if (correctIds.includes(id)) this.reward(player);
            else player.streak = 0;
        }
        this.correctIds = correctIds;
        this.hurtBoss(correctIds.length);
        this.phase = 'revealed';
        this.publish();
    }

    private reward(player: Player): void {
        player.streak++;
        player.correct++;
        player.score += BASE_POINTS + Math.min(player.streak - 1, MAX_STREAK_STEPS) * STREAK_POINTS;
    }

    private hurtBoss(correctCount: number): void {
        if (this.boss === null) return;
        if (correctCount > 0) this.boss.hp = Math.max(this.boss.hp - correctCount, 0);
        else this.boss.shield = Math.max(this.boss.shield - 1, 0);
        if (this.boss.hp === 0) this.outcome = 'won';
        else if (this.boss.shield === 0) this.outcome = 'lost';
    }

    private finish(): void {
        if (this.boss !== null && this.outcome === '') this.outcome = 'lost';
        this.phase = 'ended';
        this.publish();
    }

    private eligible(): string[] {
        if (this.setup?.turns) {
            const id = this.turnOrder[this.index % this.turnOrder.length];
            return id === undefined ? [] : [id];
        }
        return [...this.players.entries()].filter(([, player]) => player.present).map(([id]) => id);
    }

    // The question closes when everybody answered. After the time is up only
    // players who turned time pressure off can still keep it open.
    private closeIfDone(): void {
        if (this.phase !== 'asking') return;
        const pending = this.eligible().filter((id) => !this.answers.has(id));
        const blocking = this.timedOut ? pending.filter((id) => this.players.get(id)?.exempt) : pending;
        if (blocking.length === 0) this.close();
    }

    private publish(): void {
        this.send(null, this.stateMessage());
    }

    private stateMessage(): StateMessage {
        const turns = this.setup?.turns === true && this.phase === 'asking';
        const scores: ScoreEntry[] = [...this.players.entries()]
            .map(([id, player]) => ({ id, score: player.score, correct: player.correct }))
            .sort((a, b) => b.score - a.score);
        const revealed = this.phase === 'revealed' || this.phase === 'ended';
        return {
            type: 'quiz-state',
            phase: this.phase,
            mode: this.setup?.mode ?? 'arena',
            index: Math.max(this.index, 0),
            total: this.setup?.count ?? 0,
            prompt: this.phase === 'lobby' ? null : (this.problem?.prompt ?? null),
            seconds: this.setup?.seconds ?? 0,
            turnId: turns ? (this.eligible()[0] ?? '') : '',
            scores,
            boss: this.boss ? { ...this.boss } : null,
            reveal: revealed && this.problem !== null && this.phase === 'revealed'
                ? { answer: this.problem.answer, explanation: this.problem.explanation, correctIds: this.correctIds }
                : null,
            outcome: this.outcome,
        };
    }
}
