// Seeded named random streams. A seed string and a stream's name are hashed (cyrb128) to start an sfc32
// generator, so each system rolls on its own stream and a new roll in one never moves another. A stream's
// state is plain data (four 32-bit words and a count), kept in the game's state and saved with it.
//
// Bit for bit the generator Deadhead and Snowline each carry in their own `sim/rng.ts`: the same seed and
// name give the same numbers (tests/rng.test.ts pins vectors taken from both). The game keeps its own list of
// stream names and passes it to `makeStreams`.

/** One stream: sfc32's four words, and how many numbers it has handed out. */
export interface RngState {
  s: [number, number, number, number];
  n: number;
}

/** cyrb128: a string to four 32-bit words. */
export function hashString(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** A fresh stream for `seed` and `name`. `name` may carry a suffix (`crew:2`) for a sub-stream. */
export function makeRng(seed: string, name: string): RngState {
  const r: RngState = { s: hashString(`${seed}/${name}`), n: 0 };
  for (let i = 0; i < 12; i++) nextU32(r);
  r.n = 0;
  return r;
}

/** Every stream a game names, for one seed, keyed by name (made in the order given). */
export function makeStreams<N extends string>(seed: string, names: readonly N[]): Record<N, RngState> {
  const out = {} as Record<N, RngState>;
  for (const name of names) out[name] = makeRng(seed, name);
  return out;
}

/** sfc32: the next 32-bit unsigned integer. Advances `r` in place. */
export function nextU32(r: RngState): number {
  const s = r.s;
  let a = s[0];
  let b = s[1];
  let c = s[2];
  let d = s[3];
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  s[0] = a >>> 0;
  s[1] = b >>> 0;
  s[2] = c >>> 0;
  s[3] = d >>> 0;
  r.n++;
  return t >>> 0;
}

/** An integer in [0, n), for n up to 2^32. Throws on a bound of 0 or less. */
export function nextInt(r: RngState, n: number): number {
  if (n <= 0) throw new Error('nextInt needs a positive bound');
  return Math.floor((nextU32(r) / 4294967296) * n);
}

/** An integer in [lo, hi], inclusive. */
export function nextRange(r: RngState, lo: number, hi: number): number {
  return lo + nextInt(r, hi - lo + 1);
}

/** True with probability `num / den` (both whole numbers). One roll. */
export function chance(r: RngState, num: number, den: number): boolean {
  return nextInt(r, den) < num;
}

/** One element of a non-empty array. */
export function pick<T>(r: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pick from an empty list');
  return items[nextInt(r, items.length)]!;
}

/** A shuffled copy (Fisher–Yates); the original is left alone. */
export function shuffle<T>(r: RngState, items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = nextInt(r, i + 1);
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** A copy of a stream, for look-ahead: rolling the copy leaves the original where it was. */
export function cloneRng(r: RngState): RngState {
  return { s: [r.s[0], r.s[1], r.s[2], r.s[3]], n: r.n };
}

/**
 * The position hash: a 32-bit hash of a seed word, a cell, and a salt that tells uses apart. A cell's result
 * never depends on the order cells are visited, and rolls no stream. Snowline's, bit for bit.
 */
export function hash2(seed: number, x: number, y: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b9)) | 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) | 0;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}
