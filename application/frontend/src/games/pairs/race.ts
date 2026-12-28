import type { RaceEntry, RacePhase, RaceState, Variant } from './protocol';

export type RaceSend = (to: string | null, message: RaceState) => void;

interface Racer {
    found: number;
    moves: number;
    done: boolean;
    present: boolean;
}

// PairsRace lets everybody solve the same puzzle at the same time. The player
// with the fewest moves wins; it only keeps the standings, the boards are
// played on the devices.
export class PairsRace {
    private phase: RacePhase = 'lobby';
    private seed = 0;
    private grade = 0;
    private variant: Variant = 'match';
    private total = 0;
    private readonly racers = new Map<string, Racer>();

    constructor(private readonly send: RaceSend) {}

    getPhase(): RacePhase {
        return this.phase;
    }

    join(id: string): void {
        const known = this.racers.get(id);
        if (known) known.present = true;
        else this.racers.set(id, { found: 0, moves: 0, done: false, present: true });
    }

    leave(id: string): void {
        const racer = this.racers.get(id);
        if (racer) racer.present = false;
        this.endIfFinished();
    }

    hello(id: string): void {
        this.send(id, this.state());
    }

    start(seed: number, grade: number, variant: Variant, total: number): void {
        if (this.phase === 'playing') return;
        this.seed = seed;
        this.grade = grade;
        this.variant = variant;
        this.total = total;
        for (const racer of this.racers.values()) Object.assign(racer, { found: 0, moves: 0, done: false });
        this.phase = 'playing';
        this.publish();
    }

    report(id: string, found: number, moves: number, done: boolean): void {
        const racer = this.racers.get(id);
        if (this.phase !== 'playing' || racer === undefined || racer.done) return;
        racer.found = Math.min(found, this.total);
        racer.moves = moves;
        racer.done = done && found >= this.total;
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

    private state(): RaceState {
        const entries: RaceEntry[] = [...this.racers.entries()]
            .filter(([, racer]) => racer.present || racer.done)
            .map(([id, racer]) => ({ id, found: racer.found, moves: racer.moves, done: racer.done }))
            .sort((a, b) => Number(b.done) - Number(a.done) || (a.done ? a.moves - b.moves : b.found - a.found));
        return { type: 'pairs-state', phase: this.phase, seed: this.seed, grade: this.grade, variant: this.variant, total: this.total, entries };
    }
}
