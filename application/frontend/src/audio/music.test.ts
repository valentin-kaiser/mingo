import { describe, expect, it } from 'vitest';
import { chordTone, noteFrequency } from './music';
import { BARS_PER_LOOP, CHORD_TONES, OCTAVE, STEPS_PER_BAR, tracks, type TrackName } from './tracks';

const A4_MIDI = 69;
const A4_HZ = 440;
const CONCERT_PITCH_TOLERANCE = 0.001;
const trackNames = Object.keys(tracks) as TrackName[];

describe('noteFrequency', () => {
    it('tunes A4 to 440 Hz and doubles per octave', () => {
        expect(noteFrequency(A4_MIDI)).toBeCloseTo(A4_HZ, 3);
        expect(noteFrequency(A4_MIDI + OCTAVE) / noteFrequency(A4_MIDI)).toBeCloseTo(2, 3);
        expect(Math.abs(noteFrequency(60) - 261.626)).toBeLessThan(CONCERT_PITCH_TOLERANCE * 261.626);
    });
});

describe('chordTone', () => {
    const track = tracks.menu;

    it('picks chord tones and the octave above them', () => {
        expect(chordTone(track, 0, 0)).toBe(track.root);
        expect(chordTone(track, 0, 1)).toBe(track.root + track.chords[0][1]);
        expect(chordTone(track, 0, CHORD_TONES)).toBe(track.root + OCTAVE);
    });

    it('follows the chord of the bar and wraps around the loop', () => {
        expect(chordTone(track, 1, 0)).toBe(track.root + track.chords[1][0]);
        expect(chordTone(track, BARS_PER_LOOP, 0)).toBe(chordTone(track, 0, 0));
    });
});

describe.each(trackNames)('track %s', (name) => {
    const track = tracks[name];

    it('has patterns of one bar and one chord per bar', () => {
        expect(track.arpeggio).toHaveLength(STEPS_PER_BAR);
        for (const pattern of [track.bass, track.kick, track.snare, track.hat]) expect(pattern).toHaveLength(STEPS_PER_BAR);
        expect(track.chords).toHaveLength(BARS_PER_LOOP);
        track.chords.forEach((chord) => expect(chord).toHaveLength(CHORD_TONES));
    });

    it('only uses melody values it can play', () => {
        const highest = CHORD_TONES * 2 - 1;
        track.arpeggio.forEach((value) => {
            expect(value).toBeGreaterThanOrEqual(-1);
            expect(value).toBeLessThanOrEqual(highest);
        });
    });
});
