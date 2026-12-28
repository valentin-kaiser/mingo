import { detectPreset, type EffectsController, type FontScale, type LineSpacing, type Motion, type Preset, type Theme } from '../a11y/effects';
import type { Storage, LocalePreference } from '../core/storage';
import { elements } from './dom';

// setupEffectsDialog connects the display dialog with the effects configuration.
// Changes apply at once so the player sees the effect while choosing.
export function setupEffectsDialog(effects: EffectsController, storage: Storage, preview: () => void): void {
    const form = elements.effects;

    const show = (): void => {
        const config = effects.get();
        form.preset.value = detectPreset(config);
        form.motion.value = config.motion;
        form.shake.value = String(config.screenShake);
        form.particles.value = String(config.particles);
        form.music.value = String(config.musicVolume);
        form.flashes.checked = config.flashes;
        form.background.checked = config.backgroundAnimation;
        form.haptics.checked = config.haptics;
        form.theme.value = config.theme;
        form.fontScale.value = String(config.fontScale);
        form.lineSpacing.value = config.lineSpacing;
        form.readable.checked = config.readableFont;
        form.largeTargets.checked = config.largeTargets;
    };

    const apply = (): void => {
        effects.update({
            motion: form.motion.value as Motion,
            screenShake: Number(form.shake.value),
            particles: Number(form.particles.value),
            musicVolume: Number(form.music.value),
            flashes: form.flashes.checked,
            backgroundAnimation: form.background.checked,
            haptics: form.haptics.checked,
            theme: form.theme.value as Theme,
            fontScale: Number(form.fontScale.value) as FontScale,
            lineSpacing: form.lineSpacing.value as LineSpacing,
            readableFont: form.readable.checked,
            largeTargets: form.largeTargets.checked,
        });
    };

    const controls: (HTMLInputElement | HTMLSelectElement)[] = [
        form.motion, form.shake, form.particles, form.music, form.flashes, form.background, form.haptics,
        form.theme, form.fontScale, form.lineSpacing, form.readable, form.largeTargets,
    ];
    controls.forEach((control) => control.addEventListener('change', apply));
    form.shake.addEventListener('input', apply);
    form.particles.addEventListener('input', apply);
    form.music.addEventListener('input', apply);

    form.preset.addEventListener('change', () => effects.applyPreset(form.preset.value as Preset));
    form.allOff.addEventListener('click', () => effects.turnAllOff());
    form.preview.addEventListener('click', preview);
    form.language.value = storage.loadLocalePreference();
    form.language.addEventListener('change', () => {
        storage.saveLocalePreference(form.language.value as LocalePreference);
        location.reload();
    });

    effects.subscribe(show);
    form.open.addEventListener('click', () => {
        show();
        form.dialog.showModal();
    });
    form.close.addEventListener('click', () => form.dialog.close());
    form.done.addEventListener('click', () => form.dialog.close());
}
