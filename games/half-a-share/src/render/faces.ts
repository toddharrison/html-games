// The party's faces (SPEC 12.7, 12.8): Aldith, Bram, and Ivaine looking out at the hireling, each plainly the person
// their figure in the Deep is, and anyone else a recipe names. A face is made, not written out whole: a recipe
// (content/faces: the three's, or a person's from a seed) names a build, the parts set on it, and the colours, and
// `@html-games/faces` puts them together: the parts' shapes laid down in their order, the one dark line worked out
// round the outside of the whole, and the brows, eyes, and mouth set in for what the face shows. So the face lives:
// it glances left and right, blinks, flinches when struck, sets itself for a fight, speaks its order, and bleeds by
// its worst wound. Mood is in the brows, the lids, and the line of the mouth, as a face shows it. Every pixel is one
// a part's rows wrote (content/faces), or the skin painted under a feature from the head's own colour; nothing is a shape
// call, and nothing is scaled.
// What this file holds is the game's: which of a part's pictures shows in each state, and the time each face keeps.
//
// A face is painted as under a soft, even light from the front. The light on it is the light library's
// (`lightSprite`), from `faceRelief`: how far each pixel stands toward the viewer, how wet or polished it is, and the
// pixels of each open eye that catch a light in the dark, and what is steel (it takes a light's brightness and little
// of its tint); `catchlights` says where each open eye catches the strongest light. What a face shows is a `Face`,
// worked out from the state by ui/strips.ts.

import { faceOf, type Head, headOf, pixelsOf, type Recipe, type RGB, type Written } from '@html-games/faces';
import { reliefOf } from '@html-games/faces/relief';
import type { Grade } from '../content/body.ts';
import { type FaceInk, SHAPE } from '../content/faces/colours.ts';
import { FACES, KNOCK, THREE } from '../content/faces/index.ts';
import { STRIP_LOOK } from '../content/light.ts';
import type { Tone, Who } from '../content/party.ts';
import type { Seeing } from '../sim/light.ts';
import { type Marks, show } from './bearer.ts';
import { rollAt } from './noise.ts';

/** A face's size in art pixels (the set's: 36 square): the canvas `drawFace` is given is exactly this. */
export const FACE_ART = { w: FACES.w, h: FACES.h } as const;

/** What a face shows. */
export interface Face {
  /** The body's id: its own time for blinking and glancing. */
  id: number;
  who: Who;
  /** Gone up out of the Deep: nothing is drawn. */
  up: boolean;
  /** What they think of the hireling. */
  mood: Tone;
  /** How well they see now: the light on the face is the library's, by where they stand; this is for whoever wires it. */
  seeing: Seeing;
  /** Their wounds and bindings now, and the worst of them (0: none). */
  marks: Marks;
  pain: Grade | 0;
  /** In a fight, as the hireling sees it now: jaw set, brows down, eyes ahead, over the mood. */
  fight: boolean;
  /** How many times they have taken a wound: when it goes up, the face flinches for a moment. */
  struck: number;
  down: boolean;
  cold: boolean;
  dead: boolean;
  /** Theirs is the order standing: looking straight out, speaking. */
  speaks: boolean;
  /**
   * Who they are to look at: when present it is the person drawn, and `who` is not read for the picture; when absent
   * the person is `THREE[who]` (content/faces).
   */
  look?: Recipe;
}

/** A head as made from a recipe, and its colours gone pale (a grave wound) and dead. */
interface Worn {
  head: Head;
  wan: RGB[];
  dead: RGB[];
}

/**
 * A person as made once from their recipe: the head at rest; the head while a wound is bound, which is the same but
 * for headgear with no binding of its own (the band), taken off so the linen round the brow goes on in its place; and
 * which way a blow knocks the head, 1 to the picture's right. (Nothing taken off moves the outline: what can come off
 * is laid onto what is there.)
 */
interface Person {
  rest: Worn;
  bound: Worn;
  knock: number;
}

const people = new WeakMap<Recipe, Person>();

function wornOf(recipe: Recipe): Worn {
  const head = headOf(FACES, recipe);
  const { ashen, wan, blanch, dead } = STRIP_LOOK;
  const light = (c: RGB) => c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
  return {
    head,
    // Pale: each step of skin toward ash of its own lightness, a little lighter, so every skin loses its colour
    // and none is repainted as another.
    wan: head.rgb.map((c, i) => {
      if (!(head.inks[i] as FaceInk).wan) return c;
      const k = (light(c) / light(ashen)) * blanch;
      return c.map((v, j) => v + (ashen[j]! * k - v) * wan);
    }),
    dead: head.rgb.map((c) => c.map((v) => (v + (light(c) - v) * dead.grey) * dead.dark)),
  };
}

/** The person `f` is, made the first time their recipe is seen (by the recipe itself: the same object, the same head). */
function personOf(f: Pick<Face, 'who' | 'look'>): Person {
  const recipe = f.look ?? THREE[f.who];
  let s = people.get(recipe);
  if (!s) {
    const rest = wornOf(recipe);
    const { headgear: _, ...parts } = recipe.parts;
    const off = recipe.parts.headgear !== undefined && !rest.head.shows.headgear?.band;
    s = { rest, bound: off ? wornOf({ ...recipe, parts }) : rest, knock: KNOCK[recipe.parts.build ?? ''] ?? 0 };
    people.set(recipe, s);
  }
  return s;
}

/** The head `f` shows as it is now: with a wound bound, the head that takes the linen. */
const wornFor = (f: Face, s: Person): Worn => (worst(f.marks, 'bound') ? s.bound : s.rest);

/** What keeps `look` from being a whole face, each in a few plain words; empty when it is whole. */
export function faultsOf(look: Recipe): string[] {
  return [...personOf({ who: 'aldith', look }).rest.head.faults];
}

/** What moves on a face from frame to frame: a blink, a glance (-1 to the picture's left, 1 to its right), a flinch, the speaker's mouth open. */
interface Moment {
  blink: boolean;
  glance: -1 | 0 | 1;
  flinch: boolean;
  saying: boolean;
}

/** The face at rest: what `faceRelief` is the shape of. */
const REST: Moment = { blink: false, glance: 0, flinch: false, saying: true };

const worst = (marks: Marks, of: 'open' | 'bound'): Grade | 0 => Math.max(0, ...Object.values(marks).map((m) => m[of])) as Grade | 0;

/**
 * A face put together for what it shows (the knocked head `aside` a pixel, sunk lower when down): each a kind of part
 * and one of the pictures its part has by name, a later one over an earlier. The eyes, looking where they look, under
 * the lids of the mood; the brows and the mouth of the mood. A fight is over the mood (brows down, eyes narrowed, the
 * jaw set); speaking is over both at the mouth; a flinch is over all three (eyes screwed up, teeth bared). Out cold or
 * dead: brows at rest, eyes shut, the mouth slack. Over the brows, what a mark lays across them (`brow`: the scar's
 * gap); over the mouth, what facial hair shows for that mouth, by the same name. By the worst wound: an eye swelling at a wound, swollen shut at a
 * grave one; blood by the worst still open (each grade's more: the build's); the linen over it, stained by the worst
 * bound (what is on the head says where linen goes: a cap's down the side from under it, else the hair's or, on a
 * bare head, the build's round the brow; a band comes off for it).
 */
function write(f: Face, s: Person, now: Moment, aside = 0): Written {
  const { head } = wornFor(f, s);
  const out = f.cold || f.dead;
  const flinch = now.flinch && !out;
  const look = flinch ? 'flinch' : f.fight && !out ? 'fight' : f.mood;
  const showing: [string, string][] = [
    ['eyes', now.glance < 0 ? 'left' : now.glance > 0 ? 'right' : 'ahead'],
    ['eyes', out || now.blink ? 'shut' : look === 'flinch' ? 'screwed' : look],
  ];
  if (f.pain >= 2) showing.push(['eyes', f.pain === 3 ? 'sealed' : 'puffed']);
  // The mouth, and over it what facial hair does for the same mouth (a moustache's ends lifted by a smile).
  const mouth = out ? 'slack' : flinch ? 'flinch' : f.speaks ? (now.saying ? 'speak' : 'half') : look;
  showing.push(['brows', out ? 'plain' : look], ['marks', 'brow'], ['mouth', mouth], ['facial hair', mouth]);
  for (let g = 1; g <= worst(f.marks, 'open'); g++) showing.push(['build', `blood${g}`]);
  // The linen is what is on the head's to place (a cap; else the hair); a bare head's own.
  const bound = worst(f.marks, 'bound');
  const linen = (['headgear', 'hair'] as const).find((kind) => head.shows[kind]?.band) ?? 'build';
  if (bound) showing.push([linen, 'band']);
  for (let g = 1; g <= bound; g++) showing.push([linen, `stain${g}`]);
  return faceOf(head, showing, aside, sunkOf(f));
}

/** Rows a face sits lower by. */
const sunkOf = (f: Face) => (f.down || f.dead ? STRIP_LOOK.sunk : 0);

/** When each face last flinched: the count of wounds it had then (`Face.struck`), and the frame time it went up. */
const flinches: Record<number, { struck: number; at: number }> = {};

/** True for `STRIP_LOOK.flinch` ms from the first frame a face is drawn with `struck` gone up; a count gone down is a new run. */
function flinching(f: Face, t: number): boolean {
  const was = flinches[f.id];
  if (!was || f.struck < was.struck) flinches[f.id] = { struck: f.struck, at: Number.NEGATIVE_INFINITY };
  else if (f.struck > was.struck) flinches[f.id] = { struck: f.struck, at: t };
  return t - flinches[f.id]!.at < STRIP_LOOK.flinch;
}

/**
 * A face's pixels as under a soft, even light from the front: RGBA, `FACE_ART` in size, row by row from the top left.
 * Every pixel of the head and what they wear is opaque, every other clear; all clear for someone gone up. `t` is the
 * page's frame time (ms): each blinks and glances aside in their own time, the speaker's mouth works, and a face
 * whose `struck` has gone up since it was last drawn flinches for a moment, the head knocked a pixel aside. `calm`
 * stills all of it (the speaker's mouth open): the same picture every frame. With a grave wound, pale; dead, grey and
 * still.
 */
export function facePixels(f: Face, t: number, calm: boolean): Uint8ClampedArray {
  if (f.up) return new Uint8ClampedArray(FACE_ART.w * FACE_ART.h * 4);
  const s = personOf(f);
  const worn = wornFor(f, s);
  return pixelsOf(writtenAt(f, s, t, calm).face, f.dead ? worn.dead : f.pain === 3 ? worn.wan : worn.head.rgb);
}

/**
 * Where each open eye catches the light at `t`, as `facePixels` draws it then: one pixel of its iris (index row by row
 * from the top left), on its highest row that shows, at its left (`side` -1, the picture's left), its right (1), or
 * its middle (0: of a two-pixel iris, the one nearer the nose). None for an eye shut, screwed up, or swollen shut, out
 * cold, or dead; none for someone gone up. The light itself is the caller's.
 */
export function catchlights(f: Face, t: number, calm: boolean, side: -1 | 0 | 1): number[] {
  if (f.up || f.cold || f.dead) return [];
  const s = personOf(f);
  const { face, knock } = writtenAt(f, s, t, calm);
  const { w, h } = face;
  const out: number[] = [];
  // Each eye from its lash line's left end: the column its four pixels start at, and which way the nose is.
  for (const [slot, first, inner] of [['eye.left', 1, 1], ['eye.right', 0, -1]] as const) {
    const at = s.rest.head.slots[slot];
    if (!at) continue;
    for (let y = at[1] + 1 + sunkOf(f); y <= at[1] + 2 + sunkOf(f) && y < h; y++) {
      const iris = [0, 1, 2, 3].map((k) => at[0] + first + k + knock).filter((x) => x >= 0 && x < w && face.inks[face.top[y * w + x]!]!.ramp === 'eyes');
      if (!iris.length) continue;
      out.push(y * w + (side < 0 ? iris[0]! : side > 0 ? iris[iris.length - 1]! : inner > 0 ? iris[iris.length - 1]! : iris[0]!));
      break;
    }
  }
  return out;
}

/** The face put together for frame time `t` (`facePixels`), and how far a flinch knocks it aside. */
function writtenAt(f: Face, s: Person, t: number, calm: boolean): { face: Written; knock: number } {
  const flinch = flinching(f, t) && !calm && !f.cold && !f.dead;
  const own = (k: number) => rollAt(f.id, 0, k);
  const every = STRIP_LOOK.blink.every * (0.7 + 0.6 * own(60));
  const blink = !calm && (t + every * own(61)) % every < STRIP_LOOK.blink.lasts;
  // A glance aside now and then, each in their own time; never when speaking, in a fight, or calm.
  const each = STRIP_LOOK.glance.every * (0.7 + 0.6 * own(62));
  const turn = Math.floor((t + each * own(63)) / each);
  const aside = rollAt(f.id, turn, 64);
  const glancing = !calm && !f.speaks && !f.fight && (t + each * own(63)) % each < STRIP_LOOK.glance.lasts;
  const glance = !glancing || aside >= 0.6 ? 0 : aside < 0.3 ? -1 : 1;
  const saying = calm || Math.floor(t / STRIP_LOOK.speak + f.id) % 2 === 0;
  const knock = flinch ? s.knock : 0;
  return { face: write(f, s, { blink, glance, flinch, saying }, knock), knock };
}

/**
 * Draw one face into a canvas exactly `FACE_ART` in size, in place of whatever was there (`facePixels`); nothing for
 * someone gone up.
 */
export function drawFace(g: CanvasRenderingContext2D, f: Face, t: number, calm: boolean): void {
  show(g, { ...FACE_ART, rgba: facePixels(f, t, calm) });
}

/**
 * A face's shape for the light (the light library's `lightSprite`), each `FACE_ART` in size, row by row from the top
 * left, pixel for pixel with `drawFace`. `height`: how far each pixel stands toward the viewer, in art pixels; 0 where
 * there is no face. The head is one round form that follows its own outline (so a light's edge follows the head, not
 * a line down its middle): steep at its edge, level across its middle, the hair and the cap standing proud of the
 * skin; on it, the swells and hollows each part brings, written out a step a pixel (the build's brow shelf, sockets,
 * cheekbones, and chin; the nose standing well off the face; the lips), then eased once so they turn the light over a
 * pixel or two (a scar and a burn lie level with the skin: paler, and shinier); the neck and the hair behind the jaw
 * lie flat and low, so the jaw and chin round off over them; what they wear is a lower round of its own, the dark
 * line lowest. `gloss`, 0 dry to 1: the eyes wet, steel and mail bright, a burn's shine, a little on skin, none on
 * cloth, hair, or linen. `glint`: 1 on one white pixel of each open eye, the only pixels to show in the dark; none
 * when the eyes are shut (out cold, a grave hurt's swollen eye) or dead. `metal`: the light library's marking,
 * `FACE_LIGHT.steel` on the steel cap and mail (they take a light's brightness and little of its tint), 0 elsewhere.
 * It is the face at rest, looking ahead: a blink, a glance, and a flinch aren't in it. The numbers are content/faces's
 * (`SHAPE`, and each ink's own); the working out is `@html-games/faces/relief`.
 */
export function faceRelief(f: Face): { height: Float32Array; gloss: Float32Array; glint: Uint8Array; metal: Float32Array } {
  const { w, h } = FACE_ART;
  if (f.up) return { height: new Float32Array(w * h), gloss: new Float32Array(w * h), glint: new Uint8Array(w * h), metal: new Float32Array(w * h) };
  const out = reliefOf(write(f, personOf(f), REST), SHAPE);
  if (f.dead) out.glint.fill(0);
  return out;
}
