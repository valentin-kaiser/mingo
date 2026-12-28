import type { Rng } from '../../core/rng';
import { checkAnswer, type Problem } from '../../problems/problem';
import type { SkillSelection } from '../../problems/skills';
import { createProblemSource, type ProblemSource } from '../../problems/source';
import type { KillEntry, Miss, StateMessage, TowerHostMessage, TowerPhase } from './protocol';

export const FIRST_WAVE_ENEMIES = 4;
export const ENEMIES_PER_WAVE_STEP = 2;
export const BASE_TRAVEL_SECONDS = 24;
export const TRAVEL_SECONDS_STEP = 1.5;
export const MIN_TRAVEL_SECONDS = 10;
export const FIRST_SPAWN_GAP_MS = 3600;
export const SPAWN_GAP_STEP_MS = 200;
export const MIN_SPAWN_GAP_MS = 1800;
export const WAVE_PAUSE_MS = 3000;
export const KILL_POINTS = 10;
const MS_PER_SECOND = 1000;

export type TowerSend = (to: string | null, message: TowerHostMessage) => void;

export interface TowerSetup {
    selection: SkillSelection[];
    waves: number;
    lanes: number;
    baseHp: number;
    // Multiplies the walking speed: 1 is normal, smaller is calmer.
    pace: number;
}

export interface TowerHostOptions {
    send: TowerSend;
    rng: Rng;
}

interface Enemy {
    id: number;
    lane: number;
    progress: number;
    problem: Problem;
}

// TowerHost defends a shared base: enemies carrying a term walk towards it and
// every correct answer from any player removes the enemy that is closest. It
// has no screen, clock or network; the caller advances it with tick().
export class TowerHost {
    private readonly send: TowerSend;
    private readonly rng: Rng;
    private setup: TowerSetup | null = null;
    private source: ProblemSource | null = null;
    private phase: TowerPhase = 'lobby';
    private wave = 0;
    private baseHp = 0;
    private score = 0;
    private enemies: Enemy[] = [];
    private kills = new Map<string, number>();
    private lastMiss: Miss | null = null;
    private nextId = 0;
    private spawned = 0;
    private spawnTimerMs = 0;
    private pauseMs = 0;
    private paused = false;

    constructor(options: TowerHostOptions) {
        this.send = options.send;
        this.rng = options.rng;
    }

    getPhase(): TowerPhase {
        return this.phase;
    }

    hello(id: string): void {
        this.send(id, this.stateMessage());
    }

    start(setup: TowerSetup): void {
        if (this.phase === 'playing' || this.phase === 'paused') return;
        this.setup = setup;
        this.source = createProblemSource(setup.selection, this.rng);
        this.baseHp = setup.baseHp;
        this.score = 0;
        this.enemies = [];
        this.kills = new Map();
        this.lastMiss = null;
        this.paused = false;
        this.beginWave(1);
        this.publish();
    }

    pause(): void {
        if (this.phase !== 'playing') return;
        this.paused = true;
        this.phase = 'paused';
        this.publish();
    }

    resume(): void {
        if (this.phase !== 'paused') return;
        this.paused = false;
        this.phase = 'playing';
        this.publish();
    }

    // answer removes the enemy closest to the base whose answer matches the text.
    answer(id: string, text: string): void {
        if (this.phase !== 'playing') return;
        const hits = this.enemies.filter((enemy) => checkAnswer(enemy.problem.answer, text));
        const target = hits.reduce<Enemy | null>((best, enemy) => (best === null || enemy.progress > best.progress ? enemy : best), null);
        if (target === null) {
            this.send(id, { type: 'tower-result', hit: false });
            return;
        }
        this.enemies = this.enemies.filter((enemy) => enemy !== target);
        this.kills.set(id, (this.kills.get(id) ?? 0) + 1);
        this.score += KILL_POINTS * this.wave;
        this.send(id, { type: 'tower-result', hit: true });
        this.advanceWave();
        this.publish();
    }

    tick(ms: number): void {
        if (this.setup === null || this.phase !== 'playing') return;
        if (this.pauseMs > 0) {
            this.pauseMs = Math.max(this.pauseMs - ms, 0);
            if (this.pauseMs === 0) this.beginWave(this.wave + 1);
            this.publish();
            return;
        }
        this.spawn(ms);
        this.walk(ms);
        this.advanceWave();
        this.publish();
    }

    private beginWave(wave: number): void {
        this.wave = wave;
        this.spawned = 0;
        this.spawnTimerMs = 0;
        this.pauseMs = 0;
        this.phase = 'playing';
    }

    private waveSize(): number {
        return FIRST_WAVE_ENEMIES + (this.wave - 1) * ENEMIES_PER_WAVE_STEP;
    }

    private spawn(ms: number): void {
        if (this.setup === null || this.source === null || this.spawned >= this.waveSize()) return;
        this.spawnTimerMs -= ms;
        if (this.spawnTimerMs > 0) return;
        const lane = Math.floor(this.rng.next() * this.setup.lanes);
        this.enemies.push({ id: this.nextId++, lane, progress: 0, problem: this.source.next() });
        this.spawned++;
        this.spawnTimerMs = Math.max(FIRST_SPAWN_GAP_MS - (this.wave - 1) * SPAWN_GAP_STEP_MS, MIN_SPAWN_GAP_MS) / this.setup.pace;
    }

    private walk(ms: number): void {
        if (this.setup === null) return;
        const travel = Math.max(BASE_TRAVEL_SECONDS - (this.wave - 1) * TRAVEL_SECONDS_STEP, MIN_TRAVEL_SECONDS);
        const step = (ms / MS_PER_SECOND / travel) * this.setup.pace;
        const arrived: Enemy[] = [];
        for (const enemy of this.enemies) {
            enemy.progress = Math.min(enemy.progress + step, 1);
            if (enemy.progress >= 1) arrived.push(enemy);
        }
        for (const enemy of arrived) {
            this.enemies = this.enemies.filter((other) => other !== enemy);
            this.baseHp = Math.max(this.baseHp - 1, 0);
            this.lastMiss = { id: enemy.id, prompt: enemy.problem.prompt, answer: enemy.problem.answer, explanation: enemy.problem.explanation };
        }
        if (this.baseHp === 0) this.phase = 'lost';
    }

    private advanceWave(): void {
        if (this.setup === null || this.phase !== 'playing') return;
        if (this.spawned < this.waveSize() || this.enemies.length > 0) return;
        if (this.wave >= this.setup.waves) this.phase = 'won';
        else this.pauseMs = WAVE_PAUSE_MS;
    }

    private publish(): void {
        this.send(null, this.stateMessage());
    }

    private stateMessage(): StateMessage {
        const kills: KillEntry[] = [...this.kills.entries()].map(([id, count]) => ({ id, kills: count })).sort((a, b) => b.kills - a.kills);
        return {
            type: 'tower-state',
            phase: this.phase,
            wave: this.wave,
            waves: this.setup?.waves ?? 0,
            lanes: this.setup?.lanes ?? 0,
            baseHp: this.baseHp,
            maxBaseHp: this.setup?.baseHp ?? 0,
            score: this.score,
            enemies: this.enemies.map((enemy) => ({ id: enemy.id, lane: enemy.lane, progress: enemy.progress, prompt: enemy.problem.prompt })),
            kills,
            lastMiss: this.lastMiss,
        };
    }
}
