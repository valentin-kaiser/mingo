import { createRng } from '../core/rng';
import { FarmEngine, GOAL, serverKinds, serverSpecs, type ServerKind } from '../games/farm/engine';
import { checkAnswer, formatAnswer } from '../problems/problem';
import { presetForGrade } from '../problems/skills';
import { createProblemSource } from '../problems/source';
import { farmArt } from './arcade-art';
import { createTaskForm, focusSoon, REPORT_MS, stat } from './arcade-parts';
import { element, type ArcadeDef } from './arcade-shell';

const TICK_MS = 200;
const MAX_UNITS = 24;

// The server farm: solved tasks give power, bought servers make power alone.
export const farmDef: ArcadeDef = {
    id: 'farm',
    art: farmArt,
    track: 'farm',
    win: 'coins',
    mount(ctx) {
        const { i18n } = ctx;
        const source = createProblemSource(presetForGrade(ctx.grade), createRng(ctx.seed));
        const engine = new FarmEngine();
        let task = source.next();
        let lastReport = 0;

        const power = stat(i18n.t('farm.power'));
        const rate = stat(i18n.t('farm.rate'));
        const produced = stat(i18n.t('farm.produced'));
        const stats = element('div', 'arcade-stats');
        stats.append(power.box, rate.box, produced.box);
        const meter = element('div', 'meter', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(GOAL), 'aria-label': i18n.t('farm.produced') });
        const fill = element('div', 'meter-fill');
        meter.append(fill);

        const tasks = createTaskForm(i18n, (text) => {
            if (engine.isDone()) return;
            if (checkAnswer(task.answer, text)) {
                const reward = engine.solve();
                tasks.feedback.dataset.kind = 'hit';
                tasks.feedback.textContent = i18n.t('farm.solved', { power: reward });
            } else {
                engine.miss();
                tasks.feedback.dataset.kind = 'wrong';
                tasks.feedback.textContent = i18n.t('farm.missed', { answer: formatAnswer(task.answer, i18n.dateLocale) });
            }
            task = source.next();
            update();
        });

        const shop = element('div', 'farm-shop');
        const buttons = new Map<ServerKind, HTMLButtonElement>();
        const racks = new Map<ServerKind, HTMLElement>();
        const floor = element('div', 'farm-floor', { 'aria-hidden': 'true' });
        for (const kind of serverKinds) {
            const button = element('button', 'btn farm-buy', { type: 'button' });
            button.addEventListener('click', () => {
                if (engine.isDone() || !engine.buy(kind)) return;
                update();
            });
            buttons.set(kind, button);
            shop.append(button);
            const row = element('div', `farm-row farm-${kind}`);
            racks.set(kind, row);
            floor.append(row);
        }

        const update = (): void => {
            power.value.textContent = String(engine.getPower());
            rate.value.textContent = i18n.t('farm.per-second', { rate: engine.rate() });
            produced.value.textContent = `${engine.getProduced()} / ${GOAL}`;
            fill.style.setProperty('--meter', String(Math.min(engine.getProduced() / GOAL, 1)));
            meter.setAttribute('aria-valuenow', String(Math.min(engine.getProduced(), GOAL)));
            tasks.prompt.textContent = i18n.t(task.prompt.key, task.prompt.params);
            for (const kind of serverKinds) {
                const button = buttons.get(kind);
                if (!button) continue;
                button.disabled = engine.isDone() || engine.getPower() < engine.cost(kind);
                button.textContent = i18n.t('farm.buy', { name: i18n.t(`farm.kind-${kind}`), count: engine.count(kind), cost: engine.cost(kind), rate: serverSpecs[kind].rate });
                const row = racks.get(kind);
                if (row && row.childElementCount !== Math.min(engine.count(kind), MAX_UNITS)) {
                    row.replaceChildren(...Array.from({ length: Math.min(engine.count(kind), MAX_UNITS) }, () => element('span', 'farm-unit')));
                }
            }
        };

        const reportNow = (): void => {
            lastReport = performance.now();
            ctx.report(engine.score(), engine.isDone());
        };

        const timer = window.setInterval(() => {
            const wasDone = engine.isDone();
            engine.tick(TICK_MS);
            update();
            if (engine.isDone() && !wasDone) {
                tasks.input.disabled = true;
                ctx.celebrate();
                reportNow();
            } else if (!engine.isDone() && performance.now() - lastReport >= REPORT_MS) reportNow();
        }, TICK_MS);

        ctx.root.append(stats, meter, floor, tasks.prompt, tasks.form, tasks.feedback, shop);
        update();
        focusSoon(tasks.input);
        return () => window.clearInterval(timer);
    },
};
