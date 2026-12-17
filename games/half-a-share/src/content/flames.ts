// Flames as things with lives (SPEC 9.1, 9.2, 5.1): how long each burns, how fast by its wick and the draught, how
// it is held and hooded and what that does to its light, its last stretch, lighting and striking, the draught's
// numbers, the crystal that drinks the light, and the dark's fear. The lives, lighting from a flame (2 turns),
// striking (3–8), and putting out (1) are the spec's; every other number is tuning. The light a flame gives at full
// is `FLAMES` in content/light.ts; these are what changes it.

import { GLOWS } from './light.ts';

/** A life is kept in hundredths of a turn's burning: one turn at the ordinary rate burns `BURN`. */
export const BURN = 100;

/** Turns each lasts at the ordinary rate: a torch, a lantern's fill of oil, a candle, and a flask (one fill). */
export const FUEL = { torch: 300, lantern: 600, candle: 900, oil: 600 } as const;

export type Height = 'low' | 'carried' | 'high';
export type Hood = 'open' | 'slit' | 'dark';
export type Wick = 'down' | 'ordinary' | 'up';

/** A change to a flame's light: percent of its power and of its reach. */
export interface Shade {
  power: number;
  radius: number;
}

/** Held high, carried, or held low (SPEC 9.1): wider and further, as it is, or a tight pool at the feet. Tuning. */
export const HEIGHT: Record<Height, Shade> = {
  high: { power: 100, radius: 135 },
  carried: { power: 100, radius: 100 },
  low: { power: 110, radius: 60 },
};
/** Set down on the floor: the pool is smaller, the flame lower. Tuning. */
export const FLOOR: Shade = { power: 100, radius: 80 };
/** A lantern on the belt's hook (SPEC 6.3): dimmer, low at the hip. Tuning. */
export const HOOK: Shade = { power: 70, radius: 80 };

/** A lantern's hood: a slit is a beam the way its holder faces, dark gives nothing (and still burns). Tuning. */
export const HOOD: Record<Hood, Shade> = {
  open: { power: 100, radius: 100 },
  slit: { power: 100, radius: 100 },
  dark: { power: 0, radius: 0 },
};
/** The slit's spread: tan² of its half angle, as num / den (1/9: about 18° either side). */
export const SLIT = { num: 1, den: 9 } as const;

/** A lantern's wick (SPEC 9.2): less light for longer, or more for less. `burn` is per turn, in `BURN`'s units. Tuning. */
export const WICK: Record<Wick, Shade & { burn: number }> = {
  down: { power: 70, radius: 85, burn: 60 },
  ordinary: { power: 100, radius: 100, burn: 100 },
  up: { power: 125, radius: 115, burn: 150 },
};

/**
 * The last stretch (SPEC 9.2): the share of a full life at the ordinary rate over which a flame gutters, and what it
 * keeps of its power and reach at the very end (it shrinks evenly to that). Tuning.
 */
export const GUTTER = { share: 10, power: 35, radius: 60 } as const;

/**
 * The draught (SPEC 8.4, 9.2), 0 to 100 a tile: air moving between the adit's mouth and the breakthrough, `flow`
 * shared by the width of the way there (so strongest where it narrows), never over `most`, and losing `fade` a tile
 * away from that way, into the chamber and side workings. A tile counts on the way if it is no more than `slack` steps
 * longer than the shortest. Tuning.
 */
export const DRAUGHT = {
  flow: 120,
  most: 100,
  fade: 17,
  slack: 2,
  /** A torch burns this percent faster at strength 100 (in proportion below). */
  torchBurns: 100,
  /** A candle can be blown out at or over this strength. */
  strong: 50,
  /** Its chance a turn there, per thousand: `(strength - strong + 10) × blowPer`. */
  blowPer: 2,
  /** Set down, a candle is sheltered: the chance is divided by this. A lantern's glass keeps the draught out. */
  floorShelter: 4,
} as const;

/** The flame skill (SPEC 6.5), per step of training: percent less burned while held, less lost to a draught, turns off a strike. */
export const FLAME_SKILL = { life: 5, draught: 25, strike: 1 } as const;

/** Turns of each flame action (SPEC 5.1). Lighting from a flame and putting out are the spec's; the rest tuning. */
export const FLAME_COST = {
  height: 1,
  hood: 1,
  wick: 1,
  lightFrom: 2,
  putOut: 1,
  fill: 3,
  hang: 1,
  unhang: 1,
} as const;

/**
 * Striking flint and steel: `least` plus 0 to `spread` - 1 turns rolled (3–8, the spec's), less the flame skill's
 * turns, never under `fastest`; shaking hands (SPEC 6.5) add `shaking`. Tuning.
 */
export const STRIKE = { least: 3, spread: 6, fastest: 2, shaking: 3 } as const;

/**
 * The crystal that holds light (SPEC 8.7): each turn it takes in `drink` percent of the flames' light falling on the
 * tile before it and gives back `fade`; it holds at most `most`, its power as a source at its fullest (`GLOWS.held`
 * in content/light.ts: that, its reach, and its colour). Beside a torch it fills in a few turns; it empties over
 * about a minute (30 turns from full).
 */
export const CRYSTAL = { drink: 6, fade: 10, most: GLOWS.held.power } as const;

/**
 * The dark (SPEC 9.2, 6.5): fear when the last light goes (`fright`), and a little more each turn in it (`creep`), each
 * by the body's nerve; the dark alone takes fear no further than shaking hands. A body is in the dark when the light
 * on its own tile is under `SEE`. Tuning.
 */
export const DARK = { fright: 10, creep: 2 } as const;

/** What L reaches for first when it gets another light going. */
export const LIGHT_FIRST = ['torch', 'lantern', 'candle'] as const;
