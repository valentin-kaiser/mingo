import type { EffectsController } from '../a11y/effects';
import type { FlashLimiter } from '../a11y/flash-limiter';
import { MAX_LEVEL } from '../a11y/effects';

const MAX_BALLOONS = 32;
const VIBRATION_PATTERN = [30, 40, 30];
const MIN_DURATION_S = 1;
const DURATION_RANGE_S = 3;
const MAX_DELAY_S = 0.8;
const DRIFT_SHARE = 0.35;
const CLEAR_AFTER_MS = 9000;
const GLOW_MS = 1300;
const MIN_SHAKE_PX = 2;
const SHAKE_RANGE_PX = 10;

// WinKind picks the animation, so every game celebrates in its own way.
export type WinKind = 'confetti' | 'fireworks' | 'coins' | 'equalizer' | 'sparkles' | 'cards';

const BURST_BITS = 14;
const BURSTS = 3;
const BURST_RADIUS_PX = 160;
const BURST_GAP_S = 0.45;
const BIT_COLORS = 4;
const BARS = 16;
const MAX_BARS_HEIGHT_SHARE = 70;
const PERCENT = 100;

export interface CelebrationDeps {
    container: HTMLElement;
    board: HTMLElement;
    effects: EffectsController;
    limiter: FlashLimiter;
    now: () => number;
    vibrate: (pattern: number[]) => void;
}

// createCelebration returns the win effect. Every part asks the effects
// configuration, so people can switch each part off on their own.
export function createCelebration(deps: CelebrationDeps): { play(kind?: WinKind): void } {
    // Balloons that are already flying disappear as soon as motion is reduced.
    deps.effects.subscribe((config) => {
        if (config.motion !== 'full') deps.container.innerHTML = '';
    });

    return {
        play(kind: WinKind = 'confetti'): void {
            const config = deps.effects.get();
            if (config.haptics) deps.vibrate(VIBRATION_PATTERN);
            if (config.motion !== 'full') return;

            const share = config.particles / MAX_LEVEL;
            if (kind === 'confetti') launchBalloons(deps.container, Math.round(MAX_BALLOONS * share));
            else launchBurst(deps.container, kind, share);
            if (config.flashes && deps.limiter.allow(deps.now())) {
                glow(deps.board);
            }
            if (config.screenShake > 0) {
                shake(deps.board, config.screenShake);
            }
        },
    };
}

function launchBalloons(container: HTMLElement, count: number): void {
    container.innerHTML = '';
    if (count === 0) return;
    const width = window.innerWidth;
    for (let i = 0; i < count; i++) {
        const balloon = document.createElement('span');
        balloon.className = 'balloon';
        balloon.append(createStar());
        // The position and speed differ per balloon, so they are set at runtime.
        balloon.style.left = Math.random() * width + 'px';
        balloon.style.animationDelay = (Math.random() * MAX_DELAY_S).toFixed(2) + 's';
        balloon.style.setProperty('--rise-duration', (MIN_DURATION_S + Math.random() * DURATION_RANGE_S).toFixed(2) + 's');
        balloon.style.setProperty('--rise-x', (Math.random() * 2 - 1) * (width * DRIFT_SHARE) + 'px');
        container.appendChild(balloon);
    }
    setTimeout(() => (container.innerHTML = ''), CLEAR_AFTER_MS);
}

function addBit(container: HTMLElement, kind: WinKind, vars: Record<string, string>): void {
    const bit = document.createElement('span');
    bit.className = `win-bit win-${kind} win-color-${Math.floor(Math.random() * BIT_COLORS)}`;
    for (const [name, value] of Object.entries(vars)) bit.style.setProperty(name, value);
    container.appendChild(bit);
}

function randomPercent(): string {
    return (Math.random() * PERCENT).toFixed(1) + '%';
}

// launchBurst fills the container with the pieces of one animation. The
// position and timing differ per piece, so they are set as custom properties.
function launchBurst(container: HTMLElement, kind: WinKind, share: number): void {
    container.innerHTML = '';
    if (share === 0) return;
    const bits = Math.max(Math.round(BURST_BITS * share), 1);
    if (kind === 'fireworks') {
        for (let burst = 0; burst < BURSTS; burst++) {
            const x = 20 + Math.random() * 60 + '%';
            const y = 15 + Math.random() * 35 + '%';
            for (let i = 0; i < bits; i++) {
                const angle = (i / bits) * Math.PI * 2;
                addBit(container, kind, {
                    '--x': x,
                    '--y': y,
                    '--dx': Math.round(Math.cos(angle) * BURST_RADIUS_PX) + 'px',
                    '--dy': Math.round(Math.sin(angle) * BURST_RADIUS_PX) + 'px',
                    '--delay': (burst * BURST_GAP_S).toFixed(2) + 's',
                });
            }
        }
    } else if (kind === 'equalizer') {
        for (let i = 0; i < BARS; i++) {
            addBit(container, kind, {
                '--x': ((i + 0.5) / BARS) * PERCENT + '%',
                '--height': 20 + Math.random() * MAX_BARS_HEIGHT_SHARE + 'vh',
                '--delay': (Math.random() * MAX_DELAY_S).toFixed(2) + 's',
            });
        }
    } else {
        for (let i = 0; i < bits * 2; i++) {
            addBit(container, kind, {
                '--x': randomPercent(),
                '--y': randomPercent(),
                '--delay': (Math.random() * MAX_DELAY_S * 2).toFixed(2) + 's',
                '--dur': (1 + Math.random() * 1.5).toFixed(2) + 's',
            });
        }
    }
    setTimeout(() => (container.innerHTML = ''), CLEAR_AFTER_MS);
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const STAR_COLORS = 4;

// createStar draws one confetti star from the icon sprite.
function createStar(): SVGSVGElement {
    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    svg.setAttribute('class', `icon star-${Math.floor(Math.random() * STAR_COLORS)}`);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG_NAMESPACE, 'use');
    use.setAttribute('href', '#i-star');
    svg.append(use);
    return svg;
}

function glow(board: HTMLElement): void {
    board.classList.add('winner-glow');
    setTimeout(() => board.classList.remove('winner-glow'), GLOW_MS);
}

function shake(board: HTMLElement, level: number): void {
    board.style.setProperty('--shake-distance', MIN_SHAKE_PX + (SHAKE_RANGE_PX * level) / MAX_LEVEL + 'px');
    board.classList.add('shake');
    board.addEventListener('animationend', () => board.classList.remove('shake'), { once: true });
}
