import { pixelSvg } from './pixel-art';

export type ObjectKind = 'chest' | 'safe' | 'painting' | 'bookshelf';

export const objectKinds: readonly ObjectKind[] = ['bookshelf', 'painting', 'chest', 'safe'];

const palette = {
    K: '#000000',
    B: '#a05a2c',
    D: '#6b3a1a',
    Y: '#fcbc3c',
    S: '#7c7c7c',
    L: '#bcbcbc',
    W: '#fcfcfc',
    C: '#3cbcfc',
    G: '#38a800',
    R: '#f83800',
    N: '#0058f8',
};

const art: Record<ObjectKind, { closed: string[]; open: string[] }> = {
    chest: {
        closed: ['..KKKKKKKK..', '.KBBBBBBBBK.', 'KBBBBBBBBBBK', 'KKKKKKKKKKKK', 'KBBBBYYBBBBK', 'KBBBBYKBBBBK', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', 'KDDDDDDDDDDK', 'KKKKKKKKKKKK'],
        open: ['KKKKKKKKKKKK', 'KDDDDDDDDDDK', 'KDYYWYYYYYDK', 'KKKKKKKKKKKK', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', 'KDDDDDDDDDDK', 'KKKKKKKKKKKK'],
    },
    safe: {
        closed: ['KKKKKKKKKKKK', 'KSSSSSSSSSSK', 'KSLLLLLLLLSK', 'KSLSSSSSSLSK', 'KSLSKKKKSLSK', 'KSLSKYYKSLSK', 'KSLSKYYKSLSK', 'KSLSKKKKSLSK', 'KSLSSSSSSLSK', 'KSLLLLLLLLSK', 'KSSSSSSSSSSK', 'KKKKKKKKKKKK'],
        open: ['KKKKKKKKKKKK', 'KSSSSSSSSSSK', 'KSKKKKKKKKSK', 'KSKKKKKKKKSK', 'KSKYYYYYYKSK', 'KSKYYWYYYKSK', 'KSKKKKKKKKSK', 'KSKYYYYYYKSK', 'KSKYYYYYYKSK', 'KSKKKKKKKKSK', 'KSSSSSSSSSSK', 'KKKKKKKKKKKK'],
    },
    painting: {
        closed: ['KKKKKKKKKKKK', 'KYYYYYYYYYYK', 'KYCCCCCCCCYK', 'KYCCCCCYCCYK', 'KYCCGGGGCCYK', 'KYCGGGGGGCYK', 'KYGGGGGGGGYK', 'KYYYYYYYYYYK', 'KKKKKKKKKKKK'],
        open: ['KKKKKKKKKKKK', 'KYYYYYYYYYYK', 'KYKKKKKKKKYK', 'KYKKKKKKKKYK', 'KYKKKYYKKKYK', 'KYKKKYKYKKYK', 'KYKKKKKKKKYK', 'KYYYYYYYYYYK', 'KKKKKKKKKKKK'],
    },
    bookshelf: {
        closed: ['KKKKKKKKKKKK', 'KRNGYRNGYRNK', 'KRNGYRNGYRNK', 'KDDDDDDDDDDK', 'KNGYRNGYRNGK', 'KNGYRNGYRNGK', 'KDDDDDDDDDDK', 'KGYRNGYRNGYK', 'KGYRNGYRNGYK', 'KDDDDDDDDDDK', 'KKKKKKKKKKKK'],
        open: ['KKKKKKKKKKKK', 'KRNGYRNGYRNK', 'KRNGYRNGYRNK', 'KDDDDDDDDDDK', 'KNGYKKKKRNGK', 'KNGYKYYKRNGK', 'KDDDDDDDDDDK', 'KGYRNGYRNGYK', 'KGYRNGYRNGYK', 'KDDDDDDDDDDK', 'KKKKKKKKKKKK'],
    },
};

const door = {
    closed: ['..KKKKKKKK..', '.KDDDDDDDDK.', 'KDDDDDDDDDDK', 'KDBBDDBBDDDK', 'KDBBDDBBDDDK', 'KDDDDDDDDDDK', 'KDDDDDDDDYDK', 'KDDDDDDDDYDK', 'KDBBDDBBDDDK', 'KDBBDDBBDDDK', 'KDDDDDDDDDDK', 'KDDDDDDDDDDK'],
    open: ['..KKKKKKKK..', '.KCCCCCCCCK.', 'KCCCCCCCCCCK', 'KCCCCCCCCCCK', 'KCCCCCCGGCCK', 'KCCCCGGGGGCK', 'KCCGGGGGGGGK', 'KGGGGGGGGGGK', 'KGGGGGGGGGGK', 'KGGGGGGGGGGK', 'KGGGGGGGGGGK', 'KGGGGGGGGGGK'],
};

export function objectSprite(kind: ObjectKind, open: boolean): string {
    return pixelSvg(open ? art[kind].open : art[kind].closed, palette);
}

export function doorSprite(open: boolean): string {
    return pixelSvg(open ? door.open : door.closed, palette);
}
