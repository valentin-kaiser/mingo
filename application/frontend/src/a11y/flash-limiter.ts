// WCAG 2.3.1 allows no more than three flashes in any one second. The limiter
// stays below that: it allows at most two.
export const MAX_FLASHES_PER_WINDOW = 2;
export const FLASH_WINDOW_MS = 1000;

// FlashLimiter decides whether another flash may be shown. Every effect that
// flashes or blinks has to ask it first. The time is passed in so tests do not
// depend on the real clock.
export class FlashLimiter {
    private accepted: number[] = [];

    // allow records and returns true when a flash at the given time is allowed.
    allow(nowMs: number): boolean {
        this.accepted = this.accepted.filter((time) => nowMs - time < FLASH_WINDOW_MS);
        if (this.accepted.length >= MAX_FLASHES_PER_WINDOW) {
            return false;
        }
        this.accepted.push(nowMs);
        return true;
    }
}
