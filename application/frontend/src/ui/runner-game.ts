import { createRng } from '../core/rng';
import { RunnerEngine } from '../games/runner/engine';
import { presetForGrade } from '../problems/skills';
import { createProblemSource } from '../problems/source';
import { runnerArt } from './arcade-art';
import { focusSoon, stat } from './arcade-parts';
import { element, type ArcadeDef } from './arcade-shell';

const NEXT_MS = 900;
const RUNNER_SPRITE = '<svg viewBox="0 0 12 14" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="0" width="6" height="5" fill="#ffd9a8"/><rect x="3" y="0" width="6" height="2" fill="#7a3b12"/><rect x="2" y="5" width="8" height="5" fill="#38bdf8"/><rect x="1" y="6" width="1" height="3" fill="#ffd9a8"/><rect x="10" y="6" width="1" height="3" fill="#ffd9a8"/><rect x="3" y="10" width="2" height="4" fill="#18222e"/><rect x="7" y="10" width="2" height="4" fill="#18222e"/></svg>';

// The number line run: jump to the mark that is the result of the task.
export const runnerDef: ArcadeDef = {
    id: 'runner',
    art: runnerArt,
    track: 'runner',
    win: 'sparkles',
    mount(ctx) {
        const { i18n } = ctx;
        const numbers = new Intl.NumberFormat(i18n.dateLocale, { useGrouping: false, maximumFractionDigits: 2 });
        const engine = new RunnerEngine(createProblemSource(presetForGrade(ctx.grade), createRng(ctx.seed)), createRng(ctx.seed + 1), (value) => numbers.format(value));
        let cursor = 0;
        let busy = false;
        let timer = 0;

        const score = stat(i18n.t('runner.score'));
        const combo = stat(i18n.t('runner.combo'));
        const lives = stat(i18n.t('runner.lives'));
        const round = stat(i18n.t('runner.round'));
        const stats = element('div', 'arcade-stats');
        stats.append(score.box, combo.box, lives.box, round.box);
        const prompt = element('p', 'arcade-prompt', { 'aria-live': 'polite' });
        const line = element('div', 'runner-line', { role: 'group', 'aria-label': i18n.t('runner.line') });
        const runner = element('div', 'runner-sprite', { 'aria-hidden': 'true' });
        runner.innerHTML = RUNNER_SPRITE;
        const track = element('div', 'runner-ticks');
        const feedback = element('p', 'game-feedback', { role: 'status' });
        const help = element('p', 'game-hint');
        help.textContent = i18n.t('runner.help');
        line.append(runner, track);

        const placeRunner = (): void => {
            const last = Math.max(engine.getLine().ticks.length - 1, 1);
            runner.style.setProperty('--pos', String(cursor / last));
        };

        const buildLine = (): void => {
            const ticks = engine.getLine().ticks;
            cursor = Math.floor(ticks.length / 2);
            const buttons = ticks.map((tick, index) => {
                const button = element('button', 'runner-tick', { type: 'button' });
                button.textContent = tick.label;
                button.addEventListener('click', () => jump(index));
                button.addEventListener('focus', () => {
                    cursor = index;
                    placeRunner();
                });
                return button;
            });
            track.replaceChildren(...buttons);
            const problem = engine.getProblem();
            prompt.textContent = i18n.t(problem.prompt.key, problem.prompt.params);
            placeRunner();
        };

        const showStats = (): void => {
            const stats = engine.getStats();
            score.value.textContent = String(stats.score);
            combo.value.textContent = String(stats.combo);
            lives.value.textContent = '\u2665'.repeat(stats.lives);
            round.value.textContent = `${stats.round} / ${stats.rounds}`;
        };

        const jump = (index: number): void => {
            if (busy || engine.isDone()) return;
            busy = true;
            cursor = index;
            placeRunner();
            const buttons = [...track.children] as HTMLButtonElement[];
            const result = engine.jump(index);
            buttons[index].classList.add(result.hit ? 'is-hit' : 'is-miss');
            runner.classList.add(result.hit ? 'is-jumping' : 'is-falling');
            feedback.dataset.kind = result.hit ? 'hit' : 'wrong';
            feedback.textContent = i18n.t(result.hit ? 'runner.hit' : 'runner.miss');
            showStats();
            ctx.report(engine.getStats().score, engine.isDone());
            if (engine.isDone()) {
                if (engine.won()) ctx.celebrate();
                return;
            }
            timer = window.setTimeout(() => {
                runner.classList.remove('is-jumping', 'is-falling');
                buildLine();
                showStats();
                busy = false;
                (track.children[cursor] as HTMLElement | undefined)?.focus();
            }, NEXT_MS);
        };

        const onKey = (event: KeyboardEvent): void => {
            if (ctx.root.hidden || ctx.root.closest('[hidden]') || busy || event.ctrlKey || event.metaKey || event.altKey) return;
            const last = engine.getLine().ticks.length - 1;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                cursor = Math.min(Math.max(cursor + (event.key === 'ArrowRight' ? 1 : -1), 0), last);
                placeRunner();
                (track.children[cursor] as HTMLElement | undefined)?.focus();
            } else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                jump(cursor);
            }
        };
        document.addEventListener('keydown', onKey);

        ctx.root.append(stats, prompt, line, feedback, help);
        buildLine();
        showStats();
        focusSoon(track.children[cursor] as HTMLElement);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('keydown', onKey);
        };
    },
};
