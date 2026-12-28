export type TrackName = 'menu' | 'bingo' | 'rhythm' | 'quiz' | 'tower' | 'escape' | 'pairs' | 'farm' | 'runner' | 'code' | 'racer' | 'dive';

export type Wave = 'square' | 'triangle' | 'sawtooth' | 'sine';

export const STEPS_PER_BAR = 16;
export const BARS_PER_LOOP = 4;
export const CHORD_TONES = 3;
export const OCTAVE = 12;

// Track describes one loop. The melody is an arpeggio over the chord of the
// bar: a value picks a chord tone, three more values reach into the next octave.
export interface Track {
    bpm: number;
    // MIDI note of the root of the key.
    root: number;
    // One chord per bar, as semitones above the root.
    chords: number[][];
    // One value per sixteenth: a chord tone index, or -1 for a rest.
    arpeggio: number[];
    // One character per sixteenth: x plays the bass, anything else rests.
    bass: string;
    kick: string;
    snare: string;
    hat: string;
    leadWave: Wave;
    bassWave: Wave;
    leadGain: number;
}

const MINOR = [
    [0, 3, 7],
    [8, 12, 15],
    [5, 8, 12],
    [7, 10, 14],
];
const MAJOR = [
    [0, 4, 7],
    [5, 9, 12],
    [7, 11, 14],
    [0, 4, 7],
];
const NONE = '................';

export const tracks: Record<TrackName, Track> = {
    menu: {
        bpm: 92,
        root: 60,
        chords: MAJOR,
        arpeggio: [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 1, -1, 3, -1, 2, -1],
        bass: 'x.......x.......',
        kick: NONE,
        snare: NONE,
        hat: NONE,
        leadWave: 'triangle',
        bassWave: 'sine',
        leadGain: 0.9,
    },
    bingo: {
        bpm: 112,
        root: 67,
        chords: MAJOR,
        arpeggio: [0, 2, 1, 2, 0, 2, 1, 4, 3, 2, 1, 2, 0, 1, 2, -1],
        bass: 'x..x..x.x..x..x.',
        kick: 'x...x...x...x...',
        snare: NONE,
        hat: '..x...x...x...x.',
        leadWave: 'square',
        bassWave: 'triangle',
        leadGain: 0.6,
    },
    rhythm: {
        bpm: 128,
        root: 57,
        chords: MINOR,
        arpeggio: [0, 1, 2, 1, 0, 1, 2, 4, 0, 1, 2, 1, 3, 4, 5, 4],
        bass: 'x.xxx.xxx.xxx.xx',
        kick: 'x...x...x...x...',
        snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.',
        leadWave: 'square',
        bassWave: 'sawtooth',
        leadGain: 0.55,
    },
    quiz: {
        bpm: 120,
        root: 62,
        chords: MINOR,
        arpeggio: [0, -1, 2, -1, 1, -1, 2, -1, 0, -1, 2, 3, 2, -1, 1, -1],
        bass: 'x..x.x..x..x.x..',
        kick: 'x.....x.x.....x.',
        snare: '....x.......x...',
        hat: '................',
        leadWave: 'square',
        bassWave: 'sawtooth',
        leadGain: 0.5,
    },
    tower: {
        bpm: 104,
        root: 52,
        chords: MINOR,
        arpeggio: [0, -1, 0, 1, 2, -1, 2, 1, 0, -1, 0, 1, 3, -1, 2, -1],
        bass: 'x.x.x.x.x.x.x.x.',
        kick: 'x.......x.......',
        snare: '..x...x...x.x.x.',
        hat: NONE,
        leadWave: 'sawtooth',
        bassWave: 'square',
        leadGain: 0.4,
    },
    escape: {
        bpm: 78,
        root: 49,
        chords: [
            [0, 3, 7],
            [1, 5, 8],
            [0, 3, 7],
            [-2, 1, 5],
        ],
        arpeggio: [0, -1, -1, -1, 2, -1, -1, 1, -1, -1, -1, -1, 3, -1, -1, -1],
        bass: 'x...............',
        kick: NONE,
        snare: NONE,
        hat: '..............x.',
        leadWave: 'sine',
        bassWave: 'triangle',
        leadGain: 1,
    },
    pairs: {
        bpm: 108,
        root: 65,
        chords: MAJOR,
        arpeggio: [0, 3, 1, 4, 2, 5, 1, 4, 0, 3, 2, 5, 1, 4, 2, 3],
        bass: 'x...x...x...x...',
        kick: NONE,
        snare: NONE,
        hat: 'x.x.x.x.x.x.x.x.',
        leadWave: 'triangle',
        bassWave: 'square',
        leadGain: 0.8,
    },
    farm: {
        bpm: 118,
        root: 57,
        chords: MINOR,
        arpeggio: [0, 2, 1, 3, 0, 2, 1, 4, 0, 2, 1, 3, 2, 4, 1, 5],
        bass: 'x..x..x.x..x..x.',
        kick: 'x...x...x...x...',
        snare: NONE,
        hat: '..x...x...x...x.',
        leadWave: 'square',
        bassWave: 'triangle',
        leadGain: 0.7,
    },
    runner: {
        bpm: 132,
        root: 60,
        chords: MAJOR,
        arpeggio: [0, 1, 2, 1, 3, 2, 1, 2, 0, 1, 2, 3, 4, 3, 2, 1],
        bass: 'x.x.x.x.x.x.x.x.',
        kick: 'x...x...x...x...',
        snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.',
        leadWave: 'square',
        bassWave: 'sawtooth',
        leadGain: 0.8,
    },
    code: {
        bpm: 96,
        root: 59,
        chords: MINOR,
        arpeggio: [0, -1, 2, -1, 1, -1, 3, -1, 0, -1, 2, -1, 4, -1, 1, -1],
        bass: 'x.......x.......',
        kick: NONE,
        snare: NONE,
        hat: '....x.......x...',
        leadWave: 'sine',
        bassWave: 'triangle',
        leadGain: 0.9,
    },
    racer: {
        bpm: 150,
        root: 62,
        chords: MINOR,
        arpeggio: [0, 2, 3, 2, 0, 2, 4, 2, 0, 2, 3, 2, 1, 3, 5, 3],
        bass: 'xx.xx.xxxx.xx.xx',
        kick: 'x..x..x.x..x..x.',
        snare: '....x.......x...',
        hat: 'xxxxxxxxxxxxxxxx',
        leadWave: 'sawtooth',
        bassWave: 'square',
        leadGain: 0.6,
    },
    dive: {
        bpm: 84,
        root: 55,
        chords: MINOR,
        arpeggio: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 2, 1, 3, 2, 0],
        bass: 'x.......x...x...',
        kick: 'x.......x.......',
        snare: NONE,
        hat: '..x...x...x...x.',
        leadWave: 'sine',
        bassWave: 'triangle',
        leadGain: 0.8,
    },
};
