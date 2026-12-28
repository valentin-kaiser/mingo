import type { Exercise } from '../problems/exercise';
import { Deck } from '../games/bingo/deck';
import { Round } from '../games/bingo/round';
import { normalizeSettings, type Settings } from './settings';

const STORAGE_CURRENT_ROUND_KEY = 'mingo_current_round';
const STORAGE_SETTINGS_KEY = 'mingo_settings';
const STORAGE_ROUNDS_KEY = 'mingo_rounds';

interface RoundData {
    timestamp?: string;
    exercises?: Exercise[];
    deck?: { collection?: Exercise[] };
    bingo?: boolean;
}

export function saveCurrentRound(round: Round | null): void {
    localStorage.setItem(STORAGE_CURRENT_ROUND_KEY, JSON.stringify(round));
}

// loadCurrentRound returns the stored round, or null when there is none.
export function loadCurrentRound(): Round | null {
    const data = localStorage.getItem(STORAGE_CURRENT_ROUND_KEY);
    const round = data ? JSON.parse(data) as RoundData | null : null;
    return round ? toRound(round) : null;
}

export function saveSettings(settings: Settings): void {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
}

export function loadSettings(): Settings {
    const data = localStorage.getItem(STORAGE_SETTINGS_KEY);
    return normalizeSettings(data ? JSON.parse(data) : null);
}

export function saveRounds(rounds: Round[]): void {
    localStorage.setItem(STORAGE_ROUNDS_KEY, JSON.stringify(rounds));
}

export function loadRounds(): Round[] {
    const data = localStorage.getItem(STORAGE_ROUNDS_KEY);
    const rounds = data ? JSON.parse(data) as RoundData[] : [];
    return rounds.map(toRound);
}

function toRound(data: RoundData): Round {
    return new Round(
        data.timestamp ? new Date(data.timestamp) : new Date(),
        data.exercises ?? [],
        new Deck(data.deck?.collection ?? []),
        data.bingo ?? false,
    );
}
