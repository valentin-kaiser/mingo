import type { WinKind } from './celebration';
import type { EffectsController, TimePressure } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { LANES, RhythmEngine, type Outcome, type Wave } from '../games/rhythm/engine';
import { RhythmHost } from '../games/rhythm/host';
import {
    parseReportMessage,
    parseRhythmHostMessage,
    type BoardMessage,
    type RhythmHostMessage,
    type StartMessage,
    type Tempo,
} from '../games/rhythm/protocol';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { formatAnswer, type Problem } from '../problems/problem';
import { createProblemSource } from '../problems/source';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';

const DEFAULT_GRADE = 3;
const MAX_FRAME_MS = 250;
const STILL_PAINT_MS = 500;
const PUBLISH_INTERVAL_MS = 1000;
const GOOD_RESULT_RATIO = 0.8;
const HIT_VIBRATION_MS = 30;
const LANE_KEYS = ['d', 'f', 'j', 'k'];
const SKIP_KEY = ' ';
const FLASH_MS = 220;

export interface RhythmGameDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

// setupRhythmGame runs rhythm math on its own screen: alone, or in a live room
// where every player gets the same exercises and the host shows the ranking.
export function setupRhythmGame(deps: RhythmGameDeps): void {
    const { client, i18n, effects, celebration, gameSwitch } = deps;
    const view = elements.rhythm;

    let soloActive = false;
    let engine: RhythmEngine | null = null;
    let roundSeed = -1;
    let frame = 0;
    let lastTime = 0;
    let lastPaint = 0;
    let reported = '';
    let finished = false;
    let hostLogic: RhythmHost | null = null;
    let publishTimer = 0;
    let board: BoardMessage | null = null;
    let feedback = '';
    let feedbackKind = '';
    let noteViews = new Map<string, HTMLElement>();
    let shownMisses = 0;

    const liveMode = (): Mode | null => {
        const state = client.state();
        if (state.status !== 'connected' && state.status !== 'reconnecting') return null;
        if (state.role === Role.ROLE_HOST) return 'host';
        return state.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === 'rhythm');
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);

    const applyVisibility = (): void => {
        view.root.hidden = !isVisible();
        if (view.root.hidden) stopLoop();
        syncStage();
        render();
    };

    const phase = (): string => {
        if (mode() === 'host') return hostLogic?.getPhase() ?? 'lobby';
        return board?.phase ?? 'lobby';
    };

    const pace = (tempo: Tempo): TimePressure => (effects.get().timePressure === 'off' ? 'off' : tempo);

    const startRound = (selection: StartMessage['selection'], seed: number, tempo: Tempo, noteCount: number): void => {
        stopLoop();
        roundSeed = seed;
        finished = false;
        reported = '';
        feedback = '';
        engine = new RhythmEngine({
            source: createProblemSource(selection, createRng(seed)),
            laneRng: createRng(randomSeed()),
            noteCount,
            pace: pace(tempo),
        });
        clearField();
        lastTime = performance.now();
        frame = requestAnimationFrame(loop);
        render();
    };

    const loop = (now: number): void => {
        if (engine === null) return;
        engine.tick(Math.min(now - lastTime, MAX_FRAME_MS));
        lastTime = now;
        if (effects.get().motion !== 'off' || now - lastPaint >= STILL_PAINT_MS) {
            lastPaint = now;
            renderPlay();
        }
        noteMiss();
        if (engine.isDone()) {
            finish();
            return;
        }
        reportProgress();
        frame = requestAnimationFrame(loop);
    };

    const noteMiss = (): void => {
        if (engine === null) return;
        const misses = engine.mistakes();
        if (misses.length === shownMisses) return;
        shownMisses = misses.length;
        const problem = misses[misses.length - 1];
        feedbackKind = 'missed';
        feedback = i18n.t('rhythm.missed', { prompt: promptText(problem), answer: formatAnswer(problem.answer, i18n.dateLocale) });
    };

    const finish = (): void => {
        stopLoop();
        finished = true;
        reportProgress();
        const stats = engine?.getStats();
        if (stats && stats.correct / stats.total >= GOOD_RESULT_RATIO) celebration.play('equalizer');
        render();
    };

    const stopLoop = (): void => {
        cancelAnimationFrame(frame);
        frame = 0;
    };

    const reportProgress = (): void => {
        if (engine === null || (mode() !== 'player' && !hostPlays(client))) return;
        const stats = engine.getStats();
        const done = engine.isDone();
        const key = `${stats.score}|${stats.correct}|${done}`;
        if (key === reported) return;
        reported = key;
        const report = { type: 'rhythm-report', score: stats.score, correct: stats.correct, done } as const;
        if (mode() === 'host') {
            hostLogic?.report(client.state().participantId, report);
            endIfAllDone();
        }
        else client.sendJson(report);
    };

    const promptText = (problem: Problem): string => i18n.t(problem.prompt.key, problem.prompt.params);

    const hitLane = (lane: number): void => {
        if (engine === null || engine.isDone() || !plays()) return;
        const outcome = engine.hit(lane);
        if (outcome.kind === 'early') return;
        flashKey(lane, outcome.kind === 'hit' ? 'is-hit' : 'is-wrong');
        feedback = outcomeText(outcome);
        feedbackKind = outcome.kind;
        if (outcome.kind === 'wrong') noteMiss();
        if (outcome.kind === 'hit' && effects.get().haptics && 'vibrate' in navigator) navigator.vibrate(HIT_VIBRATION_MS);
        afterInput();
    };

    const flashKey = (lane: number, className: string): void => {
        const key = view.keys.children[lane];
        if (key === undefined) return;
        key.classList.add(className);
        window.setTimeout(() => key.classList.remove(className), FLASH_MS);
    };

    const skip = (): void => {
        if (engine === null || engine.skip() === null) return;
        noteMiss();
        afterInput();
    };

    const afterInput = (): void => {
        if (engine?.isDone()) {
            finish();
            return;
        }
        reportProgress();
        renderPlay();
        render();
    };

    const outcomeText = (outcome: Outcome): string => {
        if (outcome.kind === 'hit') return `${i18n.t(`rhythm.${outcome.accuracy}`)} ${i18n.t('rhythm.hit', { points: outcome.points })}`;
        if (outcome.kind === 'wrong') return i18n.t('rhythm.wrong-lane', { prompt: promptText(outcome.wave.problem), answer: formatAnswer(outcome.wave.problem.answer, i18n.dateLocale) });
        return '';
    };

    const clearField = (): void => {
        noteViews = new Map();
        shownMisses = 0;
        Array.from(view.field.querySelectorAll('.beat-note')).forEach((element) => element.remove());
    };

    const laneNodes = (): Element[] => Array.from(view.field.querySelectorAll('.beat-lane'));

    const noteView = (wave: Wave, lane: number, label: string): HTMLElement => {
        const id = `${wave.id}:${lane}`;
        const existing = noteViews.get(id);
        if (existing) return existing;
        const element = document.createElement('div');
        element.className = 'beat-note';
        element.textContent = label;
        laneNodes()[lane].append(element);
        noteViews.set(id, element);
        return element;
    };

    const renderPlay = (): void => {
        if (engine === null) return;
        const stats = engine.getStats();
        view.score.textContent = String(stats.score);
        view.combo.textContent = String(stats.combo);
        view.left.textContent = String(stats.total - stats.correct - stats.missed);
        const waves = engine.waves();
        const stillOn = new Set(waves.flatMap((wave) => wave.choices.map((choice) => `${wave.id}:${choice.lane}`)));
        for (const [id, element] of noteViews) {
            if (stillOn.has(id)) continue;
            element.remove();
            noteViews.delete(id);
        }
        const timed = pace('normal') !== 'off';
        view.field.classList.toggle('is-still', !timed);
        const target = [...waves].sort((a, b) => b.progress - a.progress)[0];
        view.prompt.textContent = target ? promptText(target.problem) : '';
        for (const wave of waves) {
            for (const choice of wave.choices) {
                const element = noteView(wave, choice.lane, formatAnswer(choice.answer, i18n.dateLocale));
                element.classList.toggle('is-target', wave === target);
                if (timed) element.style.setProperty('--note-progress', String(Math.min(wave.progress, 1.1)));
            }
        }
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const isHost = current === 'host';
        view.roomOpen.hidden = current === 'solo';
        view.kind.hidden = !isHost;
        view.kind.value = gameSwitch.current();
        view.leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        view.setup.hidden = !(isHost || (current === 'solo' && (engine === null || finished)));
        view.tempo.hidden = current === 'solo';
        view.tempoLabel.hidden = current === 'solo';
        view.end.hidden = !isHost;
        view.newRound.hidden = !isHost;
        view.start.disabled = isHost && phase() !== 'lobby';
        view.end.disabled = phase() !== 'running';
        view.newRound.disabled = phase() === 'lobby';
        view.play.hidden = !(plays() && engine !== null && !finished);
        view.result.hidden = !(plays() && finished);
        view.boardWrap.hidden = current === 'solo' || board === null;
        view.feedback.textContent = feedback;
        view.feedback.dataset.kind = feedback === '' ? '' : feedbackKind;
        view.status.textContent = statusText(current);
        if (finished) renderResult();
        renderRanking();
    };

    const statusText = (current: Mode): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (current === 'solo') return i18n.t(engine === null ? 'rhythm.status-solo' : finished ? 'rhythm.status-done-solo' : 'rhythm.status-running-player');
        if (current === 'host') {
            if (phase() === 'running') return i18n.t('rhythm.status-running-host');
            if (phase() === 'ended') return i18n.t('rhythm.status-ended');
            return i18n.t('rhythm.status-lobby-host', { count: client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length });
        }
        if (current === 'player') {
            if (finished) return i18n.t('rhythm.status-done-player');
            return i18n.t(engine === null ? 'rhythm.status-lobby-player' : 'rhythm.status-running-player');
        }
        return i18n.t(phase() === 'running' ? 'rhythm.status-running-host' : phase() === 'ended' ? 'rhythm.status-ended' : 'rhythm.status-lobby-board');
    };

    const renderResult = (): void => {
        if (engine === null) return;
        const stats = engine.getStats();
        view.summary.textContent = i18n.t('rhythm.summary', {
            score: stats.score,
            correct: stats.correct,
            total: stats.total,
            combo: stats.maxCombo,
        });
        const items = engine.mistakes().map((problem) => {
            const item = document.createElement('li');
            item.textContent = i18n.t(problem.explanation.key, problem.explanation.params);
            return item;
        });
        view.review.replaceChildren(...items);
        view.reviewTitle.hidden = items.length === 0;
    };

    const renderRanking = (): void => {
        if (board === null) return;
        const ownId = client.state().participantId;
        const items = board.entries.map((entry, index) => {
            const known = client.state().roster.find((candidate) => candidate.id === entry.id);
            const name = known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
            const item = document.createElement('li');
            const parts = [`${index + 1}. ${name}${entry.id === ownId ? ` (${i18n.t('rhythm.you')})` : ''}`, i18n.t('rhythm.ranking-score', { score: entry.score })];
            if (entry.done) parts.push(i18n.t('rhythm.ranking-done'));
            item.textContent = parts.join(' \u2013 ');
            return item;
        });
        view.ranking.replaceChildren(...items);
    };

    const hostSend = (to: string | null, message: RhythmHostMessage): void => {
        if (message.type === 'rhythm-board') board = message;
        client.sendJson(message, to ?? '');
        if (message.type === 'rhythm-start' && hostPlays(client)) startRound(message.selection, message.seed, message.tempo, message.noteCount);
        render();
    };

    const ensureHost = (): RhythmHost => {
        hostLogic ??= new RhythmHost({ send: hostSend, newSeed: randomSeed });
        return hostLogic;
    };

    const startPublishing = (): void => {
        window.clearInterval(publishTimer);
        publishTimer = window.setInterval(() => hostLogic?.publish(), PUBLISH_INTERVAL_MS);
    };

    const stopPublishing = (): void => {
        window.clearInterval(publishTimer);
        publishTimer = 0;
    };

    const hostStart = (): void => {
        const grade = Number(view.grade.value);
        const tempo: Tempo = view.tempo.value === 'relaxed' ? 'relaxed' : 'normal';
        ensureHost().start({ selection: presetForGrade(grade), tempo, noteCount: Number(view.notes.value) });
        startPublishing();
    };

    const soloStart = (): void => {
        const noteCount = Number(view.notes.value);
        const tempo: Tempo = effects.get().timePressure === 'relaxed' ? 'relaxed' : 'normal';
        startRound(presetForGrade(Number(view.grade.value)), randomSeed(), tempo, noteCount);
    };

    const leaveSolo = (): void => {
        stopLoop();
        soloActive = false;
        engine = null;
        finished = false;
        feedback = '';
        applyVisibility();
    };

    client.onMessage((from, value) => {
        const current = liveMode();
        if (current === 'host') {
            if (isHello(value)) hostLogic?.hello(from);
            const report = parseReportMessage(value);
            if (report && hostLogic) {
                hostLogic.report(from, report);
                endIfAllDone();
            }
            return;
        }
        const message = parseRhythmHostMessage(value);
        if (message === null) return;
        if (message.type === 'rhythm-board') {
            board = message;
            if (message.phase === 'lobby' && current === 'player') resetPlayer();
        } else if (current === 'player' && message.seed !== roundSeed) {
            startRound(message.selection, message.seed, message.tempo, message.noteCount);
        }
        render();
    });

    const endIfAllDone = (): void => {
        if (hostLogic === null || !hostLogic.allDone() || hostLogic.board().entries.length < connectedPlayers()) return;
        hostLogic.end();
        stopPublishing();
    };

    const connectedPlayers = (): number =>
        client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER && entry.isConnected).length + (hostPlays(client) ? 1 : 0);

    const resetPlayer = (): void => {
        stopLoop();
        engine = null;
        finished = false;
        roundSeed = -1;
        feedback = '';
    };

    client.subscribe(() => {
        const state = client.state();
        if (state.status === 'closed' || state.status === 'idle') {
            resetPlayer();
            hostLogic = null;
            board = null;
            stopPublishing();
        }
        if (state.status === 'connected' && state.role === Role.ROLE_HOST) ensureHost();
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

    const buildLanes = (): void => {
        const lanes = Array.from({ length: LANES }, () => {
            const lane = document.createElement('div');
            lane.className = 'beat-lane';
            return lane;
        });
        view.field.prepend(...lanes);
        const keys = LANE_KEYS.map((key, lane) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'beat-key';
            button.textContent = key.toUpperCase();
            button.setAttribute('aria-label', i18n.t('rhythm.lane-key', { number: lane + 1, key: key.toUpperCase() }));
            button.addEventListener('click', () => hitLane(lane));
            return button;
        });
        view.keys.replaceChildren(...keys);
    };
    buildLanes();

    const laneForKey = (event: KeyboardEvent): number => {
        const byLetter = LANE_KEYS.indexOf(event.key.toLowerCase());
        if (byLetter >= 0) return byLetter;
        const digit = Number(event.key);
        return Number.isInteger(digit) && digit >= 1 && digit <= LANES ? digit - 1 : -1;
    };

    document.addEventListener('keydown', (event) => {
        if (view.play.hidden || view.root.hidden || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        if (event.key === SKIP_KEY) {
            event.preventDefault();
            skip();
            return;
        }
        const lane = laneForKey(event);
        if (lane < 0) return;
        event.preventDefault();
        hitLane(lane);
    });

    view.open.addEventListener('click', () => {
        if (soloActive || liveMode() !== null || otherGameOpen(elements.rhythm.root)) return;
        soloActive = true;
        engine = null;
        finished = false;
        feedback = '';
        applyVisibility();
    });
    view.leave.addEventListener('click', () => {
        if (mode() === 'solo') leaveSolo();
        else client.leave();
    });
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.start.addEventListener('click', () => (mode() === 'host' ? hostStart() : soloStart()));
    view.end.addEventListener('click', () => {
        hostLogic?.end();
        stopPublishing();
    });
    view.newRound.addEventListener('click', () => {
        hostLogic?.newRound();
        stopPublishing();
    });
    view.skip.addEventListener('click', skip);
}

function isHello(value: unknown): boolean {
    return typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello';
}
