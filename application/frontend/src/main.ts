import { createI18n, detectLocale } from "./core/i18n";
import { Boot } from "./games/bingo/bingo";

const i18n = createI18n(detectLocale(navigator.languages));
i18n.apply(document);

try {
    let m = Boot(i18n);
    // Set the mingo instance to the window for debugging purposes
    (window as any).mingo = m;
} catch (e) {
    // Stored data is never deleted on an error: the reset button is the only
    // way to remove it.
    console.error(e);
    const note = document.querySelector('#note');
    if (note) note.textContent = i18n.t('app.error-boot');
}
