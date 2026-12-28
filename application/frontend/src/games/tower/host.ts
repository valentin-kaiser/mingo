import type { Rng } from '../../core/rng';
import { checkAnswer, type Problem } from '../../problems/problem';
import type { SkillSelection } from '../../problems/skills';
import { createProblemSource, type ProblemSource } from '../../problems/source';
import type { EnemyView, Shot, SolvedEntry, StateMessage, TowerHostMessage, TowerPhase, TowerView } from './protocol';

export const FIRST_WAVE_ENEMIES = 4;
export const ENEMIES_PER_WAVE_STEP = 2;
export const WAVES_PER_HP_STEP = 2;
export const BASE_TRAVEL_SECONDS = 26;
export const TRAVEL_SECONDS_STEP = 1.5;
export const MIN_TRAVEL_SECONDS = 12;
export const FIRST_SPAWN_GAP_MS = 3600;
export const SPAWN_GAP_STEP_MS = 200;
export const MIN_SPAWN_GAP_MS = 1800;
export const WAVE_PAUSE_MS = 3000;
export const KILL_POINTS = 10;
export const START_COINS = 3;
export const SOLVE_REWARD = 2;
export const STREAK_STEP = 3;
export const MAX_STREAK_BONUS = 2;
export const TOWER_COST = 3;
export const UPGRADE_COST = 4;
export const MAX_TOWER_LEVEL = 2;
export const SLOTS_PER_LANE = 2;
// Where along the path a tower stands, as a share of the walking distance.
export const SLOT_PROGRESS: readonly number[] = [0.3, 0.62];
export const TOWER_RANGE = 0.28;
export const FIRE_INTERVAL_MS = 1500;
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
    // rng only draws the tasks, so the order of tasks does not depend on the field.
    rng: Rng;
}

interface Enemy {
    id: number;
    lane: number;
    progress: number;
    hp: number;
    maxHp: number;
}

interface Tower {
    lane: number;
    slot: number;
    level: number;
    cooldownMs: number;
}

interface Defender {
    task: Problem;
    streak: number;
    solved: number;
}

// TowerHost defends a shared fortress. Players earn coins by solving their own
// tasks and spend them on towers, which shoot the enemies in their lane. It has
// no screen, clock or network; the caller advances it with tick().
export class TowerHost {
    private readonly send: TowerSend;
    private readonly rng: Rng;
    private setup: TowerSetup | null = null;
    private source: ProblemSource | null = null;
    private phase: TowerPhase = 'lobby';
    private wave = 0;
    private baseHp = 0;
    private score = 0;
    private coins = 0;
    private enemies: Enemy[] = [];
    private towers: Tower[] = [];
    private shots: Shot[] = [];
    private readonly members = new Set<string>();
    private readonly defenders = new Map<string, Defender>();
    private nextId = 0;
    private spawned = 0;
    private spawnTimerMs = 0;
    private pauseMs = 0;

    constructor(options: TowerHostOptions) {
        this.send = options.send;
        this.rng = options.rng;
    }

    getPhase(): TowerPhase {
        return this.phase;
    }

    // join registers a defender and gives them a task as soon as a round runs.
    join(id: string): void {
        this.members.add(id);
        if (this.defenders.has(id) || this.source === null) return;
        this.addDefender(id, this.source);
    }

    hello(id: string): void {
        this.join(id);
        this.send(id, this.stateMessage());
        this.sendTask(id);
    }

    start(setup: TowerSetup): void {
        if (this.phase === 'playing' || this.phase === 'paused') return;
        this.setup = setup;
        this.source = createProblemSource(setup.selection, this.rng);
        this.baseHp = setup.baseHp;
        this.score = 0;
        this.coins = START_COINS;
        this.enemies = [];
        this.towers = [];
        this.shots = [];
        this.defenders.clear();
        this.members.forEach((id) => this.join(id));
        this.beginWave(1);
        this.publish();
        this.members.forEach((id) => this.sendTask(id));
    }

    pause(): void {
        if (this.phase !== 'playing') return;
        this.phase = 'paused';
        this.publish();
    }

    resume(): void {
        if (this.phase !== 'paused') return;
        this.phase = 'playing';
        this.publish();
    }

    // answer checks the text against the current task of a defender.
    answer(id: string, text: string): void {
        const defender = this.defenders.get(id);
        if (this.phase !== 'playing' || defender === undefined || this.source === null) return;
        const solved = defender.task;
        const correct = checkAnswer(solved.answer, text);
        let gained = 0;
        if (correct) {
            defender.streak++;
            defender.solved++;
            gained = SOLVE_REWARD + Math.min(Math.floor(defender.streak / STREAK_STEP), MAX_STREAK_BONUS);
            this.coins += gained;
        } else {
            defender.streak = 0;
        }
        const reveal = correct ? null : { answer: solved.answer, explanation: solved.explanation };
        this.send(id, { type: 'tower-result', correct, gained, reveal });
        defender.task = this.source.next();
        this.sendTask(id);
        this.publish();
    }

    // build places a tower on a free slot, or upgrades the one that stands there.
    build(lane: number, slot: number): void {
        if (this.phase !== 'playing' || this.setup === null) return;
        if (lane >= this.setup.lanes || slot >= SLOTS_PER_LANE) return;
        const standing = this.towers.find((tower) => tower.lane === lane && tower.slot === slot);
        if (standing === undefined) {
            if (this.coins < TOWER_COST) return;
            this.coins -= TOWER_COST;
            this.towers.push({ lane, slot, level: 1, cooldownMs: 0 });
        } else {
            if (standing.level >= MAX_TOWER_LEVEL || this.coins < UPGRADE_COST) return;
            this.coins -= UPGRADE_COST;
            standing.level++;
        }
        this.publish();
    }

    tick(ms: number): void {
        if (this.setup === null || this.phase !== 'playing') return;
        this.shots = [];
        if (this.pauseMs > 0) {
            this.pauseMs = Math.max(this.pauseMs - ms, 0);
            if (this.pauseMs === 0) this.beginWave(this.wave + 1);
            this.publish();
            return;
        }
        this.spawn(ms);
        this.fire(ms);
        this.walk(ms);
        this.advanceWave();
        this.publish();
    }

    private addDefender(id: string, source: ProblemSource): void {
        this.defenders.set(id, { task: source.next(), streak: 0, solved: 0 });
    }

    private sendTask(id: string): void {
        const defender = this.defenders.get(id);
        this.send(id, { type: 'tower-task', prompt: defender?.task.prompt ?? null });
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
        if (this.setup === null || this.spawned >= this.waveSize()) return;
        this.spawnTimerMs -= ms;
        if (this.spawnTimerMs > 0) return;
        const hp = 1 + Math.floor((this.wave - 1) / WAVES_PER_HP_STEP);
        this.enemies.push({ id: this.nextId, lane: this.nextId % this.setup.lanes, progress: 0, hp, maxHp: hp });
        this.nextId++;
        this.spawned++;
        this.spawnTimerMs = Math.max(FIRST_SPAWN_GAP_MS - (this.wave - 1) * SPAWN_GAP_STEP_MS, MIN_SPAWN_GAP_MS) / this.setup.pace;
    }

    private fire(ms: number): void {
        for (const tower of this.towers) {
            tower.cooldownMs = Math.max(tower.cooldownMs - ms, 0);
            if (tower.cooldownMs > 0) continue;
            const target = this.target(tower);
            if (target === null) continue;
            target.hp -= tower.level;
            tower.cooldownMs = FIRE_INTERVAL_MS;
            this.shots.push({ lane: tower.lane, slot: tower.slot, enemy: target.id });
        }
        const fallen = this.enemies.filter((enemy) => enemy.hp <= 0);
        this.score += fallen.length * KILL_POINTS * this.wave;
        this.enemies = this.enemies.filter((enemy) => enemy.hp > 0);
    }

    // target is the enemy closest to the fortress inside the range of the tower.
    private target(tower: Tower): Enemy | null {
        const center = SLOT_PROGRESS[tower.slot];
        return this.enemies
            .filter((enemy) => enemy.lane === tower.lane && enemy.hp > 0 && Math.abs(enemy.progress - center) <= TOWER_RANGE)
            .reduce<Enemy | null>((best, enemy) => (best === null || enemy.progress > best.progress ? enemy : best), null);
    }

    private walk(ms: number): void {
        if (this.setup === null) return;
        const travel = Math.max(BASE_TRAVEL_SECONDS - (this.wave - 1) * TRAVEL_SECONDS_STEP, MIN_TRAVEL_SECONDS);
        const step = (ms / MS_PER_SECOND / travel) * this.setup.pace;
        let arrived = 0;
        for (const enemy of this.enemies) {
            enemy.progress = Math.min(enemy.progress + step, 1);
            if (enemy.progress >= 1) arrived++;
        }
        if (arrived === 0) return;
        this.enemies = this.enemies.filter((enemy) => enemy.progress < 1);
        this.baseHp = Math.max(this.baseHp - arrived, 0);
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
        const enemies: EnemyView[] = this.enemies.map((enemy) => ({ id: enemy.id, lane: enemy.lane, progress: enemy.progress, hp: enemy.hp, maxHp: enemy.maxHp }));
        const towers: TowerView[] = this.towers.map((tower) => ({ lane: tower.lane, slot: tower.slot, level: tower.level }));
        const solved: SolvedEntry[] = [...this.defenders.entries()]
            .map(([id, defender]) => ({ id, solved: defender.solved }))
            .filter((entry) => entry.solved > 0)
            .sort((a, b) => b.solved - a.solved);
        return {
            type: 'tower-state',
            phase: this.phase,
            wave: this.wave,
            waves: this.setup?.waves ?? 0,
            lanes: this.setup?.lanes ?? 0,
            baseHp: this.baseHp,
            maxBaseHp: this.setup?.baseHp ?? 0,
            score: this.score,
            coins: this.coins,
            enemies,
            towers,
            shots: [...this.shots],
            solved,
        };
    }
}
