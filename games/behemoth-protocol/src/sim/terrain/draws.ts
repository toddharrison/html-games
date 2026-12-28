import { hashSeed, Rng } from '../rng';

/** The seeded draws the generation's pieces share: a cell's own noise, counts, gates, and the salts of the streams. */

/** A whole count with `e` expected: its fraction is the chance of one more. */
export function expected(rng: Rng, e: number): number {
  const k = Math.floor(e);
  return k + (rng.chance(e - k) ? 1 : 0);
}

/** A drawn count scaled (draws nothing more when the scale is 1, so the baseline keeps its layout). */
export function scaled(rng: Rng, n: number, scale: number): number {
  return scale === 1 ? n : expected(rng, n * scale);
}

/** Deterministic [0,1) value for a cell, independent of generation order. */
export function cellNoise(seed: number, col: number, row: number, salt: number): number {
  return hashSeed(seed, col, row, salt) / 4294967296;
}

/** Random streams for the feature kinds added after M1, so each leaves the others' layouts alone. */
export const SALT = {
  craters: 0xc7a1,
  mines: 0x313e,
  fort: 0xf047,
  fortress: 0xf0e7,
  traps: 0x7a95,
  hedge: 0x4ed9,
  farm: 0xfa53,
  lake: 0x1a4e,
  drift: 0xd51f,
  factory: 0xfac7,
  tanks: 0x7a4c,
  dune: 0xd0e5,
  oilfield: 0x0115,
  wrecks: 0x3ec7,
  blast: 0xb1a5,
  crossRoad: 0xc40d,
  /** What a city's standing car is (`parkedCars`): a hash, not a stream. */
  standing: 0x57a2,
} as const;

/** Streams for cosmetic layout (SPEC §4.6 "Settlements"), apart from the ones that place features. */
export const ART_SALT = { town: 0x70a1, yard: 0xfa7d, road: 0x40ad, footbridge: 0xf0b1, trees: 0x7ee5, hall: 0x4a1e, fallback: 0x5f1b, cityRows: 0xc17e, boulevard: 0xb1d0, cutting: 0xc077, overpass: 0x0b7a } as const;

/** `n` gates spread over [a, b), each in its own stretch, so two never merge. */
export function gates(rng: Rng, n: number, width: readonly [number, number], a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const w = rng.int(width[0], width[1]);
    const s0 = a + Math.floor((i * (b - a)) / n);
    const s1 = a + Math.floor(((i + 1) * (b - a)) / n);
    const r0 = rng.int(s0, Math.max(s0, s1 - w));
    out.push([r0, Math.min(b, r0 + w)]);
  }
  return out;
}

export const inRanges = (ranges: [number, number][], row: number) => ranges.some(([a, b]) => row >= a && row < b);
