// The Deep's tiles and the placeholder level's numbers (SPEC 8.1, 8.7). Each kind says whether it stops light, how
// much light it throws back (pale and wet rock more, SPEC 9.1), whether it can be walked, and whether it shines like
// water. Numbers marked (tuning) are first guesses.

export const KIND = {
  rock: 0,
  floor: 1,
  gallery: 2,
  water: 3,
  rimstone: 4,
  column: 5,
  stalagmite: 6,
  flowstone: 7,
  crystal: 8,
  rubble: 9,
} as const;

export interface KindInfo {
  name: string;
  opaque: boolean;
  walk: boolean;
  /** Percent of the light falling on it thrown back (tuning). */
  reflect: number;
  /** 0–255: how much it shines like water in the drawing. */
  water: number;
}

/** By kind number. */
export const KINDS: readonly KindInfo[] = [
  { name: 'rock', opaque: true, walk: false, reflect: 25, water: 0 },
  { name: 'floor', opaque: false, walk: true, reflect: 20, water: 0 },
  { name: 'gallery', opaque: false, walk: true, reflect: 12, water: 0 },
  { name: 'water', opaque: false, walk: false, reflect: 45, water: 255 },
  { name: 'rimstone', opaque: false, walk: true, reflect: 50, water: 60 },
  { name: 'column', opaque: true, walk: false, reflect: 55, water: 0 },
  { name: 'stalagmite', opaque: false, walk: false, reflect: 40, water: 0 },
  { name: 'flowstone', opaque: true, walk: false, reflect: 65, water: 0 },
  { name: 'crystal', opaque: true, walk: false, reflect: 60, water: 0 },
  { name: 'rubble', opaque: false, walk: true, reflect: 15, water: 0 },
];

/** Bits of a tile's `detail`: what is on it, drawn, and some of it in the way. */
export const DETAIL = {
  /** A timber set: two posts and a cap across the gallery. */
  timber: 1,
  /** Rails along the gallery floor. */
  rail: 2,
  /** A cart left on the rails, full: in the way. */
  cart: 4,
  /** Ore showing in the rock. */
  vein: 8,
  /** Soda straws hanging from the ceiling over the tile. */
  straws: 16,
} as const;

/** The placeholder level (M0): its size and the numbers of its rule (all tuning). */
export const LEVEL = {
  w: 64,
  h: 40,
  /** The chamber's half-widths, east-west and north-south, in tiles. */
  chamberRx: [8, 11],
  chamberRy: [5, 7],
  /** How far the joints' dissolving pushes the chamber's edge out (percent of its radius squared). */
  jointLobe: 25,
  /** How ragged the chamber's edge is (percent either way). */
  ragged: 35,
  /** Tubes along the joints out of the chamber, in tiles. */
  tube: [6, 14],
  /** The pool's share of the chamber, percent. */
  pool: [8, 13],
  /** How far above the water a floor tile by the pool may still get a rimstone lip. */
  rimBand: 6,
  /** Out of 100, for a floor tile on a joint in the chamber: a column, a stalagmite, soda straws. */
  column: 4,
  stalagmite: 14,
  straws: 30,
  /** The adit's length to the vein, in tiles. */
  adit: [6, 12],
  /** A timber set every this many tiles. */
  timberEvery: 3,
  /** The stope's length along the vein and its depth off it. */
  stopeLong: [4, 7],
  stopeDeep: [3, 4],
  /** Glow-worms: within this many tiles of the water, at least this far from the breakthrough's draught. */
  wormWater: 4,
  wormStill: 7,
  /** Out of 100, the chance a tile in their reach has any. */
  wormChance: 55,
} as const;
