import { createRng, type Rng } from '../core/rng';
import { DiveEngine, MAX_POINTS, METERS_PER_POINT, PROMPTS, type Verdict } from '../games/dive/engine';
import { diveArt } from './arcade-art';
import { createTaskForm, focusSoon } from './arcade-parts';
import { element, type ArcadeDef, type PlayContext } from './arcade-shell';

const TICK_MS = 250;
const MS_PER_SECOND = 1000;
const NORMAL_SECONDS = 25;
const RELAXED_SECONDS = 45;
const NEXT_MS = 1600;
const MAX_ANSWER_LENGTH = 40;
const PERCENT = 100;
const MAX_DEPTH = PROMPTS * MAX_POINTS * METERS_PER_POINT;
const ZONE_LIMITS = [1500, 3500, 5500] as const;
const ZONES = ['sunlight', 'twilight', 'midnight', 'trench'] as const;
const FISH_COUNT = 70;
const FISH_MIN_Y = 30;
const FISH_SPAN_Y = 490;
const FISH_MIN_SIZE = 14;
const FISH_SIZE_RANGE = 34;
const FISH_MIN_SECONDS = 24;
const FISH_SECONDS_RANGE = 40;
const RULER_STEP = 100;
const RULER_LABEL_STEP = 500;
const BUBBLE_COUNT = 8;
const BOARD_SIZE = 5;

const SUBMARINE =
    '<svg viewBox="0 0 24 12" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="4" width="16" height="6" fill="#f5a524"/><rect x="1" y="5" width="2" height="4" fill="#c27c0e"/><rect x="9" y="1" width="5" height="3" fill="#f5a524"/><rect x="11" y="0" width="1" height="1" fill="#e6edf3"/><rect x="13" y="5" width="3" height="3" fill="#bfe9ff"/><rect x="19" y="6" width="3" height="2" fill="#c27c0e"/></svg>';
const BOAT =
    '<svg viewBox="0 0 40 22" shape-rendering="crispEdges" aria-hidden="true"><rect x="19" y="0" width="1" height="7" fill="#1a2a3a"/><rect x="20" y="0" width="5" height="3" fill="#ff7b72"/><rect x="12" y="8" width="12" height="5" fill="#1a2a3a"/><rect x="14" y="9" width="2" height="2" fill="#bfe9ff"/><rect x="18" y="9" width="2" height="2" fill="#bfe9ff"/><rect x="2" y="13" width="34" height="4" fill="#1a2a3a"/><rect x="0" y="12" width="4" height="2" fill="#1a2a3a"/><rect x="34" y="12" width="5" height="2" fill="#1a2a3a"/><rect x="6" y="17" width="26" height="2" fill="#1a2a3a"/></svg>';
const FISH =
    '<svg viewBox="0 0 16 8" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="2" width="8" height="4" fill="currentColor"/><rect x="5" y="1" width="4" height="1" fill="currentColor"/><rect x="5" y="6" width="3" height="1" fill="currentColor"/><rect x="11" y="3" width="2" height="2" fill="currentColor"/><rect x="13" y="1" width="2" height="6" fill="currentColor"/><rect x="1" y="3" width="2" height="2" fill="currentColor"/></svg>';
const CLOUD =
    '<svg viewBox="0 0 40 12" shape-rendering="crispEdges" aria-hidden="true"><rect x="6" y="6" width="30" height="6" fill="#fff"/><rect x="10" y="3" width="12" height="3" fill="#fff"/><rect x="18" y="0" width="10" height="3" fill="#fff"/><rect x="24" y="3" width="10" height="3" fill="#fff"/><rect x="2" y="8" width="4" height="4" fill="#fff"/></svg>';
const KELP =
    '<svg viewBox="0 0 16 40" shape-rendering="crispEdges" aria-hidden="true"><rect x="7" y="0" width="2" height="40" fill="currentColor"/><rect x="4" y="8" width="3" height="3" fill="currentColor"/><rect x="9" y="14" width="3" height="3" fill="currentColor"/><rect x="4" y="22" width="3" height="3" fill="currentColor"/><rect x="9" y="29" width="4" height="3" fill="currentColor"/><rect x="2" y="34" width="5" height="3" fill="currentColor"/></svg>';

function zoneFor(depth: number): (typeof ZONES)[number] {
    const index = ZONE_LIMITS.findIndex((limit) => depth < limit);
    return ZONES[index === -1 ? ZONES.length - 1 : index];
}

function svgBox(className: string, svg: string): HTMLElement {
    const box = element('span', className, { 'aria-hidden': 'true' });
    box.innerHTML = svg;
    return box;
}

function buildWorld(rng: Rng, i18n: PlayContext['i18n']): HTMLElement {
    const world = element('div', 'dive-world', { 'aria-hidden': 'true' });
    const water = element('div', 'dive-water');
    const rays = element('div', 'dive-rays');
    const boat = svgBox('dive-boat', BOAT);
    world.append(water, rays, boat);

    for (let meters = 0; meters <= MAX_DEPTH; meters += RULER_STEP) {
        const major = meters % RULER_LABEL_STEP === 0;
        const tick = element('span', major ? 'dive-tick is-major' : 'dive-tick');
        tick.style.setProperty('--meters', String(meters / MAX_DEPTH));
        if (major) tick.textContent = i18n.t('dive.meters', { meters });
        world.append(tick);
    }

    for (let i = 0; i < FISH_COUNT; i++) {
        const fish = svgBox('dive-fish', FISH);
        fish.style.setProperty('--x', `${rng.int(PERCENT)}%`);
        fish.style.setProperty('--y', `${FISH_MIN_Y + rng.int(FISH_SPAN_Y)}vh`);
        fish.style.setProperty('--size', `${FISH_MIN_SIZE + rng.int(FISH_SIZE_RANGE)}px`);
        fish.style.setProperty('--seconds', `${FISH_MIN_SECONDS + rng.int(FISH_SECONDS_RANGE)}s`);
        fish.style.setProperty('--delay', `-${rng.int(FISH_MIN_SECONDS + FISH_SECONDS_RANGE)}s`);
        fish.style.setProperty('--dir', rng.int(2) === 0 ? '1' : '-1');
        world.append(fish);
    }

    for (const side of [4, 22, 48, 74, 90]) {
        const kelp = svgBox('dive-kelp', KELP);
        kelp.style.setProperty('--x', `${side}%`);
        kelp.style.setProperty('--size', `${60 + rng.int(60)}px`);
        world.append(kelp);
    }
    return world;
}

// The deep dive: name something rare. The less others name the same, the more
// points and the deeper the dive. The whole screen is the sea.
export const diveDef: ArcadeDef = {
    id: 'dive',
    art: diveArt,
    track: 'dive',
    win: 'sparkles',
    mount(ctx) {
        const { i18n } = ctx;
        const pressure = ctx.effects.get().timePressure;
        const seconds = pressure === 'off' ? 0 : pressure === 'relaxed' ? RELAXED_SECONDS : NORMAL_SECONDS;
        const engine = new DiveEngine(createRng(ctx.seed), ctx.grade, ctx.crowd);
        let remainingMs = seconds * MS_PER_SECOND;
        let locked = false;
        let stopped = false;
        let advanceTimer = 0;

        const overlay = element('div', 'dive-overlay');
        const sky = element('div', 'dive-sky', { 'aria-hidden': 'true' });
        for (const position of ['a', 'b', 'c']) sky.append(svgBox(`dive-cloud is-${position}`, CLOUD));
        sky.append(element('span', 'dive-sun'));
        const world = buildWorld(createRng(ctx.seed + 1), i18n);
        const sub = svgBox('dive-sub', SUBMARINE);
        const bubbles = element('div', 'dive-bubbles', { 'aria-hidden': 'true' });
        for (let i = 0; i < BUBBLE_COUNT; i++) {
            const bubble = element('span', 'dive-bubble');
            bubble.style.setProperty('--i', String(i));
            bubbles.append(bubble);
        }
        const scanlines = element('div', 'dive-scanlines', { 'aria-hidden': 'true' });

        const depthValue = element('strong', '');
        const depthPlate = element('div', 'dive-plate');
        const depthLabel = element('span', 'dive-plate-label');
        depthLabel.textContent = i18n.t('dive.depth');
        depthPlate.append(depthLabel, depthValue);
        const scoreValue = element('strong', '');
        const scorePlate = element('div', 'dive-plate');
        const scoreLabel = element('span', 'dive-plate-label');
        scoreLabel.textContent = i18n.t('dive.score');
        scorePlate.append(scoreLabel, scoreValue);
        const pips = element('div', 'dive-pips', { 'aria-hidden': 'true' });
        const pipList = Array.from({ length: PROMPTS }, () => element('span', 'dive-pip'));
        pips.append(...pipList);
        const zoneLabel = element('span', 'dive-zone');
        const board = element('ol', 'dive-board');
        const hud = element('div', 'dive-hud');
        const centre = element('div', 'dive-hud-centre');
        centre.append(pips, zoneLabel);
        const right = element('div', 'dive-hud-right');
        right.append(scorePlate, board);
        hud.append(depthPlate, centre, right);

        const leave = element('button', 'dive-leave', { type: 'button' });
        leave.textContent = i18n.t('dive.surface');

        const panel = element('div', 'dive-panel');
        const panelLabel = element('span', 'dive-panel-label');
        const tasks = createTaskForm(i18n, (text) => submit(text));
        tasks.input.maxLength = MAX_ANSWER_LENGTH;
        tasks.input.setAttribute('aria-label', i18n.t('dive.answer'));
        tasks.input.placeholder = i18n.t('dive.placeholder');
        const hint = element('p', 'dive-hint');
        panel.append(panelLabel, tasks.prompt, hint);

        const clock = element('div', 'dive-clock', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(seconds), 'aria-label': i18n.t('dive.time') });
        const clockText = element('span', '');
        clock.append(clockText);
        clock.hidden = seconds === 0;
        const bar = element('div', 'dive-bar');
        bar.append(clock, tasks.form);
        tasks.feedback.classList.add('dive-feedback');

        const summary = element('div', 'dive-summary', { hidden: '', role: 'dialog', 'aria-labelledby': 'dive-summary-title' });
        const summaryTitle = element('h3', '', { id: 'dive-summary-title' });
        summaryTitle.textContent = i18n.t('dive.done-title');
        const summaryText = element('p', '');
        const summaryClose = element('button', 'btn primary', { type: 'button' });
        summaryClose.textContent = i18n.t('dive.done-close');
        summary.append(summaryTitle, summaryText, summaryClose);

        const closeOverlay = (): void => {
            overlay.hidden = true;
        };

        const showPrompt = (): void => {
            const prompt = engine.getPrompt();
            panelLabel.textContent = i18n.t('dive.prompt-label', { number: engine.getIndex() + 1, total: PROMPTS });
            tasks.prompt.textContent = i18n.t(prompt.message.key, prompt.message.params);
            hint.textContent = i18n.t(prompt.kind === 'expression' ? 'dive.hint-expression' : 'dive.hint-property');
            remainingMs = seconds * MS_PER_SECOND;
            showClock();
        };

        const showStats = (): void => {
            const depth = engine.getDepth();
            depthValue.textContent = i18n.t('dive.meters', { meters: depth });
            scoreValue.textContent = String(engine.getScore());
            zoneLabel.textContent = i18n.t(`dive.zone-${zoneFor(depth)}`);
            overlay.style.setProperty('--depth', String(Math.min(depth / MAX_DEPTH, 1)));
            pipList.forEach((pip, index) => {
                pip.classList.toggle('is-done', index < engine.getIndex());
                pip.classList.toggle('is-current', index === engine.getIndex());
            });
        };

        const showBoard = (): void => {
            const rows = ctx.standings().slice(0, BOARD_SIZE).map((entry, index) => {
                const row = document.createElement('li');
                row.classList.toggle('is-own', entry.own);
                row.textContent = `${index + 1}. ${entry.name} \u2013 ${entry.score}`;
                return row;
            });
            board.replaceChildren(...rows);
        };

        const showClock = (): void => {
            if (seconds === 0) return;
            const left = Math.max(remainingMs / (seconds * MS_PER_SECOND), 0);
            clock.style.setProperty('--left', String(left));
            clockText.textContent = String(Math.ceil(remainingMs / MS_PER_SECOND));
            clock.setAttribute('aria-valuenow', String(Math.ceil(remainingMs / MS_PER_SECOND)));
        };

        const say = (kind: 'hit' | 'wrong', message: string): void => {
            tasks.feedback.dataset.kind = kind;
            tasks.feedback.textContent = message;
        };

        const describe = (verdict: Verdict): void => {
            if (verdict.kind === 'unreadable') say('wrong', i18n.t('dive.unreadable'));
            else if (verdict.kind === 'no-operator') say('wrong', i18n.t('dive.no-operator'));
            else if (verdict.kind === 'wrong') say('wrong', i18n.t('dive.wrong'));
            else {
                const share = Math.round(verdict.rarity * PERCENT);
                const key = verdict.crowd > 0 ? 'dive.scored-crowd' : 'dive.scored';
                say('hit', i18n.t(key, { points: verdict.points, rarity: share, others: verdict.crowd }));
            }
        };

        const finish = (): void => {
            tasks.input.disabled = true;
            overlay.classList.add('is-finished');
            summaryText.textContent = i18n.t('dive.done-text', { meters: engine.getDepth(), points: engine.getScore(), zone: i18n.t(`dive.zone-${zoneFor(engine.getDepth())}`) });
            summary.hidden = false;
            ctx.celebrate();
        };

        const advance = (): void => {
            ctx.report(engine.getScore(), engine.isDone(), engine.picks());
            showStats();
            if (engine.isDone()) {
                finish();
                return;
            }
            locked = true;
            advanceTimer = window.setTimeout(() => {
                locked = false;
                showPrompt();
                tasks.input.focus();
            }, NEXT_MS);
        };

        const submit = (text: string): void => {
            if (locked || stopped || engine.isDone()) return;
            const before = engine.getIndex();
            const verdict = engine.submit(text);
            describe(verdict);
            if (engine.getIndex() !== before) advance();
        };

        const timer = window.setInterval(() => {
            if (seconds === 0 || locked || stopped || engine.isDone()) return;
            remainingMs -= TICK_MS;
            showClock();
            if (remainingMs > 0) return;
            engine.skip();
            say('wrong', i18n.t('dive.timeout'));
            advance();
        }, TICK_MS);

        // Coming up early ends the dive with the points so far.
        leave.addEventListener('click', () => {
            if (!engine.isDone() && !stopped) {
                stopped = true;
                window.clearTimeout(advanceTimer);
                ctx.report(engine.getScore(), true, engine.picks());
            }
            closeOverlay();
        });
        summaryClose.addEventListener('click', closeOverlay);
        ctx.onStandings(showBoard);

        overlay.append(sky, world, sub, bubbles, scanlines, hud, leave, panel, tasks.feedback, bar, summary);
        ctx.root.append(overlay);
        showPrompt();
        showStats();
        showBoard();
        focusSoon(tasks.input);
        return () => {
            window.clearInterval(timer);
            window.clearTimeout(advanceTimer);
        };
    },
};
