// What is heard, as numbers (SPEC 19.6, Q60), all *(provisional)*: how loud each sound starts, how far it carries,
// and what rock between takes. sim/hearing.ts works the rule; the platform plays what it says. Levels are of 1,000
// at the ear: a sound's power is its level at its own cell (it may be over 1,000: a bang is loud a long way off),
// and its reach is the distance in cells at which it has fallen to half.

import type { CellName } from './cells.ts';

/** Everything that can be heard in this build. */
export type SoundKind = 'hum' | 'relays' | 'fire' | 'bang' | 'breakout' | 'blow';

/** A sound's level at its own cell (of 1,000) and the cells at which it has fallen to half. */
export interface Carry {
  power: number;
  reach: number;
}

export const SOUNDS: Readonly<Record<Exclude<SoundKind, 'fire'>, Carry>> = {
  /** A core's hum: near the cabinet, the bench, the mount, or in hand. Heard within about 7 cells in the open. */
  hum: { power: 240, reach: 2 },
  /** The console's relays through a trial. */
  relays: { power: 300, reach: 3 },
  /** A bang flaw's report: through the base (SPEC 10.8). */
  bang: { power: 3000, reach: 8 },
  /** A subject through the chamber's wall. */
  breakout: { power: 2500, reach: 8 },
  /** A blow landing. */
  blow: { power: 500, reach: 3 },
};

/** A device firing, by the dose it was used at (1, 2, 3): its hum swells louder the harder it is used. */
export const FIRE: readonly Carry[] = [
  { power: 400, reach: 4 },
  { power: 650, reach: 4 },
  { power: 900, reach: 4 },
];

export const HEARING = {
  /** Below this level (of 1,000) a sound isn't heard. */
  faint: 20,
  /** Cells to one side at which a sound is panned halfway there. */
  panNear: 3,
} as const;

/**
 * What a solid cell between the ear and a sound does to it (SPEC 19.6, 5.3): `keep`, the share of the level that
 * gets through (of 1,000), and `dull`, how much of the top it takes (of 1,000, added up and held to 1,000). Dense
 * rock keeps a low rumble (much kept, much dulled); loose ash deadens (little kept). Air and the sea take nothing:
 * open rooms, shafts, and water carry.
 */
export const THROUGH: Readonly<Partial<Record<CellName, { keep: number; dull: number }>>> = {
  sand: { keep: 700, dull: 150 },
  soil: { keep: 700, dull: 150 },
  ash: { keep: 500, dull: 250 },
  scoria: { keep: 650, dull: 180 },
  clinker: { keep: 650, dull: 180 },
  coral: { keep: 750, dull: 120 },
  pillowBasalt: { keep: 850, dull: 120 },
  basalt: { keep: 850, dull: 120 },
  dike: { keep: 870, dull: 120 },
  magma: { keep: 800, dull: 150 },
  rubble: { keep: 650, dull: 180 },
  wall: { keep: 750, dull: 150 },
};
