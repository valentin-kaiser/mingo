export type Preset = 'calm' | 'balanced' | 'full';
export type Motion = 'off' | 'reduced' | 'full';
export type TimePressure = 'off' | 'relaxed' | 'normal';
export type Theme = 'dark' | 'light' | 'contrast' | 'colorblind';
export type LineSpacing = 'normal' | 'wide';
export type FontScale = 100 | 115 | 130 | 150;

export const motions: readonly Motion[] = ['off', 'reduced', 'full'];
export const timePressures: readonly TimePressure[] = ['off', 'relaxed', 'normal'];
export const themes: readonly Theme[] = ['dark', 'light', 'contrast', 'colorblind'];
export const lineSpacings: readonly LineSpacing[] = ['normal', 'wide'];
export const fontScales: readonly FontScale[] = [100, 115, 130, 150];
export const presets: readonly Preset[] = ['calm', 'balanced', 'full'];

export const MIN_LEVEL = 0;
export const MAX_LEVEL = 100;

// EffectValues are the settings a preset controls: how much happens on screen,
// in sound and in the hand.
export interface EffectValues {
    motion: Motion;
    screenShake: number;
    particles: number;
    flashes: boolean;
    backgroundAnimation: boolean;
    haptics: boolean;
    timePressure: TimePressure;
    soundVolume: number;
    musicVolume: number;
}

// DisplayValues are personal needs that presets never change.
export interface DisplayValues {
    theme: Theme;
    fontScale: FontScale;
    lineSpacing: LineSpacing;
    readableFont: boolean;
    largeTargets: boolean;
    numberPad: boolean;
}

export type EffectsConfig = EffectValues & DisplayValues;

const presetValues: Record<Preset, EffectValues> = {
    calm: {
        motion: 'reduced',
        screenShake: 0,
        particles: 0,
        flashes: false,
        backgroundAnimation: false,
        haptics: false,
        timePressure: 'off',
        soundVolume: 40,
        musicVolume: 0,
    },
    balanced: {
        motion: 'full',
        screenShake: 30,
        particles: 50,
        flashes: false,
        backgroundAnimation: true,
        haptics: true,
        timePressure: 'relaxed',
        soundVolume: 70,
        musicVolume: 30,
    },
    full: {
        motion: 'full',
        screenShake: 100,
        particles: 100,
        flashes: true,
        backgroundAnimation: true,
        haptics: true,
        timePressure: 'normal',
        soundVolume: 100,
        musicVolume: 60,
    },
};

// Everything off: the emergency switch.
const effectsOff: EffectValues = {
    motion: 'off',
    screenShake: 0,
    particles: 0,
    flashes: false,
    backgroundAnimation: false,
    haptics: false,
    timePressure: 'off',
    soundVolume: 0,
    musicVolume: 0,
};

const defaultDisplay: DisplayValues = {
    theme: 'light',
    fontScale: 100,
    lineSpacing: 'normal',
    readableFont: false,
    largeTargets: false,
    numberPad: false,
};

const effectKeys = Object.keys(effectsOff) as (keyof EffectValues)[];

// createDefaultEffects starts calm when the system asks for reduced motion.
export function createDefaultEffects(prefersReducedMotion: boolean): EffectsConfig {
    return { ...presetValues[prefersReducedMotion ? 'calm' : 'balanced'], ...defaultDisplay };
}

export function presetEffects(preset: Preset): EffectValues {
    return { ...presetValues[preset] };
}

export function allEffectsOff(): EffectValues {
    return { ...effectsOff };
}

// detectPreset names the preset the config matches, 'off' for the emergency
// state and 'custom' when the values were adjusted by hand.
export function detectPreset(config: EffectsConfig): Preset | 'off' | 'custom' {
    if (matches(config, effectsOff)) return 'off';
    for (const preset of presets) {
        if (matches(config, presetValues[preset])) return preset;
    }
    return 'custom';
}

function matches(config: EffectsConfig, values: EffectValues): boolean {
    return effectKeys.every((key) => config[key] === values[key]);
}

// normalizeEffects turns untrusted data into a valid config. Invalid or
// missing values fall back to the given config.
export function normalizeEffects(raw: unknown, fallback: EffectsConfig): EffectsConfig {
    if (typeof raw !== 'object' || raw === null) {
        return { ...fallback };
    }
    const data = raw as Record<string, unknown>;
    return {
        motion: oneOf(data.motion, motions, fallback.motion),
        screenShake: level(data.screenShake, fallback.screenShake),
        particles: level(data.particles, fallback.particles),
        flashes: flag(data.flashes, fallback.flashes),
        backgroundAnimation: flag(data.backgroundAnimation, fallback.backgroundAnimation),
        haptics: flag(data.haptics, fallback.haptics),
        timePressure: oneOf(data.timePressure, timePressures, fallback.timePressure),
        soundVolume: level(data.soundVolume, fallback.soundVolume),
        musicVolume: level(data.musicVolume, fallback.musicVolume),
        theme: oneOf(data.theme, themes, fallback.theme),
        fontScale: oneOf(data.fontScale, fontScales, fallback.fontScale),
        lineSpacing: oneOf(data.lineSpacing, lineSpacings, fallback.lineSpacing),
        readableFont: flag(data.readableFont, fallback.readableFont),
        largeTargets: flag(data.largeTargets, fallback.largeTargets),
        numberPad: flag(data.numberPad, fallback.numberPad),
    };
}

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
    return allowed.includes(value as T) ? (value as T) : fallback;
}

function level(value: unknown, fallback: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(value)));
}

function flag(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

// EffectsRoot is the part of the document element the config is written to.
export interface EffectsRoot {
    dataset: Record<string, string | undefined>;
}

const ON = 'on';
const OFF = 'off';

// applyToRoot writes the config as data attributes. The stylesheet reacts to
// them, so no style is ever written inline.
export function applyToRoot(config: EffectsConfig, root: EffectsRoot): void {
    root.dataset.motion = config.motion;
    root.dataset.theme = config.theme;
    root.dataset.fontScale = String(config.fontScale);
    root.dataset.lineSpacing = config.lineSpacing;
    root.dataset.readableFont = config.readableFont ? ON : OFF;
    root.dataset.largeTargets = config.largeTargets ? ON : OFF;
    root.dataset.backgroundAnimation = config.backgroundAnimation ? ON : OFF;
}

export interface EffectsController {
    get(): EffectsConfig;
    // update merges the changes, applies and saves the result.
    update(changes: Partial<EffectsConfig>): void;
    applyPreset(preset: Preset): void;
    turnAllOff(): void;
    // subscribe registers a listener that runs after every change.
    subscribe(listener: (config: EffectsConfig) => void): void;
}

// createEffectsController keeps the live config. Applying happens once now and
// after every change.
export function createEffectsController(
    initial: EffectsConfig,
    root: EffectsRoot,
    save: (config: EffectsConfig) => void,
): EffectsController {
    let config = { ...initial };
    const listeners: ((config: EffectsConfig) => void)[] = [];

    const commit = (next: EffectsConfig): void => {
        config = next;
        applyToRoot(config, root);
        save(config);
        listeners.forEach((listener) => listener({ ...config }));
    };

    applyToRoot(config, root);

    return {
        get: () => ({ ...config }),
        update: (changes) => commit(normalizeEffects({ ...config, ...changes }, config)),
        applyPreset: (preset) => commit({ ...config, ...presetEffects(preset) }),
        turnAllOff: () => commit({ ...config, ...allEffectsOff() }),
        subscribe: (listener) => {
            listeners.push(listener);
        },
    };
}
