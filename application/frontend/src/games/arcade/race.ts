import type { ArcadeEntry, ArcadeGame, ArcadePhase, ArcadeState } from './protocol';

export type ArcadeSend = (to: string | null, message: ArcadeState) => void;

interface Racer {
    score: number;
    done: boolean;
    present: boolean;
    picks: string[];
}

// ArcadeRace lets everybody play the same round at the same time and ranks
// them by score. It only keeps the standings; the rounds run on the devices.
export class ArcadeRace {
    private phase: ArcadePhase = 'lobby';
    private game: ArcadeGame;
    private seed = 0;
    private grade = 0;
    private readonly racers = new Map<string, Racer>();

    constructor(
        private readonly send: ArcadeSend,
        game: ArcadeGame,
    ) {
        this.game = game;
    }

    getPhase(): ArcadePhase {
        return this.phase;
    }

    join(id: string): void {
        const known = this.racers.get(id);
        if (known) known.present = true;
        else this.racers.set(id, { score: 0, done: false, present: true, picks: [] });
    }

    leave(id: string): void {
        const racer = this.racers.get(id);
        if (racer) racer.present = false;
        this.endIfFinished();
    }

    hello(id: string): void {
        this.send(id, this.state());
    }

    start(seed: number, grade: number): void {
        if (this.phase === 'playing') return;
        this.seed = seed;
        this.grade = grade;
        for (const racer of this.racers.values()) Object.assign(racer, { score: 0, done: false, picks: [] });
        this.phase = 'playing';
        this.publish();
    }

    report(id: string, score: number, done: boolean, picks: string[] = []): void {
        const racer = this.racers.get(id);
        if (this.phase !== 'playing' || racer === undefined || racer.done) return;
        racer.score = Math.max(racer.score, score);
        racer.done = done;
        racer.picks = picks;
        this.endIfFinished();
        this.publish();
    }

    private endIfFinished(): void {
        if (this.phase !== 'playing') return;
        const active = [...this.racers.values()].filter((racer) => racer.present);
        if (active.length > 0 && active.every((racer) => racer.done)) this.phase = 'ended';
    }

    private publish(): void {
        this.send(null, this.state());
    }

    private state(): ArcadeState {
        const entries: ArcadeEntry[] = [...this.racers.entries()]
            .filter(([, racer]) => racer.present || racer.done)
            .map(([id, racer]) => ({ id, score: racer.score, done: racer.done }))
            .sort((a, b) => b.score - a.score);
        return { type: 'arcade-state', game: this.game, phase: this.phase, seed: this.seed, grade: this.grade, entries, crowd: this.crowd() };
    }

    private crowd(): Record<string, number> {
        const counts: Record<string, number> = {};
        for (const racer of this.racers.values()) {
            for (const pick of racer.picks) counts[pick] = (counts[pick] ?? 0) + 1;
        }
        return counts;
    }
}
