import de from '../locales/de.json';
import en from '../locales/en.json';

export type Locale = 'de' | 'en';
export type Params = Record<string, string | number>;

export const defaultLocale: Locale = 'de';

const catalogs: Record<Locale, Record<string, string>> = { de, en };
const dateLocales: Record<Locale, string> = { de: 'de-DE', en: 'en-GB' };
const MAX_FRACTION_DIGITS = 6;
const TEXT_ATTRIBUTE = 'data-i18n';
const ARIA_LABEL_ATTRIBUTE = 'data-i18n-aria-label';
const TITLE_ATTRIBUTE = 'data-i18n-title';

// detectLocale picks the first supported language from the browser's list.
export function detectLocale(languages: readonly string[]): Locale {
    for (const language of languages) {
        const base = language.toLowerCase().split('-')[0];
        if (base === 'de' || base === 'en') return base;
    }
    return defaultLocale;
}

export interface I18n {
    readonly locale: Locale;
    // dateLocale is the locale tag for date and number formatting.
    readonly dateLocale: string;
    // t returns the text of a key with {name} placeholders replaced. Numbers
    // are written the way the language does (decimal comma in German) and
    // without thousands separators. An unknown key returns the key itself so a
    // gap is visible.
    t(key: string, params?: Params): string;
    // apply translates every element marked with data-i18n, data-i18n-aria-label
    // or data-i18n-title below the root, the document title and the language.
    apply(root: Document): void;
}

export function createI18n(locale: Locale): I18n {
    const catalog = catalogs[locale];
    const numbers = new Intl.NumberFormat(dateLocales[locale], { useGrouping: false, maximumFractionDigits: MAX_FRACTION_DIGITS });
    const format = (value: string | number): string => (typeof value === 'number' ? numbers.format(value) : value);

    const t = (key: string, params: Params = {}): string => {
        const text = catalog[key];
        if (text === undefined) return key;
        return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? format(params[name]) : match));
    };

    return {
        locale,
        dateLocale: dateLocales[locale],
        t,
        apply(root: Document): void {
            root.documentElement.lang = locale;
            root.title = t('app.title');
            root.querySelectorAll<HTMLElement>(`[${TEXT_ATTRIBUTE}]`).forEach((el) => {
                el.textContent = t(el.getAttribute(TEXT_ATTRIBUTE)!);
            });
            root.querySelectorAll<HTMLElement>(`[${ARIA_LABEL_ATTRIBUTE}]`).forEach((el) => {
                el.setAttribute('aria-label', t(el.getAttribute(ARIA_LABEL_ATTRIBUTE)!));
            });
            root.querySelectorAll<HTMLElement>(`[${TITLE_ATTRIBUTE}]`).forEach((el) => {
                el.title = t(el.getAttribute(TITLE_ATTRIBUTE)!);
            });
        },
    };
}
