import type { EffectsController } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { TowerHost, type TowerSetup } from '../games/tower/host';
import { parseTowerHostMessage, parseTowerPlayerMessage, type EnemyView, type StateMessage, type TowerHostMessage } from '../games/tower/protocol';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { formatAnswer } from '../problems/problem';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const LANES = 3;
const BASE_HP = 5;
const DEFAULT_GRADE = 3;
const TICK_MS = 100;
const CALM_PACE = '0.5';
const RELAXED_PACE = '0.75';
const NORMAL_PACE = '1';
const ENEMY_ART =
    '<svg class="enemy-art" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 43 14v20L24 45 5 34V14Z"/><path class="enemy-eye" d="M13 20l9 3v5l-9-2ZM35 20l-9 3v5l9-2Z"/><path class="enemy-spike" d="M24 3v7M5 14l6 3M43 14l-6 3"/></svg>';

export interface TowerGameDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(): void };
    gameSwitch: GameSwitch;
}

// setupTowerGame runs the number defense: alone, or in a live room where all
// players defend one base together and the host sets the pace.
export function setupTowerGame(deps: TowerGameDeps): void {
    const { client, i18n, effects, celebration, gameSwitch } = deps;
    const view = elements.tower;

    let soloActive = false;
    let host: TowerHost | null = null;
    let state: StateMessage | null = null;
    let feedback = '';
    let feedbackKind = '';
    let ticker = 0;
    let lastTick = 0;
    const enemyNodes = new Map<number, HTMLElement>();

    const liveMode = (): Mode | null => {
        const current = client.state();
        if (current.status !== 'connected' && current.status !== 'reconnecting') return null;
        if (current.role === Role.ROLE_HOST) return 'host';
        return current.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === 'tower');
    const isLeader = (): boolean => mode() === 'solo' || mode() === 'host';
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);
    const ownId = (): string => (mode() === 'solo' ? SOLO_ID : client.state().participantId);

    const stopTicker = (): void => {
        window.clearInterval(ticker);
        ticker = 0;
    };

    const startTicker = (): void => {
        stopTicker();
        lastTick = performance.now();
        ticker = window.setInterval(() => {
            const now = performance.now();
            host?.tick(now - lastTick);
            lastTick = now;
        }, TICK_MS);
    };

    const applyVisibility = (): void => {
        view.root.hidden = !isVisible();
        syncStage();
        render();
    };

    const nameOf = (id: string): string => {
        if (id === SOLO_ID) return i18n.t('tower.you');
        const known = client.state().roster.find((entry) => entry.id === id);
        return known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
    };

    const receive = (message: TowerHostMessage): void => {
        if (message.type === 'tower-result') {
            if (plays()) setFeedback(message.hit ? 'tower.hit' : 'tower.no-hit', message.hit ? 'hit' : 'wrong');
            render();
            return;
        }
        const previous = state;
        state = message;
        const finished = message.phase === 'won' || message.phase === 'lost';
        if (finished && previous?.phase !== message.phase) {
            stopTicker();
            if (message.phase === 'won' && plays()) celebration.play();
        }
        render();
    };

    const setFeedback = (key: string, kind: string): void => {
        feedback = i18n.t(key);
        feedbackKind = kind;
    };

    const sendFromHost = (to: string | null, message: TowerHostMessage): void => {
        if (mode() === 'solo') {
            receive(message);
            return;
        }
        if (message.type === 'tower-state') receive(message);
        if (to === ownId()) {
            if (message.type === 'tower-result') receive(message);
            return;
        }
        client.sendJson(message, to ?? '');
    };

    const submit = (): void => {
        if (state === null || state.phase !== 'playing' || !plays()) return;
        const text = view.answer.value.trim();
        if (text === '') return;
        view.answer.value = '';
        if (mode() === 'solo' || mode() === 'host') host?.answer(ownId(), text);
        else client.sendJson({ type: 'tower-answer', text });
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const phase = state?.phase ?? 'lobby';
        const running = phase === 'playing' || phase === 'paused';
        const over = phase === 'won' || phase === 'lost';
        view.roomOpen.hidden = current === 'solo';
        view.kind.hidden = current !== 'host';
        view.kind.value = gameSwitch.current();
        view.leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        view.setup.hidden = !(isLeader() && !running);
        view.pause.hidden = !(isLeader() && running);
        view.pause.textContent = i18n.t(phase === 'paused' ? 'tower.resume' : 'tower.pause');
        view.status.textContent = statusText(current, phase);
        view.hud.hidden = state === null || phase === 'lobby';
        view.form.hidden = !(plays() && phase === 'playing');
        view.feedback.textContent = feedback;
        view.feedback.dataset.kind = feedback === '' ? '' : feedbackKind;
        view.result.hidden = !over;
        view.result.textContent = over ? i18n.t(phase === 'won' ? 'tower.won' : 'tower.lost') : '';
        if (state !== null) renderField(state);
        renderScores();
    };

    const statusText = (current: Mode, phase: string): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (phase === 'playing') return i18n.t(plays() ? 'tower.status-playing' : 'tower.status-playing-watch');
        if (phase === 'paused') return i18n.t('tower.status-paused');
        if (phase === 'won' || phase === 'lost') return '';
        if (current === 'host') return i18n.t('tower.status-lobby-host', { count: client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length });
        return i18n.t(current === 'solo' ? 'tower.status-solo' : 'tower.status-lobby-player');
    };

    const renderField = (message: StateMessage): void => {
        view.wave.textContent = i18n.t('tower.wave', { wave: message.wave, waves: message.waves });
        view.score.textContent = i18n.t('tower.score', { score: message.score });
        view.baseFill.style.setProperty('--meter', String(message.maxBaseHp === 0 ? 0 : message.baseHp / message.maxBaseHp));
        view.baseMeter.setAttribute('aria-label', i18n.t('tower.base'));
        view.baseMeter.setAttribute('aria-valuemax', String(message.maxBaseHp));
        view.baseMeter.setAttribute('aria-valuenow', String(message.baseHp));
        ensureLanes(message.lanes);
        syncEnemies(message.enemies);
        view.miss.hidden = message.lastMiss === null;
        if (message.lastMiss) {
            view.missText.textContent = i18n.t('tower.miss', {
                prompt: i18n.t(message.lastMiss.prompt.key, message.lastMiss.prompt.params),
                answer: formatAnswer(message.lastMiss.answer, i18n.dateLocale),
                explanation: i18n.t(message.lastMiss.explanation.key, message.lastMiss.explanation.params),
            });
        }
    };

    const ensureLanes = (count: number): void => {
        if (view.lanes.children.length === count) return;
        enemyNodes.clear();
        const lanes = Array.from({ length: count }, (_, index) => {
            const lane = document.createElement('div');
            lane.className = 'tower-lane';
            lane.dataset.lane = String(index);
            return lane;
        });
        view.lanes.replaceChildren(...lanes);
    };

    const syncEnemies = (enemies: EnemyView[]): void => {
        const alive = new Set(enemies.map((enemy) => enemy.id));
        for (const [id, node] of enemyNodes) {
            if (alive.has(id)) continue;
            node.remove();
            enemyNodes.delete(id);
        }
        for (const enemy of enemies) {
            let node = enemyNodes.get(enemy.id);
            if (node === undefined) {
                node = document.createElement('div');
                node.className = 'tower-enemy';
                node.setAttribute('role', 'listitem');
                node.dataset.lane = String(enemy.lane);
                node.insertAdjacentHTML('afterbegin', ENEMY_ART);
                const label = document.createElement('span');
                label.className = 'enemy-term';
                label.textContent = i18n.t(enemy.prompt.key, enemy.prompt.params);
                node.append(label);
                view.lanes.children[enemy.lane]?.append(node);
                enemyNodes.set(enemy.id, node);
            }
            node.style.setProperty('--progress', String(enemy.progress));
        }
    };

    const renderScores = (): void => {
        const entries = state?.kills ?? [];
        view.scoresWrap.hidden = entries.length === 0 || mode() === 'solo';
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            const own = entry.id === ownId() ? ` (${i18n.t('rhythm.you')})` : '';
            item.textContent = `${index + 1}. ${nameOf(entry.id)}${own} \u2013 ${i18n.t('tower.kills', { kills: entry.kills })}`;
            return item;
        });
        view.scores.replaceChildren(...items);
    };

    const defaultPace = (): string => {
        const pressure = effects.get().timePressure;
        if (pressure === 'normal') return NORMAL_PACE;
        return pressure === 'relaxed' ? RELAXED_PACE : CALM_PACE;
    };

    const setupFromForm = (): TowerSetup => ({
        selection: presetForGrade(Number(view.grade.value)),
        waves: Number(view.waves.value),
        lanes: LANES,
        baseHp: BASE_HP,
        pace: Number(view.pace.value),
    });

    const startRound = (): void => {
        if (mode() === 'solo') {
            host = new TowerHost({ send: sendFromHost, rng: createRng(randomSeed()) });
            state = null;
            enemyNodes.clear();
            view.lanes.replaceChildren();
        }
        if (host === null) return;
        feedback = '';
        enemyNodes.clear();
        view.lanes.replaceChildren();
        host.start(setupFromForm());
        startTicker();
    };

    const leaveSolo = (): void => {
        stopTicker();
        soloActive = false;
        host = null;
        state = null;
        feedback = '';
        applyVisibility();
    };

    client.onMessage((from, value) => {
        if (liveMode() === 'host') {
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') host?.hello(from);
            const message = parseTowerPlayerMessage(value);
            if (message !== null) host?.answer(from, message.text);
            return;
        }
        const message = parseTowerHostMessage(value);
        if (message !== null) receive(message);
    });

    client.subscribe(() => {
        const current = client.state();
        if (current.status === 'closed' || current.status === 'idle') {
            stopTicker();
            host = null;
            if (!soloActive) state = null;
        }
        if (current.status === 'connected' && current.role === Role.ROLE_HOST) {
            host ??= new TowerHost({ send: sendFromHost, rng: createRng(randomSeed()) });
        }
        applyVisibility();
    });
    gameSwitch.subscribe(applyVisibility);

    for (let grade = MIN_GRADE; grade <= MAX_GRADE; grade++) {
        const option = document.createElement('option');
        option.value = String(grade);
        option.textContent = i18n.t('rhythm.grade-option', { grade });
        view.grade.append(option);
    }
    view.grade.value = String(DEFAULT_GRADE);

    view.open.addEventListener('click', () => {
        if (soloActive || liveMode() !== null || otherGameOpen(view.root)) return;
        soloActive = true;
        state = null;
        host = null;
        feedback = '';
        view.pace.value = defaultPace();
        applyVisibility();
    });
    view.leave.addEventListener('click', () => (mode() === 'solo' ? leaveSolo() : client.leave()));
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.start.addEventListener('click', startRound);
    view.pause.addEventListener('click', () => {
        if (state?.phase === 'paused') host?.resume();
        else host?.pause();
    });
    view.form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit();
    });
}
