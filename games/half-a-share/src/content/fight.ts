// The one rule's numbers (SPEC 10.2, 10.5): how a blow is weighed, what each of the party fights with, where blows
// land on a person, the shield and the pale, binding, and when an expedition counts as left together. Anchored on
// SPEC 10.5 ("The one rule, as built") and measured in tests/fight.test.ts; every number is tuning.

import type { Place } from './body.ts';
import type { Who } from './party.ts';

/** What a blow is struck with: its reach (0 bare hands, 1 a knife's, 2 a sword's or a staff's) and the weight it adds to the arm behind it. */
export interface Weapon {
  reach: number;
  weight: number;
}

export const WEAPONS = {
  bare: { reach: 0, weight: 0 },
  knife: { reach: 1, weight: 1 },
  staff: { reach: 2, weight: 1 },
  hatchet: { reach: 1, weight: 2 },
  sword: { reach: 2, weight: 3 },
} as const satisfies Record<string, Weapon>;
export type WeaponName = keyof typeof WEAPONS;

/**
 * What each of the three fights with (SPEC 7.9, 6.5): the weapon in the right hand, their training with it and in the
 * draw (0 untrained to 3 expert), what their armour takes off a blow, and a shield on the left arm (it takes that
 * much more off a blow at its bearer, and covers whoever stands beside them: `FIGHT.shield`).
 */
export const ARMS: Record<Who, { weapon: WeaponName; training: number; draw: number; armour: number; shield: number }> = {
  aldith: { weapon: 'sword', training: 2, draw: 0, armour: 2, shield: 0 },
  bram: { weapon: 'hatchet', training: 2, draw: 0, armour: 2, shield: 3 },
  ivaine: { weapon: 'staff', training: 1, draw: 2, armour: 0, shield: 0 },
};

/** The hireling (SPEC 10.2, 6.5): a knife at best, no training with it, no armour to speak of. */
export const HIRELING_ARMS = { training: 0, armour: 0 } as const;

export const FIGHT = {
  /**
   * Whether a blow lands, percent: `base`, plus `agility` a point the striker's agility is over the target's, plus
   * `reach` a step of the weapon's reach over a knife's, plus the striker's `training` (by its step), less `offHand`
   * with the weapon in the wrong hand; `open` more at a target busy with someone else, feeding, or down; kept within
   * `least` and `most`; then the share of it the striker's seeing leaves (`seeing`).
   */
  land: { base: 50, agility: 5, reach: 5, training: [-20, -10, 15, 25], offHand: 15, open: 50, least: 5, most: 95 },
  /** A body fights as well as it sees (SPEC 10.5): percent of its chance kept. One that hunts blind has it the other way about. */
  seeing: { well: 100, poorly: 50, none: 25 },
  /** A body that can't see strikes only at what has landed a blow on it within this many turns. */
  just: 3,
  /** A body that struck at someone else within this many turns is busy with them. */
  busy: 2,
  /**
   * How hard a blow that lands is. Its weight is the striker's strength (or the blow's own power) and the weapon's,
   * less the target's armour and its own shield. Percent chance of a wound or worse, and of a grave wound, each
   * `base + per × weight`; otherwise a graze.
   */
  wound: { base: -5, per: 10 },
  grave: { base: -20, per: 5 },
  /** A shield-bearer standing within a step of the target takes this percent of the blows that would have landed on them. */
  shield: 35,
  /**
   * The pale (SPEC 9.7): a blow at anyone standing in it doesn't land at all with a chance of `per` percent a point
   * of its power (on the strength scale, as a blow's power is), `most` at most; otherwise it lands a grade lighter
   * (a graze, not at all).
   */
  pale: { per: 10, most: 90 },
  /** Added to a place's weight: the arm holding a flame held high (SPEC 10.2), and the place a blow is aimed at. */
  high: 40,
  aimed: 200,
  /** Turns the hireling's strike with the knife takes. */
  stab: 1,
} as const;

/**
 * Where a blow lands on a person, as weights: an ordinary striker's, and one that strikes low (SPEC 10.5: the
 * tapper). A creature's own places and their weights are its kind's (content/creatures.ts).
 */
export const AIMS: Record<'level' | 'low', Partial<Record<Place, number>>> = {
  level: { head: 10, leftArm: 15, rightArm: 15, body: 30, leftLeg: 15, rightLeg: 15 },
  low: { leftArm: 5, rightArm: 5, body: 20, leftLeg: 35, rightLeg: 35 },
};

/**
 * Binding a wound (SPEC 5.1, 10.5): `turns`, less `skill` a step of the binding skill, never under `fastest`; both
 * hands, so what they held is set down (a lantern on the hook, if it is free).
 */
export const BIND = { turns: 6, skill: 1, fastest: 3 } as const;

/** Leaving (SPEC 4.3): one of the party is at the mouth when they are home and within this many steps of it. */
export const END = { there: 4 } as const;
