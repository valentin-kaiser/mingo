import type { Rng } from '../../core/rng';
import type { Settings } from '../../core/settings';
import { completeLines } from './card';
import { Deck } from './deck';
import type { Call, HostMessage, Phase, VerdictResult } from './protocol';
import { generateSheet, type GridSize } from './sheet';

// Send delivers a message to one participant, or to everybody when `to` is null.
export type Send = (to: string | null, message: HostMessage) => void;

export interface BingoHostOptions {
    settings: Settings;
    rng: Rng;
    gridSize: GridSize;
    send: Send;
}

export type DealCheck = { ok: true } | { ok: false; found: number; needed: number };

// checkDeal tells whether the settings have enough different answers for a card.
export function checkDeal(settings: Settings, gridSize: GridSize, rng: Rng): DealCheck {
    const result = generateSheet(gridSize, settings, rng);
    return result.ok ? { ok: true } : { ok: false, found: result.found, needed: result.needed };
}

// BingoHost runs a round of bingo. It deals the cards, calls the exercises and
// checks claims. It has no screen and no network: it only sends messages, so
// the same code runs in a live room and in a solo game.
export class BingoHost {
    private readonly settings: Settings;
    private readonly rng: Rng;
    private readonly send: Send;
    private gridSize: GridSize;
    private phase: Phase = 'lobby';
    private deck: Deck = new Deck();
    private called: Call[] = [];
    private calledAnswers = new Set<number>();
    private winnerId = '';
    private cards = new Map<string, number[]>();

    constructor(options: BingoHostOptions) {
        this.settings = options.settings;
        this.rng = options.rng;
        this.gridSize = options.gridSize;
        this.send = options.send;
    }

    getPhase(): Phase {
        return this.phase;
    }

    getGridSize(): GridSize {
        return this.gridSize;
    }

    getWinnerId(): string {
        return this.winnerId;
    }

    getCalled(): Call[] {
        return [...this.called];
    }

    // hello deals a card to a participant that has none and sends it with the state.
    // A participant that comes back gets the same card.
    hello(playerId: string): void {
        if (!this.cards.has(playerId)) this.deal(playerId);
        this.sendCard(playerId);
        this.send(playerId, this.stateMessage());
    }

    removePlayer(playerId: string): void {
        this.cards.delete(playerId);
    }

    // announce sends the state to everybody, for example after a board joined.
    announce(): void {
        this.send(null, this.stateMessage());
    }

    // setGridSize changes the size of the cards before the round starts.
    setGridSize(gridSize: GridSize): DealCheck {
        if (this.phase !== 'lobby') return { ok: true };
        const check = checkDeal(this.settings, gridSize, this.rng);
        if (!check.ok) return check;
        this.gridSize = gridSize;
        this.dealAll();
        return check;
    }

    start(): void {
        if (this.phase !== 'lobby') return;
        this.deck = Deck.build(this.settings, this.rng);
        this.called = [];
        this.calledAnswers = new Set();
        this.winnerId = '';
        this.phase = 'running';
        this.announce();
    }

    // draw calls the next exercise. It returns null when the deck is empty or no round runs.
    draw(): Call | null {
        if (this.phase !== 'running') return null;
        const exercise = this.deck.next();
        if (!exercise) return null;
        const call = { number: this.called.length + 1, expression: exercise.expression };
        this.called.push(call);
        this.calledAnswers.add(exercise.answer);
        this.announce();
        return call;
    }

    // claim checks the marked cells of a participant who says Bingo.
    claim(playerId: string, marks: number[]): VerdictResult {
        const card = this.cards.get(playerId);
        if (!card) return this.verdict(playerId, 'not-running', []);
        if (this.phase !== 'running') return this.verdict(playerId, 'not-running', []);

        const marked = new Set(marks.filter((cell) => cell < card.length));
        const wrong = [...marked].filter((cell) => !this.calledAnswers.has(card[cell])).sort((a, b) => a - b);
        if (wrong.length > 0) return this.verdict(playerId, 'not-called', wrong);
        if (completeLines(this.gridSize, marked).length === 0) return this.verdict(playerId, 'no-line', []);

        this.phase = 'ended';
        this.winnerId = playerId;
        this.verdict(playerId, 'ok', []);
        this.announce();
        return 'ok';
    }

    // newRound goes back to the lobby with fresh cards.
    newRound(): void {
        this.phase = 'lobby';
        this.called = [];
        this.calledAnswers = new Set();
        this.winnerId = '';
        this.deck = new Deck();
        this.dealAll();
    }

    private verdict(playerId: string, result: VerdictResult, wrong: number[]): VerdictResult {
        this.send(playerId, { type: 'verdict', result, wrong });
        return result;
    }

    private deal(playerId: string): void {
        const sheet = generateSheet(this.gridSize, this.settings, this.rng);
        if (!sheet.ok) {
            throw new Error(`dealing card failed: ${sheet.found} answers, ${sheet.needed} needed`);
        }
        this.cards.set(playerId, sheet.grid.flat().map((cell) => cell.answer));
    }

    private dealAll(): void {
        for (const playerId of this.cards.keys()) {
            this.deal(playerId);
            this.sendCard(playerId);
        }
        this.announce();
    }

    private sendCard(playerId: string): void {
        const cells = this.cards.get(playerId);
        if (cells) this.send(playerId, { type: 'card', gridSize: this.gridSize, cells });
    }

    private stateMessage(): HostMessage {
        return {
            type: 'state',
            phase: this.phase,
            gridSize: this.gridSize,
            called: this.called,
            remaining: this.deck.remaining(),
            winnerId: this.winnerId,
        };
    }
}
