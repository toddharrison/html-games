// Position-hashed randomness for the look (SPEC 18.1): each ship's stains and patches come from its own
// seed, the same every frame and every visit. Not the sim's randomness; it changes nothing.

import { hashString } from '../sim/rng.ts';

/** A 32-bit hash of a seed word, a position, and a salt that tells uses apart. */
export function hash3(seed: number, x: number, y: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b9)) | 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) | 0;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** `hash3` as a float in [0, 1). */
export function rand3(seed: number, x: number, y: number, salt: number): number {
  return hash3(seed, x, y, salt) / 4294967296;
}

/** A seed word for a string (the ship's name, say). */
export function seedOf(text: string): number {
  return hashString(text)[0];
}
