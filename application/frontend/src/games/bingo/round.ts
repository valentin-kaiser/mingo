import type { Rng } from '../../core/rng';
import type { Settings } from '../../core/settings';
import type { Exercise } from '../../problems/exercise';
import { Deck } from './deck';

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

    name(): string {
        return this.timestamp.toLocaleString('de-DE', {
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
