// Numbers for judging a sound without hearing it. Claude, who builds the sound, can't hear it: these stand
// in until the user listens. Pure, so they run on a render in the page and on a WAV in a script alike.
//
// Per octave band: how loud a sound is, how much it swells and dies over seconds, and how much it's made of
// separate events (bubbles, drops, shots) and not a steady hiss. Static is flat across the bands, steady,
// and smooth; a stream is low and speckled; wind is low and swells. And over the whole: its level, its
// peak, and how alike its two sides are (a point, or something with width).
//
// What to measure, learned the hard way:
// - A sound's start is not its whole: seconds of a gun's sub-bass tail swamp its bark in the whole sound's
//   spectrum. Measure the first tenth of a second on its own (`slice`).
// - Two sides that are too different cancel in mono: check `correlation` (below zero thins out on one speaker).

import { mono, type Pcm } from './wav.ts';

export const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000] as const;

export interface BandStats {
  f: number;
  /** dB. */
  level: number;
  /** How far the loudness moves over seconds: the spread, in dB, of quarter-second frames. */
  swell: number;
  /** How far the loud moments stand above the usual, in dB, over 6 ms frames: about 5 for steady noise, more when it's made of separate sounds. */
  events: number;
}

export interface SoundStats {
  /** dB, of the channels mixed to one. */
  rms: number;
  peak: number;
  /** How alike the two sides are, -1 to 1 (`correlation`); null for one channel. */
  correlation: number | null;
  bands: BandStats[];
}

/** An amplitude in dB; silence is -180. */
export const db = (v: number): number => (v > 1e-9 ? 20 * Math.log10(v) : -180);

/** An octave-wide band-pass (a biquad, peak gain 1). */
function bandpass(x: Float32Array, rate: number, f: number, q = 1.41): Float32Array {
  const w = (2 * Math.PI * f) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i]! - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i]!;
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** The level (dB) of each frame of `len` samples, quietest first. */
function frames(y: Float32Array, len: number): number[] {
  const out: number[] = [];
  for (let i = 0; len > 0 && i + len <= y.length; i += len) {
    let s = 0;
    for (let k = 0; k < len; k++) s += y[i + k]! * y[i + k]!;
    out.push(db(Math.sqrt(s / len)));
  }
  return out.sort((a, b) => a - b);
}

/** How far apart two points of a sorted list are (0 for a sound too short to have frames). */
function spread(sorted: readonly number[], lo: number, hi: number): number {
  if (!sorted.length) return 0;
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
  return q(hi) - q(lo);
}

const rms = (x: Float32Array): number => {
  let s = 0;
  for (const v of x) s += v * v;
  return x.length ? Math.sqrt(s / x.length) : 0;
};

export function soundStats(pcm: Pcm): SoundStats {
  const x = mono(pcm);
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const bands = BANDS.map((f) => {
    const y = bandpass(x, pcm.rate, f);
    return { f, level: db(rms(y)), swell: spread(frames(y, Math.floor(pcm.rate * 0.25)), 0.1, 0.9), events: spread(frames(y, Math.floor(pcm.rate * 0.006)), 0.5, 0.99) };
  });
  return { rms: db(rms(x)), peak: db(peak), correlation: pcm.channels.length === 2 ? correlation(pcm.channels[0]!, pcm.channels[1]!) : null, bands };
}

/**
 * How alike two sides are over a stretch of samples: 1 a single point (or silence), 0 two unrelated
 * sounds, below 0 sides that cancel when a mono speaker adds them.
 */
export function correlation(left: Float32Array, right: Float32Array, from = 0, to = Math.min(left.length, right.length)): number {
  let lr = 0, ll = 0, rr = 0;
  for (let i = from; i < to; i++) {
    lr += left[i]! * right[i]!;
    ll += left[i]! * left[i]!;
    rr += right[i]! * right[i]!;
  }
  const d = Math.sqrt(ll * rr);
  return d > 1e-12 ? lr / d : 1;
}

/** The level in dB over a stretch of samples, every channel together (full scale on all of them is 0). */
export function rmsDb(channels: readonly Float32Array[], from = 0, to = channels[0]?.length ?? 0): number {
  let sum = 0;
  for (const d of channels) for (let i = from; i < to; i++) sum += d[i]! * d[i]!;
  return 10 * Math.log10(sum / (channels.length * (to - from)) + 1e-12);
}

/** A stretch of a sound, by seconds. For a sound's start: `slice(pcm, at, at + 0.1)`. */
export function slice(pcm: Pcm, from: number, to: number): Pcm {
  const a = Math.max(0, Math.round(from * pcm.rate));
  return { rate: pcm.rate, channels: pcm.channels.map((d) => d.subarray(a, Math.max(a, Math.min(d.length, Math.round(to * pcm.rate))))) };
}

/** What should never be in a render: samples that aren't numbers, and samples at or over full scale. */
export function flaws(channels: readonly Float32Array[]): { nan: number; clipped: number } {
  let nan = 0;
  let clipped = 0;
  for (const d of channels) {
    for (const v of d) {
      if (Number.isNaN(v)) nan++;
      else if (Math.abs(v) >= 1) clipped++;
    }
  }
  return { nan, clipped };
}

export interface Difference {
  /** Samples compared (every channel), and how many of them differ at all. */
  samples: number;
  differing: number;
  /** Where the first one is (s); -1 if none. */
  first: number;
  /** The largest difference, as an amplitude (one step of a 16-bit file is 1/32768). */
  largest: number;
  /** The level of the difference between them (dB), beside the first sound's own. */
  level: number;
  of: number;
  /** Not the same length, rate, or channels: nothing else was compared. */
  shape: string | null;
}

/**
 * How far apart two renders are, sample by sample. Seeded, the same code renders the same sound (a few
 * samples may land one 16-bit step apart: rounding inside the browser); anything more is a change.
 */
export function difference(a: Pcm, b: Pcm): Difference {
  const none = { samples: 0, differing: 0, first: -1, largest: 0, level: -180, of: -180 };
  if (a.rate !== b.rate) return { ...none, shape: `${a.rate} Hz against ${b.rate} Hz` };
  if (a.channels.length !== b.channels.length) return { ...none, shape: `${a.channels.length} channels against ${b.channels.length}` };
  const n = a.channels[0]?.length ?? 0;
  if (n !== (b.channels[0]?.length ?? 0)) return { ...none, shape: `${(n / a.rate).toFixed(3)} s against ${((b.channels[0]?.length ?? 0) / b.rate).toFixed(3)} s` };
  let differing = 0, first = -1, largest = 0, sum = 0;
  a.channels.forEach((x, c) => {
    const y = b.channels[c]!;
    for (let i = 0; i < n; i++) {
      const d = x[i]! - y[i]!;
      if (d === 0) continue;
      differing++;
      if (first < 0 || i < first) first = i;
      largest = Math.max(largest, Math.abs(d));
      sum += d * d;
    }
  });
  const samples = n * a.channels.length;
  return { samples, differing, first: first < 0 ? -1 : first / a.rate, largest, level: samples ? db(Math.sqrt(sum / samples)) : -180, of: samples ? rmsDb(a.channels) : -180, shape: null };
}

/** Whether two renders are the same sound: nothing differs by more than a step or two of a 16-bit file. */
export const same = (d: Difference): boolean => d.shape === null && d.largest <= 2.5 / 32768;

/** One line: the level, the peak, and (for two channels) how alike the sides are. */
export function summaryLine(st: SoundStats): string {
  return `rms ${st.rms.toFixed(1)} dB, peak ${st.peak.toFixed(1)} dB${st.correlation === null ? '' : `, left/right ${st.correlation.toFixed(2)}`}`;
}

/** Four lines: the bands, then each one's level, swell, and events. */
export function statLines(st: SoundStats): string {
  const row = (name: string, of: (b: BandStats) => number) => `    ${name.padEnd(7)}${st.bands.map((b) => of(b).toFixed(0).padStart(5)).join('')}`;
  return [`    Hz     ${BANDS.map((f) => String(f).padStart(5)).join('')}`, row('level', (b) => b.level), row('swell', (b) => b.swell), row('events', (b) => b.events)].join('\n');
}
