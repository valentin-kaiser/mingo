import type { EffectsController } from '../a11y/effects';
import { BARS_PER_LOOP, CHORD_TONES, OCTAVE, STEPS_PER_BAR, tracks, type Track, type TrackName, type Wave } from './tracks';

const A4_MIDI = 69;
const A4_HZ = 440;
const SECONDS_PER_MINUTE = 60;
const STEPS_PER_BEAT = 4;
const LOOKAHEAD_S = 0.25;
const TIMER_MS = 60;
const MAX_VOLUME = 100;
const MASTER_GAIN = 0.16;
const FADE_S = 0.6;
const BASS_OCTAVES_DOWN = 2;
const BASS_GAIN = 0.8;
const NOTE_LENGTH_STEPS = 1.6;
const KICK_GAIN = 0.9;
const SNARE_GAIN = 0.35;
const HAT_GAIN = 0.12;
const KICK_HZ = 120;
const KICK_END_HZ = 40;
const KICK_S = 0.14;
const SNARE_S = 0.12;
const HAT_S = 0.04;
const NOISE_SECONDS = 1;
const SNARE_FILTER_HZ = 1200;
const HAT_FILTER_HZ = 7000;
const ENVELOPE_FLOOR = 0.0001;
const ATTACK_S = 0.01;

export interface Music {
    // setTrack names the track that fits the screen; null is silence.
    setTrack(name: TrackName | null): void;
}

export function noteFrequency(midi: number): number {
    return A4_HZ * Math.pow(2, (midi - A4_MIDI) / OCTAVE);
}

// chordTone maps an arpeggio value to a MIDI note: the first three values are
// the chord tones, the next three the same tones one octave up.
export function chordTone(track: Track, bar: number, value: number): number {
    const chord = track.chords[bar % track.chords.length];
    const octave = Math.floor(value / CHORD_TONES);
    return track.root + chord[value % CHORD_TONES] + octave * OCTAVE;
}

// createMusic plays chiptune loops that are synthesised with Web Audio, so no
// audio file is needed. It stays silent while the music volume is zero, and the
// browser only lets it start after the first click or key press.
export function createMusic(effects: EffectsController): Music {
    let context: AudioContext | null = null;
    let master: GainNode | null = null;
    let noise: AudioBuffer | null = null;
    let wanted: TrackName | null = null;
    let playing: { name: TrackName; gain: GainNode; timer: number } | null = null;

    const volume = (): number => effects.get().musicVolume / MAX_VOLUME;

    const ensureContext = (): AudioContext => {
        if (context !== null) return context;
        context = new AudioContext();
        master = context.createGain();
        master.connect(context.destination);
        noise = createNoise(context);
        return context;
    };

    const stop = (): void => {
        if (playing === null || context === null) return;
        const { gain, timer } = playing;
        window.clearInterval(timer);
        gain.gain.setTargetAtTime(0, context.currentTime, FADE_S / 3);
        window.setTimeout(() => gain.disconnect(), FADE_S * 1000 * 2);
        playing = null;
    };

    const start = (name: TrackName): void => {
        const ctx = ensureContext();
        if (master === null || noise === null) return;
        const track = tracks[name];
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(1, ctx.currentTime, FADE_S / 3);
        gain.connect(master);
        const stepSeconds = SECONDS_PER_MINUTE / track.bpm / STEPS_PER_BEAT;
        let step = 0;
        let next = ctx.currentTime + ATTACK_S;
        const schedule = (): void => {
            while (next < ctx.currentTime + LOOKAHEAD_S) {
                playStep(ctx, gain, noise as AudioBuffer, track, step, next, stepSeconds);
                step = (step + 1) % (STEPS_PER_BAR * BARS_PER_LOOP);
                next += stepSeconds;
            }
        };
        schedule();
        playing = { name, gain, timer: window.setInterval(schedule, TIMER_MS) };
    };

    const sync = (): void => {
        const audible = volume() > 0 && wanted !== null && !document.hidden;
        if (master !== null && context !== null) master.gain.setTargetAtTime(volume() * MASTER_GAIN, context.currentTime, ATTACK_S * 5);
        if (!audible || wanted === null) {
            stop();
            return;
        }
        if (context === null) return;
        void context.resume();
        if (master !== null) master.gain.value = volume() * MASTER_GAIN;
        if (playing?.name === wanted) return;
        stop();
        start(wanted);
    };

    const unlock = (): void => {
        if (volume() === 0) return;
        ensureContext();
        sync();
    };

    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', sync);
    effects.subscribe(() => {
        if (context === null && volume() > 0) return;
        sync();
    });

    return {
        setTrack(name: TrackName | null): void {
            wanted = name;
            if (context !== null) sync();
        },
    };
}

function createNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
}

function playStep(ctx: AudioContext, out: GainNode, noise: AudioBuffer, track: Track, step: number, when: number, stepSeconds: number): void {
    const inBar = step % STEPS_PER_BAR;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const arp = track.arpeggio[inBar];
    if (arp >= 0) tone(ctx, out, track.leadWave, noteFrequency(chordTone(track, bar, arp)), when, stepSeconds * NOTE_LENGTH_STEPS, track.leadGain);
    if (track.bass[inBar] === 'x') {
        const rootNote = track.root + track.chords[bar % track.chords.length][0] - OCTAVE * BASS_OCTAVES_DOWN;
        tone(ctx, out, track.bassWave, noteFrequency(rootNote), when, stepSeconds * NOTE_LENGTH_STEPS, BASS_GAIN);
    }
    if (track.kick[inBar] === 'x') kick(ctx, out, when);
    if (track.snare[inBar] === 'x') hit(ctx, out, noise, when, SNARE_S, SNARE_FILTER_HZ, SNARE_GAIN);
    if (track.hat[inBar] === 'x') hit(ctx, out, noise, when, HAT_S, HAT_FILTER_HZ, HAT_GAIN);
}

function tone(ctx: AudioContext, out: GainNode, wave: Wave, hz: number, when: number, length: number, level: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(ENVELOPE_FLOOR, when);
    gain.gain.exponentialRampToValueAtTime(level, when + ATTACK_S);
    gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, when + length);
    osc.connect(gain).connect(out);
    osc.start(when);
    osc.stop(when + length);
}

function kick(ctx: AudioContext, out: GainNode, when: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(KICK_HZ, when);
    osc.frequency.exponentialRampToValueAtTime(KICK_END_HZ, when + KICK_S);
    gain.gain.setValueAtTime(KICK_GAIN, when);
    gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, when + KICK_S);
    osc.connect(gain).connect(out);
    osc.start(when);
    osc.stop(when + KICK_S);
}

function hit(ctx: AudioContext, out: GainNode, noise: AudioBuffer, when: number, length: number, filterHz: number, level: number): void {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = noise;
    filter.type = 'highpass';
    filter.frequency.value = filterHz;
    gain.gain.setValueAtTime(level, when);
    gain.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, when + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(when);
    source.stop(when + length);
}
