// What a game writes down for its faces: the parts, the colours, and who a person is. All of it plain data.
//
// A part is written out a pixel a character, in rows. Four characters are the package's own: `.` nothing; `_` a
// place this part leaves for another to fill (a build's nose); `~` a place kept clear, where no line is drawn though
// the outline's rule would draw one; `!` a cut: whatever was laid there before this piece (further back, or by an
// earlier kind) is taken away, as hair that hangs down the side of a head leaves nothing of an ear standing out
// past it (a piece that `pares` takes away only what its own layer laid there). Every other character is an ink of the game's. A swell is written the same way in steps: `1` to `9` raise a pixel by that many steps, `a` to `f` sink it
// by one to six, `0` lays it level, `.` leaves what is there.
//
// Parts lie in layers. Every piece of a part's shape says how near it lies (`layer`, a whole number of the game's own
// choosing, 0 when it says nothing); the pieces of a face go down from the furthest back to the nearest, and within
// one layer in the order of the set's kinds, so where two overlap the nearer shows. A part may hold pieces in several
// layers (a head of hair: what hangs behind the head, and what falls in front of it). How many layers there are, and
// what each is for, is the game's.

/** A colour: red, green, blue, 0 to 255. Fractions are kept: a game's shades are rounded only when painted. */
export type RGB = readonly number[];

/** What one character of a part's rows is: its colour, and what it is like for the light. */
export interface Ink {
  /** Its colour is a step of one of the person's colours: the colour's name (`hair`) and the step's. */
  ramp?: string;
  step?: string;
  /** Or its colour is its own, the same on everyone. */
  rgb?: RGB;
  /**
   * Its colour is worked out from that one: red, green, and blue each times this (at most 255). So a colour can
   * follow a step of a person's own (lips, a scar, a bruise from their skin), whatever that person's colour is.
   */
  tint?: RGB;
  /**
   * Its colour is then taken part of the way to a step of another of the person's colours, `by` of the way, 0 to 1
   * (stubble: a shade of the skin that leans toward the hair's colour).
   */
  toward?: { ramp: string; step: string; by: number };
  /**
   * What becomes of what a part shows on a pixel made of this ink: by the character shown, the character set in its
   * place, or `.` for nothing (the pixel stays as it is). A character it doesn't name is set as it is. So a beard
   * may take a crease shown in skin as its own shade, and a lit cheek not at all.
   */
  takes?: Record<string, string>;
  /** What it is part of, for the shape: one of the forms the game's `Shape` names. */
  form: string;
  /** How far it stands proud of its form, in pixels (hair over skin, a cap's rim), or back from it. */
  lift?: number;
  /** Set into something else, how far it stands out of that (linen over skin, a swollen lid). */
  proud?: number;
  /** How wet or polished, 0 dry to 1. */
  gloss?: number;
  /** How much of a light's tint it sheds, as polished metal does, 0 to 1. */
  metal?: number;
  /** It catches a light even when almost none falls (the white of an open eye). */
  glint?: boolean;
  /** It is flesh: a feature may be set into it. */
  flesh?: boolean;
}

/** Rows set down with their top left at `at`, counted from the build's `slot` of that name, or from the picture's top left. */
export interface Piece {
  slot?: string;
  at: readonly [number, number];
  rows: readonly string[];
  /**
   * In a part's shape: how near it lies, a whole number, 0 when absent. A lower layer is further back (under 0,
   * behind the build's own pieces that say nothing); a piece lies over every piece of a lower layer, and over those
   * of its own layer that an earlier kind brings.
   */
  layer?: number;
  /**
   * In a part's shape: it is laid onto what is already there (a band round whatever head or hair is under it): a
   * pixel of it over nothing, when it is laid, is left out, so it takes the width of what it lies on and never moves
   * the outline.
   */
  onto?: boolean;
  /**
   * In a part's shape: its cuts (`!`) pare its own layer only. What was laid there in a layer further back is left
   * as it was (a jaw pared back shows the hair that hangs behind it); what its own layer laid there before it is
   * taken away.
   */
  pares?: boolean;
  /**
   * It is drawn for one shape of build: by seam, the values it is for. On a build with another value on a seam it
   * names (or without that seam) it is left out, in a shape, a swell, or what is shown, and that is no fault. So one
   * part may be drawn once for each jaw it goes on (a beard).
   */
  seams?: Record<string, readonly string[]>;
}

/**
 * A build's: how far a recipe may move some of its slots, by whole pixels. A recipe's value `v` moves each slot named
 * in `moves` by `v` times its pair, and everything set by that slot goes with it. The measure's name is the plain
 * words a page shows for it.
 */
export interface Measure {
  /** The least and the most a recipe may set, whole numbers, 0 within it. */
  range: readonly [number, number];
  /** The narrower range the seeded pick draws from, within `range`; absent, the pick leaves it at 0. */
  pick?: readonly [number, number];
  /** A slot's name to how many pixels right and down it moves for each step. */
  moves: Record<string, readonly [number, number]>;
}

/** One part: everything it brings to a face. */
export interface Part {
  /** The builds it fits (a build fits itself and lists none). */
  fits?: readonly string[];
  /** A build's: its seams, each by name, this build's value for it (the shape of its crown, the width of its jaw). */
  seams?: Record<string, string>;
  /** Any other part's: for each seam it names, the values it goes on. It fits a build that has one of them on every one. */
  fitsSeams?: Record<string, readonly string[]>;
  /** By kind (the marks' included), the ids it is never on a face with. Either one's saying so is enough. */
  notWith?: Record<string, readonly string[]>;
  /** A build's: the measures a recipe may set, by name. */
  measures?: Record<string, Measure>;
  /**
   * Any other part's: by a measure's name, the least and the most that measure may be on a face with this part (a
   * cap's rim keeps the brows from going higher). Narrower than the build's own range, or it says nothing.
   */
  within?: Record<string, readonly [number, number]>;
  /** Marks a person with this part always has (nothing lies under them). */
  needs?: readonly string[];
  /** A build's: where its features sit, by name. */
  slots?: Record<string, readonly [number, number]>;
  /** What is always there: it makes the head's shape, each piece in its layer. Within a layer a later kind's lies over an earlier's. */
  shape?: readonly Piece[];
  /** Its relief on the head's round form, in steps. */
  swells?: readonly Piece[];
  /** What it shows by name (a mood's mouth, a shut lid, blood, a binding): set onto what is already there, never past it. */
  shows?: Record<string, readonly Piece[]>;
  /** What it shows is set into flesh: a pixel of it that lands on anything else is a fault. */
  inFlesh?: boolean;
  /** Inks of its own, over the set's (what it is made of is the same on everyone: a coat's cloth). */
  inks?: Record<string, Ink>;
}

/** A game's faces: the size, the kinds of part and every part of each, the inks, and the colours a person may have. */
export interface FaceSet {
  w: number;
  h: number;
  /** Every kind, the build first, in the order they go on: within a layer, a later kind's shape lies over an earlier's. */
  kinds: readonly string[];
  /**
   * By kind, the kinds a face is whole without a part of (a head with no hair): leaving one out is no fault, and the
   * seeded pick leaves it out this often (`[n, d]`: n times in d; `[0, 1]` never).
   */
  without?: Record<string, readonly [number, number]>;
  /** The kind a person may have any number of. */
  marks: string;
  /** By kind, then by id. */
  parts: Record<string, Record<string, Part>>;
  inks: Record<string, Ink>;
  /** The dark line round the outside. */
  line: Ink;
  /** By colour (`skin`), then by ramp id, each step's colour. */
  ramps: Record<string, Record<string, Record<string, RGB>>>;
}

/**
 * Who a person is to look at, as plain JSON data that could sit in a save: one part's id for each kind they have a
 * part of, by the kind's name; their marks, any number; one ramp's id for each colour, by the colour's name; and, by
 * a measure's name, how many steps it moves the build's features (absent, or a name absent from it, is 0).
 */
export type Recipe = {
  parts: Record<string, string>;
  marks: string[];
  colours: Record<string, string>;
  measures?: Record<string, number>;
};

/**
 * A game's numbers for the relief (`@html-games/faces/relief`), in the picture's pixels. Each form by name: `base`
 * its height; `round`, it rises from its own edge as a round thing does, by `[how much, over how many pixels in]`;
 * `soft`, it takes the parts' swells and is eased once. `line` the dark line's height, `least` the least any pixel
 * of a face stands, `step` one step of a swell.
 */
export interface Shape {
  forms: Record<string, { base: number; round?: readonly [number, number]; soft?: boolean }>;
  line: number;
  least: number;
  step: number;
}
