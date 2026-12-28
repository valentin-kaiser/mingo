import { detectPreset, type EffectsController, type FontScale, type LineSpacing, type Motion, type Preset, type Theme, type TimePressure } from '../a11y/effects';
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
        form.timePressure.value = config.timePressure;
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
            timePressure: form.timePressure.value as TimePressure,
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
        form.motion, form.timePressure, form.shake, form.particles, form.music, form.flashes, form.background, form.haptics,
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
    const selectTab = (name: string): void => {
        form.tabs.forEach((tab) => {
            const active = tab.dataset.settingsTab === name;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        form.panels.forEach((panel) => (panel.hidden = panel.dataset.settingsPanel !== name));
    };
    form.tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => selectTab(tab.dataset.settingsTab ?? ''));
        tab.addEventListener('keydown', (event) => {
            const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
            if (step === 0) return;
            const next = form.tabs[(index + step + form.tabs.length) % form.tabs.length];
            next.focus();
            selectTab(next.dataset.settingsTab ?? '');
        });
    });

    form.open.addEventListener('click', () => {
        show();
        selectTab(form.tabs[0].dataset.settingsTab ?? '');
        form.dialog.showModal();
    });
    form.close.addEventListener('click', () => form.dialog.close());
    form.done.addEventListener('click', () => form.dialog.close());
}
