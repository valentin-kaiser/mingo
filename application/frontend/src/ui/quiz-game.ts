import { autofocusOnShow } from './autofocus';
import type { WinKind } from './celebration';
import type { EffectsController } from '../a11y/effects';
import type { I18n } from '../core/i18n';
import { createRng, randomSeed } from '../core/rng';
import { QuizHost, type QuizSetup } from '../games/quiz/host';
import {
    parseQuizHostMessage,
    parseQuizPlayerMessage,
    type QuizHostMessage,
    type QuizMode,
    type ResultMessage,
    type StateMessage,
} from '../games/quiz/protocol';
import { Role } from '../gen/mingo/api/v1/rooms';
import type { RoomClient } from '../net/room-client';
import { formatAnswer } from '../problems/problem';
import { MAX_GRADE, MIN_GRADE, presetForGrade } from '../problems/skills';
import { elements } from './dom';
import { hostPlays, isLiveGame, otherGameOpen, syncStage, type GameSwitch } from './game-switch';
import { participantName } from './participant-name';

type Mode = 'solo' | 'host' | 'player' | 'board';
type Opponent = 'bots' | 'teams';

const SOLO_ID = 'me';
const TEAM_IDS = ['team-a', 'team-b'];
const BOTS = [
    { id: 'bot-1', accuracy: 0.6 },
    { id: 'bot-2', accuracy: 0.8 },
];
const DEFAULT_GRADE = 3;
const MILLISECONDS = 1000;
const GRACE_MS = 1500;
const TICK_MS = 250;
const BOT_MIN_MS = 3000;
const BOT_SPAN_MS = 6000;
const BOT_TIME_SHARE = 0.8;
const BOSS_HP_SHARE = 0.6;
const BOSS_SHIELD = 3;
const PLAYERS_PER_BOSS_STEP = 2;

export interface QuizGameDeps {
    client: RoomClient;
    i18n: I18n;
    effects: EffectsController;
    celebration: { play(kind?: WinKind): void };
    gameSwitch: GameSwitch;
}

// setupQuizGame runs the quiz arena: against computer players, with two teams
// on one device, or in a live room where the host asks and everybody answers.
export function setupQuizGame(deps: QuizGameDeps): void {
    const { client, i18n, effects, celebration, gameSwitch } = deps;
    const view = elements.quiz;

    let soloActive = false;
    let opponent: Opponent = 'bots';
    let host: QuizHost | null = null;
    let state: StateMessage | null = null;
    let answered = false;
    let feedback = '';
    let feedbackKind = '';
    let deadline = 0;
    let tickTimer = 0;
    let questionTimer = 0;
    let botTimers: number[] = [];
    let lastBossHp = -1;

    const liveMode = (): Mode | null => {
        const current = client.state();
        if (current.status !== 'connected' && current.status !== 'reconnecting') return null;
        if (current.role === Role.ROLE_HOST) return 'host';
        return current.role === Role.ROLE_PLAYER ? 'player' : 'board';
    };
    const mode = (): Mode | null => (soloActive ? 'solo' : liveMode());
    const isVisible = (): boolean => soloActive || (liveMode() !== null && gameSwitch.current() === 'quiz');
    const isLeader = (): boolean => mode() === 'solo' || mode() === 'host';
    const plays = (): boolean => mode() === 'solo' || mode() === 'player' || hostPlays(client);
    const ownId = (): string => (mode() === 'solo' ? SOLO_ID : client.state().participantId);
    const exempt = (): boolean => effects.get().timePressure === 'off';

    const applyVisibility = (): void => {
        view.root.hidden = !isVisible();
        if (view.root.hidden) stopTimers();
        syncStage();
        render();
    };

    const nameOf = (id: string): string => {
        if (id === SOLO_ID) return i18n.t('quiz.you');
        if (id.startsWith('bot-') || id.startsWith('team-')) return i18n.t(`quiz.${id}`);
        const known = client.state().roster.find((entry) => entry.id === id);
        return known ? participantName(known, i18n) : i18n.t('rhythm.unknown-player');
    };

    const stopTimers = (): void => {
        window.clearInterval(tickTimer);
        window.clearTimeout(questionTimer);
        botTimers.forEach((timer) => window.clearTimeout(timer));
        tickTimer = 0;
        questionTimer = 0;
        botTimers = [];
    };

    const receive = (message: QuizHostMessage): void => {
        if (message.type === 'quiz-result') {
            showResult(message);
            return;
        }
        const previous = state;
        state = message;
        if (message.phase === 'asking' && (previous?.phase !== 'asking' || previous.index !== message.index)) openQuestion(message);
        if (message.phase !== 'asking') stopTimers();
        if (message.phase === 'revealed' && !answered && plays() && mode() !== 'solo') setFeedback('quiz.no-answer', 'wrong');
        if (message.phase === 'ended' && previous?.phase !== 'ended') finishRound(message);
        render();
    };

    const setFeedback = (key: string, kind: string): void => {
        feedback = i18n.t(key);
        feedbackKind = kind;
    };

    const showResult = (result: ResultMessage): void => {
        if (plays()) setFeedback(result.correct ? 'quiz.result-right' : 'quiz.result-wrong', result.correct ? 'hit' : 'wrong');
        render();
    };

    const openQuestion = (message: StateMessage): void => {
        stopTimers();
        answered = false;
        feedback = '';
        feedbackKind = '';
        view.answer.value = '';
        if (message.seconds > 0 && !(plays() && mode() !== 'solo' && exempt())) startCountdown(message.seconds);
        if (isLeader()) scheduleLeaderTimers(message);
        if (plays()) view.answer.focus();
    };

    const startCountdown = (seconds: number): void => {
        deadline = performance.now() + seconds * MILLISECONDS;
        tickTimer = window.setInterval(() => renderTimer(seconds), TICK_MS);
        renderTimer(seconds);
    };

    const scheduleLeaderTimers = (message: StateMessage): void => {
        if (message.seconds > 0) {
            const grace = mode() === 'host' ? GRACE_MS : 0;
            questionTimer = window.setTimeout(() => host?.timeUp(), message.seconds * MILLISECONDS + grace);
        }
        if (mode() !== 'solo' || opponent !== 'bots' || message.mode === 'boss') return;
        for (const bot of BOTS) {
            const limit = message.seconds > 0 ? message.seconds * MILLISECONDS * BOT_TIME_SHARE : BOT_MIN_MS + BOT_SPAN_MS;
            const delay = Math.min(BOT_MIN_MS + Math.random() * BOT_SPAN_MS, limit);
            botTimers.push(window.setTimeout(() => host?.recordAnswer(bot.id, message.index, Math.random() < bot.accuracy), delay));
        }
    };

    const finishRound = (message: StateMessage): void => {
        const top = message.scores[0];
        const won = message.mode === 'boss' ? message.outcome === 'won' : top?.id === ownId();
        if (won && plays()) celebration.play('coins');
    };

    const sendFromHost = (to: string | null, message: QuizHostMessage): void => {
        if (mode() === 'solo') {
            const own = to === null || to === SOLO_ID || TEAM_IDS.includes(to);
            if (own) receive(message);
            return;
        }
        if (message.type === 'quiz-state') receive(message);
        if (to === ownId()) {
            if (message.type === 'quiz-result') receive(message);
            return;
        }
        client.sendJson(message, to ?? '');
    };

    const submit = (): void => {
        if (state === null || state.phase !== 'asking' || answered || !plays()) return;
        const text = view.answer.value.trim();
        if (text === '') return;
        answered = true;
        view.answer.value = '';
        setFeedback('quiz.answered', '');
        if (mode() === 'solo') host?.answer(opponent === 'teams' ? state.turnId : SOLO_ID, state.index, text);
        else if (mode() === 'host') host?.answer(ownId(), state.index, text);
        else client.sendJson({ type: 'quiz-answer', index: state.index, text });
        render();
    };

    const render = (): void => {
        const current = mode();
        if (current === null || !isVisible()) return;
        const phase = state?.phase ?? 'lobby';
        view.roomOpen.hidden = current === 'solo';
        view.kind.hidden = current !== 'host';
        view.kind.value = gameSwitch.current();
        view.leave.textContent = i18n.t(current === 'solo' ? 'game.leave' : 'game.leave-room');
        view.setup.hidden = !(isLeader() && (state === null || phase === 'lobby' || phase === 'ended'));
        view.play.hidden = current !== 'solo';
        view.playLabel.hidden = current !== 'solo';
        view.status.textContent = statusText(current, phase);
        view.playArea.hidden = state === null || phase === 'lobby';
        view.feedback.textContent = feedback;
        view.feedback.dataset.kind = feedback === '' ? '' : feedbackKind;
        renderBoss();
        renderQuestion(current, phase);
        renderResult(phase);
        renderScores();
    };

    const statusText = (current: Mode, phase: string): string => {
        if (client.state().status === 'reconnecting') return i18n.t('room.status-reconnecting');
        if (phase === 'asking') return i18n.t(plays() ? 'quiz.status-asking' : 'quiz.status-asking-watch');
        if (phase === 'revealed') return i18n.t('quiz.status-revealed');
        if (phase === 'ended') return i18n.t('quiz.status-ended');
        if (current === 'host') return i18n.t('quiz.status-lobby-host', { count: playerCount() });
        return i18n.t(current === 'solo' ? 'quiz.status-solo' : 'quiz.status-lobby-player');
    };

    const playerCount = (): number => client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER).length;

    const renderQuestion = (current: Mode, phase: string): void => {
        if (state === null) return;
        view.progress.textContent = i18n.t('quiz.progress', { number: state.index + 1, total: state.total });
        view.prompt.textContent = state.prompt ? i18n.t(state.prompt.key, state.prompt.params) : '';
        const turn = state.turnId !== '' && phase === 'asking';
        view.turn.hidden = !turn;
        if (turn) view.turn.textContent = i18n.t('quiz.turn', { name: nameOf(state.turnId) });
        view.timer.hidden = !(phase === 'asking' && state.seconds > 0 && !(current !== 'solo' && plays() && exempt()));
        view.form.hidden = !(plays() && phase === 'asking' && !answered);
        view.reveal.hidden = state.reveal === null;
        if (state.reveal) {
            view.answerText.textContent = i18n.t('quiz.reveal', { answer: formatAnswer(state.reveal.answer, i18n.dateLocale) });
            view.explanation.textContent = i18n.t(state.reveal.explanation.key, state.reveal.explanation.params);
        }
        renderNext(phase);
    };

    const renderNext = (phase: string): void => {
        const asking = phase === 'asking' && isLeader();
        view.next.hidden = !(isLeader() && (asking || phase === 'revealed'));
        view.next.textContent = i18n.t(asking ? 'quiz.close-question' : 'quiz.next');
    };

    const renderTimer = (seconds: number): void => {
        const left = Math.max(deadline - performance.now(), 0);
        view.timerFill.style.setProperty('--meter', String(left / (seconds * MILLISECONDS)));
        view.timer.setAttribute('aria-valuenow', String(Math.ceil(left / MILLISECONDS)));
        if (left === 0) window.clearInterval(tickTimer);
    };

    const renderBoss = (): void => {
        const boss = state?.boss ?? null;
        view.boss.hidden = boss === null || state?.phase === 'lobby';
        if (boss === null) {
            lastBossHp = -1;
            return;
        }
        view.bossHp.style.setProperty('--meter', String(boss.maxHp === 0 ? 0 : boss.hp / boss.maxHp));
        view.bossMeter.setAttribute('aria-label', i18n.t('quiz.boss-hp'));
        view.bossMeter.setAttribute('aria-valuemax', String(boss.maxHp));
        view.bossMeter.setAttribute('aria-valuenow', String(boss.hp));
        const pips = Array.from({ length: boss.maxShield }, (_, index) => {
            const pip = document.createElement('span');
            pip.className = 'pip';
            pip.classList.toggle('is-lost', index >= boss.shield);
            return pip;
        });
        view.shield.replaceChildren(...pips);
        if (lastBossHp > boss.hp) hitBoss();
        lastBossHp = boss.hp;
    };

    const hitBoss = (): void => {
        view.bossArt.classList.remove('is-hit');
        void view.bossArt.getBoundingClientRect();
        view.bossArt.classList.add('is-hit');
    };

    const renderResult = (phase: string): void => {
        view.result.hidden = phase !== 'ended' || state === null;
        if (state === null || phase !== 'ended') return;
        view.resultTitle.textContent = resultText(state);
    };

    const resultText = (message: StateMessage): string => {
        if (message.mode === 'boss') return i18n.t(message.outcome === 'won' ? 'quiz.won-boss' : 'quiz.lost-boss');
        const [first, second] = message.scores;
        if (!first || (second && second.score === first.score)) return i18n.t('quiz.tie');
        return i18n.t('quiz.winner', { name: nameOf(first.id), score: first.score });
    };

    const renderScores = (): void => {
        const entries = state?.scores ?? [];
        view.scoresWrap.hidden = entries.length === 0 || (mode() === 'solo' && entries.length < 2);
        const items = entries.map((entry, index) => {
            const item = document.createElement('li');
            const turn = state?.turnId === entry.id ? ' \u25b6' : '';
            const own = entry.id === ownId() && mode() !== 'solo' ? ` (${i18n.t('rhythm.you')})` : '';
            item.textContent = `${index + 1}. ${nameOf(entry.id)}${own} \u2013 ${i18n.t('quiz.ranking-score', { score: entry.score, correct: entry.correct })}${turn}`;
            return item;
        });
        view.scores.replaceChildren(...items);
    };

    const setupFromForm = (playerIds: string[]): QuizSetup => {
        const count = Number(view.count.value);
        const boss = view.variant.value === 'boss';
        const mode: QuizMode = boss ? 'boss' : 'arena';
        const steps = Math.max(1, Math.ceil(playerIds.length / PLAYERS_PER_BOSS_STEP));
        return {
            mode,
            selection: presetForGrade(Number(view.grade.value)),
            count,
            seconds: Number(view.time.value),
            turns: opponent === 'teams',
            bossHp: Math.ceil(count * BOSS_HP_SHARE) * steps,
            bossShield: BOSS_SHIELD,
        };
    };

    const startRound = (): void => {
        if (mode() === 'solo') startLocal();
        else startLive();
    };

    const startLocal = (): void => {
        stopTimers();
        opponent = view.play.value === 'teams' ? 'teams' : 'bots';
        const boss = view.variant.value === 'boss';
        const ids = opponent === 'teams' ? TEAM_IDS : boss ? [SOLO_ID] : [SOLO_ID, ...BOTS.map((bot) => bot.id)];
        host = new QuizHost({ send: sendFromHost, rng: createRng(randomSeed()) });
        ids.forEach((id) => host?.join(id));
        state = null;
        lastBossHp = -1;
        host.start(setupFromForm(ids));
    };

    const startLive = (): void => {
        const ids = presentPlayers();
        if (hostPlays(client)) {
            ids.push(ownId());
            host?.join(ownId());
            host?.profile(ownId(), exempt());
        }
        if (ids.length === 0 || host === null) return;
        host.start(setupFromForm(ids));
    };

    const presentPlayers = (): string[] =>
        client.state().roster.filter((entry) => entry.role === Role.ROLE_PLAYER && entry.isConnected).map((entry) => entry.id);

    const syncRoster = (): void => {
        if (host === null || mode() !== 'host') return;
        for (const entry of client.state().roster) {
            if (entry.role !== Role.ROLE_PLAYER) continue;
            if (entry.isConnected) host.join(entry.id);
            else host.leave(entry.id);
        }
    };

    const sendProfile = (): void => {
        if (mode() === 'player') client.sendJson({ type: 'quiz-profile', exempt: exempt() });
        else if (hostPlays(client)) host?.profile(ownId(), exempt());
    };

    const leaveSolo = (): void => {
        stopTimers();
        soloActive = false;
        host = null;
        state = null;
        feedback = '';
        applyVisibility();
    };

    client.onMessage((from, value) => {
        const current = liveMode();
        if (current === 'host') {
            if (typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'hello') {
                host?.join(from);
                host?.hello(from);
            }
            const message = parseQuizPlayerMessage(value);
            if (message?.type === 'quiz-answer') host?.answer(from, message.index, message.text);
            else if (message?.type === 'quiz-profile') host?.profile(from, message.exempt);
            return;
        }
        const message = parseQuizHostMessage(value);
        if (message !== null) receive(message);
    });

    client.subscribe(() => {
        const current = client.state();
        if (current.status === 'closed' || current.status === 'idle') {
            stopTimers();
            host = null;
            if (!soloActive) state = null;
        }
        if (current.status === 'connected' && current.role === Role.ROLE_HOST) {
            host ??= new QuizHost({ send: sendFromHost, rng: createRng(randomSeed()) });
            syncRoster();
        }
        if (current.status === 'connected' && current.role === Role.ROLE_PLAYER) sendProfile();
        applyVisibility();
    });
    gameSwitch.subscribe(applyVisibility);
    effects.subscribe(sendProfile);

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
        view.time.value = effects.get().timePressure === 'normal' ? '20' : effects.get().timePressure === 'relaxed' ? '40' : '0';
        applyVisibility();
    });
    view.leave.addEventListener('click', () => (mode() === 'solo' ? leaveSolo() : client.leave()));
    view.roomOpen.addEventListener('click', () => elements.room.dialog.showModal());
    view.kind.addEventListener('change', () => {
        if (isLiveGame(view.kind.value)) gameSwitch.choose(view.kind.value);
    });
    view.start.addEventListener('click', startRound);
    view.next.addEventListener('click', () => {
        if (state?.phase === 'asking') host?.close();
        else host?.next();
    });
    autofocusOnShow(view.form, view.answer);
    view.form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit();
    });
}
