import type { Rng } from '../../core/rng';
import { type Answer, type Problem } from '../../problems/problem';
import type { SkillSelection } from '../../problems/skills';
import { createProblemSource } from '../../problems/source';

export const MAX_GENERATION_ATTEMPTS = 500;

export type TileKind = 'prompt' | 'answer';
export type SelectResult = 'ignored' | 'selected' | 'match' | 'mismatch';

export interface Tile {
    pair: number;
    kind: TileKind;
}

// createPairProblems draws problems whose prompts and answers are all different,
// so no tile can match two partners.
export function createPairProblems(selection: SkillSelection[], count: number, rng: Rng): Problem[] {
    const source = createProblemSource(selection, rng);
    const prompts = new Set<string>();
    const answers = new Set<string>();
    const problems: Problem[] = [];
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS && problems.length < count; attempt++) {
        const problem = source.next();
        const prompt = JSON.stringify(problem.prompt);
        const answer = answerKey(problem.answer);
        if (prompts.has(prompt) || answers.has(answer)) continue;
        prompts.add(prompt);
        answers.add(answer);
        problems.push(problem);
    }
    return problems;
}

function answerKey(answer: Answer): string {
    return answer.kind === 'number' ? `n${answer.value}` : `f${answer.numerator}/${answer.denominator}`;
}

// PairBoard is the number puzzle: every problem has a prompt tile and an
// answer tile, and the player connects the two.
export class PairBoard {
    readonly tiles: Tile[];
    private readonly matched = new Set<number>();
    private selected = -1;
    private moves = 0;

    constructor(
        readonly problems: Problem[],
        rng: Rng,
    ) {
        const tiles = problems.flatMap((_, pair): Tile[] => [
            { pair, kind: 'prompt' },
            { pair, kind: 'answer' },
        ]);
        for (let i = tiles.length - 1; i > 0; i--) {
            const j = Math.floor(rng.next() * (i + 1));
            [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
        }
        this.tiles = tiles;
    }

    getSelected(): number {
        return this.selected;
    }

    getMoves(): number {
        return this.moves;
    }

    getFound(): number {
        return this.matched.size;
    }

    isMatched(index: number): boolean {
        return this.matched.has(this.tiles[index]?.pair ?? -1);
    }

    isWon(): boolean {
        return this.matched.size === this.problems.length;
    }

    select(index: number): SelectResult {
        const tile = this.tiles[index];
        if (tile === undefined || this.isMatched(index) || this.isWon()) return 'ignored';
        if (this.selected === -1) {
            this.selected = index;
            return 'selected';
        }
        if (this.selected === index) {
            this.selected = -1;
            return 'ignored';
        }
        const first = this.tiles[this.selected];
        this.selected = -1;
        this.moves++;
        if (first.pair === tile.pair && first.kind !== tile.kind) {
            this.matched.add(tile.pair);
            return 'match';
        }
        return 'mismatch';
    }
}
