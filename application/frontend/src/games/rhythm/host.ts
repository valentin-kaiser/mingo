import type { SkillSelection } from '../../problems/skills';
import { MAX_NOTE_POINTS } from './engine';
import type { BoardEntry, BoardMessage, ReportMessage, RhythmHostMessage, RhythmPhase, Tempo } from './protocol';

// Send delivers a message to one participant, or to everybody when `to` is null.
export type RhythmSend = (to: string | null, message: RhythmHostMessage) => void;

export interface RhythmSetup {
    selection: SkillSelection[];
    tempo: Tempo;
    noteCount: number;
}

export interface RhythmHostOptions {
    send: RhythmSend;
    newSeed: () => number;
}

// RhythmHost runs a live round of rhythm math. Every player plays the same
// exercises from a shared seed on their own device and reports the score; the
// host collects the scores and publishes the ranking.
export class RhythmHost {
    private readonly send: RhythmSend;
    private readonly newSeed: () => number;
    private phase: RhythmPhase = 'lobby';
    private setup: RhythmSetup | null = null;
    private seed = 0;
    private entries = new Map<string, BoardEntry>();

    constructor(options: RhythmHostOptions) {
        this.send = options.send;
        this.newSeed = options.newSeed;
    }

    getPhase(): RhythmPhase {
        return this.phase;
    }

    start(setup: RhythmSetup): void {
        if (this.phase === 'running') return;
        this.setup = setup;
        this.seed = this.newSeed();
        this.entries = new Map();
        this.phase = 'running';
        this.send(null, this.startMessage(setup));
        this.publish();
    }

    // report stores the score a player sent. The score cannot go down or above
    // what the round allows.
    report(playerId: string, report: ReportMessage): void {
        if (this.phase !== 'running' || this.setup === null) return;
        const limit = this.setup.noteCount * MAX_NOTE_POINTS;
        const previous = this.entries.get(playerId);
        const score = Math.min(Math.max(report.score, previous?.score ?? 0), limit);
        const correct = Math.min(Math.max(report.correct, previous?.correct ?? 0), this.setup.noteCount);
        this.entries.set(playerId, { id: playerId, score, correct, done: previous?.done === true || report.done });
    }

    // end closes the round. The players that did not finish stay in the ranking with their last score.
    end(): void {
        if (this.phase !== 'running') return;
        this.phase = 'ended';
        this.publish();
    }

    // newRound goes back to the lobby.
    newRound(): void {
        this.phase = 'lobby';
        this.entries = new Map();
        this.publish();
    }

    // hello brings a player who joined or came back up to date.
    hello(playerId: string): void {
        if (this.phase === 'running' && this.setup !== null) this.send(playerId, this.startMessage(this.setup));
        this.send(playerId, this.board());
    }

    removePlayer(playerId: string): void {
        this.entries.delete(playerId);
    }

    // finished tells whether every player that reported is done.
    allDone(): boolean {
        const entries = [...this.entries.values()];
        return entries.length > 0 && entries.every((entry) => entry.done);
    }

    publish(): void {
        this.send(null, this.board());
    }

    board(): BoardMessage {
        const entries = [...this.entries.values()].sort((a, b) => b.score - a.score);
        return { type: 'rhythm-board', phase: this.phase, entries };
    }

    private startMessage(setup: RhythmSetup): RhythmHostMessage {
        return { type: 'rhythm-start', seed: this.seed, selection: setup.selection, tempo: setup.tempo, noteCount: setup.noteCount };
    }
}
