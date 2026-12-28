import type { I18n } from '../core/i18n';
import { Role, type Participant } from '../gen/mingo/api/v1/rooms';

// participantName is how a participant is shown. The server sends no texts, so
// roles and numbered players are written here.
export function participantName(entry: Participant, i18n: I18n): string {
    if (entry.role === Role.ROLE_HOST) return i18n.t('room.host');
    if (entry.role === Role.ROLE_BOARD) return i18n.t('room.board');
    return entry.nickname !== '' ? entry.nickname : i18n.t('room.player-number', { number: entry.number });
}
