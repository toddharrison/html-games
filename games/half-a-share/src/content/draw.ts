// Taking from a flame (SPEC 9.7): what of a flame's light a taker can reach, how far a flame can be shrunk before it
// goes out, how fast it comes back, and what a take costs its life. One rule for a wick's draw and a creature that
// eats flame; then the wick's two spells. Every number is tuning.

import type { CreatureKind } from './creatures.ts';
import type { Height } from './flames.ts';

/**
 * What can be taken of a flame's light where the taker stands, as a percent of what the flame's direct light gives
 * that tile: a flame held high is up where a hand or a staff can draw on it; one held low, on a hook at the hip, or
 * set down lights the floor and leaves little to take (SPEC 9.7: a flame held low gives a spark at any distance).
 */
export const REACH: Record<Height | 'hook' | 'floor', number> = { high: 115, carried: 100, low: 40, hook: 40, floor: 40 };

export const DRAW = {
  /** A flame shrunk past this (percent of its light) goes out. */
  bears: 75,
  /** Shrink it gets back a turn, on any turn after one it wasn't taken from. */
  back: 12,
  /** A shrunk flame's reach: at shrunk 100 it would keep this percent (its power falls by the shrink itself). */
  radius: 50,
  /** Life a take costs: `BURN` units a point shrunk (20: a fifth of a turn's burning a point). */
  life: 20,
} as const;

/** The takes the spells are built on (SPEC 9.7), as the percent of each flame's light on the taker: a hard take, and a lighter one. */
export const TAKES = { hard: 60, light: 30 } as const;

// ---- The spells (SPEC 9.7): the wick's own numbers, on the takes above ----

/**
 * The spill: a hard take thrown as a streak at one creature she can see, within `range` tiles. Its `power` (the
 * strength scale a blow's is on: Aldith's sword-blow is 10) is `(took − floor) / per` of the light taken, at least
 * `least` when anything was taken and at most `most`. Built to SPEC 9.7's anchors (tests/draw.test.ts): a torch carried
 * at her shoulder takes 592 (10, a good sword-blow); the same torch five tiles off 414 (2, a graze at best) and six off
 * 333 (1); a candle, or any flame held low, 253 or less (1: a spark that startles); a torch held high beside her 684
 * (14, the most). She casts only when what she would draw is `worth` this much: more than a spark.
 */
export const SPILL = {
  floor: 370,
  per: 22,
  least: 1,
  most: 14,
  worth: 2,
  range: 10,
  /** Its light, for the turn after it is thrown: a point on each tile of its way from her to the mark, this bright and this far. */
  light: { power: 400, radius: 2 },
  /** Fear given to a shy creature it strikes or passes within a step of (sim/body.ts `frighten`, by its nerve). */
  fright: 40,
} as const;

/**
 * The pale: a light take, set as a ring a step wide about her for `turns` turns. Its `power` (the strength scale; a
 * blow at anyone in it fails 10% a point, content/fight.ts `FIGHT.pale`) is `took / per` of the light taken, within
 * `least` and `most`: a torch carried at her shoulder takes 296 (5), five tiles off 207 (3), a candle beside her 101 (1).
 * Its light while it stands: weak and cold, a point at its centre.
 */
export const PALE = { per: 55, least: 1, most: 9, turns: 5, light: { power: 150, radius: 2 } } as const;

/**
 * Casting (SPEC 9.7): `turns` from the draw to the throw (the take on the first, the spell on the last); `rest` turns
 * she rests after each before she may draw again (with a carried torch at her shoulder the second hard take comes when
 * it has got back to shrunk 23, and it bears it; a torch held high doesn't: tests/draw.test.ts); with no flame's light
 * on her she tries once and then not again for `retry` turns.
 */
export const CAST = { turns: 2, rest: 2, retry: 8 } as const;

/** The shy creatures (SPEC 10.5), whom a spill frightens: light drives them off. The drawn ones it doesn't. */
export const SHY: readonly CreatureKind[] = ['tapper'];
