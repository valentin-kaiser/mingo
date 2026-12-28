export type ServerKind = 'rack' | 'blade' | 'cluster';

export const serverKinds: readonly ServerKind[] = ['rack', 'blade', 'cluster'];

export interface ServerSpec {
    cost: number;
    // Computing power per second.
    rate: number;
}

export const serverSpecs: Record<ServerKind, ServerSpec> = {
    rack: { cost: 10, rate: 1 },
    blade: { cost: 60, rate: 6 },
    cluster: { cost: 350, rate: 35 },
};

export const SOLVE_REWARD = 5;
export const STREAK_STEP = 3;
export const MAX_STREAK_BONUS = 5;
export const COST_GROWTH = 1.15;
export const GOAL = 1500;
export const BONUS_SECONDS = 300;
const MS_PER_SECOND = 1000;

// FarmEngine is the server farm: solved tasks give computing power, servers
// that are bought with it produce more power on their own. The round is won
// when the farm has produced the goal in total.
export class FarmEngine {
    private power = 0;
    private produced = 0;
    private streak = 0;
    private elapsedMs = 0;
    private readonly owned: Record<ServerKind, number> = { rack: 0, blade: 0, cluster: 0 };

    getPower(): number {
        return Math.floor(this.power);
    }

    getProduced(): number {
        return Math.floor(this.produced);
    }

    getStreak(): number {
        return this.streak;
    }

    // score is what the farm produced so far; a finished farm scores more the faster it was.
    score(): number {
        if (!this.isDone()) return this.getProduced();
        return GOAL + Math.max(BONUS_SECONDS - Math.floor(this.elapsedMs / MS_PER_SECOND), 0);
    }

    count(kind: ServerKind): number {
        return this.owned[kind];
    }

    // rate is the computing power the servers make per second.
    rate(): number {
        return serverKinds.reduce((sum, kind) => sum + this.owned[kind] * serverSpecs[kind].rate, 0);
    }

    cost(kind: ServerKind): number {
        return Math.ceil(serverSpecs[kind].cost * COST_GROWTH ** this.owned[kind]);
    }

    isDone(): boolean {
        return this.produced >= GOAL;
    }

    // solve pays for a right answer; a streak of right answers pays extra.
    solve(): number {
        const bonus = Math.min(Math.floor(this.streak / STREAK_STEP), MAX_STREAK_BONUS);
        const reward = SOLVE_REWARD + bonus;
        this.streak++;
        this.power += reward;
        this.produced += reward;
        return reward;
    }

    miss(): void {
        this.streak = 0;
    }

    buy(kind: ServerKind): boolean {
        const price = this.cost(kind);
        if (this.power < price) return false;
        this.power -= price;
        this.owned[kind]++;
        return true;
    }

    tick(ms: number): void {
        if (this.isDone()) return;
        this.elapsedMs += ms;
        const made = (this.rate() * ms) / MS_PER_SECOND;
        this.power += made;
        this.produced += made;
    }
}
