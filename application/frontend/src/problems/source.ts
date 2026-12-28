import type { Rng } from '../core/rng';
import type { Problem } from './problem';
import { getSkill, type SkillSelection } from './skills';

const RECENT_COUNT = 8;
const REPEAT_ATTEMPTS = 20;

export interface ProblemSource {
    next(): Problem;
}

// createProblemSource draws problems from the selected skills. It avoids
// showing the same task again within the last few tasks.
export function createProblemSource(selection: SkillSelection[], rng: Rng): ProblemSource {
    if (selection.length === 0) {
        throw new Error('creating a problem source failed: no skill selected');
    }
    const recent: string[] = [];

    return {
        next(): Problem {
            let problem = draw();
            for (let attempt = 0; attempt < REPEAT_ATTEMPTS && recent.includes(key(problem)); attempt++) {
                problem = draw();
            }
            recent.push(key(problem));
            if (recent.length > RECENT_COUNT) recent.shift();
            return problem;
        },
    };

    function draw(): Problem {
        const choice = rng.pick(selection);
        return getSkill(choice.skill).generate(rng, choice.level);
    }
}

function key(problem: Problem): string {
    return JSON.stringify(problem.prompt);
}
