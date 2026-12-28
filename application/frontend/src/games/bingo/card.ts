import type { GridSize } from './sheet';

// lines returns every row, column and both diagonals of a card as lists of
// cell indexes. A card is a flat list, row by row.
export function lines(size: GridSize): number[][] {
    const all: number[][] = [];
    const range = Array.from({ length: size }, (_, i) => i);
    for (const row of range) all.push(range.map((col) => row * size + col));
    for (const col of range) all.push(range.map((row) => row * size + col));
    all.push(range.map((i) => i * size + i));
    all.push(range.map((i) => i * size + (size - 1 - i)));
    return all;
}

// completeLines returns the lines whose cells are all marked.
export function completeLines(size: GridSize, marked: ReadonlySet<number>): number[][] {
    return lines(size).filter((line) => line.every((cell) => marked.has(cell)));
}
