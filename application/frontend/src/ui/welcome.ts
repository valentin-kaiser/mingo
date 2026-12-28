import { detectPreset, type EffectsController, type Preset } from '../a11y/effects';
import type { Storage } from '../core/storage';
import { elements } from './dom';

// setupWelcome shows the first-run dialog where the player picks how many
// effects they want. It is shown once; closing it in any way counts as done.
export function setupWelcome(effects: EffectsController, storage: Storage, preview: () => void): void {
    const welcome = elements.welcome;

    const mark = (): void => {
        const current = detectPreset(effects.get());
        welcome.presets.forEach((button) => {
            button.setAttribute('aria-pressed', String(button.dataset.preset === current));
        });
    };

    welcome.presets.forEach((button) => {
        button.addEventListener('click', () => effects.applyPreset(button.dataset.preset as Preset));
    });
    welcome.allOff.addEventListener('click', () => effects.turnAllOff());
    welcome.preview.addEventListener('click', preview);
    welcome.done.addEventListener('click', () => welcome.dialog.close());
    welcome.dialog.addEventListener('close', () => storage.saveFirstRunDone());
    effects.subscribe(mark);

    if (!storage.loadFirstRunDone()) {
        mark();
        welcome.dialog.showModal();
    }
}
