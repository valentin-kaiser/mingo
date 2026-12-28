import { createDefaultEffects, createEffectsController } from "./a11y/effects";
import { FlashLimiter } from "./a11y/flash-limiter";
import { createI18n, detectLocale } from "./core/i18n";
import { createStorage } from "./core/storage";
import { Boot } from "./games/bingo/bingo";
import { createCelebration } from "./ui/celebration";
import { setupEffectsDialog } from "./ui/effects-dialog";
import { setupWelcome } from "./ui/welcome";

const storage = createStorage(localStorage);

const preference = storage.loadLocalePreference();
const i18n = createI18n(preference === 'auto' ? detectLocale(navigator.languages) : preference);
i18n.apply(document);

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const effects = createEffectsController(
    storage.loadEffects(createDefaultEffects(prefersReducedMotion)),
    document.documentElement,
    (config) => storage.saveEffects(config),
);

try {
    const celebration = createCelebration({
        container: document.querySelector<HTMLElement>('#celebration')!,
        board: document.querySelector<HTMLElement>('#board')!,
        effects,
        limiter: new FlashLimiter(),
        now: () => performance.now(),
        vibrate: (pattern) => navigator.vibrate?.(pattern),
    });
    setupEffectsDialog(effects, storage, () => celebration.play());
    setupWelcome(effects, storage, () => celebration.play());

    let m = Boot({ i18n, storage, celebration });
    // Set the mingo instance to the window for debugging purposes
    (window as any).mingo = m;
} catch (e) {
    // Stored data is never deleted on an error: the reset button is the only
    // way to remove it.
    console.error(e);
    const note = document.querySelector('#note');
    if (note) note.textContent = i18n.t('app.error-boot');
}
