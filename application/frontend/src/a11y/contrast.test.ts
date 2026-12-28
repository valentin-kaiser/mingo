import { describe, expect, it } from 'vitest';
import stylesheet from '../../assets/css/styles.css?raw';
import { themes, type Theme } from './effects';

// WCAG 2.x contrast ratios: 4.5 for normal text, 3 for large text and for
// the parts of controls.
const TEXT_RATIO = 4.5;
const LARGE_RATIO = 3;

const HEX_COLOR = /^#([0-9a-f]{6})$/i;
const CHANNEL_MAX = 255;
const LINEAR_THRESHOLD = 0.03928;
const LINEAR_DIVISOR = 12.92;
const LINEAR_OFFSET = 0.055;
const LINEAR_SCALE = 1.055;
const LINEAR_EXPONENT = 2.4;
const RED_WEIGHT = 0.2126;
const GREEN_WEIGHT = 0.7152;
const BLUE_WEIGHT = 0.0722;
const LUMINANCE_OFFSET = 0.05;
const HEX_RADIX = 16;
const RED_START = 0;
const GREEN_START = 2;
const BLUE_START = 4;
const CHANNEL_LENGTH = 2;

type Tokens = Record<string, string>;

function readBlock(selector: string): Tokens {
    const start = stylesheet.indexOf(selector + ' {');
    if (start < 0) throw new Error(`block ${selector} not found`);
    const body = stylesheet.slice(stylesheet.indexOf('{', start) + 1, stylesheet.indexOf('}', start));
    const tokens: Tokens = {};
    for (const match of body.matchAll(/(--app-color-[\w-]+):\s*([^;]+);/g)) {
        tokens[match[1]] = match[2].trim();
    }
    return tokens;
}

// themeTokens merges a theme over the default dark tokens, like the browser does.
function themeTokens(theme: Theme): Tokens {
    const base = readBlock(':root');
    return theme === 'dark' ? base : { ...base, ...readBlock(`:root[data-theme="${theme}"]`) };
}

function channel(hex: string, start: number): number {
    const value = parseInt(hex.slice(start, start + CHANNEL_LENGTH), HEX_RADIX) / CHANNEL_MAX;
    return value <= LINEAR_THRESHOLD ? value / LINEAR_DIVISOR : Math.pow((value + LINEAR_OFFSET) / LINEAR_SCALE, LINEAR_EXPONENT);
}

function luminance(color: string): number {
    const match = HEX_COLOR.exec(color);
    if (!match) throw new Error(`not a hex color: ${color}`);
    const hex = match[1];
    return RED_WEIGHT * channel(hex, RED_START) + GREEN_WEIGHT * channel(hex, GREEN_START) + BLUE_WEIGHT * channel(hex, BLUE_START);
}

function ratio(a: string, b: string): number {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + LUMINANCE_OFFSET) / (dark + LUMINANCE_OFFSET);
}

const pairs: { name: string; foreground: string; background: string; minimum: number }[] = [
    { name: 'text on page', foreground: 'text', background: 'bg', minimum: TEXT_RATIO },
    { name: 'text on card', foreground: 'text', background: 'surface', minimum: TEXT_RATIO },
    { name: 'muted text on page', foreground: 'muted', background: 'bg', minimum: TEXT_RATIO },
    { name: 'muted text on card', foreground: 'muted', background: 'surface', minimum: TEXT_RATIO },
    { name: 'text on primary button', foreground: 'on-accent', background: 'accent', minimum: TEXT_RATIO },
    { name: 'text on danger button', foreground: 'on-danger', background: 'danger', minimum: TEXT_RATIO },
    { name: 'text on the buzzer', foreground: 'on-buzzer', background: 'danger', minimum: LARGE_RATIO },
    { name: 'accent on page', foreground: 'accent', background: 'bg', minimum: LARGE_RATIO },
    { name: 'second accent on page', foreground: 'accent-2', background: 'bg', minimum: LARGE_RATIO },
    { name: 'danger on page', foreground: 'danger', background: 'bg', minimum: LARGE_RATIO },
    { name: 'control outline on page', foreground: 'outline', background: 'bg', minimum: LARGE_RATIO },
];

describe.each(themes)('theme %s', (theme) => {
    const tokens = themeTokens(theme);
    it.each(pairs)('has enough contrast for $name', ({ foreground, background, minimum }) => {
        const value = ratio(tokens[`--app-color-${foreground}`], tokens[`--app-color-${background}`]);
        expect(value).toBeGreaterThanOrEqual(minimum);
    });
});
