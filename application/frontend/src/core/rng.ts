const UINT32_RANGE = 4294967296;
const MULBERRY_INCREMENT = 0x6d2b79f5;
const MULBERRY_SHIFT_A = 15;
const MULBERRY_SHIFT_B = 7;
const MULBERRY_SHIFT_C = 14;
const MULBERRY_XOR_MULTIPLIER = 61;
const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

// Rng is a seedable pseudo random number generator. The same seed always
// produces the same sequence, which makes exercises reproducible for tests,
// daily challenges and rooms where every player gets the same tasks.
export interface Rng {
    // next returns a float in [0, 1).
    next(): number;
    // int returns an integer in [0, maxExclusive).
    int(maxExclusive: number): number;
    // pick returns a random element of a non-empty list.
    pick<T>(items: readonly T[]): T;
    // shuffle reorders the list in place (Fisher–Yates) and returns it.
    shuffle<T>(items: T[]): T[];
}

// createRng returns a generator based on mulberry32.
export function createRng(seed: number): Rng {
    let state = seed >>> 0;

    const next = (): number => {
        state = (state + MULBERRY_INCREMENT) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> MULBERRY_SHIFT_A), t | 1);
        t ^= t + Math.imul(t ^ (t >>> MULBERRY_SHIFT_B), t | MULBERRY_XOR_MULTIPLIER);
        return ((t ^ (t >>> MULBERRY_SHIFT_C)) >>> 0) / UINT32_RANGE;
    };

    const int = (maxExclusive: number): number => Math.floor(next() * maxExclusive);

    return {
        next,
        int,
        pick<T>(items: readonly T[]): T {
            if (items.length === 0) {
                throw new Error('picking from an empty list failed');
            }
            return items[int(items.length)];
        },
        shuffle<T>(items: T[]): T[] {
            for (let i = items.length - 1; i > 0; i--) {
                const j = int(i + 1);
                [items[i], items[j]] = [items[j], items[i]];
            }
            return items;
        },
    };
}

// seedFromString turns a text such as a room code or a date into a seed.
export function seedFromString(text: string): number {
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
}

// randomSeed returns a fresh seed from the platform's secure random source.
export function randomSeed(): number {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0];
}
