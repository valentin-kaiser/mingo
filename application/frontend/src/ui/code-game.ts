import { createRng } from '../core/rng';
import { CodeEngine, digitCount } from '../games/code/engine';
import { codeArt } from './arcade-art';
import { focusSoon, stat } from './arcade-parts';
import { element, type ArcadeDef } from './arcade-shell';

// The code breaker: the clues name one secret number and a guess tells how
// many digits sit on the right place.
export const codeDef: ArcadeDef = {
    id: 'code',
    art: codeArt,
    track: 'code',
    win: 'fireworks',
    mount(ctx) {
        const { i18n } = ctx;
        const engine = new CodeEngine(digitCount(ctx.grade), createRng(ctx.seed));

        const score = stat(i18n.t('code.score'));
        const round = stat(i18n.t('code.round'));
        const stats = element('div', 'arcade-stats');
        stats.append(score.box, round.box);
        const clueTitle = element('h3', '');
        clueTitle.textContent = i18n.t('code.clues', { count: engine.getLength() });
        const clues = element('ul', 'code-clues');
        const form = element('form', 'arcade-form', { autocomplete: 'off' });
        const input = element('input', 'code-input', { type: 'text', inputmode: 'numeric', 'aria-label': i18n.t('code.guess') });
        input.maxLength = engine.getLength();
        input.pattern = `\\d{${engine.getLength()}}`;
        const submit = element('button', 'btn primary', { type: 'submit' });
        submit.textContent = i18n.t('code.try');
        form.append(input, submit);
        const feedback = element('p', 'game-feedback', { role: 'status' });
        const history = element('ol', 'code-history');

        const showClues = (): void => {
            clues.replaceChildren(
                ...engine.getClues().map((clue) => {
                    const item = document.createElement('li');
                    item.textContent = i18n.t(clue.key, clue.params);
                    return item;
                }),
            );
            history.replaceChildren();
        };

        const showStats = (): void => {
            const stats = engine.getStats();
            score.value.textContent = String(stats.score);
            round.value.textContent = `${stats.round} / ${stats.rounds}`;
        };

        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const text = input.value.trim();
            input.value = '';
            input.focus();
            const result = engine.guess(text);
            if (result === null) {
                feedback.dataset.kind = 'wrong';
                feedback.textContent = i18n.t('code.invalid', { count: engine.getLength() });
                return;
            }
            if (!result.correct) {
                const item = document.createElement('li');
                item.textContent = i18n.t('code.result', { guess: text, right: result.right, count: engine.getLength() });
                history.prepend(item);
                feedback.dataset.kind = 'wrong';
                feedback.textContent = i18n.t('code.wrong');
                return;
            }
            feedback.dataset.kind = 'hit';
            feedback.textContent = i18n.t('code.cracked');
            showStats();
            ctx.report(engine.getStats().score, engine.isDone());
            if (engine.isDone()) {
                input.disabled = true;
                submit.disabled = true;
                ctx.celebrate();
                return;
            }
            showClues();
        });

        ctx.root.append(stats, clueTitle, clues, form, feedback, history);
        showClues();
        showStats();
        focusSoon(input);
        return () => undefined;
    },
};
