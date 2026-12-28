import type { Rng } from '../../core/rng';
import type { Settings } from '../../core/settings';
import { enumerateExercises } from '../../problems/exercise';

export type GridSize = 3 | 4 | 5;

export type SheetCell = {
    answer: number;
};

export type SheetResult =
    | { ok: true; grid: SheetCell[][] }
    | { ok: false; gridSize: GridSize; found: number; needed: number };

// uniqueAnswers collects all distinct answers possible under the given settings.
// 0 is excluded as a possible answer.
function uniqueAnswers(settings: Settings): number[] {
    const answers = new Set<number>();
    for (const exercise of enumerateExercises(settings)) {
        if (exercise.answer !== 0) answers.add(exercise.answer);
    }
    return Array.from(answers);
}

// generateSheet generates a randomized bingo sheet grid using the given settings.
// It always uses unique answers (one per distinct result), regardless of the
// duplicates setting.
export function generateSheet(gridSize: GridSize, settings: Settings, rng: Rng): SheetResult {
    const cellCount = gridSize * gridSize;

    const pool = uniqueAnswers(settings);
    if (pool.length < cellCount) {
        return { ok: false, gridSize, found: pool.length, needed: cellCount };
    }

    const chosen = rng.shuffle(pool).slice(0, cellCount);

    const grid: SheetCell[][] = [];
    for (let row = 0; row < gridSize; row++) {
        const rowCells: SheetCell[] = [];
        for (let col = 0; col < gridSize; col++) {
            rowCells.push({ answer: chosen[row * gridSize + col] });
        }
        grid.push(rowCells);
    }

    return { ok: true, grid };
}
