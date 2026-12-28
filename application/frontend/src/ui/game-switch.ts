import type { RoomClient } from '../net/room-client';
import { Role } from '../gen/mingo/api/v1/rooms';
import { elements } from './dom';

export type LiveGame = 'bingo' | 'rhythm' | 'quiz' | 'tower';

const liveGames: readonly string[] = ['bingo', 'rhythm', 'quiz', 'tower'];
const DEFAULT_GAME: LiveGame = 'bingo';

export interface GameSwitch {
    current(): LiveGame;
    // choose is used by the host: it changes the game and tells the room.
    choose(game: LiveGame): void;
    subscribe(listener: () => void): void;
}

// createGameSwitch keeps which game a live room plays. Only the host chooses;
// everybody else follows the message. A new or returning participant learns
// the game from the answer to their hello.
export function createGameSwitch(client: RoomClient): GameSwitch {
    let game: LiveGame = DEFAULT_GAME;
    const listeners: (() => void)[] = [];

    const apply = (next: LiveGame): void => {
        if (next === game) return;
        game = next;
        listeners.forEach((listener) => listener());
    };

    client.onMessage((from, value) => {
        const role = client.state().role;
        if (role === Role.ROLE_HOST) {
            if (isRecord(value) && value.type === 'hello') client.sendJson({ type: 'switch', game }, from);
            return;
        }
        if (isRecord(value) && value.type === 'switch' && typeof value.game === 'string' && liveGames.includes(value.game)) {
            apply(value.game as LiveGame);
        }
    });

    // A board cannot say hello, so the host announces the game whenever somebody new is connected.
    const known = new Set<string>();
    client.subscribe(() => {
        const state = client.state();
        if (state.status === 'closed' || state.status === 'idle') {
            apply(DEFAULT_GAME);
            known.clear();
            return;
        }
        if (state.role !== Role.ROLE_HOST) return;
        const present = state.roster.filter((entry) => entry.role !== Role.ROLE_HOST && entry.isConnected);
        const isNew = present.some((entry) => !known.has(entry.id));
        known.clear();
        present.forEach((entry) => known.add(entry.id));
        if (isNew) client.sendJson({ type: 'switch', game });
    });

    return {
        current: () => game,
        choose: (next) => {
            apply(next);
            client.sendJson({ type: 'switch', game: next });
        },
        subscribe: (listener) => {
            listeners.push(listener);
        },
    };
}

// isLiveGame narrows the value of a game select.
export function isLiveGame(value: string): value is LiveGame {
    return liveGames.includes(value);
}

// syncStage shows the board while no game screen is open.
export function syncStage(): void {
    elements.stage.hidden = !elements.game.root.hidden || !elements.rhythm.root.hidden || !elements.quiz.root.hidden || !elements.tower.root.hidden;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}
