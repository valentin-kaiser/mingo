import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { elements } from './dom';
import { isLiveGame, showBingoMenu, showBoard, syncStage, type GameSwitch, type LiveGame } from './game-switch';

// setupHub wires the start screen: every game card has a live button that
// opens a room for that game, or switches the running room to it.
export function setupHub(client: RoomClient, gameSwitch: GameSwitch): void {
    let pendingGame: LiveGame | null = null;

    elements.hub.boardOpen.addEventListener('click', () => showBoard(true));
    elements.hub.boardHome.addEventListener('click', () => showBoard(false));
    elements.hub.bingoMenuOpen.addEventListener('click', () => showBingoMenu(true));
    elements.hub.bingoMenuBack.addEventListener('click', () => showBingoMenu(false));
    elements.hub.bingoSettingsOpen.addEventListener('click', () => {
        elements.effects.open.click();
        elements.effects.tabs.find((tab) => tab.dataset.settingsTab === 'games')?.click();
    });

    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-live-game]')) {
        button.addEventListener('click', () => {
            const game = button.dataset.liveGame ?? '';
            if (!isLiveGame(game)) return;
            const state = client.state();
            if (state.status === 'connected' && state.role === Role.ROLE_HOST) {
                gameSwitch.choose(game);
                return;
            }
            pendingGame = game;
            elements.room.open.click();
        });
    }

    client.subscribe(() => {
        const state = client.state();
        if (pendingGame === null || state.status !== 'connected') return;
        if (state.role === Role.ROLE_HOST) gameSwitch.choose(pendingGame);
        pendingGame = null;
    });

    syncStage();
}
