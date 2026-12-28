import type { Rng } from '../../core/rng';
import type { Settings } from '../../core/settings';
import { parseExercise, type Exercise } from '../../problems/exercise';
import { Deck } from './deck';

// RoundData is the stored form of a round.
export interface RoundData {
    timestamp: string;
    exercises: Exercise[];
    deck: { collection: Exercise[] };
    bingo: boolean;
}

export class Round {
    private timestamp: Date;
    private exercises: Exercise[];
    private deck: Deck;
    bingo: boolean;

    constructor(timestamp: Date, exercises: Exercise[], deck: Deck, bingo: boolean) {
        this.timestamp = timestamp;
        this.exercises = exercises;
        this.deck = deck;
        this.bingo = bingo;
    }

    // create starts a new round with a freshly built deck.
    static create(settings: Settings, rng: Rng): Round {
        return new Round(new Date(), [], Deck.build(settings, rng), false);
    }

    // fromData restores a round from untrusted data. Invalid exercises are dropped.
    static fromData(raw: unknown): Round {
        const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
        const deck = (typeof data.deck === 'object' && data.deck !== null ? data.deck : {}) as Record<string, unknown>;
        const timestamp = typeof data.timestamp === 'string' ? new Date(data.timestamp) : new Date();
        return new Round(
            Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
            parseExercises(data.exercises),
            new Deck(parseExercises(deck.collection)),
            data.bingo === true,
        );
    }

    toData(): RoundData {
        return {
            timestamp: this.timestamp.toISOString(),
            exercises: this.exercises,
            deck: { collection: this.deck.exercises() },
            bingo: this.bingo,
        };
    }

    name(dateLocale: string): string {
        return this.timestamp.toLocaleString(dateLocale, {
            year: '2-digit',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    new(): Exercise | null {
        const exercise = this.deck.next();
        if (!exercise) {
            return null;
        }
        this.exercises.push(exercise);
        return exercise;
    }

    last(): Exercise | null {
        return this.exercises.length ? this.exercises[this.exercises.length - 1] : null;
    }

    remaining(): number {
        return this.deck.remaining();
    }

    list(): Exercise[] {
        return this.exercises;
    }

    length(): number {
        return this.exercises.length;
    }
}

function parseExercises(raw: unknown): Exercise[] {
    if (!Array.isArray(raw)) return [];
    return raw.map(parseExercise).filter((exercise): exercise is Exercise => exercise !== null);
}
