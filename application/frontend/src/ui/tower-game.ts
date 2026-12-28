import type { WinKind } from './celebration';
import type { EffectsController } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { SLOT_PROGRESS, SLOTS_PER_LANE, TOWER_COST, TowerHost, UPGRADE_COST, MAX_TOWER_LEVEL, type TowerSetup } from '../games/tower/host';
import {
    parseTowerHostMessage,
    parseTowerPlayerMessage,
    type EnemyView,
    type ResultMessage,
    type StateMessage,
    type TowerHostMessage,
    type TowerView,
} from '../games/tower/protocol';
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
const PERCENT = 100;
const PAD_OFFSET_SHARE = 0.55;
const FORTRESS_HIT_PROGRESS = 0.95;
const SHOT_MS = 380;
const EFFECT_MS = 600;
const ENEMY_ART =
    '<svg class="enemy-art" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 43 14v20L24 45 5 34V14Z"/><path class="enemy-eye" d="M13 20l9 3v5l-9-2ZM35 20l-9 3v5l9-2Z"/><path class="enemy-spike" d="M24 3v7M5 14l6 3M43 14l-6 3"/></svg>';
const TOWER_ART =
    '<svg class="tower-art" viewBox="0 0 48 64" aria-hidden="true"><path class="tower-stone" d="M10 62 13 26h22l3 36Z"/><path class="tower-stone-light" d="M13 26h22l-1 8H14Z"/><path class="tower-roof" d="M8 26 24 6l16 20Z"/><rect class="tower-window" x="21" y="38" width="6" height="12" rx="3"/><circle class="tower-orb" cx="24" cy="12" r="4"/></svg>';
const FORTRESS_ART =
    '<svg viewBox="0 0 160 80" aria-hidden="true"><path class="fort-wall" d="M6 78V32h24v-10h-6V8h12v14h-6v10h20v-8h-6V12h12v12h-6v8h20V20h-6V6h12v14h-6v12h20v-8h-6V12h12v12h-6v8h20V22h-6V8h12v14h-6v10h24v46Z"/><path class="fort-gate" d="M66 78V54a14 14 0 0 1 28 0v24Z"/><path class="fort-flag" d="M80 8V-6l16 6-16 6"/></svg>';

export interface TowerGameDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

interface Pad {
    button: HTMLButtonElement;
    lane: number;
    slot: number;
    x: number;
    y: number;
}

// setupTowerGame runs the number defense: enemies walk towards a fortress,
// players earn coins by solving tasks and spend them on towers that shoot.
export function setupTowerGame(deps: TowerGameDeps): void {
    const { client, i18n, effects, celebration, gameSwitch } = deps;
    const view = elements.tower;

    let soloActive = false;
    let host: TowerHost | null = null;
    let state: StateMessage | null = null;
    let taskText = '';
    let feedback = '';
    let feedbackKind = '';
    let revealText = '';
    let ticker = 0;
    let lastTick = 0;
    let lastCoins = -1;
    let lastTowers = 0;
    let previousEnemies = new Map<number, EnemyView>();
    const enemyNodes = new Map<number, HTMLElement>();
    const pads = new Map<string, Pad>();
    let fortress: HTMLElement | null = null;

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
    const fullMotion = (): boolean => effects.get().motion === 'full';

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
        if (message.type === 'tower-task') {
            taskText = message.prompt ? i18n.t(message.prompt.key, message.prompt.params) : '';
            render();
            return;
        }
        if (message.type === 'tower-result') {
            showResult(message);
            render();
            return;
        }
        const previous = state;
        state = message;
        const finished = message.phase === 'won' || message.phase === 'lost';
        if (finished && previous?.phase !== message.phase) {
            stopTicker();
            if (message.phase === 'won' && plays()) celebration.play('fireworks');
        }
        render();
    };

    const showResult = (result: ResultMessage): void => {
        revealText = '';
        if (result.correct) {
            feedback = i18n.t('tower.gain', { gained: result.gained });
            feedbackKind = 'hit';
            return;
        }
        feedback = i18n.t('quiz.result-wrong');
        feedbackKind = 'wrong';
        if (result.reveal) {
            revealText = i18n.t('tower.reveal', {
                answer: formatAnswer(result.reveal.answer, i18n.dateLocale),
                explanation: i18n.t(result.reveal.explanation.key, result.reveal.explanation.params),
            });
        }
    };

    const sendFromHost = (to: string | null, message: TowerHostMessage): void => {
        if (mode() === 'solo') {
            receive(message);
            return;
        }
        if (message.type === 'tower-state') receive(message);
        if (to === ownId()) {
            if (message.type !== 'tower-state') receive(message);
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

    const build = (lane: number, slot: number): void => {
        if (state === null || state.phase !== 'playing' || !plays()) return;
        const standing = state.towers.find((tower) => tower.lane === lane && tower.slot === slot);
        const cost = standing ? UPGRADE_COST : TOWER_COST;
        if (state.coins < cost && !(standing && standing.level >= MAX_TOWER_LEVEL)) {
            feedback = i18n.t('tower.poor');
            feedbackKind = 'wrong';
            render();
            return;
        }
        if (mode() === 'solo' || mode() === 'host') host?.build(lane, slot);
        else client.sendJson({ type: 'tower-build', lane, slot });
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
        view.form.hidden = !(plays() && phase === 'playing' && taskText !== '');
        view.task.textContent = taskText;
        view.feedback.textContent = feedback;
        view.feedback.dataset.kind = feedback === '' ? '' : feedbackKind;
        view.miss.hidden = revealText === '';
        view.missText.textContent = revealText;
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

    const laneX = (lane: number, lanes: number): number => ((lane + 0.5) / lanes) * PERCENT;

    const ensureScene = (lanes: number): void => {
        if (view.lanes.dataset.lanes === String(lanes)) return;
        view.lanes.dataset.lanes = String(lanes);
        view.lanes.replaceChildren();
        pads.clear();
        enemyNodes.clear();
        previousEnemies = new Map();
        for (let lane = 0; lane < lanes; lane++) {
            const path = document.createElement('div');
            path.className = 'td-path';
            path.style.setProperty('--x', String(laneX(lane, lanes)));
            path.style.setProperty('--w', String(PERCENT / lanes - 4));
            view.lanes.append(path);
            for (let slot = 0; slot < SLOTS_PER_LANE; slot++) view.lanes.append(createPad(lane, slot, lanes));
        }
        fortress = document.createElement('div');
        fortress.className = 'td-sprite td-fortress';
        fortress.style.setProperty('--x', String(PERCENT / 2));
        fortress.style.setProperty('--y', String(PERCENT));
        fortress.innerHTML = FORTRESS_ART;
        view.lanes.append(fortress);
    };

    const createPad = (lane: number, slot: number, lanes: number): HTMLButtonElement => {
        const side = slot % 2 === 0 ? -1 : 1;
        const x = laneX(lane, lanes) + side * (PERCENT / lanes) * PAD_OFFSET_SHARE;
        const y = SLOT_PROGRESS[slot] * PERCENT;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'td-sprite td-pad is-empty';
        button.style.setProperty('--x', String(x));
        button.style.setProperty('--y', String(y));
        button.addEventListener('click', () => build(lane, slot));
        pads.set(`${lane}:${slot}`, { button, lane, slot, x, y });
        return button;
    };

    const renderField = (message: StateMessage): void => {
        view.wave.textContent = i18n.t('tower.wave', { wave: message.wave, waves: message.waves });
        view.score.textContent = i18n.t('tower.score', { score: message.score });
        view.coins.textContent = i18n.t('tower.coins', { coins: message.coins });
        if (lastCoins !== -1 && message.coins !== lastCoins) bump(view.coins);
        lastCoins = message.coins;
        view.baseFill.style.setProperty('--meter', String(message.maxBaseHp === 0 ? 0 : message.baseHp / message.maxBaseHp));
        view.baseMeter.setAttribute('aria-label', i18n.t('tower.base'));
        view.baseMeter.setAttribute('aria-valuemax', String(message.maxBaseHp));
        view.baseMeter.setAttribute('aria-valuenow', String(message.baseHp));
        ensureScene(message.lanes);
        renderTowers(message);
        renderEnemies(message);
        playShots(message);
    };

    const bump = (node: HTMLElement): void => {
        node.classList.remove('is-bump');
        void node.getBoundingClientRect();
        node.classList.add('is-bump');
    };

    const renderTowers = (message: StateMessage): void => {
        for (const pad of pads.values()) {
            const tower = message.towers.find((entry) => entry.lane === pad.lane && entry.slot === pad.slot);
            updatePad(pad, tower, message.coins);
        }
        if (message.towers.length > lastTowers && fullMotion()) shakeStage();
        lastTowers = message.towers.length;
    };

    const updatePad = (pad: Pad, tower: TowerView | undefined, coins: number): void => {
        const side = i18n.t(pad.slot % 2 === 0 ? 'tower.side-left' : 'tower.side-right');
        const params = { lane: pad.lane + 1, side, cost: tower ? UPGRADE_COST : TOWER_COST };
        const maxed = tower !== undefined && tower.level >= MAX_TOWER_LEVEL;
        const key = tower === undefined ? 'tower.pad-free' : maxed ? 'tower.pad-max' : 'tower.pad-upgrade';
        pad.button.setAttribute('aria-label', i18n.t(key, params));
        pad.button.title = i18n.t(key, params);
        pad.button.classList.toggle('is-empty', tower === undefined);
        pad.button.classList.toggle('is-level-2', tower?.level === MAX_TOWER_LEVEL);
        pad.button.classList.toggle('is-poor', !maxed && coins < params.cost);
        const hasArt = pad.button.querySelector('.tower-art') !== null;
        if (tower !== undefined && !hasArt) pad.button.innerHTML = TOWER_ART;
        if (tower === undefined && hasArt) pad.button.replaceChildren();
    };

    const renderEnemies = (message: StateMessage): void => {
        const alive = new Set(message.enemies.map((enemy) => enemy.id));
        for (const [id, node] of enemyNodes) {
            if (alive.has(id)) continue;
            const last = previousEnemies.get(id);
            if (last !== undefined) enemyGone(last);
            node.remove();
            enemyNodes.delete(id);
        }
        for (const enemy of message.enemies) {
            let node = enemyNodes.get(enemy.id);
            if (node === undefined) {
                node = document.createElement('div');
                node.className = 'td-sprite td-enemy';
                node.dataset.lane = String(enemy.lane);
                node.insertAdjacentHTML('afterbegin', ENEMY_ART);
                node.insertAdjacentHTML('beforeend', '<span class="td-hp"><i></i></span>');
                node.style.setProperty('--x', String(laneX(enemy.lane, message.lanes)));
                view.lanes.append(node);
                enemyNodes.set(enemy.id, node);
            }
            node.style.setProperty('--y', String(enemy.progress * PERCENT));
            node.style.setProperty('--hp', String(enemy.hp / enemy.maxHp));
        }
        previousEnemies = new Map(message.enemies.map((enemy) => [enemy.id, enemy]));
    };

    const enemyGone = (enemy: EnemyView): void => {
        if (enemy.progress >= FORTRESS_HIT_PROGRESS) {
            fortress?.classList.remove('is-hit');
            void fortress?.getBoundingClientRect();
            fortress?.classList.add('is-hit');
            if (fullMotion()) shakeStage();
            return;
        }
        if (!fullMotion()) return;
        spawnEffect('td-boom', laneXOf(enemy.lane), enemy.progress * PERCENT);
    };

    const laneXOf = (lane: number): number => laneX(lane, state?.lanes ?? LANES);

    const spawnEffect = (className: string, x: number, y: number): HTMLElement => {
        const node = document.createElement('div');
        node.className = `td-sprite ${className}`;
        node.style.setProperty('--x', String(x));
        node.style.setProperty('--y', String(y));
        view.lanes.append(node);
        window.setTimeout(() => node.remove(), EFFECT_MS);
        return node;
    };

    const playShots = (message: StateMessage): void => {
        if (!fullMotion()) return;
        for (const shot of message.shots) {
            const pad = pads.get(`${shot.lane}:${shot.slot}`);
            if (pad === undefined) continue;
            const target = message.enemies.find((enemy) => enemy.id === shot.enemy) ?? previousEnemies.get(shot.enemy);
            const endX = laneX(shot.lane, message.lanes);
            const endY = (target?.progress ?? SLOT_PROGRESS[shot.slot]) * PERCENT;
            const bolt = spawnEffect('td-bolt', pad.x, pad.y);
            bolt.animate(
                [
                    { left: `${pad.x}%`, top: `${pad.y}%` },
                    { left: `${endX}%`, top: `${endY}%` },
                ],
                { duration: SHOT_MS, easing: 'ease-in' },
            );
        }
    };

    const shakeStage = (): void => {
        view.field.classList.remove('is-shaking');
        void view.field.getBoundingClientRect();
        view.field.classList.add('is-shaking');
    };

    const renderScores = (): void => {
        const entries = state?.solved ?? [];
        view.scoresWrap.hidden = entries.length === 0 || mode() === 'solo';
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            const own = entry.id === ownId() ? ` (${i18n.t('rhythm.you')})` : '';
            item.textContent = `${index + 1}. ${nameOf(entry.id)}${own} \u2013 ${i18n.t('tower.solved-count', { solved: entry.solved })}`;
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

    const resetField = (): void => {
        view.lanes.replaceChildren();
        delete view.lanes.dataset.lanes;
        pads.clear();
        enemyNodes.clear();
        previousEnemies = new Map();
        lastCoins = -1;
        lastTowers = 0;
        taskText = '';
        feedback = '';
        revealText = '';
    };

    const startRound = (): void => {
        if (mode() === 'solo') {
            host = new TowerHost({ send: sendFromHost, rng: createRng(randomSeed()) });
            host.join(SOLO_ID);
            state = null;
        }
        if (host === null) return;
        if (hostPlays(client)) host.join(ownId());
        resetField();
        host.start(setupFromForm());
        startTicker();
    };

    const joinRoster = (): void => {
        if (host === null || mode() !== 'host') return;
        for (const entry of client.state().roster) {
            if (entry.role === Role.ROLE_PLAYER && entry.isConnected) host.join(entry.id);
        }
    };

    const leaveSolo = (): void => {
        stopTicker();
        soloActive = false;
        host = null;
        state = null;
        resetField();
        applyVisibility();
    };

    client.onMessage((from, value) => {
        if (liveMode() === 'host') {
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') host?.hello(from);
            const message = parseTowerPlayerMessage(value);
            if (message?.type === 'tower-answer') host?.answer(from, message.text);
            else if (message?.type === 'tower-build') host?.build(message.lane, message.slot);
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
            joinRoster();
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
        resetField();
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
