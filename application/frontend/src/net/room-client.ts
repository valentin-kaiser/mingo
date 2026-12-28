import {
    ConnectRequest,
    ConnectResponse,
    CreateRoomRequest,
    CreateRoomResponse,
    SendRequest,
} from '../gen/mingo/api/v1/rooms_service';
import { Role, RoomMode, type Participant } from '../gen/mingo/api/v1/rooms';
import type { ResumeStore } from './resume';

const CREATE_PATH = '/rpc/Rooms/Create';
const CONNECT_PATH = '/rpc/Rooms/Connect';
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 10_000;
const RECONNECT_ATTEMPTS = 8;
const ERROR_CODE_PATTERN = /\[(room\.[a-z-]+)\]/;

// Codes the client raises itself, next to the codes the server sends.
export const CODE_CONNECTION_FAILED = 'room.connection-failed';
export const CODE_CONNECTION_LOST = 'room.connection-lost';

export type RoomStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed';

export interface RoomState {
    status: RoomStatus;
    code: string;
    mode: RoomMode;
    role: Role;
    participantId: string;
    roster: Participant[];
    isLocked: boolean;
    // Code of the reason the room ended for this client, empty while it is open.
    closedCode: string;
}

// RoomError carries the stable code a translated text is picked by.
export class RoomError extends Error {
    readonly code: string;

    constructor(code: string, options?: ErrorOptions) {
        super(code, options);
        this.code = code;
    }
}

export interface SocketLike {
    onopen: ((event: Event) => void) | null;
    onmessage: ((event: MessageEvent) => void) | null;
    onclose: ((event: CloseEvent) => void) | null;
    send(data: string): void;
    close(): void;
}

export interface RoomClientDeps {
    // Origin of the server, for example https://mingo.example.
    origin: string;
    fetch: typeof fetch;
    openSocket(url: string): SocketLike;
    // schedule runs the function later and returns a function that cancels it.
    schedule(run: () => void, delayMs: number): () => void;
    resume: ResumeStore;
}

export interface Created {
    code: string;
    hostToken: string;
}

type Listener = () => void;
type MessageListener = (fromId: string, value: unknown) => void;

interface Pending {
    resolve: () => void;
    reject: (error: RoomError) => void;
}

export function createRoomClient(deps: RoomClientDeps) {
    let state = emptyState();
    let socket: SocketLike | null = null;
    let pending: Pending | null = null;
    let cancelRetry: (() => void) | null = null;
    let attempt = 0;
    const listeners = new Set<Listener>();
    const messageListeners = new Set<MessageListener>();

    const publish = (change: Partial<RoomState>): void => {
        state = { ...state, ...change };
        listeners.forEach((listener) => listener());
    };

    const send = (request: ConnectRequest): void => {
        socket?.send(JSON.stringify(ConnectRequest.toJSON(request)));
    };

    const settle = (error: RoomError | null): void => {
        const waiting = pending;
        pending = null;
        if (!waiting) return;
        if (error) waiting.reject(error);
        else waiting.resolve();
    };

    const end = (closedCode: string): void => {
        cancelRetry?.();
        cancelRetry = null;
        const old = socket;
        socket = null;
        old?.close();
        deps.resume.clear();
        publish({ status: 'closed', closedCode, roster: [] });
    };

    const fail = (code: string): void => {
        end(code);
        settle(new RoomError(code));
    };

    const handle = (response: ConnectResponse): void => {
        if (response.joined) {
            const joined = response.joined;
            attempt = 0;
            deps.resume.save({ code: joined.code, token: joined.token, role: joined.role });
            publish({
                status: 'connected',
                code: joined.code,
                mode: joined.mode,
                role: joined.role,
                participantId: joined.participantId,
                closedCode: '',
            });
            settle(null);
        } else if (response.roster) {
            publish({ roster: response.roster.participants, isLocked: response.roster.isLocked });
        } else if (response.relay) {
            deliver(response.relay.fromId, response.relay.payload);
        } else if (response.error) {
            handleError(response.error.code);
        } else if (response.closed) {
            end(response.closed.code);
            settle(new RoomError(response.closed.code));
        }
    };

    const handleError = (code: string): void => {
        // A refused join ends the attempt. Any other error is only reported:
        // the connection stays, the caller reads it from the promise of its action.
        if (state.status === 'connecting' || state.status === 'reconnecting') {
            fail(code);
            return;
        }
        console.warn('room request refused', code);
    };

    const deliver = (fromId: string, payload: Uint8Array): void => {
        let value: unknown;
        try {
            value = JSON.parse(new TextDecoder().decode(payload));
        } catch (error) {
            console.warn('reading room message failed', error);
            return;
        }
        messageListeners.forEach((listener) => listener(fromId, value));
    };

    const open = (join: ConnectRequest): void => {
        const url = socketUrl(deps.origin);
        const own = deps.openSocket(url);
        socket = own;
        own.onopen = () => send(join);
        own.onmessage = (event) => {
            if (socket !== own || typeof event.data !== 'string') return;
            try {
                handle(ConnectResponse.fromJSON(JSON.parse(event.data)));
            } catch (error) {
                console.warn('reading room event failed', error);
            }
        };
        own.onclose = () => {
            if (socket === own) lost(join);
        };
    };

    // lost handles a connection that ended without the server saying so.
    const lost = (join: ConnectRequest): void => {
        socket = null;
        if (state.status === 'connecting') {
            fail(CODE_CONNECTION_FAILED);
            return;
        }
        if (state.status !== 'connected' && state.status !== 'reconnecting') return;
        if (attempt >= RECONNECT_ATTEMPTS) {
            fail(CODE_CONNECTION_LOST);
            return;
        }
        const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
        attempt++;
        publish({ status: 'reconnecting' });
        cancelRetry = deps.schedule(() => {
            cancelRetry = null;
            open(resumeRequest(join));
        }, delay);
    };

    const resumeRequest = (join: ConnectRequest): ConnectRequest => {
        const record = deps.resume.load();
        if (!record) return join;
        return { join: { code: record.code, role: record.role, nickname: '', token: record.token } };
    };

    const start = (join: ConnectRequest): Promise<void> => {
        if (socket || state.status === 'connecting') {
            return Promise.reject(new RoomError(CODE_CONNECTION_FAILED));
        }
        attempt = 0;
        state = { ...emptyState(), status: 'connecting' };
        listeners.forEach((listener) => listener());
        return new Promise<void>((resolve, reject) => {
            pending = { resolve, reject };
            open(join);
        });
    };

    const joinRequest = (code: string, role: Role, nickname: string, token: string): ConnectRequest => ({
        join: { code: code.trim().toUpperCase(), role, nickname, token },
    });

    return {
        state: (): RoomState => state,

        subscribe(listener: Listener): () => void {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },

        onMessage(listener: MessageListener): () => void {
            messageListeners.add(listener);
            return () => messageListeners.delete(listener);
        },

        async create(mode: RoomMode, autoNames: boolean): Promise<Created> {
            let response: Response;
            try {
                response = await deps.fetch(deps.origin + CREATE_PATH, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(CreateRoomRequest.toJSON({ mode, autoNames })),
                });
            } catch (error) {
                throw new RoomError(CODE_CONNECTION_FAILED, { cause: error });
            }
            if (!response.ok) {
                throw new RoomError(codeFromText(await response.text()));
            }
            const created = CreateRoomResponse.fromJSON(await response.json());
            return { code: created.code, hostToken: created.hostToken };
        },

        host: (code: string, hostToken: string): Promise<void> =>
            start(joinRequest(code, Role.ROLE_HOST, '', hostToken)),

        join: (code: string, nickname: string): Promise<void> =>
            start(joinRequest(code, Role.ROLE_PLAYER, nickname, '')),

        watch: (code: string): Promise<void> => start(joinRequest(code, Role.ROLE_BOARD, '', '')),

        // resume returns to the room of an earlier visit. It resolves to false when there is none.
        async resume(): Promise<boolean> {
            const record = deps.resume.load();
            if (!record) return false;
            await start(joinRequest(record.code, record.role, '', record.token));
            return true;
        },

        sendJson(value: unknown, targetId = ''): void {
            const payload = new TextEncoder().encode(JSON.stringify(value));
            send({ send: SendRequest.fromJSON({ targetId, payload: bytesToBase64(payload) }) });
        },

        kick: (participantId: string): void => send({ kick: { participantId } }),
        rename: (participantId: string, nickname: string): void => send({ rename: { participantId, nickname } }),
        lock: (isLocked: boolean): void => send({ lock: { isLocked } }),
        closeRoom: (): void => send({ close: {} }),

        // leave ends the connection and forgets the room.
        leave(): void {
            if (state.status === 'idle' || state.status === 'closed') return;
            end('');
            settle(new RoomError(CODE_CONNECTION_FAILED));
        },
    };
}

export type RoomClient = ReturnType<typeof createRoomClient>;

function emptyState(): RoomState {
    return {
        status: 'idle',
        code: '',
        mode: RoomMode.ROOM_MODE_UNSPECIFIED,
        role: Role.ROLE_UNSPECIFIED,
        participantId: '',
        roster: [],
        isLocked: false,
        closedCode: '',
    };
}

function socketUrl(origin: string): string {
    return origin.replace(/^http/, 'ws') + CONNECT_PATH;
}

// codeFromText reads the code the server puts in square brackets at the end of an error text.
function codeFromText(text: string): string {
    const match = ERROR_CODE_PATTERN.exec(text);
    return match ? match[1] : CODE_CONNECTION_FAILED;
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
    });
    return btoa(binary);
}
