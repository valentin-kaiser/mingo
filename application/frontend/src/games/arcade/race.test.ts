import { describe, expect, it } from 'vitest';
import { parseArcadeProgress, parseArcadeState, type ArcadeState } from './protocol';
import { ArcadeRace } from './race';

const SEED = 9;
const GRADE = 4;
const HIGH_SCORE = 700;
const LOW_SCORE = 200;

function setup() {
    const sent: { to: string | null; message: ArcadeState }[] = [];
    const race = new ArcadeRace((to, message) => sent.push({ to, message }), 'farm');
    return { race, sent, last: () => sent[sent.length - 1].message };
}

describe('ArcadeRace', () => {
    it('starts with the seed and ranks by score', () => {
        const { race, last } = setup();
        race.join('a');
        race.join('b');
        race.start(SEED, GRADE);
        race.report('a', LOW_SCORE, false);
        race.report('b', HIGH_SCORE, false);
        expect(last().phase).toBe('playing');
        expect(last().seed).toBe(SEED);
        expect(last().entries.map((entry) => entry.id)).toEqual(['b', 'a']);
    });

    it('ends when everybody present is done', () => {
        const { race, last } = setup();
        race.join('a');
        race.join('b');
        race.start(SEED, GRADE);
        race.report('a', HIGH_SCORE, true);
        expect(last().phase).toBe('playing');
        race.leave('b');
        expect(race.getPhase()).toBe('ended');
    });

    it('ignores reports before the start and after a player is done', () => {
        const { race, last } = setup();
        race.join('a');
        race.report('a', HIGH_SCORE, true);
        expect(race.getPhase()).toBe('lobby');
        race.start(SEED, GRADE);
        race.report('a', HIGH_SCORE, true);
        race.report('a', LOW_SCORE, false);
        expect(last().entries[0]).toMatchObject({ score: HIGH_SCORE, done: true });
    });

    it('tells a late joiner the state', () => {
        const { race, sent } = setup();
        race.hello('late');
        expect(sent[0].to).toBe('late');
    });
});

describe('arcade messages', () => {
    const state = { type: 'arcade-state', game: 'racer', phase: 'playing', seed: 5, grade: 3, entries: [{ id: 'a', score: 4, done: false }], crowd: {} };

    it('accepts a state and a progress report', () => {
        expect(parseArcadeState(state)).toEqual(state);
        const progress = { type: 'arcade-progress', game: 'code', score: 10, done: true, picks: ['0|3+4'] };
        expect(parseArcadeProgress(progress)).toEqual(progress);
    });

    it('counts the picks of all players for the crowd', () => {
        const { race, last } = setup();
        race.join('a');
        race.join('b');
        race.start(SEED, GRADE);
        race.report('a', LOW_SCORE, false, ['0|3+4', '1|50']);
        race.report('b', HIGH_SCORE, false, ['0|3+4']);
        expect(last().crowd).toEqual({ '0|3+4': 2, '1|50': 1 });
    });

    it('drops progress with too many picks', () => {
        const picks = Array.from({ length: 40 }, () => 'x');
        expect(parseArcadeProgress({ type: 'arcade-progress', game: 'dive', score: 1, done: false, picks })).toBeNull();
    });

    it('drops broken messages', () => {
        expect(parseArcadeState({ ...state, game: 'x' })).toBeNull();
        expect(parseArcadeState({ ...state, seed: 2 ** 40 })).toBeNull();
        expect(parseArcadeState({ ...state, entries: [{ id: 1 }] })).toBeNull();
        expect(parseArcadeProgress({ type: 'arcade-progress', game: 'farm', score: -1, done: false })).toBeNull();
    });
});
