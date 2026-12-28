import { describe, expect, it } from 'vitest';
import { Role } from '../gen/mingo/api/v1/rooms';
import { createResumeStore } from './resume';

function memoryStore(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
    };
}

describe('resume store', () => {
    it('returns nothing when no room was saved', () => {
        expect(createResumeStore(memoryStore()).load()).toBeNull();
    });

    it('returns what was saved and forgets it on clear', () => {
        const store = createResumeStore(memoryStore());
        store.save({ code: 'ABC234', token: 'secret', role: Role.ROLE_PLAYER });
        expect(store.load()).toEqual({ code: 'ABC234', token: 'secret', role: Role.ROLE_PLAYER });
        store.clear();
        expect(store.load()).toBeNull();
    });

    const broken: [string, string][] = [
        ['text that is not JSON', 'not json'],
        ['a number', '5'],
        ['a missing token', JSON.stringify({ code: 'ABC234', role: Role.ROLE_PLAYER })],
        ['an empty code', JSON.stringify({ code: '', token: 't', role: Role.ROLE_PLAYER })],
        ['an unknown role', JSON.stringify({ code: 'ABC234', token: 't', role: 9 })],
    ];
    for (const [name, raw] of broken) {
        it(`ignores ${name}`, () => {
            const warn = console.warn;
            console.warn = () => undefined;
            try {
                expect(createResumeStore(memoryStore({ mingo_room: raw })).load()).toBeNull();
            } finally {
                console.warn = warn;
            }
        });
    }
});
