// What the record of the three faces is taken of (tests/three-faces.test.ts, and record.ts beside this), in the
// order it is taken: the recorder and the test both walk `CASES` and make the very calls `take` makes, in this order,
// with these ids. The order matters: a face's flinch is remembered inside render/faces.ts by `Face.id`, moved by
// every call to `facePixels` and `catchlights`, so the same calls in another order give other pictures.
//
// Taken through the public functions only (`facePixels`, `catchlights`, `faceRelief`, with a `Face` that names
// `who`), so it holds whatever the insides become. Two sorts of case:
// - Still (calm, at time 0): every state a face has crossed with every other (each mood, a fight, speaking, pain 0
//   to 3, the worst open wound 0 to 3, the worst bound wound 0 to 3, down, out cold, dead: 6144 a person), and gone up
//   alone and over all of it, and wounds in several places at once (the worst of them shows). Each takes the paint,
//   the catchlights on each side, and the relief (height, gloss, glint, metal).
// - Moving (not calm, a frame every 1000/60 ms as a page draws them): runs of frames in sixteen states, in each of
//   which the count of wounds goes up (a flinch), up again, down (a new run: no flinch), and up once more. The plain
//   run is 24 s long, long enough for each of the three to blink and to glance each way, and has a calm stretch in
//   it with a wound taken during it; the others are 8 s, each with a blink and the speaker's two mouths. Each frame
//   takes the paint and the catchlights on each side.
// The ids are the three's body ids in a new game (1, 2, 3), so their blinks and glances fall as the game's do.

import type { Grade } from '../../../src/content/body.ts';
import type { Tone, Who } from '../../../src/content/party.ts';
import { catchlights, type Face, facePixels, faceRelief } from '../../../src/render/faces.ts';

/**
 * What the faces were last recorded from: the commit, and the round of work on top of it that changed the three on
 * purpose (the record is taken again at the end of each such round).
 */
export const COMMIT = "585b99d, with the face-maker's rounds through the ninth (the picture 36 square; the coats and the mail drawn out to its sides), uncommitted";

export const WHO: readonly Who[] = ['aldith', 'bram', 'ivaine'];
const ID: Record<Who, number> = { aldith: 1, bram: 2, ivaine: 3 };

/** One call of the record. */
export interface Case {
  who: Who;
  /** What the face shows, in words (for a failure). */
  state: string;
  face: Face;
  t: number;
  calm: boolean;
  /** Its relief is taken too (the still cases). */
  relief: boolean;
  /** The run of frames it is in (the moving cases), by its state. */
  run?: string;
}

/** What one case gives: the paint, the catchlights to the left, middle, and right, and the relief if taken. */
export interface Taken {
  paint: Uint8ClampedArray;
  catches: number[][];
  relief?: ReturnType<typeof faceRelief>;
}

/** The calls for one case, in their order. */
export function take(c: Case): Taken {
  const paint = facePixels(c.face, c.t, c.calm);
  const catches = ([-1, 0, 1] as const).map((side) => catchlights(c.face, c.t, c.calm, side));
  return c.relief ? { paint, catches, relief: faceRelief(c.face) } : { paint, catches };
}

/** A state as it is set: a wound in several places is a list of them. */
interface State {
  mood?: Tone;
  fight?: boolean;
  speaks?: boolean;
  pain?: Grade | 0;
  open?: Grade | 0;
  bound?: Grade | 0;
  down?: boolean;
  cold?: boolean;
  dead?: boolean;
  up?: boolean;
  /** Wounds by place, over `open` and `bound`. */
  places?: Partial<Record<keyof Face['marks'], [Grade | 0, Grade | 0]>>;
}

const NONE = { open: 0, bound: 0, bleeds: false } as const;

function faceOf(who: Who, st: State, struck: number): Face {
  const marks: Face['marks'] = { head: NONE, leftArm: NONE, rightArm: NONE, body: NONE, leftLeg: NONE, rightLeg: NONE };
  // An open wound to the body, a bound one to the left arm: only the worst of each is drawn.
  if (st.open) marks.body = { open: st.open, bound: 0, bleeds: true };
  if (st.bound) marks.leftArm = { open: 0, bound: st.bound, bleeds: false };
  for (const [place, [open, bound]] of Object.entries(st.places ?? {}) as [keyof Face['marks'], [Grade | 0, Grade | 0]][]) marks[place] = { open, bound, bleeds: open > 0 };
  return {
    id: ID[who],
    who,
    up: !!st.up,
    mood: st.mood ?? 'plain',
    seeing: 'well',
    marks,
    pain: st.pain ?? 0,
    fight: !!st.fight,
    struck,
    down: !!st.down,
    cold: !!st.cold,
    dead: !!st.dead,
    speaks: !!st.speaks,
  };
}

function named(st: State): string {
  const words = [
    st.mood && st.mood !== 'plain' ? st.mood : '',
    st.fight ? 'fight' : '',
    st.speaks ? 'speaks' : '',
    st.pain ? `pain ${st.pain}` : '',
    st.open ? `open ${st.open}` : '',
    st.bound ? `bound ${st.bound}` : '',
    st.places ? `wounds ${Object.entries(st.places).map(([p, [o, b]]) => `${p} ${o}/${b}`).join(', ')}` : '',
    st.down ? 'down' : '',
    st.cold ? 'out cold' : '',
    st.dead ? 'dead' : '',
    st.up ? 'gone up' : '',
  ].filter(Boolean);
  return words.join(', ') || 'plain';
}

const MOODS: readonly Tone[] = ['well', 'plain', 'sour'];
const GRADES: readonly (Grade | 0)[] = [0, 1, 2, 3];
const BOTH = [false, true] as const;

/** Every state still: the whole cross, then gone up, then several wounds at once. */
function stills(): State[] {
  const out: State[] = [];
  for (const mood of MOODS)
    for (const fight of BOTH)
      for (const speaks of BOTH)
        for (const pain of GRADES)
          for (const open of GRADES)
            for (const bound of GRADES)
              for (const down of BOTH)
                for (const cold of BOTH)
                  for (const dead of BOTH) out.push({ mood, fight, speaks, pain, open, bound, down, cold, dead });
  out.push({ up: true }, { up: true, mood: 'sour', fight: true, speaks: true, pain: 3, open: 3, bound: 3, down: true, cold: true, dead: true });
  out.push(
    { pain: 3, places: { head: [1, 0], body: [3, 0], leftLeg: [0, 2], rightArm: [0, 1] } },
    { pain: 2, places: { head: [2, 1], rightLeg: [1, 3] } },
    { pain: 1, mood: 'well', places: { leftArm: [1, 1], rightArm: [1, 1] } },
  );
  return out;
}

/** The moving runs: the state, and how long. */
const RUNS: readonly [State, number][] = [
  [{}, 24000],
  [{ mood: 'well' }, 8000],
  [{ mood: 'sour' }, 8000],
  [{ speaks: true }, 8000],
  [{ fight: true }, 8000],
  [{ fight: true, speaks: true }, 8000],
  [{ pain: 1, open: 1 }, 8000],
  [{ pain: 2, open: 2 }, 8000],
  [{ pain: 3, open: 3 }, 8000],
  [{ pain: 2, bound: 2 }, 8000],
  [{ pain: 3, bound: 3, mood: 'sour' }, 8000],
  [{ down: true }, 8000],
  [{ down: true, pain: 3, open: 3 }, 8000],
  [{ cold: true }, 8000],
  [{ dead: true, down: true }, 8000],
  [{ up: true }, 8000],
];

/** The count of wounds at `t` in a run: up at 2 s, again at 4 s, down to none at 5 s (a new run), up at 6 s; in the long run, up during the calm stretch, and once more at 16 s. */
function struckAt(t: number): number {
  if (t >= 16000) return 3;
  if (t >= 12500) return 2;
  return t < 2000 ? 0 : t < 4000 ? 1 : t < 5000 ? 2 : t < 6000 ? 0 : 1;
}

/** The long run's calm stretch. */
const calmAt = (t: number) => t >= 12000 && t < 13000;

function build(): Case[] {
  const out: Case[] = [];
  for (const who of WHO) for (const st of stills()) out.push({ who, state: named(st), face: faceOf(who, st, 0), t: 0, calm: true, relief: true });
  for (const who of WHO) {
    for (const [st, long] of RUNS) {
      const run = named(st);
      for (let k = 0; k * (1000 / 60) <= long; k++) {
        const t = (k * 1000) / 60;
        out.push({ who, state: run, face: faceOf(who, st, struckAt(t)), t, calm: calmAt(t), relief: false, run });
      }
    }
  }
  return out;
}

/** Every case of the record, in the order it is taken. */
export const CASES: readonly Case[] = build();
