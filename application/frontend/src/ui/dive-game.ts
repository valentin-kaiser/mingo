import { createRng } from '../core/rng';
import { DiveEngine, MAX_POINTS, METERS_PER_POINT, PROMPTS, type Verdict } from '../games/dive/engine';
import { diveArt } from './arcade-art';
import { createTaskForm, focusSoon, stat } from './arcade-parts';
import { element, type ArcadeDef } from './arcade-shell';

const TICK_MS = 250;
const MS_PER_SECOND = 1000;
const NORMAL_SECONDS = 25;
const RELAXED_SECONDS = 45;
const NEXT_MS = 1600;
const MAX_ANSWER_LENGTH = 40;
const PERCENT = 100;
const ZONE_LIMITS = [1500, 3500, 5500] as const;
const ZONES = ['sunlight', 'twilight', 'midnight', 'trench'] as const;
const SUBMARINE =
    '<svg viewBox="0 0 24 12" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="4" width="16" height="6" fill="#f5a524"/><rect x="1" y="5" width="2" height="4" fill="#c27c0e"/><rect x="9" y="1" width="5" height="3" fill="#f5a524"/><rect x="11" y="0" width="1" height="1" fill="#e6edf3"/><rect x="13" y="5" width="3" height="3" fill="#bfe9ff"/><rect x="19" y="6" width="3" height="2" fill="#c27c0e"/></svg>';

function zoneFor(depth: number): (typeof ZONES)[number] {
    const index = ZONE_LIMITS.findIndex((limit) => depth < limit);
    return ZONES[index === -1 ? ZONES.length - 1 : index];
}

// The deep dive: name something rare. The less others name the same, the more
// points and the deeper the dive.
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
        let advanceTimer = 0;

        const depth = stat(i18n.t('dive.depth'));
        const round = stat(i18n.t('dive.round'));
        const zone = stat(i18n.t('dive.zone'));
        const stats = element('div', 'arcade-stats');
        stats.append(depth.box, round.box, zone.box);

        const scene = element('div', 'dive-scene', { 'aria-hidden': 'true' });
        const sub = element('div', 'dive-sub');
        sub.innerHTML = SUBMARINE;
        scene.append(sub);

        const clock = element('div', 'meter', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(seconds), 'aria-label': i18n.t('dive.time') });
        const clockFill = element('div', 'meter-fill');
        clock.append(clockFill);
        clock.hidden = seconds === 0;

        const tasks = createTaskForm(i18n, (text) => submit(text));
        tasks.input.maxLength = MAX_ANSWER_LENGTH;
        tasks.input.setAttribute('aria-label', i18n.t('dive.answer'));
        const hint = element('p', 'game-hint');

        const showPrompt = (): void => {
            const prompt = engine.getPrompt();
            tasks.prompt.textContent = i18n.t(prompt.message.key, prompt.message.params);
            hint.textContent = i18n.t(prompt.kind === 'expression' ? 'dive.hint-expression' : 'dive.hint-property');
            remainingMs = seconds * MS_PER_SECOND;
            showClock();
        };

        const showStats = (): void => {
            depth.value.textContent = i18n.t('dive.meters', { meters: engine.getDepth() });
            round.value.textContent = `${Math.min(engine.getIndex() + 1, PROMPTS)} / ${PROMPTS}`;
            zone.value.textContent = i18n.t(`dive.zone-${zoneFor(engine.getDepth())}`);
            scene.style.setProperty('--depth', String(Math.min(engine.getDepth() / (PROMPTS * MAX_POINTS * METERS_PER_POINT), 1)));
        };

        const showClock = (): void => {
            if (seconds === 0) return;
            clockFill.style.setProperty('--meter', String(Math.max(remainingMs / (seconds * MS_PER_SECOND), 0)));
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

        const advance = (): void => {
            ctx.report(engine.getScore(), engine.isDone(), engine.picks());
            showStats();
            if (engine.isDone()) {
                tasks.input.disabled = true;
                ctx.celebrate();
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
            if (locked || engine.isDone()) return;
            const before = engine.getIndex();
            const verdict = engine.submit(text);
            describe(verdict);
            if (engine.getIndex() !== before) advance();
        };

        const timer = window.setInterval(() => {
            if (seconds === 0 || locked || engine.isDone()) return;
            remainingMs -= TICK_MS;
            showClock();
            if (remainingMs > 0) return;
            engine.skip();
            say('wrong', i18n.t('dive.timeout'));
            advance();
        }, TICK_MS);

        ctx.root.append(stats, scene, clock, tasks.prompt, hint, tasks.form, tasks.feedback);
        showPrompt();
        showStats();
        focusSoon(tasks.input);
        return () => {
            window.clearInterval(timer);
            window.clearTimeout(advanceTimer);
        };
    },
};
