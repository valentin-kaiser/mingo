import type { Rng } from '../../core/rng';
import type { Settings } from '../../core/settings';
import { enumerateExercises, type Exercise } from '../../problems/exercise';

export class Deck {
    private collection: Exercise[];

    // The collection is used as it is. An empty collection is an empty deck.
    constructor(collection: Exercise[] = []) {
        this.collection = collection;
    }

    // build creates a shuffled deck with all exercises the settings allow.
    // Without settings.duplicates only one exercise per distinct answer is kept.
    static build(settings: Settings, rng: Rng): Deck {
        const all = enumerateExercises(settings);
        const collection = settings.duplicates ? all : pickOnePerAnswer(all, rng);
        return new Deck(rng.shuffle(collection));
    }

    // next deals an exercise from the deck, or null if the deck is empty.
    next(): Exercise | null {
        return this.collection.pop() ?? null;
    }

    remaining(): number {
        return this.collection.length;
    }

    // exercises returns a copy of the exercises that are still in the deck.
    exercises(): Exercise[] {
        return [...this.collection];
    }
}

function pickOnePerAnswer(exercises: Exercise[], rng: Rng): Exercise[] {
    const byAnswer = new Map<number, Exercise[]>();
    for (const exercise of exercises) {
        const group = byAnswer.get(exercise.answer) ?? [];
        group.push(exercise);
        byAnswer.set(exercise.answer, group);
    }
    return Array.from(byAnswer.values(), (group) => rng.pick(group));
}
