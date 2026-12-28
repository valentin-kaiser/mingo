import type { KeyValueStore } from '../core/storage';
import { Role } from '../gen/mingo/api/v1/rooms';

const RESUME_KEY = 'mingo_room';

// ResumeRecord is what a client needs to return to its room after a reload
// or a lost connection.
export interface ResumeRecord {
    code: string;
    token: string;
    role: Role;
}

export interface ResumeStore {
    load(): ResumeRecord | null;
    save(record: ResumeRecord): void;
    clear(): void;
}

const resumableRoles: readonly Role[] = [Role.ROLE_HOST, Role.ROLE_PLAYER, Role.ROLE_BOARD];

// createResumeStore keeps the record in the store it is given. The app passes
// sessionStorage, so the record ends with the tab and never reaches the server.
export function createResumeStore(store: KeyValueStore & { removeItem(key: string): void }): ResumeStore {
    return {
        load(): ResumeRecord | null {
            const raw = store.getItem(RESUME_KEY);
            if (raw === null) return null;
            try {
                const value: unknown = JSON.parse(raw);
                return parseRecord(value);
            } catch (error) {
                console.warn('reading room record failed', error);
                return null;
            }
        },
        save(record: ResumeRecord): void {
            store.setItem(RESUME_KEY, JSON.stringify(record));
        },
        clear(): void {
            store.removeItem(RESUME_KEY);
        },
    };
}

function parseRecord(value: unknown): ResumeRecord | null {
    if (typeof value !== 'object' || value === null) return null;
    const { code, token, role } = value as Record<string, unknown>;
    if (typeof code !== 'string' || typeof token !== 'string' || typeof role !== 'number') return null;
    if (!code || !token || !resumableRoles.includes(role as Role)) return null;
    return { code, token, role: role as Role };
}
