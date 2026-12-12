// A body (SPEC 8.2): the scientist, a rat, an animal, a subject. Positions in millimetres (a cell is 1,000): `x` is
// the body's centre, `y` the bottom of the cell its feet are in (sim/world.ts). Mass in grams sets its size; heat
// in tenths of a °C. It carries SPEC 8.2's stats, its species' at the start (content/species.ts); what a body can
// do reads only these numbers. Its harm changes only through `hurt` and `heal` (sim/harm.ts).
//
// No field says what a principle or modifier is or did: render/ and ui/ read bodies freely and must learn nothing
// dealt from them (SPEC 18.6). What a device did shows only as what changed (mass, speed, ...), as the eye sees it.

import { SPECIES, type SpeciesId } from '../content/species.ts';

/** What a body is doing. `down` is lying where it fell: down, or dead (sim/harm.ts). */
export type Motion = 'still' | 'walk' | 'climb' | 'fall' | 'sleep' | 'down';
/**
 * Where a body is kept: free (the scientist), in the rat rack, the pen, the test chamber, loose in the base, or
 * carried (a small body in the scientist's hand, which nothing else moves).
 */
export type Place = 'free' | 'rack' | 'pen' | 'chamber' | 'loose' | 'carried';

export interface Body {
  id: number;
  species: SpeciesId;
  /** Its number: Rat 3, Specimen 1; 0 for the scientist. */
  num: number;
  x: number;
  y: number;
  facing: -1 | 1;
  motion: Motion;
  /** Grams: its body, which sets its size. */
  mass: number;
  /** Grams: what a scale reads. */
  scaleMass: number;
  /** Grams it can lift. */
  strength: number;
  speed: number;
  /** Senses, 0 to 10 each. */
  sight: number;
  hearing: number;
  smell: number;
  wits: number;
  /** 0 to 10: a fighter breaks at harm 10 × its nerve (SPEC 16.1). */
  nerve: number;
  temper: number;
  heat: number;
  /** The heat it can live in, tenths of a °C. */
  heatMin: number;
  heatMax: number;
  /** Harm points a blow: what its natural weapon adds, and what its armour takes off (SPEC 16.1). */
  weapon: number;
  armour: number;
  /** 0 to 100 (SPEC 7.7). Changed only by `hurt` and `heal` (sim/harm.ts). */
  harm: number;
  /**
   * The id of the body whose mind this one holds: its own, unless swapped (SPEC 7.7). A swapped pair hold each
   * other's ids here and have exchanged wits, temper, and nerve; nothing else of them changes.
   */
  mind: number;
  place: Place;
  asleep: boolean;
  heldFast: boolean;
  unseen: boolean;
  /** The tick it last took harm, or null: a body down rises 2 game hours after it (sim/harm.ts). */
  hurtAt: number | null;
  /** Where the fall under way began (its `y`, mm), or null when not falling: the drop sets the harm (sim/walk.ts). */
  fallFrom: number | null;
  /** Its part in a fight (sim/fight.ts), what the screens read to draw one. */
  fight: Fight;
  /** Crawling: an upright body under a ceiling lower than it, at a quarter pace (sim/walk.ts). For the screens. */
  crawl: boolean;
  /** Bolting until this tick, after breaking out of the chamber (sim/minds.ts), or null. */
  boltUntil: number | null;
}

/**
 * A body's part in a fight (SPEC 16.1), plain for the screens: a lunge for `strike` (its target, at its tick), the
 * outline flashing at `hitAt`, a broken fighter turning to run. Down is the body's `motion` (sim/harm.ts).
 */
export interface Fight {
  /** The body that last struck at it, hit or miss: it strikes back at that one first. Null if none has. */
  struckBy: number | null;
  /** Its last strike: the tick, the body struck at, and whether it hit. Null if it has struck none. */
  strike: { tick: number; target: number; hit: boolean } | null;
  /** The tick it was last hit, or null. */
  hitAt: number | null;
  /** Broken (SPEC 16.1): it strikes no more and runs from what struck it, until it mends below 10 × its nerve. */
  broken: boolean;
}

/** A body of a species at its natural numbers, feet in cell (cx, cy), facing east. */
export function makeBody(id: number, species: SpeciesId, num: number, cx: number, cy: number, place: Place): Body {
  const sp = SPECIES[species];
  return {
    id,
    species,
    num,
    x: cx * 1000 + 500,
    y: (cy + 1) * 1000,
    facing: 1,
    motion: 'still',
    mass: sp.mass,
    scaleMass: sp.mass,
    strength: sp.strength,
    speed: sp.speed,
    sight: sp.sight,
    hearing: sp.hearing,
    smell: sp.smell,
    wits: sp.wits,
    nerve: sp.nerve,
    temper: sp.temper,
    heat: sp.heat,
    heatMin: sp.heatMin,
    heatMax: sp.heatMax,
    weapon: sp.weapon,
    armour: sp.armour,
    harm: 0,
    mind: id,
    place,
    asleep: false,
    heldFast: false,
    unseen: false,
    hurtAt: null,
    fallFrom: null,
    fight: { struckBy: null, strike: null, hitAt: null, broken: false },
    crawl: false,
    boltUntil: null,
  };
}

/** The cell a body's feet are in. At rest that is row y ÷ 1,000 − 1; between rows, the row its feet reach into. */
export function feetCell(b: Body): { x: number; y: number } {
  return { x: Math.floor(b.x / 1000), y: Math.floor((b.y - 1) / 1000) };
}

/**
 * Whole cells a length of `mm` at natural mass takes at `mass` (SPEC 8.2): the length grows by the cube root of
 * mass over natural mass, rounded up. Worked in whole centimetres, as a comparison of cubes, so no root is taken.
 */
function cellsFor(mm: number, mass: number, natural: number): number {
  const cm = Math.ceil(mm / 10);
  const want = cm * cm * cm * mass;
  let c = 1;
  while (c * c * c * 1_000_000 * natural < want) c++;
  return c;
}

/** Is a length of `mm` at natural mass under half a metre at `mass`? */
function underHalfMetre(mm: number, mass: number, natural: number): boolean {
  const cm = Math.ceil(mm / 10);
  return cm * cm * cm * mass < 125_000 * natural;
}

/**
 * A body's box in whole cells from its species and mass (SPEC 8.2): `w` along its length, `h` its height. A body
 * under half a metre both ways shares a cell (four to a cell): its box is 1 by 1 and `shares` is true.
 */
export function boxOf(species: SpeciesId, mass: number): { w: number; h: number; shares: boolean } {
  const sp = SPECIES[species];
  if (underHalfMetre(sp.length, mass, sp.mass) && underHalfMetre(sp.height, mass, sp.mass)) return { w: 1, h: 1, shares: true };
  return { w: cellsFor(sp.length, mass, sp.mass), h: cellsFor(sp.height, mass, sp.mass), shares: false };
}

/** One cell wide, not sharing a cell: what a ladder or a station takes, with hands (SPEC 7.1, 8.3). */
export function oneCellWide(b: Body): boolean {
  const box = boxOf(b.species, b.mass);
  return !box.shares && box.w === 1;
}
