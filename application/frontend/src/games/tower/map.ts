export const MAP_WIDTH = 100;
export const MAP_HEIGHT = 60;

export interface Point {
    x: number;
    y: number;
}

// PATH is the road of the enemies, from the spawn to the fortress.
export const PATH: readonly Point[] = [
    { x: 0, y: 12 },
    { x: 70, y: 12 },
    { x: 70, y: 30 },
    { x: 20, y: 30 },
    { x: 20, y: 48 },
    { x: 88, y: 48 },
];

// PADS are the places where a tower can stand, next to the road.
export const PADS: readonly Point[] = [
    { x: 30, y: 4 },
    { x: 35, y: 21 },
    { x: 58, y: 21 },
    { x: 84, y: 21 },
    { x: 45, y: 39 },
    { x: 66, y: 39 },
    { x: 8, y: 39 },
    { x: 40, y: 57 },
    { x: 72, y: 57 },
];

export function distance(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function segmentLengths(): number[] {
    return PATH.slice(1).map((point, i) => distance(PATH[i], point));
}

export const PATH_LENGTH = segmentLengths().reduce((sum, length) => sum + length, 0);

// pointAt returns the position on the road for a progress from 0 to 1.
export function pointAt(progress: number): Point {
    let left = Math.min(Math.max(progress, 0), 1) * PATH_LENGTH;
    const lengths = segmentLengths();
    for (let i = 0; i < lengths.length; i++) {
        if (left <= lengths[i] || i === lengths.length - 1) {
            const share = lengths[i] === 0 ? 0 : Math.min(left / lengths[i], 1);
            return { x: PATH[i].x + (PATH[i + 1].x - PATH[i].x) * share, y: PATH[i].y + (PATH[i + 1].y - PATH[i].y) * share };
        }
        left -= lengths[i];
    }
    return PATH[PATH.length - 1];
}
