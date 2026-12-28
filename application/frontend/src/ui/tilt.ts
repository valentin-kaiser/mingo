import type { EffectsController } from '../a11y/effects';

const TILT_SELECTOR = '[data-tilt]';
const MAX_TILT_DEG = 7;
const HALF = 0.5;

// setupTilt leans the marked elements towards the pointer. It only runs with
// full motion and leaves the position to the stylesheet through two custom
// properties.
export function setupTilt(root: HTMLElement, effects: EffectsController): void {
    root.addEventListener('pointermove', (event) => {
        if (effects.get().motion !== 'full') return;
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>(TILT_SELECTOR) : null;
        if (target === null) return;
        const box = target.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - HALF;
        const y = (event.clientY - box.top) / box.height - HALF;
        target.style.setProperty('--tilt-x', `${(-y * 2 * MAX_TILT_DEG).toFixed(2)}deg`);
        target.style.setProperty('--tilt-y', `${(x * 2 * MAX_TILT_DEG).toFixed(2)}deg`);
    });
    root.addEventListener('pointerout', (event) => {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>(TILT_SELECTOR) : null;
        if (target === null) return;
        target.style.removeProperty('--tilt-x');
        target.style.removeProperty('--tilt-y');
    });
}
