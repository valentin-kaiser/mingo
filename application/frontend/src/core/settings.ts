import type { Operator } from '../problems/exercise';

export interface Settings {
    operations: Operator[];
    maxRange: number;
    noNegative: boolean;
    wholeDivision: boolean;
    duplicates: boolean;
}

export const allOperators: readonly Operator[] = ['+', '-', '*', '/'];
export const minRange = 1;
export const maxRangeLimit = 100;
const defaultMaxRange = 10;

// createDefaultSettings returns a fresh copy so callers can never share state.
export function createDefaultSettings(): Settings {
    return {
        operations: [...allOperators],
        maxRange: defaultMaxRange,
        noNegative: true,
        wholeDivision: true,
        duplicates: false,
    };
}

// normalizeSettings turns untrusted data (for example from localStorage or a
// form) into valid settings. Invalid or missing values fall back to defaults.
export function normalizeSettings(raw: unknown): Settings {
    const defaults = createDefaultSettings();
    if (typeof raw !== 'object' || raw === null) {
        return defaults;
    }
    const data = raw as Record<string, unknown>;

    const operations = Array.isArray(data.operations)
        ? allOperators.filter((op) => (data.operations as unknown[]).includes(op))
        : [];
    const maxRange = typeof data.maxRange === 'number' && Number.isFinite(data.maxRange)
        ? Math.min(maxRangeLimit, Math.max(minRange, Math.trunc(data.maxRange)))
        : defaults.maxRange;

    return {
        operations: operations.length ? operations : defaults.operations,
        maxRange,
        noNegative: typeof data.noNegative === 'boolean' ? data.noNegative : defaults.noNegative,
        wholeDivision: typeof data.wholeDivision === 'boolean' ? data.wholeDivision : defaults.wholeDivision,
        duplicates: typeof data.duplicates === 'boolean' ? data.duplicates : defaults.duplicates,
    };
}
