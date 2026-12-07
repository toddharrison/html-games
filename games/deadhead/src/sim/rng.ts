// The one source of randomness (SPEC 17.3). A seed string is hashed (cyrb128) to start an sfc32 generator.
// Every system draws from its own named stream, seeded from the run's seed and the stream's name, so a new
// roll in one system never shifts another's. A stream's state is plain data, held in GameState.

/** The named streams, one per system. Add a name here to add a stream; never share one between systems. */
export const STREAMS = [
  'geography',
  'history',
  'names',
  'economy',
  'politics',
  'crew',
  'faults',
  'events.transit',
  'events.port',
  'law',
  'fights',
  'rumours',
  'banter',
  'jobs',
  'hazards',
  'credit',
  'inspect',
  'wounds',
  'contacts',
  'trust',
  'salvage',
  'stories',
  'mail',
  'fleet',
  'weather',
  'cards',
  'distress',
] as const;
export type StreamName = (typeof STREAMS)[number];

/** One stream: sfc32's four words, and how many numbers it has handed out. */
export interface RngState {
  s: [number, number, number, number];
  n: number;
}

export type Streams = Record<StreamName, RngState>;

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

/** Every named stream for a seed, in STREAMS order. */
export function makeStreams(seed: string): Streams {
  const out = {} as Streams;
  for (const name of STREAMS) out[name] = makeRng(seed, name);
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

/** An integer in [0, n), for n up to 2^32. Uses only integer-exact arithmetic. */
export function nextInt(r: RngState, n: number): number {
  if (n <= 0) throw new Error('nextInt needs a positive bound');
  return Math.floor((nextU32(r) / 4294967296) * n);
}

/** An integer in [lo, hi], inclusive. */
export function nextRange(r: RngState, lo: number, hi: number): number {
  return lo + nextInt(r, hi - lo + 1);
}

/** True with probability `num / den` (both integers). */
export function chance(r: RngState, num: number, den: number): boolean {
  return nextInt(r, den) < num;
}

/** One element of a non-empty array. */
export function pick<T>(r: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pick from an empty list');
  return items[nextInt(r, items.length)]!;
}
