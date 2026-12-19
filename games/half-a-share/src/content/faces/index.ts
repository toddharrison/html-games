// The faces' content (SPEC 12.8): the parts the faces are made from, by kind; the three's recipes; and a person from
// a seed. Which part fits which build is each part's own word (aldith.ts, bram.ts, ivaine.ts, eyes.ts; the heads
// drawn since the three are each in a file of their own, oval.ts and square.ts; what a part whole on every head
// lists is heads.ts): the builds it lists, or the seam it was drawn on (a build's `crown` for hair and headgear, its
// `jaw` for dress; headgear lies over whatever hair there is), and what it is never on a face with. The putting together and the rule are `@html-games/faces`.

import { makeRng } from '@html-games/core';
import { type FaceSet, fits, type Part, pickPerson, type Recipe } from '@html-games/faces';
import type { Who } from '../party.ts';
import { AGE } from './age.ts';
import { ALDITH, ALDITH_RECIPE } from './aldith.ts';
import { BRAM, BRAM_RECIPE } from './bram.ts';
import { CAST } from './cast.ts';
import { EDGE, INKS, RAMPS } from './colours.ts';
import { EYES } from './eyes.ts';
import { FACIAL } from './facial.ts';
import { BROWS, MOUTH } from './features.ts';
import { HAIR } from './hair.ts';
import { IVAINE, IVAINE_RECIPE } from './ivaine.ts';
import { NOSE } from './nose.ts';
import { OVAL, OVAL_PLAIN } from './oval.ts';
import { SQUARE, SQUARE_PLAIN } from './square.ts';

// The order they go on. Facial hair before the marks, so stubble lies under a mole or a scar; a moustache and a
// beard say a nearer layer (1) and lie over the marks and what is worn, and the hair in front and headgear, in that
// layer too and later kinds, lie over them. The cast straight after the build: it is the head's own skin drawn
// another way, and everything a face has lies over it as over the head.
const ORDER = ['build', 'cast', 'ears', 'nose', 'facial hair', 'marks', 'dress', 'hair', 'headgear', 'brows', 'eyes', 'mouth'] as const;
/** The kinds that are not cut from the three: the eyes, facial hair, and the cast of a head. */
const SHARED: Record<string, Record<string, Part>> = { eyes: EYES, 'facial hair': FACIAL, cast: CAST };
/** The parts drawn since the three that are nobody's and go with theirs: more heads of hair, another nose, brows, a mouth. */
const SINCE: Record<string, Record<string, Part>> = { hair: HAIR, nose: NOSE, brows: BROWS, mouth: MOUTH };
/** The parts of a kind: the marks of age first, so every other mark lies over a hollow cheek or a line. */
const partsOf = (kind: string): Record<string, Part> => SHARED[kind] ?? { ...(kind === 'marks' ? AGE : {}), ...ALDITH[kind], ...BRAM[kind], ...IVAINE[kind], ...OVAL[kind], ...SQUARE[kind], ...SINCE[kind] };

/**
 * The game's faces: 36 art pixels square. The four rows over every head are room for what stands over it (SPEC 12.8,
 * "The heads"): the skull's line is on row 4, so a knot has rows 1 to 3 and its own line on row 0. The two columns at
 * each side keep the head in the middle. Every part is placed for this size (the faces were 32 square through the
 * seventh round: each part sits two columns right and four rows down of where it was then).
 */
export const FACES: FaceSet = {
  w: 36,
  h: 36,
  kinds: ORDER,
  marks: 'marks',
  // A head is whole with no hair, no headgear, and no facial hair, each chosen apart (SPEC 12.8): one person in six
  // from a seed has no hair, three in four wear nothing on their head, and six in ten are clean-shaven (provisional);
  // the rest the cap or the band, alike, and stubble, a moustache, or a beard, alike. And with no cast: the head as
  // it was drawn, which one person in two keeps (provisional: the guide by sex waits, SPEC 12.8).
  without: { cast: [1, 2], 'facial hair': [6, 10], hair: [1, 6], headgear: [3, 4] },
  parts: Object.fromEntries(ORDER.map((kind) => [kind, partsOf(kind)])),
  inks: INKS,
  line: EDGE,
  ramps: RAMPS,
};

/** Every kind of part (SPEC 12.8), the build first, with the ids of its parts. */
export const KINDS: readonly { kind: string; parts: readonly string[] }[] = ORDER.map((kind) => ({ kind, parts: Object.keys(FACES.parts[kind]!) }));

/** Aldith's, Bram's, and Ivaine's recipes. */
export const THREE: Record<Who, Recipe> = { aldith: ALDITH_RECIPE, bram: BRAM_RECIPE, ivaine: IVAINE_RECIPE };

/**
 * Each build's own person, to try parts on and to look a build over by: the one of the three drawn on it, or, on a
 * head drawn since, a plain person who is nobody (the three stay three).
 */
export const OWN: Record<string, Recipe> = { lean: ALDITH_RECIPE, heavy: BRAM_RECIPE, fine: IVAINE_RECIPE, oval: OVAL_PLAIN, square: SQUARE_PLAIN };

/** Which way a blow knocks a head of each build, away from the side a hurt shows on: 1 to the picture's right. */
export const KNOCK: Record<string, number> = { lean: 1, heavy: 1, fine: -1, oval: -1, square: 1 };

/** Each mark that goes on a person is on one in this many (the marks of age as the rest; provisional): so about one in four has none. */
export const MARK_ODDS = [1, 5] as const;

/** Whether the fit rule lets `part` of `kind` go on `build`, by list or by seam (what never goes together is `refused`'s, of a whole recipe). */
export function fitOf(kind: string, part: string, build: string): boolean {
  return fits(FACES, kind, part, build);
}

/** For looking at only: `build`'s own person (`OWN`) with `part` in place of theirs of `kind` (a mark: added), whether the rule allows it or not. */
export function tryOn(build: string, kind: string, part: string): Recipe {
  const own = OWN[build] ?? { parts: { build }, marks: [], colours: {} };
  if (kind !== FACES.marks) return { parts: { ...own.parts, [kind]: part }, marks: [...own.marks], colours: { ...own.colours } };
  // Their marks and this one, in the set's order (a mark that isn't one goes last, for the faults to name).
  const marks = Object.keys(FACES.parts[kind]!).filter((id) => id === part || own.marks.includes(id));
  if (!marks.includes(part)) marks.push(part);
  return { parts: { ...own.parts }, marks, colours: { ...own.colours } };
}

/** A person from `seed`: the same seed, the same recipe, the build's measures within their `pick`. */
export function personFrom(seed: string): Recipe {
  return pickPerson(FACES, makeRng(seed, 'face'), MARK_ODDS);
}
