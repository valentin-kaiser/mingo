import type { I18n } from '../core/i18n';
import { Role, RoomMode, type Participant } from '../gen/mingo/api/v1/rooms';
import { CODE_CONNECTION_FAILED, RoomError, type RoomClient } from '../net/room-client';
import { elements } from './dom';

const ROOM_QUERY_PARAMETER = 'room';
const CODE_LENGTH = 6;

// setupRoomDialog connects the live room dialog with the room client.
// Every text comes from the locale files, the server only sends codes.
export function setupRoomDialog(client: RoomClient, i18n: I18n): void {
    const form = elements.room;
    // Code of the notice shown above the form, empty when there is none.
    let noticeCode = '';
    let renamingId = '';
    let renameDraft = '';
    let previousStatus = client.state().status;

    const showNotice = (code: string): void => {
        noticeCode = code;
        render();
    };

    const fail = (error: unknown): void => {
        console.warn('room action failed', error);
        showNotice(error instanceof RoomError ? error.code : CODE_CONNECTION_FAILED);
    };

    const render = (): void => {
        const state = client.state();
        const inRoom = state.status === 'connecting' || state.status === 'connected' || state.status === 'reconnecting';

        form.start.hidden = inRoom;
        form.lobby.hidden = !inRoom;
        form.leave.hidden = !inRoom;
        form.error.hidden = noticeCode === '';
        form.error.textContent = noticeCode === '' ? '' : i18n.t(`error.${noticeCode}`);
        form.open.classList.toggle('is-live', state.status === 'connected');

        if (!inRoom) return;
        form.codeDisplay.textContent = state.code;
        form.status.textContent = statusText(state.status, state.role, state.roster);
        form.hostActions.hidden = state.role !== Role.ROLE_HOST;
        form.lock.checked = state.isLocked;
        renderRoster(state.roster, state.participantId, state.role === Role.ROLE_HOST);
    };

    const statusText = (status: string, role: Role, roster: Participant[]): string => {
        if (status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (status === 'connecting') return i18n.t('room.status-connecting');
        const players = roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length;
        return i18n.t(roleKey(role), { count: players });
    };

    const roleKey = (role: Role): string => {
        if (role === Role.ROLE_HOST) return 'room.status-host';
        if (role === Role.ROLE_BOARD) return 'room.status-board';
        return 'room.status-player';
    };

    const displayName = (entry: Participant): string => {
        if (entry.role === Role.ROLE_HOST) return i18n.t('room.host');
        if (entry.role === Role.ROLE_BOARD) return i18n.t('room.board');
        return entry.nickname !== '' ? entry.nickname : i18n.t('room.player-number', { number: entry.number });
    };

    const renderRoster = (roster: Participant[], ownId: string, isHost: boolean): void => {
        const items = roster.map((entry) => rosterItem(entry, entry.id === ownId, isHost));
        form.roster.replaceChildren(...items);
    };

    const rosterItem = (entry: Participant, isOwn: boolean, isHost: boolean): HTMLElement => {
        const item = document.createElement('li');
        item.className = 'roster-item';
        item.classList.toggle('is-offline', !entry.isConnected);

        if (renamingId === entry.id) {
            item.append(renameForm(entry));
            return item;
        }

        const name = document.createElement('span');
        name.className = 'roster-name';
        name.textContent = isOwn ? `${displayName(entry)} ${i18n.t('room.you')}` : displayName(entry);
        item.append(name);

        if (!entry.isConnected) {
            const offline = document.createElement('span');
            offline.className = 'roster-state';
            offline.textContent = i18n.t('room.offline');
            item.append(offline);
        }
        if (isHost && entry.role !== Role.ROLE_HOST) {
            item.append(
                actionButton('room.rename', () => {
                    renamingId = entry.id;
                    renameDraft = entry.nickname;
                    render();
                }),
                actionButton('room.kick', () => client.kick(entry.id)),
            );
        }
        return item;
    };

    const renameForm = (entry: Participant): HTMLElement => {
        const wrapper = document.createElement('form');
        wrapper.className = 'roster-rename';

        const input = document.createElement('input');
        input.className = 'sheet-number';
        input.maxLength = 16;
        input.value = renameDraft;
        input.setAttribute('aria-label', i18n.t('room.nickname'));
        input.addEventListener('input', () => {
            renameDraft = input.value;
        });

        const save = actionButton('room.save', () => undefined);
        save.type = 'submit';
        wrapper.addEventListener('submit', (event) => {
            event.preventDefault();
            client.rename(entry.id, renameDraft);
            renamingId = '';
            render();
        });
        wrapper.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            renamingId = '';
            render();
        });

        wrapper.append(input, save);
        queueMicrotask(() => input.focus());
        return wrapper;
    };

    const actionButton = (key: string, onClick: () => void): HTMLButtonElement => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn ghost';
        button.textContent = i18n.t(key);
        button.addEventListener('click', onClick);
        return button;
    };

    const create = async (mode: RoomMode): Promise<void> => {
        noticeCode = '';
        try {
            const created = await client.create(mode, form.autoNames.checked);
            await client.host(created.code, created.hostToken);
        } catch (error) {
            fail(error);
        }
    };

    const enter = async (action: () => Promise<void>): Promise<void> => {
        noticeCode = '';
        try {
            await action();
        } catch (error) {
            fail(error);
        }
    };

    client.subscribe(() => {
        const state = client.state();
        const wasInRoom = previousStatus === 'connected' || previousStatus === 'reconnecting';
        previousStatus = state.status;
        // The room ended while the player was in it: tell why, even if the dialog is closed.
        if (wasInRoom && state.status === 'closed' && state.closedCode !== '') {
            noticeCode = state.closedCode;
            if (!form.dialog.open) form.dialog.showModal();
        }
        render();
    });

    form.createTeacher.addEventListener('click', () => void create(RoomMode.ROOM_MODE_TEACHER));
    form.createGroup.addEventListener('click', () => void create(RoomMode.ROOM_MODE_GROUP));
    form.join.addEventListener('click', () => void enter(() => client.join(form.code.value, form.nickname.value)));
    form.watch.addEventListener('click', () => void enter(() => client.watch(form.code.value)));
    form.lock.addEventListener('change', () => client.lock(form.lock.checked));
    form.closeAll.addEventListener('click', () => {
        if (window.confirm(i18n.t('room.close-confirm'))) client.closeRoom();
    });
    form.leave.addEventListener('click', () => {
        client.leave();
        noticeCode = '';
        render();
    });
    form.open.addEventListener('click', () => {
        render();
        form.dialog.showModal();
    });
    form.close.addEventListener('click', () => form.dialog.close());

    const sharedCode = new URLSearchParams(location.search).get(ROOM_QUERY_PARAMETER);
    if (sharedCode !== null) {
        form.code.value = sharedCode.trim().toUpperCase().slice(0, CODE_LENGTH);
        form.dialog.showModal();
    }

    // A reload or a lost connection returns to the room of this tab.
    client.resume().catch((error) => console.warn('returning to the room failed', error));
    render();
}
