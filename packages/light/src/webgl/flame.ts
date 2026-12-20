// How a flame moves: its brightness and where its heart is, wandering smoothly, so the shadows it throws sway with
// it. The drawing's own, never the sim's. Each flame has its own beat by `seed`; `t` in milliseconds.

export interface Flicker {
  /** Brightness, about 0.82 to 1.1. */
  k: number;
  /** The flame's heart off its wick, in tiles (a few hundredths). */
  dx: number;
  dy: number;
}

function roll(seed: number, i: number): number {
  let h = Math.imul(i ^ Math.imul(seed + 1, 374761393), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0 to 1, over time `x` (one new value a unit). */
function wander(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  return roll(seed, i) * (1 - s) + roll(seed, i + 1) * s;
}

/** A flame's flicker at `t`. `wild` scales it: 1 a torch, about 0.3 a candle or a lantern behind its glass, 0 still. */
export function flickerOf(seed: number, t: number, wild = 1): Flicker {
  const slow = wander(seed * 7 + 1, t / 310) - 0.5;
  const quick = wander(seed * 7 + 2, t / 85) - 0.5;
  // Now and then it gutters for a moment.
  const dip = Math.max(0, wander(seed * 7 + 3, t / 700) - 0.8) * 5 * wander(seed * 7 + 4, t / 60);
  return {
    k: 1 + wild * (0.1 * slow + 0.08 * quick - 0.14 * dip),
    dx: wild * 0.07 * (wander(seed * 7 + 5, t / 170) - 0.5),
    dy: wild * 0.07 * (wander(seed * 7 + 6, t / 190) - 0.5),
  };
}
