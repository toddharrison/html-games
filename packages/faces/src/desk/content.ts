// What a game brings to the face desk: its parts and colours (its `FaceSet`, whose parts carry the fit rule and the
// builds' measures), its own people, its pick from a seed, the states a face can be in, its kinds of light, and how
// it paints, lights, and shapes a face. The desk itself (`desk.ts`, `ui.ts`) knows no game.

import type { FaceSet, Recipe } from '../index.ts';

/** A face as the desk asks for it: who, in which state (an option's id for each of the game's state axes), and when. */
export interface Look {
  /** A fresh object whenever anything about the face changes (a ramp's step included): a game may keep a person by it. */
  recipe: Recipe;
  state: Record<string, string>;
  /** Milliseconds since the page opened: what moves on a face moves by it. */
  t: number;
  /** Held still: the same picture every frame. */
  still: boolean;
}

/**
 * A light on the face: one of the game's kinds, `around` degrees round the face (0 in front of it, toward the viewer;
 * -90 at the picture's left, 90 at its right, 180 behind) and `far` away in the game's own measure.
 */
export interface DeskLight {
  kind: string;
  around: number;
  far: number;
}

/** Something with an id the desk hands back and the plain words it shows for it. */
export interface Named {
  id: string;
  label: string;
}

export interface FaceDeskContent {
  /** The game's slug: what the desk keeps in the browser is under it (`<slug>/face-desk`). */
  slug: string;
  title: string;
  /** The game's faces: every part, colour, and measure on the page comes from here, and the fit rule is its parts'. */
  set: FaceSet;
  /** Art pixels to a screen pixel, as the game plays a face. */
  played: number;
  /** What a face is seen on in the game (a CSS colour): the page's ground behind it. */
  ground: string;
  /** The game's own people, a click each. */
  people: readonly (Named & { recipe: Recipe })[];
  /** A person from a seed, as the game picks one: the same seed, the same recipe. */
  personFrom(seed: string): Recipe;
  /** The ways a face's state varies, each a choice of options (a mood; what they are doing; a hurt): the first option of each to start. */
  states: readonly (Named & { options: readonly Named[] })[];
  /** The game's kinds of light, each a choice beside the desk's own two: the paint alone, and the relief alone. */
  lights: readonly Named[];
  /** How far a light may be: least, most, the step, where it starts, and the measure's word (`tiles`). */
  far: { least: number; most: number; step: number; start: number; unit: string };
  /** The face's pixels as painted, RGBA, the set's size, row by row from the top left. */
  paint(look: Look): Uint8ClampedArray;
  /** The face's pixels lit by `light`, as the game lights a face. */
  lit(look: Look, light: DeskLight): Uint8ClampedArray;
  /** How far each pixel stands toward the viewer (the relief the light falls on); 0 where there is no face. */
  height(look: Look): Float32Array;
}
