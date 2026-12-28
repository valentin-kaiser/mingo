import type { Rng } from '../../core/rng';
import { checkAnswer, type Problem } from '../../problems/problem';
import type { SkillSelection } from '../../problems/skills';
import { createProblemSource, type ProblemSource } from '../../problems/source';
import type { EscapePhase, EscapeHostMessage, LockView, SolvedEntry, StateMessage } from './protocol';

export type EscapeSend = (to: string | null, message: EscapeHostMessage) => void;

export interface EscapeSetup {
    selection: SkillSelection[];
    rooms: number;
    locksPerRoom: number;
}

export interface EscapeHostOptions {
    send: EscapeSend;
    rng: Rng;
}

interface Lock {
    owner: string;
    problem: Problem;
    solved: boolean;
    hinted: boolean;
}

// EscapeHost runs a team escape: every room has several locks, each lock
// belongs to one participant, and the door opens when all locks are open. It
// has no time limit; hints show the worked solution of a lock.
export class EscapeHost {
    private readonly send: EscapeSend;
    private readonly rng: Rng;
    private setup: EscapeSetup | null = null;
    private source: ProblemSource | null = null;
    private phase: EscapePhase = 'lobby';
    private room = 0;
    private locks: Lock[] = [];
    private present: string[] = [];
    private solved = new Map<string, number>();
    private offset = 0;

    constructor(options: EscapeHostOptions) {
        this.send = options.send;
        this.rng = options.rng;
    }

    getPhase(): EscapePhase {
        return this.phase;
    }

    join(id: string): void {
        if (!this.present.includes(id)) this.present.push(id);
    }

    // leave hands the open locks of a participant to the ones who are left.
    leave(id: string): void {
        this.present = this.present.filter((other) => other !== id);
        if (this.phase !== 'playing' || this.present.length === 0) return;
        let next = 0;
        for (const lock of this.locks) {
            if (lock.owner !== id || lock.solved) continue;
            lock.owner = this.present[next++ % this.present.length];
        }
        this.publish();
    }

    hello(id: string): void {
        this.send(id, this.stateMessage());
    }

    start(setup: EscapeSetup): void {
        if (this.phase === 'playing' || this.present.length === 0) return;
        this.setup = setup;
        this.source = createProblemSource(setup.selection, this.rng);
        this.solved = new Map();
        this.offset = 0;
        this.openRoom(1);
        this.publish();
    }

    answer(id: string, room: number, lock: number, text: string): void {
        if (this.phase !== 'playing' || room !== this.room) return;
        const target = this.locks[lock];
        if (target === undefined || target.owner !== id || target.solved) return;
        const correct = checkAnswer(target.problem.answer, text);
        this.send(id, { type: 'escape-result', room, lock, correct });
        if (!correct) return;
        target.solved = true;
        this.solved.set(id, (this.solved.get(id) ?? 0) + 1);
        this.advance();
        this.publish();
    }

    // hint reveals the worked solution of one lock.
    hint(lock: number): void {
        const target = this.locks[lock];
        if (this.phase !== 'playing' || target === undefined || target.solved) return;
        target.hinted = true;
        this.publish();
    }

    private openRoom(room: number): void {
        const source = this.source;
        if (this.setup === null || source === null) return;
        this.room = room;
        this.phase = 'playing';
        this.locks = Array.from({ length: this.setup.locksPerRoom }, (_, index) => ({
            owner: this.present[(this.offset + index) % this.present.length],
            problem: source.next(),
            solved: false,
            hinted: false,
        }));
        this.offset += this.setup.locksPerRoom;
    }

    private advance(): void {
        if (this.setup === null || this.locks.some((lock) => !lock.solved)) return;
        if (this.room >= this.setup.rooms) this.phase = 'won';
        else this.openRoom(this.room + 1);
    }

    private publish(): void {
        this.send(null, this.stateMessage());
    }

    private stateMessage(): StateMessage {
        const locks: LockView[] = this.locks.map((lock, index) => ({
            index,
            owner: lock.owner,
            prompt: lock.problem.prompt,
            solved: lock.solved,
            hint: lock.hinted && !lock.solved ? lock.problem.explanation : null,
        }));
        const solvedBy: SolvedEntry[] = [...this.solved.entries()].map(([id, solved]) => ({ id, solved })).sort((a, b) => b.solved - a.solved);
        return { type: 'escape-state', phase: this.phase, room: this.room, rooms: this.setup?.rooms ?? 0, locks, solvedBy };
    }
}
