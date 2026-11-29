// Impulse responses for convolution reverbs: the sound of a place, made from noise.
//
// A real space doesn't die away evenly: the highs go first (air and soft surfaces take them), and the lows
// roll on. So the tail here is noise split into three bands, each falling 60 dB over its own time. What
// comes before the tail (a pre-delay, the first slaps off the nearest surfaces) is what tells one place
// from another, and is each game's own to add.
//
// Remember when changing a length: a convolver normalises its impulse by RMS, so the reverb's loudness
// goes with the square root of the buffer's length, whatever its shape.

import type { Random } from './random.ts';

export interface BandedTail {
  /** Samples of silence before the tail starts (the nearest surface's distance). */
  pre: number;
  /** The whole tail's level. */
  level: number;
  /** Seconds the tail takes to build up behind the early reflections. */
  fadeIn: number;
  /** The bands' edges (Hz): low is below the first, high is above the second. */
  lowBelow: number;
  highAbove: number;
  /** Each band's level, and the seconds it takes to fall 60 dB. */
  low: readonly [gain: number, t60: number];
  mid: readonly [gain: number, t60: number];
  high: readonly [gain: number, t60: number];
}

/**
 * Fills one channel of an impulse response with a three-band decaying tail, one roll of `random` a
 * sample from `pre` on. Fill each channel with its own run: two sides that differ give the reverb width.
 */
export function bandedTail(d: Float32Array, rate: number, o: BandedTail, random: Random): void {
  const kLow = 1 - Math.exp((-2 * Math.PI * o.lowBelow) / rate);
  const kMid = 1 - Math.exp((-2 * Math.PI * o.highAbove) / rate);
  const fall = (t: number, t60: number) => Math.exp((-6.9 * t) / t60);
  let low = 0;
  let mid = 0;
  for (let i = o.pre; i < d.length; i++) {
    const t = (i - o.pre) / rate;
    const x = random() * 2 - 1;
    low += kLow * (x - low);
    mid += kMid * (x - mid);
    d[i] = o.level * Math.min(1, t / o.fadeIn) * (low * o.low[0] * fall(t, o.low[1]) + (mid - low) * o.mid[0] * fall(t, o.mid[1]) + (x - mid) * o.high[0] * fall(t, o.high[1]));
  }
}
