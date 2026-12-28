import { describe, expect, it } from 'vitest';
import { completeLines, lines } from './card';

describe('lines', () => {
    it('lists rows, columns and both diagonals', () => {
        expect(lines(3)).toEqual([
            [0, 1, 2], [3, 4, 5], [6, 7, 8],
            [0, 3, 6], [1, 4, 7], [2, 5, 8],
            [0, 4, 8],
            [2, 4, 6],
        ]);
    });

    it('has 2n+2 lines of n cells for every size', () => {
        for (const size of [3, 4, 5] as const) {
            expect(lines(size)).toHaveLength(2 * size + 2);
            expect(lines(size).every((line) => line.length === size)).toBe(true);
        }
    });
});

describe('completeLines', () => {
    const cases: { name: string; marked: number[]; want: number[][] }[] = [
        { name: 'nothing marked', marked: [], want: [] },
        { name: 'one cell short of a row', marked: [0, 1], want: [] },
        { name: 'a row', marked: [3, 4, 5], want: [[3, 4, 5]] },
        { name: 'a column', marked: [1, 4, 7], want: [[1, 4, 7]] },
        { name: 'a diagonal', marked: [2, 4, 6], want: [[2, 4, 6]] },
        { name: 'two lines through the middle', marked: [0, 4, 8, 1, 7], want: [[1, 4, 7], [0, 4, 8]] },
    ];
    for (const tt of cases) {
        it(tt.name, () => {
            expect(completeLines(3, new Set(tt.marked))).toEqual(tt.want);
        });
    }
});
