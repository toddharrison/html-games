// A body (SPEC 8.2): the scientist, a rat, an animal, a subject. Positions in millimetres (a cell is 1,000): `x` is
// the body's centre, `y` the bottom of the cell its feet are in (sim/world.ts). Mass in grams sets its size; heat
// in tenths of a °C.
//
// No field says what a principle or modifier is or did: render/ and ui/ read bodies freely and must learn nothing
// dealt from them (SPEC 18.6). What a device did shows only as what changed (mass, speed, ...), as the eye sees it.

import { SPECIES, type SpeciesId } from '../content/species.ts';

export type Motion = 'still' | 'walk' | 'climb' | 'fall' | 'sleep';
/** Where a body is kept: free (the scientist), in the rat rack, the pen, the test chamber, or loose in the base. */
export type Place = 'free' | 'rack' | 'pen' | 'chamber' | 'loose';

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
  speed: number;
  temper: number;
  wits: number;
  heat: number;
  place: Place;
  asleep: boolean;
  heldFast: boolean;
  unseen: boolean;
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
    speed: sp.speed,
    temper: sp.temper,
    wits: sp.wits,
    heat: sp.heat,
    place,
    asleep: false,
    heldFast: false,
    unseen: false,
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
