import { autofocusOnShow } from './autofocus';
import type { WinKind } from './celebration';
import type { EffectsController } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { TowerHost, type TowerSetup } from '../games/tower/host';
import { MAP_HEIGHT, MAP_WIDTH, PADS, PATH, pointAt, type Point } from '../games/tower/map';
import {
    parseTowerHostMessage,
    parseTowerPlayerMessage,
    type EnemyView,
    type ResultMessage,
    type StateMessage,
    type TowerHostMessage,
    type TowerView,
} from '../games/tower/protocol';
import { MAX_TOWER_LEVEL, towerKinds, towerSpecs, type TowerKind } from '../games/tower/specs';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { formatAnswer } from '../problems/problem';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';
import { enemySprite, fortressSprite, towerSprite, treeSprite } from './tower-sprites';

type Mode = 'solo' | 'host' | 'player' | 'board';

const SOLO_ID = 'me';
const BASE_HP = 5;
const DEFAULT_GRADE = 3;
const TICK_MS = 100;
const CALM_PACE = '0.5';
const RELAXED_PACE = '0.75';
const NORMAL_PACE = '1';
const SHOT_MS = 380;
const EFFECT_MS = 600;
const PERCENT = 100;
const FORTRESS_HIT_PROGRESS = 0.95;
const MENU_FLIP_Y = 38;
const MENU_FLIP_X = 62;
const ESCAPE_KEY = 'Escape';
const TREES: readonly Point[] = [
    { x: 6, y: 26 },
    { x: 94, y: 32 },
    { x: 50, y: 5 },
    { x: 92, y: 6 },
    { x: 12, y: 55 },
    { x: 92, y: 57 },
    { x: 27, y: 40 },
];
const FORTRESS_POSITION: Point = { x: 93, y: 46 };
const ROAD_POINTS = PATH.map((point) => `${point.x},${point.y}`).join(' ');

export interface TowerGameDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

interface PadNode {
    button: HTMLButtonElement;
    index: number;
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
    let openPad: number | null = null;
    let menuKey = '';
    const enemyNodes = new Map<number, HTMLElement>();
    const pads: PadNode[] = [];
    let fortress: HTMLElement | null = null;
    let menu: HTMLElement | null = null;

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

    const build = (pad: number, kind: TowerKind): void => {
        if (state === null || state.phase !== 'playing' || !plays()) return;
        openPad = null;
        if (mode() === 'solo' || mode() === 'host') host?.build(pad, kind);
        else client.sendJson({ type: 'tower-build', pad, kind });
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

    const place = (node: HTMLElement, point: Point): void => {
        node.style.setProperty('--x', String((point.x / MAP_WIDTH) * PERCENT));
        node.style.setProperty('--y', String((point.y / MAP_HEIGHT) * PERCENT));
    };

    const sprite = (className: string, point: Point, art: string): HTMLElement => {
        const node = document.createElement('div');
        node.className = `td-sprite ${className}`;
        node.innerHTML = art;
        place(node, point);
        return node;
    };

    const ensureScene = (): void => {
        if (view.lanes.dataset.ready === 'yes') return;
        view.lanes.dataset.ready = 'yes';
        view.lanes.replaceChildren();
        pads.length = 0;
        enemyNodes.clear();
        previousEnemies = new Map();
        view.lanes.insertAdjacentHTML(
            'beforeend',
            `<svg class="td-road" viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" preserveAspectRatio="none" aria-hidden="true"><polyline class="td-road-edge" points="${ROAD_POINTS}"/><polyline class="td-road-fill" points="${ROAD_POINTS}"/></svg>`,
        );
        TREES.forEach((point) => view.lanes.append(sprite('td-tree', point, treeSprite())));
        fortress = sprite('td-fortress', FORTRESS_POSITION, fortressSprite());
        view.lanes.append(fortress);
        PADS.forEach((point, index) => view.lanes.append(createPad(index, point)));
    };

    const createPad = (index: number, point: Point): HTMLButtonElement => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'td-sprite td-pad is-empty';
        button.setAttribute('aria-haspopup', 'true');
        place(button, point);
        button.addEventListener('click', () => {
            openPad = openPad === index ? null : index;
            if (state !== null) renderMenu(state);
        });
        pads.push({ button, index });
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
        ensureScene();
        renderTowers(message);
        renderEnemies(message);
        renderMenu(message);
        playShots(message);
    };

    const bump = (node: HTMLElement): void => {
        node.classList.remove('is-bump');
        void node.getBoundingClientRect();
        node.classList.add('is-bump');
    };

    const renderTowers = (message: StateMessage): void => {
        for (const pad of pads) {
            const tower = message.towers.find((entry) => entry.pad === pad.index);
            updatePad(pad, tower);
        }
        if (message.towers.length > lastTowers && fullMotion()) shakeStage();
        lastTowers = message.towers.length;
    };

    const updatePad = (pad: PadNode, tower: TowerView | undefined): void => {
        const label = tower === undefined ? i18n.t('tower.pad-free') : i18n.t('tower.pad-built', { kind: i18n.t(`tower.kind-${tower.kind}`), level: tower.level });
        pad.button.setAttribute('aria-label', label);
        pad.button.title = label;
        pad.button.classList.toggle('is-empty', tower === undefined);
        pad.button.classList.toggle('is-open', openPad === pad.index);
        pad.button.classList.toggle('is-level-2', tower?.level === MAX_TOWER_LEVEL);
        const shown = pad.button.dataset.kind ?? '';
        const wanted = tower?.kind ?? '';
        if (shown === wanted) return;
        pad.button.dataset.kind = wanted;
        pad.button.innerHTML = tower === undefined ? '' : towerSprite(tower.kind);
    };

    // renderMenu shows the build menu of the open pad. It is only rebuilt when
    // its content changes, because the state arrives ten times a second.
    const renderMenu = (message: StateMessage): void => {
        const standing = openPad === null ? undefined : message.towers.find((entry) => entry.pad === openPad);
        const affordable = towerKinds.map((kind) => message.coins >= (standing ? towerSpecs[standing.kind].upgradeCost : towerSpecs[kind].cost)).join('');
        const key = `${openPad}|${standing?.kind ?? ''}|${standing?.level ?? 0}|${affordable}`;
        if (key === menuKey) return;
        menuKey = key;
        menu?.remove();
        menu = null;
        if (openPad === null || !plays() || message.phase !== 'playing') return;
        const point = PADS[openPad];
        menu = document.createElement('div');
        menu.className = 'td-menu';
        menu.setAttribute('role', 'group');
        menu.setAttribute('aria-label', i18n.t('tower.menu'));
        menu.classList.toggle('is-above', point.y > MENU_FLIP_Y);
        menu.classList.toggle('is-left', point.x > MENU_FLIP_X);
        place(menu, point);
        if (standing === undefined) towerKinds.forEach((kind) => menu?.append(menuButton(kind, openPad as number, message.coins)));
        else menu.append(upgradeButton(standing, message.coins));
        view.lanes.append(menu);
    };

    const menuButton = (kind: TowerKind, pad: number, coins: number): HTMLButtonElement => {
        const spec = towerSpecs[kind];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'td-menu-item';
        button.disabled = coins < spec.cost;
        button.innerHTML = `${towerSprite(kind)}<span><strong>${i18n.t(`tower.kind-${kind}`)}</strong><small>${i18n.t(`tower.kind-${kind}-info`)}</small></span><b>${spec.cost}</b>`;
        button.setAttribute('aria-label', i18n.t('tower.build-option', { kind: i18n.t(`tower.kind-${kind}`), cost: spec.cost }));
        button.addEventListener('click', () => build(pad, kind));
        return button;
    };

    const upgradeButton = (tower: TowerView, coins: number): HTMLButtonElement => {
        const spec = towerSpecs[tower.kind];
        const maxed = tower.level >= MAX_TOWER_LEVEL;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'td-menu-item';
        button.disabled = maxed || coins < spec.upgradeCost;
        const text = maxed ? i18n.t('tower.maxed') : i18n.t('tower.upgrade');
        button.innerHTML = `${towerSprite(tower.kind)}<span><strong>${i18n.t(`tower.kind-${tower.kind}`)}</strong><small>${text}</small></span>${maxed ? '' : `<b>${spec.upgradeCost}</b>`}`;
        button.setAttribute('aria-label', maxed ? i18n.t('tower.maxed') : i18n.t('tower.upgrade-option', { kind: i18n.t(`tower.kind-${tower.kind}`), cost: spec.upgradeCost }));
        button.addEventListener('click', () => build(tower.pad, tower.kind));
        return button;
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
                node = sprite(`td-enemy is-${enemy.kind}`, pointAt(enemy.progress), enemySprite(enemy.kind));
                node.insertAdjacentHTML('beforeend', '<span class="td-hp"><i></i></span>');
                view.lanes.append(node);
                enemyNodes.set(enemy.id, node);
            }
            place(node, pointAt(enemy.progress));
            node.style.setProperty('--hp', String(enemy.hp / enemy.maxHp));
            node.classList.toggle('is-slowed', enemy.slowed);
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
        if (fullMotion()) spawnEffect('td-boom', pointAt(enemy.progress));
    };

    const spawnEffect = (className: string, point: Point): HTMLElement => {
        const node = document.createElement('div');
        node.className = `td-sprite ${className}`;
        place(node, point);
        view.lanes.append(node);
        window.setTimeout(() => node.remove(), EFFECT_MS);
        return node;
    };

    const playShots = (message: StateMessage): void => {
        if (!fullMotion()) return;
        for (const shot of message.shots) {
            const target = message.enemies.find((enemy) => enemy.id === shot.enemy) ?? previousEnemies.get(shot.enemy);
            if (target === undefined) continue;
            const from = PADS[shot.pad];
            const to = pointAt(target.progress);
            const bolt = spawnEffect(`td-bolt is-${shot.kind}`, from);
            bolt.animate(
                [
                    { left: `${(from.x / MAP_WIDTH) * PERCENT}%`, top: `${(from.y / MAP_HEIGHT) * PERCENT}%` },
                    { left: `${(to.x / MAP_WIDTH) * PERCENT}%`, top: `${(to.y / MAP_HEIGHT) * PERCENT}%` },
                ],
                { duration: SHOT_MS, easing: 'ease-in' },
            );
            if (shot.kind === 'cannon') window.setTimeout(() => spawnEffect('td-boom', to), SHOT_MS);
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
        baseHp: BASE_HP,
        pace: Number(view.pace.value),
    });

    const resetField = (): void => {
        view.lanes.replaceChildren();
        delete view.lanes.dataset.ready;
        pads.length = 0;
        enemyNodes.clear();
        previousEnemies = new Map();
        openPad = null;
        menu = null;
        menuKey = '';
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
            else if (message?.type === 'tower-build') host?.build(message.pad, message.kind);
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
    autofocusOnShow(view.form, view.answer);
    view.form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit();
        view.answer.focus();
    });
    view.lanes.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        if (openPad === null || target.closest('.td-pad, .td-menu') !== null) return;
        openPad = null;
        if (state !== null) renderMenu(state);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== ESCAPE_KEY || openPad === null) return;
        openPad = null;
        if (state !== null) renderMenu(state);
    });
}
