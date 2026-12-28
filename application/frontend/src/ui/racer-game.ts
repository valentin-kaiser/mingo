import { createRng } from '../core/rng';
import { RacerEngine, TRACK_LENGTH, FINISH_SCORE, PROGRESS_SCORE } from '../games/racer/engine';
import { formatAnswer } from '../problems/problem';
import { presetForGrade } from '../problems/skills';
import { createProblemSource } from '../problems/source';
import { racerArt } from './arcade-art';
import { createTaskForm, focusSoon, REPORT_MS, stat } from './arcade-parts';
import { element, type ArcadeDef } from './arcade-shell';

const TICK_MS = 50;
const BOT_SECONDS = [75, 60];
const MS_PER_SECOND = 1000;
const MAX_CARS = 5;
const CAR_COLORS = ['#ff7b72', '#38bdf8', '#f5a524', '#a78bfa', '#3ddc97'];
const BASE_ROAD_SECONDS = 1.2;

function carSprite(color: string): string {
    return `<svg viewBox="0 0 28 14" shape-rendering="crispEdges" aria-hidden="true"><rect x="2" y="4" width="24" height="7" fill="${color}"/><rect x="8" y="0" width="12" height="5" fill="${color}"/><rect x="10" y="1" width="8" height="3" fill="#bfe9ff"/><rect x="4" y="10" width="5" height="4" fill="#0a0e13"/><rect x="19" y="10" width="5" height="4" fill="#0a0e13"/></svg>`;
}

interface Lane {
    id: string;
    name: string;
    own: boolean;
    car: HTMLElement;
}

// The math racer: right answers boost the car, a wrong answer stalls it.
export const racerDef: ArcadeDef = {
    id: 'racer',
    art: racerArt,
    track: 'racer',
    win: 'equalizer',
    mount(ctx) {
        const { i18n } = ctx;
        const timed = ctx.effects.get().timePressure !== 'off';
        const engine = new RacerEngine(createProblemSource(presetForGrade(ctx.grade), createRng(ctx.seed)), timed);
        let lastReport = 0;
        let elapsedMs = 0;
        let finished = false;
        let lanes: Lane[] = [];

        const speed = stat(i18n.t('racer.boost'));
        const place = stat(i18n.t('racer.place'));
        const stats = element('div', 'arcade-stats');
        stats.append(speed.box, place.box);
        const road = element('div', 'racer-road', { role: 'group', 'aria-label': i18n.t('racer.road') });
        const tasks = createTaskForm(i18n, (text) => {
            if (finished) return;
            const task = engine.getTask();
            const outcome = engine.answer(text);
            tasks.feedback.dataset.kind = outcome === 'right' ? 'hit' : 'wrong';
            tasks.feedback.textContent = outcome === 'right' ? i18n.t('racer.right') : i18n.t('racer.wrong', { answer: formatAnswer(task.answer, i18n.dateLocale) });
            update();
            reportNow();
        });

        const rivals = (): { id: string; name: string; progress: number }[] => {
            const others = ctx.standings().filter((entry) => !entry.own);
            if (others.length > 0) {
                return others.slice(0, MAX_CARS - 1).map((entry) => ({ id: entry.id, name: entry.name, progress: entry.score >= FINISH_SCORE ? 1 : Math.min(entry.score / PROGRESS_SCORE, 1) }));
            }
            if (!timed || ctx.standings().length > 0) return [];
            return BOT_SECONDS.map((seconds, index) => ({ id: `bot${index}`, name: i18n.t('racer.bot', { number: index + 1 }), progress: Math.min(elapsedMs / MS_PER_SECOND / seconds, 1) }));
        };

        const ensureLanes = (names: { id: string; name: string }[]): void => {
            const wanted = ['me', ...names.map((entry) => entry.id)];
            if (lanes.map((lane) => lane.id).join() === wanted.join()) return;
            lanes = wanted.map((id, index) => {
                const car = element('div', 'racer-car');
                car.innerHTML = carSprite(CAR_COLORS[index % CAR_COLORS.length]);
                const label = element('span', 'racer-name');
                label.textContent = id === 'me' ? i18n.t('rhythm.you') : (names.find((entry) => entry.id === id)?.name ?? '');
                const lane = element('div', 'racer-lane');
                lane.append(label, car);
                road.append(lane);
                return { id, name: label.textContent ?? '', own: id === 'me', car };
            });
            road.replaceChildren(...lanes.map((lane) => lane.car.parentElement as HTMLElement));
        };

        const update = (): void => {
            const others = rivals();
            ensureLanes(others);
            const own = Math.min(engine.getPosition() / TRACK_LENGTH, 1);
            lanes[0].car.style.setProperty('--pos', String(own));
            others.forEach((entry, index) => lanes[index + 1]?.car.style.setProperty('--pos', String(entry.progress)));
            const ahead = others.filter((entry) => entry.progress > own).length;
            place.value.textContent = `${ahead + 1} / ${others.length + 1}`;
            speed.value.textContent = engine.isStalled() ? i18n.t('racer.stalled') : `\u00d7${(1 + engine.getBoost()).toFixed(1)}`;
            road.dataset.stalled = String(engine.isStalled());
            road.style.setProperty('--road-seconds', String(BASE_ROAD_SECONDS / (engine.isStalled() ? 4 : 1 + engine.getBoost())));
            const task = engine.getTask();
            tasks.prompt.textContent = i18n.t(task.prompt.key, task.prompt.params);
        };

        const reportNow = (): void => {
            lastReport = performance.now();
            ctx.report(engine.score(), engine.isDone());
        };

        const timer = window.setInterval(() => {
            elapsedMs += TICK_MS;
            engine.tick(TICK_MS);
            update();
            if (engine.isDone() && !finished) {
                finished = true;
                tasks.input.disabled = true;
                ctx.celebrate();
                reportNow();
            } else if (!finished && performance.now() - lastReport >= REPORT_MS) reportNow();
        }, TICK_MS);
        ctx.onStandings(update);

        ctx.root.append(stats, road, tasks.prompt, tasks.form, tasks.feedback);
        update();
        focusSoon(tasks.input);
        return () => window.clearInterval(timer);
    },
};
