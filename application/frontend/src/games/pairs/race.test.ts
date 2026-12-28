import { describe, expect, it } from 'vitest';
import { parseRaceHostMessage, parseRacePlayerMessage, type RaceState } from './protocol';
import { PairsRace } from './race';

const SEED = 77;
const GRADE = 3;
const TOTAL = 6;

function setup(ids: string[]) {
    const sent: { to: string | null; state: RaceState }[] = [];
    const race = new PairsRace((to, state) => sent.push({ to, state }));
    ids.forEach((id) => race.join(id));
    return { race, sent, last: (): RaceState => sent[sent.length - 1].state };
}

describe('PairsRace', () => {
    it('starts a round for everybody with the seed', () => {
        const env = setup(['a', 'b']);
        env.race.start(SEED, GRADE, 'match', TOTAL);
        expect(env.last()).toMatchObject({ phase: 'playing', seed: SEED, grade: GRADE, total: TOTAL });
        expect(env.sent[0].to).toBeNull();
    });

    it('ranks finished players by moves and the others by pairs found', () => {
        const env = setup(['a', 'b', 'c']);
        env.race.start(SEED, GRADE, 'match', TOTAL);
        env.race.report('a', 3, 5, false);
        env.race.report('b', TOTAL, 9, true);
        env.race.report('c', TOTAL, 7, true);
        expect(env.last().entries.map((entry) => entry.id)).toEqual(['c', 'b', 'a']);
        expect(env.last().phase).toBe('playing');
    });

    it('ends when everybody who is present has finished', () => {
        const env = setup(['a', 'b']);
        env.race.start(SEED, GRADE, 'match', TOTAL);
        env.race.report('a', TOTAL, 8, true);
        env.race.leave('b');
        expect(env.race.getPhase()).toBe('ended');
    });

    it('does not accept a claim of being done without all pairs', () => {
        const env = setup(['a']);
        env.race.start(SEED, GRADE, 'match', TOTAL);
        env.race.report('a', 2, 3, true);
        expect(env.last().entries[0].done).toBe(false);
    });

    it('ignores reports from strangers and before the start', () => {
        const env = setup(['a']);
        env.race.report('a', 1, 1, false);
        env.race.start(SEED, GRADE, 'match', TOTAL);
        env.race.report('x', 1, 1, false);
        expect(env.last().entries).toEqual([{ id: 'a', found: 0, moves: 0, done: false }]);
    });

    it('sends the state to a late participant', () => {
        const env = setup(['a']);
        env.race.hello('late');
        expect(env.sent[0].to).toBe('late');
    });
});

describe('race messages', () => {
    const state = { type: 'pairs-state', phase: 'playing', seed: 5, grade: 3, variant: 'memory', total: 6, entries: [{ id: 'a', found: 1, moves: 2, done: false }] };

    it('accepts a state and a progress report', () => {
        expect(parseRaceHostMessage(state)).toEqual(state);
        const progress = { type: 'pairs-progress', found: 1, moves: 2, done: false };
        expect(parseRacePlayerMessage(progress)).toEqual(progress);
    });

    it('drops broken messages', () => {
        expect(parseRaceHostMessage({ ...state, phase: 'x' })).toBeNull();
        expect(parseRaceHostMessage({ ...state, seed: -1 })).toBeNull();
        expect(parseRaceHostMessage({ ...state, variant: 'x' })).toBeNull();
        expect(parseRaceHostMessage({ ...state, seed: 2 ** 40 })).toBeNull();
        expect(parseRaceHostMessage({ ...state, entries: [{ id: 1 }] })).toBeNull();
        expect(parseRacePlayerMessage({ type: 'pairs-progress', found: -1, moves: 0, done: false })).toBeNull();
    });
});
