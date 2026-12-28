import { describe, expect, it } from 'vitest';
import de from '../locales/de.json';
import en from '../locales/en.json';
import pageSource from '../../index.html?raw';
import { createI18n, defaultLocale, detectLocale } from './i18n';

const sources = import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true });
const placeholderPattern = /\{(\w+)\}/g;

function placeholders(text: string): string[] {
    return Array.from(text.matchAll(placeholderPattern), (match) => match[1]).sort();
}

describe('locale files', () => {
    it('contain the same keys', () => {
        expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
    });

    it('use the same placeholders in every language', () => {
        for (const key of Object.keys(de) as (keyof typeof de)[]) {
            expect(placeholders(en[key]), key).toEqual(placeholders(de[key]));
        }
    });

    it('have no empty texts', () => {
        for (const [key, text] of [...Object.entries(de), ...Object.entries(en)]) {
            expect(text.trim(), key).not.toBe('');
        }
    });

    it('contain every key the page and the game use', () => {
        const used = [
            ...pageSource.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g),
            ...Object.entries(sources)
                .filter(([path]) => !path.endsWith('.test.ts'))
                .flatMap(([, code]) => [...code.matchAll(/\bt\('([^']+)'/g)]),
        ].map((match) => match[1]);
        expect(used.length).toBeGreaterThan(0);
        for (const key of used) {
            expect(Object.keys(de), key).toContain(key);
        }
    });
});

describe('detectLocale', () => {
    it('picks the first supported language', () => {
        expect(detectLocale(['fr-FR', 'en-US', 'de'])).toBe('en');
        expect(detectLocale(['de-AT'])).toBe('de');
    });

    it('falls back to the default', () => {
        expect(detectLocale(['fr', 'es'])).toBe(defaultLocale);
        expect(detectLocale([])).toBe(defaultLocale);
    });
});

describe('t', () => {
    it('replaces placeholders', () => {
        expect(createI18n('en').t('rounds.heading', { number: 3 })).toBe('Round 3');
    });

    it('writes numbers the way the language does', () => {
        expect(createI18n('de').t('rounds.heading', { number: 1.5 })).toBe('Runde 1,5');
        expect(createI18n('en').t('rounds.heading', { number: 1.5 })).toBe('Round 1.5');
        expect(createI18n('de').t('rounds.heading', { number: 1000000 })).toBe('Runde 1000000');
    });

    it('keeps unknown placeholders and returns unknown keys', () => {
        const i18n = createI18n('de');
        expect(i18n.t('rounds.heading')).toBe('Runde {number}');
        expect(i18n.t('does.not-exist')).toBe('does.not-exist');
    });
});
