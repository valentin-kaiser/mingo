import { createDefaultEffects, createEffectsController } from "./a11y/effects";
import { FlashLimiter } from "./a11y/flash-limiter";
import { createI18n, detectLocale } from "./core/i18n";
import { createStorage } from "./core/storage";
import { createResumeStore } from "./net/resume";
import { createRoomClient } from "./net/room-client";
import { Boot } from "./games/bingo/bingo";
import { createCelebration } from "./ui/celebration";
import { setupBingoGame } from "./ui/bingo-game";
import { createGameSwitch, fillGameKinds } from "./ui/game-switch";
import { setupHub } from "./ui/hub";
import { setupEscapeGame } from "./ui/escape-game";
import { setupPairsGame } from "./ui/pairs-game";
import { setupQuizGame } from "./ui/quiz-game";
import { setupRhythmGame } from "./ui/rhythm-game";
import { setupTowerGame } from "./ui/tower-game";
import { setupArcadeGame } from "./ui/arcade-shell";
import { farmDef } from "./ui/farm-game";
import { runnerDef } from "./ui/runner-game";
import { codeDef } from "./ui/code-game";
import { racerDef } from "./ui/racer-game";
import { diveDef } from "./ui/dive-game";
import { setupEffectsDialog } from "./ui/effects-dialog";
import { setupRoomDialog } from "./ui/room-dialog";
import { setupTilt } from "./ui/tilt";
import { setupWelcome } from "./ui/welcome";
import { createMusic } from "./audio/music";
import { setupMusicTracks } from "./ui/music-track";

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

    const rooms = createRoomClient({
        origin: location.origin,
        fetch: (input, init) => fetch(input, init),
        openSocket: (url) => new WebSocket(url),
        schedule: (run, delayMs) => {
            const timer = window.setTimeout(run, delayMs);
            return () => window.clearTimeout(timer);
        },
        resume: createResumeStore(sessionStorage),
    });
    setupRoomDialog(rooms, i18n);
    const gameSwitch = createGameSwitch(rooms);
    setupBingoGame({ client: rooms, i18n, storage, effects, celebration, gameSwitch });
    setupRhythmGame({ client: rooms, i18n, effects, celebration, gameSwitch });
    setupQuizGame({ client: rooms, i18n, effects, celebration, gameSwitch });
    setupTowerGame({ client: rooms, i18n, effects, celebration, gameSwitch });
    setupEscapeGame({ client: rooms, i18n, celebration, gameSwitch });
    setupPairsGame({ client: rooms, i18n, celebration, gameSwitch });
    for (const def of [farmDef, runnerDef, codeDef, racerDef, diveDef]) setupArcadeGame({ client: rooms, i18n, effects, celebration, gameSwitch }, def);
    fillGameKinds(i18n);
    setupTilt(document.body, effects);
    setupHub(rooms, gameSwitch);
    setupMusicTracks(createMusic(effects));
    // Set the room client to the window for debugging purposes
    (window as any).mingoRooms = rooms;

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
