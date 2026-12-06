// The band (SPEC 18.5): four players, the open air they play in, and whoever decides when they pick up their
// instruments. The tunes are data (content/music.ts); the notation, the bus, and the bar clock are the sound
// package's (`@html-games/sound/music`). Everything is built into a BaseAudioContext, so a tune plays live and
// renders offline alike, and every roll comes from the `random` handed in (the page's one `dice()`), so a
// seeded render repeats.
//
// A note's nodes are all scheduled when it is made, and each stops itself. Nothing here uses a timer: when a
// tune starts, fades, and is put down is all read off the audio clock in `update`.

import { bandedTail, noiseBuffer, type Random } from '@html-games/sound';
import { barSeconds, echo, eq, filter, hit, MusicPlayer, osc, parse, timeline, transpose, tune, vibrato, wave, writeMidi } from '@html-games/sound/music';
import type { Band, GmVoice, Instrument, Layer, Piece } from '@html-games/sound/music';
import { MUSIC, TUNES, type Mood, type MusicVoice, type Tune } from '../content/music.ts';

/** The whole band's level under the ship's own sound: a tune is company, never in the way. */
export const MUSIC_LEVEL = 0.075;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A tune as the sound package plays it: every part laid out bar by bar through the whole form, and how many bars that is. */
export function pieceOf(t: Tune): { piece: Piece<MusicVoice>; bars: number } {
  for (const sec of t.form) for (const name of sec.play) if (!t.parts[name]) throw new Error(`${t.id}: the form names "${name}", which is no part of it`);
  const layers: Record<string, Layer<MusicVoice>> = {};
  for (const [name, part] of Object.entries(t.parts)) {
    let phrase = parse(part.notes, t.beats);
    if (phrase.length !== t.phrase) throw new Error(`${t.id}.${name}: ${phrase.length} bars, not ${t.phrase}`);
    if (part.shift) phrase = transpose(phrase, part.shift);
    // Silent through a pass it sits out, so every part counts the same bars.
    const bars = t.form.flatMap((sec) => phrase.slice(sec.from ?? 0, sec.to ?? t.phrase).map((bar) => (sec.play.includes(name) ? bar : [])));
    layers[name] = { voice: part.voice, gain: part.gain, bars };
  }
  const bars = t.form.reduce((n, sec) => n + (sec.to ?? t.phrase) - (sec.from ?? 0), 0);
  return { piece: { id: t.id, tempo: t.tempo, beatsPerBar: t.beats, layers, levels: [Object.keys(layers)], thresholds: [], stingers: {}, themes: {} }, bars };
}

/** How long a tune runs, first downbeat to the end of its last bar (s). */
export function tuneSeconds(t: Tune): number {
  const { piece, bars } = pieceOf(t);
  return bars * barSeconds(piece);
}

// --- The instruments -------------------------------------------------------------------------------------------

/** A steel string picked a fifth of the way along it: every fifth harmonic is all but missing. */
const stringWave = (ctx: BaseAudioContext): PeriodicWave => wave(ctx, 'deadhead-string', 24, (n) => [0, Math.sin(n * Math.PI * 0.21) / n ** 1.1]);
/** A brass reed: all the harmonics, the even ones a little under. */
const reedWave = (ctx: BaseAudioContext): PeriodicWave => wave(ctx, 'deadhead-reed', 16, (n) => [0, (n % 2 ? 1 : 0.6) / n ** 0.9]);

const picks = new WeakMap<BaseAudioContext, AudioBuffer>();
/** A scrap of noise, made once a context: the pick on the string, the breath in a whistle. */
function air(ctx: BaseAudioContext, random: Random): AudioBuffer {
  let b = picks.get(ctx);
  if (!b) picks.set(ctx, (b = noiseBuffer(ctx, 'white', { seconds: 1.5, random })));
  return b;
}

/**
 * The guitar: a picked string. It starts bright and mellows within half a second while it rings on for much
 * longer, and a low string rings longer than a high one. Played harder it is brighter (`dyn`), not just louder.
 */
const guitar =
  (random: Random): Instrument =>
  (ctx, out, { f, t, dur, vel, dyn }) => {
    const ring = clamp(dur * 1.4 + 0.7, 0.9, 4) * clamp((196 / f) ** 0.35, 0.7, 1.4);
    const o = ctx.createOscillator();
    o.setPeriodicWave(stringWave(ctx));
    o.frequency.value = f;
    const tone = filter(ctx, 'lowpass', f * 2, 0.8);
    tone.frequency.setValueAtTime(Math.min(10000, f * (8 + 10 * dyn)), t);
    tone.frequency.exponentialRampToValueAtTime(Math.max(900, f * 3), t + 0.6);
    o.connect(tone).connect(hit(ctx, t, vel, 0.003, ring)).connect(out);
    o.start(t);
    o.stop(t + ring + 0.05);
    // The pick itself: a tick of noise as it lets go.
    const pick = ctx.createBufferSource();
    pick.buffer = air(ctx, random);
    pick.connect(filter(ctx, 'bandpass', 3200, 0.9)).connect(hit(ctx, t, vel * 0.3 * dyn, 0.001, 0.035)).connect(out);
    pick.start(t, 0, 0.05);
  };

/** The bass: a fat string pulled with a finger. A thump, a short round note, and its octave so a small speaker has something to play. */
const bass: Instrument = (ctx, out, { f, t, dur, vel }) => {
  const ring = clamp(dur * 0.9 + 0.35, 0.5, 2.6);
  const tone = filter(ctx, 'lowpass', 900, 0.7);
  tone.frequency.setValueAtTime(1400, t);
  tone.frequency.exponentialRampToValueAtTime(420, t + 0.3);
  const low = osc(ctx, 'triangle', f);
  const octave = osc(ctx, 'sine', f * 2);
  const some = ctx.createGain();
  some.gain.value = 0.35;
  low.connect(tone);
  octave.connect(some).connect(tone);
  tone.connect(hit(ctx, t, vel, 0.012, ring)).connect(out);
  for (const o of [low, octave]) {
    o.start(t);
    o.stop(t + ring + 0.05);
  }
};

/**
 * Someone whistling: a pure note that slides up into pitch, a waver that comes in once it has settled, and
 * breath round it. Notes that follow straight on (`slur`) slide from the one before and aren't tongued.
 */
const whistle =
  (random: Random): Instrument =>
  (ctx, out, { f, t, dur, vel, slur }) => {
    const tied = slur !== undefined;
    const from = slur === undefined ? -40 : slur * 100;
    const end = t + dur;
    const stop = end + 0.25;
    const attack = tied ? 0.03 : 0.07;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + attack);
    g.gain.linearRampToValueAtTime(vel * 0.85, Math.max(end, t + attack + 0.01));
    g.gain.linearRampToValueAtTime(0, end + 0.14);
    const o = osc(ctx, 'sine', f);
    tune(o, t, 0, from, tied ? 0.07 : 0.09);
    vibrato(ctx, t, stop, 5.3, 16, 0.22, 0.55).connect(o.detune);
    o.connect(g);
    o.start(t);
    o.stop(stop);
    const breath = ctx.createBufferSource();
    breath.buffer = air(ctx, random);
    breath.loop = true;
    const some = ctx.createGain();
    some.gain.value = 2.5;
    breath.connect(filter(ctx, 'bandpass', f, 12)).connect(some).connect(g);
    breath.start(t);
    breath.stop(stop);
    g.connect(out);
  };

/**
 * The mouth organ: two reeds a hair apart, bent up into the note, with the flutter of a cupped hand once it
 * is held.
 */
const harp: Instrument = (ctx, out, { f, t, dur, vel, dyn, slur }) => {
  const end = t + dur;
  const stop = end + 0.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.05);
  g.gain.linearRampToValueAtTime(vel * 0.9, Math.max(end, t + 0.06));
  g.gain.linearRampToValueAtTime(0, end + 0.1);
  vibrato(ctx, t, stop, 5.6, 0.14 * vel, 0.3, 0.7).connect(g.gain);
  const tone = filter(ctx, 'lowpass', 2600 + 1800 * dyn, 0.7);
  const half = ctx.createGain();
  half.gain.value = 0.5;
  for (const cents of [-5, 6]) {
    const o = ctx.createOscillator();
    o.setPeriodicWave(reedWave(ctx));
    o.frequency.value = f;
    tune(o, t, cents, slur === undefined ? -30 : 0, 0.08);
    o.connect(half);
    o.start(t);
    o.stop(stop);
  }
  half.connect(tone).connect(g).connect(out);
};

const skies = new WeakMap<BaseAudioContext, AudioBuffer>();
/** The room: none. Open air with something far off to come back from, the highs gone first. */
function sky(ctx: BaseAudioContext, random: Random): AudioBuffer {
  let b = skies.get(ctx);
  if (b) return b;
  const rate = ctx.sampleRate;
  b = ctx.createBuffer(2, Math.floor(rate * 2.4), rate);
  for (let ch = 0; ch < 2; ch++) {
    bandedTail(b.getChannelData(ch), rate, { pre: Math.floor(rate * 0.018), level: 0.1, fadeIn: 0.05, lowBelow: 250, highAbove: 3000, low: [0.8, 1.6], mid: [1, 2], high: [0.7, 1] }, random);
  }
  skies.set(ctx, b);
  return b;
}

/** The band: who plays what, where each sits, and how far back. */
export function bandOf(random: Random): Band<MusicVoice> {
  return {
    level: MUSIC_LEVEL,
    seats: {
      // The box of the guitar: its two low resonances, a little bite, the very top taken off.
      guitar: { level: 1, pan: -0.18, wet: 0.2, loose: 0.014, insert: eq(['highpass', 75], ['peaking', 110, 3, 1.4], ['peaking', 230, 2.5, 1.6], ['peaking', 2800, 2, 1], ['highshelf', 6500, -4]) },
      bass: { level: 1, pan: 0.05, wet: 0.06, loose: 0.006, insert: eq(['highpass', 38]) },
      // The whistle is the one that carries: well back, and it comes round again.
      whistle: { level: 0.34, pan: 0.2, wet: 0.55, loose: 0.01, insert: echo(0.36, 0.3, 0.22) },
      // The mouth organ's tin: two narrow peaks.
      harp: { level: 0.7, pan: 0.32, wet: 0.4, loose: 0.012, insert: eq(['highpass', 180], ['peaking', 1150, 5, 2], ['peaking', 2500, 3, 2.5]) },
    },
    instruments: { guitar: guitar(random), bass, whistle: whistle(random), harp },
    hall: { impulse: (ctx) => sky(ctx, random), wet: 0.5 },
    lowCut: 45,
    random,
  };
}

/** A General MIDI stand-in for each voice, for a tune's MIDI file. */
export const GM: Record<MusicVoice, GmVoice> = {
  guitar: { program: 25 }, // steel-string guitar
  bass: { program: 32 }, // acoustic bass
  whistle: { program: 78 },
  harp: { program: 22 }, // harmonica
};

/** A tune as a MIDI file: to look at the notes, or play them on something else. */
export function tuneMidi(t: Tune): Uint8Array {
  const { piece, bars } = pieceOf(t);
  return writeMidi(timeline(piece, Array.from({ length: bars }, () => ({ heat: 0, themes: [] }))).notes, piece, GM);
}

// --- Playing ---------------------------------------------------------------------------------------------------

/** A tune being played. */
export interface PlayingTune {
  /** Plans the bars coming up: call it often, with the audio clock. */
  tick(now: number): void;
  /** No more bars, and what is sounding falls away over `seconds`. */
  fadeOut(seconds: number): void;
  /** Takes the band's bus apart: once nothing of it can be heard. */
  stop(): void;
  /** When its last bar ends, on the audio clock. */
  over: number;
}

/** Starts a tune at `at` (the audio clock), played through once. */
export function playTune(ctx: BaseAudioContext, out: AudioNode, t: Tune, random: Random, at: number): PlayingTune {
  const { piece, bars } = pieceOf(t);
  let left = bars;
  const player = new MusicPlayer(ctx, out, bandOf(random), piece, () => (left-- > 0 ? { heat: 0, themes: [] } : null), { at, ahead: 0.5 });
  return { tick: (now) => player.tick(now), fadeOut: (s) => player.fadeOut(s), stop: () => player.engine.destroy(), over: at + bars * barSeconds(piece) };
}

export interface MusicBox {
  /** Once a frame: what the sim says of the band (sim/hearing.ts), and the audio clock. */
  update(m: { mood: Mood; hush: boolean }, now: number): void;
  /** The player's own switch. Off, a tune under way falls away and none starts. */
  setOn(on: boolean): void;
  /** The tune being played, if one is (for the dev panel and tests). */
  readonly playing: string | null;
}

/**
 * Whoever decides when the band plays. A tune that suits where she is starts a little after the page is first
 * touched, plays through once, and is followed by minutes of quiet before another (never the same one twice
 * running where there is a choice). Trouble hushes it at once, and it stays down until things have been calm a
 * while; casting off or tying up under a tune that doesn't suit the new place lets it fall away more slowly.
 * `start` is what begins a tune (`playTune`, unless a test stands in for the band).
 */
export function musicBox(ctx: BaseAudioContext, out: AudioNode, random: Random, start: typeof playTune = playTune): MusicBox {
  const between = ([lo, hi]: readonly [number, number]) => lo + random() * (hi - lo);
  let on = true;
  /** When the next tune may start (the audio clock); not yet decided below zero. */
  let next = -1;
  let last = '';
  let cur: { tune: Tune; playing: PlayingTune; gone: number; fading: boolean } | null = null;

  /** Lets the tune under way fall away over `fade` seconds; the next waits `wait` after it has gone. */
  const drop = (now: number, fade: number, wait: number) => {
    if (!cur || cur.fading) return;
    cur.playing.fadeOut(fade);
    cur.fading = true;
    cur.gone = now + fade + 0.2;
    next = cur.gone + wait;
  };

  return {
    update(m, now) {
      if (next < 0) next = now + between(MUSIC.first);
      if (cur) {
        cur.playing.tick(now);
        if (now >= cur.gone) {
          cur.playing.stop();
          cur = null;
        } else if (!on || m.hush) drop(now, MUSIC.hushFade, between(MUSIC.gap));
        else if (!cur.tune.moods.includes(m.mood)) drop(now, MUSIC.moveFade, between(MUSIC.moved));
      }
      // Nothing starts until it has been calm for a while.
      if (m.hush) next = Math.max(next, now + MUSIC.moved[0]);
      if (cur || !on || m.hush || now < next) return;
      const suits = TUNES.filter((t) => t.moods.includes(m.mood));
      const fresh = suits.filter((t) => t.id !== last);
      const pool = fresh.length ? fresh : suits;
      const pick = pool[Math.floor(random() * pool.length)];
      if (!pick) return;
      const playing = start(ctx, out, pick, random, now + 0.1);
      playing.tick(now);
      cur = { tune: pick, playing, gone: playing.over + MUSIC.tail, fading: false };
      last = pick.id;
      next = cur.gone + between(MUSIC.gap);
    },
    setOn(v) {
      // Turned on, a tune comes as soon as it would at the start.
      if (v && !on) next = -1;
      on = v;
    },
    get playing() {
      return cur && !cur.fading ? cur.tune.id : null;
    },
  };
}
