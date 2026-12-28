import { Boot } from "./games/bingo/bingo";

try {
    let m = Boot();
    // Set the mingo instance to the window for debugging purposes
    (window as any).mingo = m;
} catch (e) {
    // Stored data is never deleted on an error: the reset button is the only
    // way to remove it.
    console.error(e);
}
