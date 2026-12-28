import { describe, expect, it } from 'vitest';
import {
    allEffectsOff,
    applyToRoot,
    createDefaultEffects,
    createEffectsController,
    detectPreset,
    normalizeEffects,
    presetEffects,
    presets,
    type EffectsConfig,
    type EffectsRoot,
} from './effects';

const outOfRange = 500;
const negative = -20;

function newRoot(): EffectsRoot {
    return { dataset: {} };
}

describe('defaults', () => {
    it('start calm when reduced motion is requested', () => {
        const config = createDefaultEffects(true);
        expect(detectPreset(config)).toBe('calm');
        expect(config.motion).toBe('reduced');
    });

    it('start balanced otherwise', () => {
        expect(detectPreset(createDefaultEffects(false))).toBe('balanced');
    });
});

describe('presets', () => {
    it('are detected after applying them', () => {
        for (const preset of presets) {
            const config = { ...createDefaultEffects(false), ...presetEffects(preset) };
            expect(detectPreset(config)).toBe(preset);
        }
    });

    it('never touch display settings', () => {
        const base: EffectsConfig = { ...createDefaultEffects(false), theme: 'contrast', fontScale: 150, numberPad: true };
        const saved: EffectsConfig[] = [];
        const controller = createEffectsController(base, newRoot(), (config) => saved.push(config));
        controller.applyPreset('full');
        expect(saved[0].theme).toBe('contrast');
        expect(saved[0].fontScale).toBe(150);
        expect(saved[0].numberPad).toBe(true);
    });

    it('calm has no flashing, no shake and no time pressure', () => {
        const calm = presetEffects('calm');
        expect(calm.flashes).toBe(false);
        expect(calm.screenShake).toBe(0);
        expect(calm.timePressure).toBe('off');
    });

    it('allow flashing only in the full preset', () => {
        expect(presets.filter((preset) => presetEffects(preset).flashes)).toEqual(['full']);
    });

    it('report custom after a manual change', () => {
        const config = { ...createDefaultEffects(false), particles: 51 };
        expect(detectPreset(config)).toBe('custom');
    });

    it('report off for the emergency state', () => {
        expect(detectPreset({ ...createDefaultEffects(false), ...allEffectsOff() })).toBe('off');
    });
});

describe('normalizeEffects', () => {
    const fallback = createDefaultEffects(false);

    it('returns the fallback for missing data', () => {
        expect(normalizeEffects(null, fallback)).toEqual(fallback);
        expect(normalizeEffects('text', fallback)).toEqual(fallback);
    });

    it('clamps levels and rounds them', () => {
        const config = normalizeEffects({ particles: outOfRange, screenShake: negative, soundVolume: 12.6 }, fallback);
        expect(config.particles).toBe(100);
        expect(config.screenShake).toBe(0);
        expect(config.soundVolume).toBe(13);
    });

    it('rejects unknown choices', () => {
        const config = normalizeEffects({ motion: 'wild', theme: 'neon', fontScale: 111, timePressure: 'x' }, fallback);
        expect(config.motion).toBe(fallback.motion);
        expect(config.theme).toBe(fallback.theme);
        expect(config.fontScale).toBe(fallback.fontScale);
        expect(config.timePressure).toBe(fallback.timePressure);
    });

    it('rejects values of the wrong type', () => {
        const config = normalizeEffects({ flashes: 'yes', haptics: 1, particles: '50' }, fallback);
        expect(config.flashes).toBe(fallback.flashes);
        expect(config.haptics).toBe(fallback.haptics);
        expect(config.particles).toBe(fallback.particles);
    });

    it('keeps valid data', () => {
        const input: EffectsConfig = { ...createDefaultEffects(false), theme: 'colorblind', fontScale: 130, lineSpacing: 'wide', readableFont: true };
        expect(normalizeEffects(input, fallback)).toEqual(input);
    });
});

describe('applyToRoot', () => {
    it('writes every setting as a data attribute', () => {
        const root = newRoot();
        applyToRoot({ ...createDefaultEffects(false), theme: 'light', fontScale: 130, readableFont: true, largeTargets: true }, root);
        expect(root.dataset).toEqual({
            motion: 'full',
            theme: 'light',
            fontScale: '130',
            lineSpacing: 'normal',
            readableFont: 'on',
            largeTargets: 'on',
            backgroundAnimation: 'on',
        });
    });
});

describe('controller', () => {
    it('applies at start, saves and notifies on changes', () => {
        const root = newRoot();
        const saved: EffectsConfig[] = [];
        const heard: EffectsConfig[] = [];
        const controller = createEffectsController(createDefaultEffects(false), root, (config) => saved.push(config));
        controller.subscribe((config) => heard.push(config));
        expect(root.dataset.theme).toBe('light');

        controller.update({ theme: 'contrast' });
        expect(root.dataset.theme).toBe('contrast');
        expect(saved).toHaveLength(1);
        expect(heard).toHaveLength(1);
        expect(controller.get().theme).toBe('contrast');
    });

    it('ignores invalid changes', () => {
        const controller = createEffectsController(createDefaultEffects(false), newRoot(), () => undefined);
        controller.update({ particles: outOfRange });
        expect(controller.get().particles).toBe(100);
    });

    it('turns every effect off with one call', () => {
        const root = newRoot();
        const controller = createEffectsController({ ...createDefaultEffects(false), ...presetEffects('full') }, root, () => undefined);
        controller.turnAllOff();
        expect(detectPreset(controller.get())).toBe('off');
        expect(root.dataset.motion).toBe('off');
        expect(root.dataset.backgroundAnimation).toBe('off');
    });
});
