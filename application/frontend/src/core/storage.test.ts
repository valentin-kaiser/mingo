import { describe, expect, it } from 'vitest';
import { createDefaultEffects } from '../a11y/effects';
import { createRng } from './rng';
import { createDefaultSettings } from './settings';
import { createStorage, STORAGE_VERSION, type KeyValueStore } from './storage';
import { Round } from '../games/bingo/round';

const testSeed = 5;
const settingsKey = 'mingo_settings';
const currentRoundKey = 'mingo_current_round';
const roundsKey = 'mingo_rounds';

class MemoryStore implements KeyValueStore {
    items = new Map<string, string>();

    getItem(key: string): string | null {
        return this.items.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
        this.items.set(key, value);
    }
}

describe('settings storage', () => {
    it('returns defaults when nothing is stored', () => {
        expect(createStorage(new MemoryStore()).loadSettings()).toEqual(createDefaultSettings());
    });

    it('round-trips settings in a versioned envelope', () => {
        const store = new MemoryStore();
        const storage = createStorage(store);
        const settings = { ...createDefaultSettings(), maxRange: 30 };
        storage.saveSettings(settings);
        expect(JSON.parse(store.getItem(settingsKey)!).version).toBe(STORAGE_VERSION);
        expect(storage.loadSettings()).toEqual(settings);
    });

    it('reads data written before the envelope existed', () => {
        const store = new MemoryStore();
        store.setItem(settingsKey, JSON.stringify({ operations: ['+'], maxRange: 50, noNegative: false, wholeDivision: true, duplicates: true }));
        const settings = createStorage(store).loadSettings();
        expect(settings.operations).toEqual(['+']);
        expect(settings.maxRange).toBe(50);
    });

    it('keeps unreadable data under a backup key instead of deleting it', () => {
        const store = new MemoryStore();
        store.setItem(settingsKey, '{not json');
        expect(createStorage(store).loadSettings()).toEqual(createDefaultSettings());
        expect(store.getItem(settingsKey + '.corrupt')).toBe('{not json');
    });

    it('does not overwrite data of a newer version', () => {
        const store = new MemoryStore();
        const future = JSON.stringify({ version: STORAGE_VERSION + 1, data: { maxRange: 99 } });
        store.setItem(settingsKey, future);
        expect(createStorage(store).loadSettings()).toEqual(createDefaultSettings());
        expect(store.getItem(settingsKey + '.corrupt')).toBe(future);
    });
});

describe('round storage', () => {
    it('round-trips the current round and its deck', () => {
        const storage = createStorage(new MemoryStore());
        const round = Round.create(createDefaultSettings(), createRng(testSeed));
        round.new();
        round.new();
        storage.saveCurrentRound(round);
        const loaded = storage.loadCurrentRound();
        expect(loaded?.list()).toEqual(round.list());
        expect(loaded?.remaining()).toBe(round.remaining());
    });

    it('returns null when no current round is stored', () => {
        expect(createStorage(new MemoryStore()).loadCurrentRound()).toBeNull();
    });

    it('restores a finished round with an empty deck as empty', () => {
        const storage = createStorage(new MemoryStore());
        storage.saveCurrentRound(Round.fromData({ timestamp: new Date().toISOString(), exercises: [], deck: { collection: [] }, bingo: true }));
        const loaded = storage.loadCurrentRound();
        expect(loaded?.remaining()).toBe(0);
        expect(loaded?.bingo).toBe(true);
    });

    it('reads rounds written before the envelope existed', () => {
        const store = new MemoryStore();
        const exercise = { expression: '2 + 3', operation: '+', answer: 5, a: 2, b: 3, timestamp: 1 };
        store.setItem(roundsKey, JSON.stringify([{ timestamp: '2026-01-02T03:04:05.000Z', exercises: [exercise], deck: { collection: [] }, bingo: true }]));
        const rounds = createStorage(store).loadRounds();
        expect(rounds).toHaveLength(1);
        expect(rounds[0].list()[0].answer).toBe(5);
        expect(rounds[0].bingo).toBe(true);
    });

    it('drops invalid exercises and keeps the valid ones', () => {
        const store = new MemoryStore();
        const valid = { expression: '1 + 1', operation: '+', answer: 2, a: 1, b: 1 };
        store.setItem(currentRoundKey, JSON.stringify({ exercises: [valid, { answer: 'x' }, null, 'text'], deck: null }));
        const round = createStorage(store).loadCurrentRound();
        expect(round?.list()).toEqual([valid]);
    });

    it('returns an empty list for garbled rounds data', () => {
        const store = new MemoryStore();
        store.setItem(roundsKey, JSON.stringify({ not: 'a list' }));
        expect(createStorage(store).loadRounds()).toEqual([]);
    });
});

describe('display storage', () => {
    const fallback = createDefaultEffects(false);

    it('returns the fallback when no effects are stored', () => {
        expect(createStorage(new MemoryStore()).loadEffects(fallback)).toEqual(fallback);
    });

    it('round-trips effects', () => {
        const storage = createStorage(new MemoryStore());
        const config = { ...fallback, theme: 'contrast' as const, fontScale: 130 as const, particles: 20 };
        storage.saveEffects(config);
        expect(storage.loadEffects(fallback)).toEqual(config);
    });

    it('repairs invalid stored effects with the fallback', () => {
        const store = new MemoryStore();
        store.setItem('mingo_effects', JSON.stringify({ version: STORAGE_VERSION, data: { theme: 'neon', particles: 999 } }));
        const config = createStorage(store).loadEffects(fallback);
        expect(config.theme).toBe(fallback.theme);
        expect(config.particles).toBe(100);
    });

    it('remembers that the welcome dialog was seen', () => {
        const storage = createStorage(new MemoryStore());
        expect(storage.loadFirstRunDone()).toBe(false);
        storage.saveFirstRunDone();
        expect(storage.loadFirstRunDone()).toBe(true);
    });

    it('defaults the language to automatic and ignores unknown values', () => {
        const store = new MemoryStore();
        const storage = createStorage(store);
        expect(storage.loadLocalePreference()).toBe('auto');
        storage.saveLocalePreference('en');
        expect(storage.loadLocalePreference()).toBe('en');
        store.setItem('mingo_locale', JSON.stringify({ version: STORAGE_VERSION, data: 'fr' }));
        expect(storage.loadLocalePreference()).toBe('auto');
    });
});
