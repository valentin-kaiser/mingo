import type { TrackName } from '../audio/tracks';
import type { I18n } from '../core/i18n';
import type { RoomClient } from '../net/room-client';
import { Role, RoomMode } from '../gen/mingo/api/v1/rooms';
import { elements } from './dom';

export type LiveGame = 'bingo' | 'rhythm' | 'quiz' | 'tower' | 'escape' | 'pairs' | 'farm' | 'runner' | 'code' | 'racer' | 'dive';

const liveGames: readonly string[] = ['bingo', 'rhythm', 'quiz', 'tower', 'escape', 'pairs', 'farm', 'runner', 'code', 'racer', 'dive'];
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

const extraScreens: { root: HTMLElement; track: TrackName }[] = [];

// registerGameScreen adds a game whose screen is built in code, so the menu,
// the stage and the music know about it.
export function registerGameScreen(root: HTMLElement, track: TrackName): void {
    extraScreens.push({ root, track });
}

export function registeredScreens(): readonly { root: HTMLElement; track: TrackName }[] {
    return extraScreens;
}

function gameRoots(): HTMLElement[] {
    return [elements.game.root, elements.rhythm.root, elements.quiz.root, elements.tower.root, elements.escape.root, elements.pairs.root, ...extraScreens.map((screen) => screen.root)];
}

// fillGameKinds gives every game selector the full list of games.
export function fillGameKinds(i18n: I18n): void {
    for (const select of document.querySelectorAll<HTMLSelectElement>('select[id$="-kind"]')) {
        const options = liveGames.map((game) => {
            const option = document.createElement('option');
            option.value = game;
            option.textContent = i18n.t(`game.kind-${game}`);
            return option;
        });
        select.replaceChildren(...options);
    }
}

// otherGameOpen tells whether a game screen except the given one is showing.
export function otherGameOpen(self: HTMLElement): boolean {
    return gameRoots().some((root) => root !== self && !root.hidden);
}

// isLiveGame narrows the value of a game select.
export function isLiveGame(value: string): value is LiveGame {
    return liveGames.includes(value);
}

// hostPlays tells whether the host of the room also plays: in a group room the
// host is a player, in a room led by a teacher they only run the game.
export function hostPlays(client: RoomClient): boolean {
    const state = client.state();
    const connected = state.status === 'connected' || state.status === 'reconnecting';
    return connected && state.role === Role.ROLE_HOST && state.mode === RoomMode.ROOM_MODE_GROUP;
}

let boardOpen = false;
let bingoMenuOpen = false;

// showBingoMenu opens or closes the page where the bingo mode is chosen.
export function showBingoMenu(open: boolean): void {
    bingoMenuOpen = open;
    syncStage();
}

// showBoard opens or closes the board of the teacher, the bingo caller screen.
export function showBoard(open: boolean): void {
    boardOpen = open;
    syncStage();
}

// syncStage shows the menu while nothing else is open, and the board when the teacher asked for it.
export function syncStage(): void {
    const gameOpen = gameRoots().some((root) => !root.hidden);
    elements.stage.hidden = gameOpen || !boardOpen;
    elements.hub.root.hidden = gameOpen || boardOpen || bingoMenuOpen;
    elements.hub.bingoMenu.hidden = gameOpen || boardOpen || !bingoMenuOpen;
    elements.footer.hidden = elements.stage.hidden;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}
