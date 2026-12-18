// M0's two creatures as bodies (SPEC 8.5, 10.5): the attributes of each kind, the places of its own body plan and what
// a wound there costs, its natural blow, and how it stands up to one; then where each lives, what it senses, and how
// it hunts or feeds (the rules themselves are sim/creatures.ts). Every number is tuning.

import type { Attribute, Grade, Place } from './body.ts';
import { SEEING } from './party.ts';

export type CreatureKind = 'tapper' | 'moth';

/** A place on a creature: how often a blow lands there (a weight), and what a wound or worse there costs it. */
export interface CreaturePlace {
  weight: number;
  /** Percent off its own blows landing. */
  strikes?: number;
  /** Every action a turn longer (a grave wound: it can only crawl). */
  slow?: boolean;
}

export interface CreatureBody {
  /** Strength, endurance, agility, and nerve as for any body (SPEC 6.5); a creature has no wits to speak of. */
  attrs: Record<Attribute, number>;
  /** Blood at full (a person has `BODY.blood`). */
  blood: number;
  places: Partial<Record<Place, CreaturePlace>>;
  /** Down at this many wounds of at least this grade (a grave wound to the body downs anything). */
  downAt: { grade: Grade; count: number };
  /** Its natural blow, as a weapon: reach and weight. */
  blow: { reach: number; weight: number };
  /** How practised it is with it (0 to 3, as training). */
  training: number;
  /** What its hide takes off a blow. */
  armour: number;
  /** It strikes low, at legs (content/fight.ts `AIMS.low`). */
  low: boolean;
  /** It hunts blind: at its best in the dark, dazzled in good light (SPEC 10.5). */
  blind: boolean;
  /** Percent off a blow at it while it is free to dodge (not feeding, not busy with someone else): hard to hit on the wing. */
  evades: number;
  /** It flies: over water, formations, and bodies, sharing their tiles, never in anyone's way. */
  flies: boolean;
}

export const CREATURES: Record<CreatureKind, CreatureBody> = {
  // A cave whip spider the size of a hound: quick, not strong, shy. Two wounds bring it down.
  tapper: {
    attrs: { strength: 5, endurance: 4, agility: 6, wits: 0, nerve: 4 },
    blood: 60,
    places: { body: { weight: 40 }, feelers: { weight: 20, strikes: 20 }, legs: { weight: 40, slow: true } },
    downAt: { grade: 2, count: 2 },
    blow: { reach: 2, weight: 2 },
    training: 1,
    armour: 1,
    low: true,
    blind: true,
    evades: 0,
    flies: false,
  },
  // A moth the size of two hands: any wound at all brings it down, and it doesn't get up.
  moth: {
    attrs: { strength: 1, endurance: 1, agility: 8, wits: 0, nerve: 5 },
    blood: 3,
    places: { body: { weight: 40 }, wings: { weight: 60 } },
    downAt: { grade: 1, count: 1 },
    blow: { reach: 0, weight: 0 },
    training: 1,
    armour: 0,
    low: false,
    blind: false,
    evades: 30,
    flies: true,
  },
};

/**
 * Where they live (SPEC 10.5), found in the level as it is made. A tube is cave floor (not the mine's) where the open
 * ground in the square `span` tiles each way round it is under `wide` tiles; the rest of the cave floor is the
 * chamber's open ground. A tube's length is the steps from that open ground to its far end, its dead end. Dry: no
 * water within `dry` steps of the dead end (and the air there still). A tapper at the dead end of the longest dry
 * tube, and another in the next if that runs `second` steps or more. Snuff-moths on the roof at the glow-worms' edge
 * (a tile with none over it, beside one with some): one for every `wormsPer` glow-worms, `least` to `most`, roosts at
 * least `apart` tiles apart, the thicker the worms beside a roost the likelier.
 */
export const PLACING = { span: 2, wide: 15, dry: 6, second: 11, wormsPer: 36, least: 2, most: 5, apart: 2 } as const;

/**
 * The tapper (SPEC 10.5). It hears a body within `hearing` steps through open ground, and wakes. Good light is what
 * the party sees well by (`SEEING.well`): it never steps onto a tile that bright and never strikes a body standing in
 * it; lit that brightly where it stands, it steps back to darker ground (through good light if it must). It closes on
 * whoever is worst lit, a dash of two steps in a turn when that brings it within reach to strike at once, and after a
 * blow draws back `back` steps. Light on it `sudden` brighter than the turn before frightens it by `startle` (by its
 * nerve); at `flight` fear it goes home for `away` turns. Good light on its way home costs `glare` more a tile than
 * dark. Unseen within `tapping.near` steps of the hireling, it is heard tapping, `tapping.chance` percent a turn, not
 * twice within `tapping.every`.
 */
export const TAPPER = {
  hearing: 12,
  good: SEEING.well,
  back: 3,
  strike: 1,
  sudden: 300,
  startle: 30,
  flight: 30,
  away: 60,
  glare: 20,
  tapping: { near: 10, chance: 30, every: 8 },
} as const;

/**
 * The snuff-moth (SPEC 10.5). It sees an open flame within `sight` tiles, no rock between (a slit only from its beam),
 * and makes for the nearest, `speed` tiles a turn. On it, it takes `share` percent of the flame's light where it is
 * a turn (sim/draw.ts `takeFrom`), and `batter` percent of turns batters the arm that holds it. What it eats fills
 * it: `fill` light units eaten is its glow at 100, and full it goes home to the roof; the glow fades `fade` a turn,
 * and below `hungry` it comes again. A flame lost (shut dark, out, behind rock), it circles `circle` turns first. Its
 * glow is a source in the field: `light` at a glow of 100, less in proportion.
 */
export const MOTH = {
  sight: 16,
  speed: 2,
  share: 5,
  batter: 15,
  fill: 300,
  fade: 2,
  hungry: 40,
  circle: 3,
  light: { power: 50, radius: 2 },
} as const;

/** Fear a person takes the first time they see each creature (SPEC 10.5, 6.5), for a body of nerve 5. */
export const FIRST_SIGHT: Record<CreatureKind, number> = { tapper: 25, moth: 5 };
