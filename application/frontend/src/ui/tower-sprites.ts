import type { EnemyKind, TowerKind } from '../games/tower/specs';
import { pixelSvg } from './pixel-art';

const INK = '#1d2433';
const WHITE = '#fffdf5';

const enemyArt: Record<EnemyKind, { rows: string[]; palette: Record<string, string> }> = {
    grunt: {
        rows: ['............', '....KKKK....', '..KKGGGGKK..', '.KGGGGGGGGK.', '.KGWWGGWWGK.', '.KGWKGGWKGK.', '.KGGGGGGGGK.', '.KGGKKKKGGK.', '.KGGGGGGGGK.', '..KKGGGGKK..', '...KK..KK...', '............'],
        palette: { K: INK, G: '#51cf66', W: WHITE },
    },
    runner: {
        rows: ['............', '..K......K..', '..KK....KK..', '...KRRRRK...', '..KRRRRRRK..', '..KRWKRWKK..', '..KRRRRRRK..', '...KRRRRK...', '..KRRKKRRK..', '.KRK....KRK.', '.KK......KK.', '............'],
        palette: { K: INK, R: '#ff6b6b', W: WHITE },
    },
    brute: {
        rows: ['K..........K', 'KK........KK', '.KKKKKKKKKK.', 'KBBBBBBBBBBK', 'KBWWBBBBWWBK', 'KBWKBBBBWKBK', 'KBBBBBBBBBBK', 'KBBKWKWKWKBK', 'KBBBBBBBBBBK', '.KBBBBBBBBK.', '..KK....KK..', '............'],
        palette: { K: INK, B: '#9775fa', W: WHITE },
    },
    boss: {
        rows: ['.Y..Y..Y..Y.', '.YYYYYYYYYY.', 'KKKKKKKKKKKK', 'KOOOOOOOOOOK', 'KOWWOOOOWWOK', 'KOWKOOOOWKOK', 'KOOOOOOOOOOK', 'KOOKWKWKWKOK', 'KOOOOOOOOOOK', '.KOOOOOOOOK.', '..KK....KK..', '............'],
        palette: { K: INK, O: '#ff922b', Y: '#ffd43b', W: WHITE },
    },
};

const towerBody = ['..KSSSSSSK..', '..KSDSSDSK..', '..KSSSSSSK..', '..KSSKKSSK..', '..KSSKKSSK..', '..KSSSSSSK..', '.KKKKKKKKKK.', '............'];
const towerTop: Record<TowerKind, string[]> = {
    arrow: ['....KAAK....', '...KAAAAK...', '..KAAAAAAK..', '..KKKKKKKK..'],
    frost: ['.....WW.....', '....WCCW....', '...WCCCCW...', '..KCCCCCCK..'],
    cannon: ['..KKKKKKKK..', '..KDDDDDDK..', '..KDAAAADK..', '..KKKKKKKK..'],
};
const towerAccent: Record<TowerKind, string> = { arrow: '#2b8a3e', frost: '#4dabf7', cannon: '#ff922b' };

const fortressRows = ['KSK.KSK..KSK.KSK', 'KSKKKSKKKKSKKKSK', 'KSSSSSSSSSSSSSSK', 'KSDSSSSSSSSSSDSK', 'KSSSSSKKKKSSSSSK', 'KSSSSKKKKKKSSSSK', 'KSSSSKKDDKKSSSSK', 'KSSSSKKDDKKSSSSK', 'KSSSSKKDDKKSSSSK', 'KKKKKKKKKKKKKKKK'];
const treeRows = ['..GG..', '.GGGG.', 'GGGGGG', '.GGGG.', '..TT..', '..TT..'];

export function enemySprite(kind: EnemyKind): string {
    return pixelSvg(enemyArt[kind].rows, enemyArt[kind].palette);
}

export function towerSprite(kind: TowerKind): string {
    return pixelSvg([...towerTop[kind], ...towerBody], {
        K: INK,
        S: '#c9c3ad',
        D: '#8a8470',
        A: towerAccent[kind],
        C: '#a5d8ff',
        W: WHITE,
    });
}

export function fortressSprite(): string {
    return pixelSvg(fortressRows, { K: INK, S: '#c9c3ad', D: '#6b5a3a' });
}

export function treeSprite(): string {
    return pixelSvg(treeRows, { G: '#2f9e44', T: '#8a5a2b' });
}
