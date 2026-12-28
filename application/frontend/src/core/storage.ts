import { Round } from '../games/bingo/round';
import { normalizeEffects, type EffectsConfig } from '../a11y/effects';
import type { Locale } from './i18n';
import { normalizeSettings, type Settings } from './settings';

const STORAGE_CURRENT_ROUND_KEY = 'mingo_current_round';
const STORAGE_SETTINGS_KEY = 'mingo_settings';
const STORAGE_ROUNDS_KEY = 'mingo_rounds';
const STORAGE_EFFECTS_KEY = 'mingo_effects';
const STORAGE_FIRST_RUN_KEY = 'mingo_first_run';
const STORAGE_LOCALE_KEY = 'mingo_locale';
const CORRUPT_SUFFIX = '.corrupt';

// Version 1 wraps the data in an envelope. Data written before the envelope
// existed is the bare value and counts as version 0.
export const STORAGE_VERSION = 1;

export type LocalePreference = Locale | 'auto';
const localePreferences: readonly LocalePreference[] = ['auto', 'de', 'en'];

export interface KeyValueStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

interface Envelope {
    version: number;
    data: unknown;
}

// createStorage returns the persistence of the game on top of a key value
// store such as localStorage. Unreadable data is never deleted: it is kept
// under "<key>.corrupt" and the defaults are used instead.
export function createStorage(store: KeyValueStore) {
    const read = (key: string): unknown => readEntry(store, key);
    const write = (key: string, data: unknown): void => writeEntry(store, key, data);

    return {
        loadSettings(): Settings {
            return normalizeSettings(read(STORAGE_SETTINGS_KEY));
        },
        saveSettings(settings: Settings): void {
            write(STORAGE_SETTINGS_KEY, settings);
        },
        // loadCurrentRound returns the stored round, or null when there is none.
        loadCurrentRound(): Round | null {
            const data = read(STORAGE_CURRENT_ROUND_KEY);
            return data ? Round.fromData(data) : null;
        },
        saveCurrentRound(round: Round | null): void {
            write(STORAGE_CURRENT_ROUND_KEY, round ? round.toData() : null);
        },
        // loadEffects returns the stored effects, or the fallback for missing or invalid values.
        loadEffects(fallback: EffectsConfig): EffectsConfig {
            return normalizeEffects(read(STORAGE_EFFECTS_KEY), fallback);
        },
        saveEffects(config: EffectsConfig): void {
            write(STORAGE_EFFECTS_KEY, config);
        },
        // The welcome dialog is shown until the player has seen it once.
        loadFirstRunDone(): boolean {
            return read(STORAGE_FIRST_RUN_KEY) === true;
        },
        saveFirstRunDone(): void {
            write(STORAGE_FIRST_RUN_KEY, true);
        },
        loadLocalePreference(): LocalePreference {
            const value = read(STORAGE_LOCALE_KEY);
            return localePreferences.find((preference) => preference === value) ?? 'auto';
        },
        saveLocalePreference(preference: LocalePreference): void {
            write(STORAGE_LOCALE_KEY, preference);
        },
        loadRounds(): Round[] {
            const data = read(STORAGE_ROUNDS_KEY);
            return Array.isArray(data) ? data.map((item) => Round.fromData(item)) : [];
        },
        saveRounds(rounds: Round[]): void {
            write(STORAGE_ROUNDS_KEY, rounds.map((round) => round.toData()));
        },
    };
}

export type Storage = ReturnType<typeof createStorage>;

function readEntry(store: KeyValueStore, key: string): unknown {
    const raw = store.getItem(key);
    if (raw === null) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        keepCorrupt(store, key, raw, error);
        return null;
    }

    if (!isEnvelope(parsed)) {
        return parsed;
    }
    if (parsed.version > STORAGE_VERSION) {
        keepCorrupt(store, key, raw, new Error(`unknown storage version ${parsed.version}`));
        return null;
    }
    return parsed.data;
}

function writeEntry(store: KeyValueStore, key: string, data: unknown): void {
    const envelope: Envelope = { version: STORAGE_VERSION, data };
    try {
        store.setItem(key, JSON.stringify(envelope));
    } catch (error) {
        console.error(`writing ${key} to storage failed`, error);
    }
}

function keepCorrupt(store: KeyValueStore, key: string, raw: string, cause: unknown): void {
    console.warn(`reading ${key} from storage failed, keeping the raw value`, cause);
    try {
        store.setItem(key + CORRUPT_SUFFIX, raw);
    } catch (error) {
        console.error(`keeping the raw value of ${key} failed`, error);
    }
}

function isEnvelope(value: unknown): value is Envelope {
    if (typeof value !== 'object' || value === null) return false;
    const candidate = value as Record<string, unknown>;
    return typeof candidate.version === 'number' && 'data' in candidate;
}
