import { beforeEach, describe, expect, it } from 'vitest';
import { Role, RoomMode } from '../gen/mingo/api/v1/rooms';
import { ConnectRequest } from '../gen/mingo/api/v1/rooms_service';
import { CODE_CONNECTION_FAILED, CODE_CONNECTION_LOST, RoomError, createRoomClient, type SocketLike } from './room-client';
import { createResumeStore } from './resume';

const ORIGIN = 'https://mingo.test';
const SECOND_MS = 1000;

class FakeSocket implements SocketLike {
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    sent: ConnectRequest[] = [];
    isClosed = false;

    constructor(readonly url: string) {}

    send(data: string): void {
        this.sent.push(ConnectRequest.fromJSON(JSON.parse(data)));
    }

    close(): void {
        this.isClosed = true;
    }

    // Server side helpers.
    open(): void {
        this.onopen?.({} as Event);
    }

    receive(event: unknown): void {
        this.onmessage?.({ data: JSON.stringify(event) } as MessageEvent);
    }

    drop(): void {
        this.onclose?.({} as CloseEvent);
    }
}

function setup() {
    const sockets: FakeSocket[] = [];
    const timers: { run: () => void; delayMs: number; cancelled: boolean }[] = [];
    const data = new Map<string, string>();
    const resume = createResumeStore({
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => void data.set(key, value),
        removeItem: (key) => void data.delete(key),
    });
    const requests: { url: string; body: string }[] = [];
    let createReply: () => Response = () => Response.json({ code: 'ABC234', hostToken: 'host-token' });

    const client = createRoomClient({
        origin: ORIGIN,
        fetch: async (url, init) => {
            requests.push({ url: String(url), body: String(init?.body) });
            return createReply();
        },
        openSocket: (url) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
        },
        schedule: (run, delayMs) => {
            const timer = { run, delayMs, cancelled: false };
            timers.push(timer);
            return () => {
                timer.cancelled = true;
            };
        },
        resume,
    });

    return {
        client,
        sockets,
        timers,
        resume,
        requests,
        setCreateReply: (reply: () => Response) => {
            createReply = reply;
        },
        // fireTimer runs the oldest timer that is still waiting.
        fireTimer: () => {
            const timer = timers.find((candidate) => !candidate.cancelled);
            if (!timer) throw new Error('no timer is waiting');
            timer.cancelled = true;
            timer.run();
        },
    };
}

const joined = (code = 'ABC234', role: Role = Role.ROLE_PLAYER, token = 'player-token') => ({
    joined: { participantId: 'p1', token, role, code, mode: RoomMode.ROOM_MODE_TEACHER },
});

const roster = (...ids: string[]) => ({
    roster: { participants: ids.map((id) => ({ id, role: Role.ROLE_PLAYER, nickname: id, number: 0, isConnected: true })), isLocked: false },
});

async function joinedPlayer(env: ReturnType<typeof setup>) {
    const joining = env.client.join('abc234', 'Mia');
    const socket = env.sockets[0];
    socket.open();
    socket.receive(joined());
    await joining;
    return socket;
}

describe('room client', () => {
    let env: ReturnType<typeof setup>;
    beforeEach(() => {
        env = setup();
    });

    it('creates a room with a POST to the server', async () => {
        const created = await env.client.create(RoomMode.ROOM_MODE_TEACHER, true);
        expect(created).toEqual({ code: 'ABC234', hostToken: 'host-token' });
        expect(env.requests[0].url).toBe(`${ORIGIN}/rpc/Rooms/Create`);
        expect(JSON.parse(env.requests[0].body)).toMatchObject({ autoNames: true });
    });

    it('reads the error code out of a refused creation', async () => {
        env.setCreateReply(() => new Response('creating room failed [room.limit-reached]', { status: 500 }));
        await expect(env.client.create(RoomMode.ROOM_MODE_GROUP, false)).rejects.toMatchObject({ code: 'room.limit-reached' });
    });

    it('reports a creation that did not reach the server', async () => {
        env.setCreateReply(() => {
            throw new Error('network down');
        });
        await expect(env.client.create(RoomMode.ROOM_MODE_GROUP, false)).rejects.toMatchObject({ code: CODE_CONNECTION_FAILED });
    });

    it('joins with an upper case code and the nickname once the socket is open', async () => {
        const joining = env.client.join(' abc234 ', 'Mia');
        const socket = env.sockets[0];
        expect(socket.url).toBe('wss://mingo.test/rpc/Rooms/Connect');
        expect(env.client.state().status).toBe('connecting');

        socket.open();
        expect(socket.sent[0].join).toMatchObject({ code: 'ABC234', role: Role.ROLE_PLAYER, nickname: 'Mia' });

        socket.receive(joined());
        await joining;
        expect(env.client.state()).toMatchObject({ status: 'connected', code: 'ABC234', participantId: 'p1' });
        expect(env.resume.load()).toEqual({ code: 'ABC234', token: 'player-token', role: Role.ROLE_PLAYER });
    });

    it('hosts with the token of the creation', async () => {
        const hosting = env.client.host('ABC234', 'host-token');
        env.sockets[0].open();
        expect(env.sockets[0].sent[0].join).toMatchObject({ role: Role.ROLE_HOST, token: 'host-token' });
        env.sockets[0].receive(joined('ABC234', Role.ROLE_HOST, 'host-token'));
        await hosting;
        expect(env.client.state().role).toBe(Role.ROLE_HOST);
    });

    it('watches as a board', async () => {
        const watching = env.client.watch('ABC234');
        env.sockets[0].open();
        expect(env.sockets[0].sent[0].join).toMatchObject({ role: Role.ROLE_BOARD });
        env.sockets[0].receive(joined('ABC234', Role.ROLE_BOARD, 'board-token'));
        await watching;
    });

    it('rejects a refused join and forgets the room', async () => {
        const joining = env.client.join('ABC234', 'Mia');
        env.sockets[0].open();
        env.sockets[0].receive({ error: { code: 'room.nickname-taken' } });
        await expect(joining).rejects.toMatchObject({ code: 'room.nickname-taken' });
        expect(env.client.state()).toMatchObject({ status: 'closed', closedCode: 'room.nickname-taken' });
        expect(env.resume.load()).toBeNull();
    });

    it('rejects a join when the socket closes before the server answers', async () => {
        const joining = env.client.join('ABC234', 'Mia');
        env.sockets[0].drop();
        await expect(joining).rejects.toBeInstanceOf(RoomError);
        await expect(joining).rejects.toMatchObject({ code: CODE_CONNECTION_FAILED });
    });

    it('tracks the roster and the lock', async () => {
        await joinedPlayer(env);
        env.sockets[0].receive({ roster: { participants: roster('a', 'b').roster.participants, isLocked: true } });
        expect(env.client.state().roster.map((entry) => entry.id)).toEqual(['a', 'b']);
        expect(env.client.state().isLocked).toBe(true);
    });

    it('notifies subscribers and stops after unsubscribing', async () => {
        let calls = 0;
        const unsubscribe = env.client.subscribe(() => calls++);
        const socket = await joinedPlayer(env);
        const seen = calls;
        expect(seen).toBeGreaterThan(0);
        unsubscribe();
        socket.receive(roster('a'));
        expect(calls).toBe(seen);
    });

    it('delivers relayed JSON messages', async () => {
        const socket = await joinedPlayer(env);
        const received: [string, unknown][] = [];
        env.client.onMessage((from, value) => received.push([from, value]));

        const payload = btoa(JSON.stringify({ type: 'card', cells: [1, 2] }));
        socket.receive({ relay: { fromId: 'h', payload } });
        socket.receive({ relay: { fromId: 'h', payload: btoa('not json') } });

        expect(received).toEqual([['h', { type: 'card', cells: [1, 2] }]]);
    });

    it('sends JSON to a target', async () => {
        const socket = await joinedPlayer(env);
        env.client.sendJson({ answer: 42 }, 'p2');
        const sent = socket.sent.at(-1)?.send;
        expect(sent?.targetId).toBe('p2');
        expect(JSON.parse(new TextDecoder().decode(sent?.payload))).toEqual({ answer: 42 });
    });

    it('sends moderation requests', async () => {
        const socket = await joinedPlayer(env);
        env.client.kick('p2');
        env.client.rename('p3', 'Lea');
        env.client.lock(true);
        env.client.closeRoom();
        const [kick, rename, lock, close] = socket.sent.slice(1);
        expect(kick.kick?.participantId).toBe('p2');
        expect(rename.rename).toMatchObject({ participantId: 'p3', nickname: 'Lea' });
        expect(lock.lock?.isLocked).toBe(true);
        expect(close.close).toBeDefined();
    });

    it('ends when the server closes the connection and does not reconnect', async () => {
        const socket = await joinedPlayer(env);
        socket.receive({ closed: { code: 'room.kicked' } });
        expect(env.client.state()).toMatchObject({ status: 'closed', closedCode: 'room.kicked' });
        expect(env.resume.load()).toBeNull();
        socket.drop();
        expect(env.timers).toHaveLength(0);
    });

    it('reconnects with the token after the connection dropped', async () => {
        const socket = await joinedPlayer(env);
        socket.drop();
        expect(env.client.state().status).toBe('reconnecting');
        expect(env.timers[0].delayMs).toBe(SECOND_MS);

        env.fireTimer();
        const second = env.sockets[1];
        second.open();
        expect(second.sent[0].join).toMatchObject({ code: 'ABC234', role: Role.ROLE_PLAYER, token: 'player-token' });

        second.receive(joined());
        expect(env.client.state().status).toBe('connected');
    });

    it('backs off between attempts and gives up', async () => {
        const socket = await joinedPlayer(env);
        socket.drop();
        const delays: number[] = [];
        for (let i = 0; i < 8; i++) {
            delays.push(env.timers.at(-1)?.delayMs ?? 0);
            env.fireTimer();
            env.sockets.at(-1)?.drop();
        }
        expect(delays).toEqual([1000, 2000, 4000, 8000, 10000, 10000, 10000, 10000]);
        expect(env.client.state()).toMatchObject({ status: 'closed', closedCode: CODE_CONNECTION_LOST });
    });

    it('stops reconnecting when the room is gone', async () => {
        const socket = await joinedPlayer(env);
        socket.drop();
        env.fireTimer();
        env.sockets[1].open();
        env.sockets[1].receive({ error: { code: 'room.not-found' } });
        expect(env.client.state()).toMatchObject({ status: 'closed', closedCode: 'room.not-found' });
        expect(env.timers.filter((timer) => !timer.cancelled)).toHaveLength(0);
    });

    it('returns to a saved room', async () => {
        env.resume.save({ code: 'ABC234', token: 'player-token', role: Role.ROLE_PLAYER });
        const resuming = env.client.resume();
        env.sockets[0].open();
        expect(env.sockets[0].sent[0].join).toMatchObject({ token: 'player-token' });
        env.sockets[0].receive(joined());
        await expect(resuming).resolves.toBe(true);
    });

    it('has nothing to resume without a saved room', async () => {
        await expect(env.client.resume()).resolves.toBe(false);
        expect(env.sockets).toHaveLength(0);
    });

    it('leaves the room and forgets it', async () => {
        const socket = await joinedPlayer(env);
        env.client.leave();
        expect(socket.isClosed).toBe(true);
        expect(env.client.state().status).toBe('closed');
        expect(env.resume.load()).toBeNull();
    });

    it('does not open a second connection while one is active', async () => {
        const first = env.client.join('ABC234', 'Mia');
        await expect(env.client.join('ABC234', 'Noah')).rejects.toBeInstanceOf(RoomError);
        env.sockets[0].open();
        env.sockets[0].receive(joined());
        await first;
        expect(env.sockets).toHaveLength(1);
    });
});
