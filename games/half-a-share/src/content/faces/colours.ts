// The faces' colours and what each is like for the light (SPEC 12.7, 12.8): the ramps a person's skin, hair, and eyes
// may be (Aldith's, Bram's, and Ivaine's own, and the first few more, to be tuned by eye on the face desk), the ink
// each character of a part's rows stands for, and the numbers of the relief. Drawing only; all tuning.
//
// The characters. Skin from `1` its highlight through `2` `3` `4` `5` to `6` deep shade, `7` a crease or a nostril;
// the neck under the chin `y` `Y`; a crease in skin `2` to `6` that step's key shifted, `@` `#` `$` `%` `^`. Hair `h`, dark `H`, light `j`, grey `g`, in the jaw's shadow behind it `D`; a brow
// `b` `B`. An eye's white `W`, in the lid's shade `w`, the white that catches a light `G`, its iris `i`, the lash
// line `p`; a bruised lid `e` `E`. Lips `L` upper and `l` lower, the mouth's inside `m`, teeth `t` `T`. A scar or a
// burn `z` `Z`; a wart or a mole `V` `M`; stubble `u` `U`, its bristle `P`, on a lit cheek `I`; a beard or a moustache `J` lit, `d`, `K` in shade, `Q`
// deepest. A linen band `f` `F`. The steel cap `c`, lit `v`, its
// shine `S`, shaded `s`, its rim's underside `C`. The coat `o`, shaded or stitched `O`, its edge `q` (each dress its
// own cloth: `cloth`); mail `a` `A`, and standing behind the jaw in its shade `k`. Blood `r` `R`; a binding `n` `N`,
// stained `x`.

import type { Ink, RGB, Shape } from '@html-games/faces';
import { FACE_LIGHT, FIGHT_LOOK } from '../light.ts';

const shade = (c: RGB, k: number): RGB => c.map((v) => Math.min(255, v * k));
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i]! - v) * k);

/**
 * The three's colours, the same on their figures in the Deep and their faces: skin and the dark line; each one's
 * coat; Aldith's and Ivaine's hair at the crown and behind it; Bram's steel cap and its shine. Written here once:
 * render/bodies.ts draws the figures from these (`SKIN`, `EDGE`, `LOOKS`).
 */
export const FIGURES = {
  skin: [214, 168, 134],
  edge: [12, 10, 12],
  coat: { aldith: [140, 64, 54], bram: [66, 88, 54], ivaine: [106, 118, 128] },
  hair: { aldith: [[86, 56, 38], [64, 42, 30]], ivaine: [[206, 178, 120], [176, 148, 96]] },
  steel: [[156, 158, 162], [214, 214, 212]],
} as const;

/** Skin in its seven steps: lighter toward yellow, darker toward a warm red-brown. */
const TONES: readonly RGB[] = [
  [1.13, 0],
  [1.05, 0],
  [0.97, 0.03],
  [0.86, 0.08],
  [0.74, 0.14],
  [0.6, 0.2],
  [0.42, 0.28],
].map(([k, warm]) => mix(shade(FIGURES.skin, k!), [104, 44, 48], warm!));

/** A head of hair's steps from its colour at the crown and behind it: lit, and in the jaw's shadow. */
const hair = ([h, H]: readonly [RGB, RGB]) => ({ h, H, j: shade(h, 1.2), D: shade(H, 0.55) });

/**
 * The colours a person may have, by colour and ramp, each a step's colour; every ramp of a colour has the same
 * steps, so any of them paints any part. A ramp written out here step by step, `[red, green, blue]` in whole numbers,
 * is the text the face desk copies a tuned ramp out as: paste one over another as it stands. All but the three's own
 * are provisional, to be tuned by eye on the desk.
 *
 * Skin, pale to dark: seven steps, and nothing else. What lies on skin (lips, a scar, a burn, stubble, a wart, a
 * mole, a bruised lid) has no colour of its own: each is one of these steps tinted (`INKS`), so it follows whatever
 * skin it is on. `weathered` is the three's, worked out from their figures' skin. Hair: its steps (`h` `H` `j`, `D` behind the jaw) and its brow (`b` `B`); `dark` is Aldith's and
 * `fair` Ivaine's, worked out from their figures' hair; `brown` has Bram's brows, the rest of it new. Eyes: the iris.
 */
export const RAMPS: Record<string, Record<string, Record<string, RGB>>> = {
  skin: {
    pale: { '1': [255, 226, 199], '2': [248, 210, 185], '3': [226, 190, 168], '4': [197, 163, 145], '5': [168, 136, 121], '6': [139, 108, 98], '7': [107, 78, 72] },
    weathered: Object.fromEntries(TONES.map((c, i) => [String(i + 1), c])),
    olive: { '1': [221, 174, 127], '2': [206, 162, 118], '3': [187, 146, 107], '4': [162, 125, 92], '5': [138, 104, 77], '6': [112, 82, 62], '7': [85, 58, 45] },
    brown: { '1': [176, 122, 86], '2': [164, 113, 80], '3': [149, 103, 72], '4': [129, 88, 63], '5': [109, 73, 53], '6': [89, 58, 42], '7': [67, 41, 31] },
    dark: { '1': [122, 81, 61], '2': [113, 76, 57], '3': [103, 68, 51], '4': [89, 59, 44], '5': [75, 49, 37], '6': [61, 39, 30], '7': [46, 27, 22] },
  },
  hair: {
    black: { h: [40, 36, 38], H: [28, 25, 28], j: [58, 52, 54], D: [16, 14, 16], b: [22, 19, 20], B: [14, 12, 13] },
    dark: { ...hair(FIGURES.hair.aldith), b: [44, 30, 24], B: [30, 21, 18] },
    brown: { h: [128, 90, 62], H: [98, 68, 48], j: [154, 108, 74], D: [54, 37, 26], b: [78, 56, 42], B: [52, 38, 32] },
    red: { h: [158, 78, 40], H: [120, 56, 30], j: [190, 100, 52], D: [66, 31, 17], b: [96, 50, 30], B: [66, 34, 22] },
    fair: { ...hair(FIGURES.hair.ivaine), b: [112, 86, 56], B: [78, 60, 40] },
    grey: { h: [150, 146, 140], H: [116, 113, 110], j: [182, 178, 170], D: [64, 62, 62], b: [96, 92, 88], B: [68, 65, 63] },
  },
  eyes: {
    grey: { i: [70, 86, 98] },
    blue: { i: [74, 108, 148] },
    green: { i: [104, 132, 116] },
    hazel: { i: [124, 98, 54] },
    brown: { i: [84, 56, 38] },
    dark: { i: [48, 34, 28] },
  },
};

/** An ink, and for the game: `wan`, it goes pale with a grave wound (the skin's own steps; not a crease, lips, or a mark). */
export type FaceInk = Ink & { wan?: boolean };

const skin = (step: string, more: Partial<FaceInk> = {}): FaceInk => ({ ramp: 'skin', step, form: 'head', gloss: 0.15, flesh: true, ...more });
/**
 * What lies on skin and is coloured by it: a step of the person's skin with red, green, and blue each times `tint`.
 * The tints are what Aldith's, Bram's, and Ivaine's lips, scar, burn, stubble, wart, mole, and bruise were to their
 * own skin, so on that skin they are as they were drawn, and on any other they stand off it by the same measure.
 */
const on = (step: string, tint: RGB, more: Partial<FaceInk> = {}): FaceInk => ({ ramp: 'skin', step, tint, form: 'head', ...more });
/** A crease (an age line): a step of the skin, set a little into it, so a light from the side finds it. */
const crease = (step: string): FaceInk => skin(step, { proud: -0.4, wan: true });
const own = (rgb: RGB, more: Partial<FaceInk> = {}): FaceInk => ({ rgb, form: 'head', ...more });
const locks = (step: string, lift: number): FaceInk => ({ ramp: 'hair', step, form: 'head', lift });
/**
 * Stubble: a step of the skin in shade (`tint`), then part of the way to a step of the hair, so it is a shadow on any
 * skin and leans to the person's hair. A lit cheek the mouth shows on it (a smile's) is lit stubble (`I`), not bare
 * skin.
 */
const bristle = (step: string, tint: RGB, to: string, by: number): FaceInk => on(step, tint, { toward: { ramp: 'hair', step: to, by }, gloss: 0.08, flesh: true, takes: { '1': 'I', '2': 'I', '3': 'I', '4': '.' } });
/**
 * A beard's or a moustache's hair: a step of the person's hair, standing off the skin (`lift`), the mouth set into it
 * as into skin (`flesh`). What the mouth shows on it, it takes its own way: the lips are behind it (`L`: nothing), a
 * crease or a jaw set hard is its deepest shade, a cheek lifted in a smile its lightest; skin's other steps nothing.
 */
const whisker = (step: string, lift: number): FaceInk => ({ ramp: 'hair', step, form: 'head', lift, gloss: 0.04, flesh: true, takes: { '1': '.', '2': 'J', '3': 'J', '4': '.', '5': 'Q', '6': 'Q', '7': 'Q', L: '.' } });

// Bram's cap: the figure's steel turned toward a cold blue and darker, so it stays cool beside skin under a warm
// flame; the figure's own shine for its highlight.
const steel = mix(FIGURES.steel[0], [40, 62, 104], 0.4);
const cap = (rgb: RGB, gloss: number, lift = 1.8): FaceInk => ({ rgb, form: 'head', lift, gloss, metal: FACE_LIGHT.steel });

/**
 * Each character's ink. How it stands: hair lies over the skin (`lift`), lighter locks a little higher; a linen band
 * over that; the steel cap stands off the head, its rim proud of the brow; the neck and the hair behind the jaw lie
 * back (`form`), what is worn is a round of its own. Linen and a swollen lid stand out of the skin they are on
 * (`proud`). How wet or polished (`gloss`): eyes, steel, mail, a burn's shine, blood, lips, skin a little; cloth,
 * hair, and linen dry. Steel and mail are `metal`.
 */
export const INKS: Record<string, FaceInk> = {
  '1': skin('1', { gloss: 0.18, wan: true }),
  '2': skin('2', { wan: true }),
  '3': skin('3', { wan: true }),
  '4': skin('4', { wan: true }),
  '5': skin('5', { wan: true }),
  '6': skin('6', { wan: true }),
  '7': skin('7'),
  '@': crease('2'),
  '#': crease('3'),
  $: crease('4'),
  '%': crease('5'),
  '^': crease('6'),
  y: { ramp: 'skin', step: '6', form: 'back', gloss: 0.15, wan: true },
  Y: { ramp: 'skin', step: '7', form: 'back', gloss: 0.15, wan: true },
  L: on('5', [0.96, 0.73, 0.82], { gloss: 0.25 }),
  l: on('3', [0.92, 0.74, 0.8], { gloss: 0.3 }),
  z: on('1', [0.955, 0.98, 1.11], { gloss: 0.5, flesh: true }),
  Z: on('3', [0.91, 0.74, 0.8], { gloss: 0.4, flesh: true }),
  u: bristle('4', [0.84, 0.88, 0.96], 'D', 0.2),
  U: bristle('5', [0.8, 0.87, 1], 'D', 0.25),
  P: bristle('4', [0.84, 0.88, 0.96], 'h', 0.4),
  I: bristle('3', [0.84, 0.88, 0.96], 'D', 0.2),
  J: whisker('j', 1.1),
  d: whisker('h', 0.9),
  K: whisker('H', 0.6),
  Q: whisker('D', 0.3),
  V: on('5', [0.995, 0.865, 0.78], { flesh: true }),
  M: on('7', [0.98, 0.855, 0.74], { flesh: true }),
  h: locks('h', 0.9),
  H: locks('H', 0.9 - 0.2),
  j: locks('j', 0.9 + 0.2),
  D: { ramp: 'hair', step: 'D', form: 'back' },
  g: own([152, 146, 138], { lift: 0.9 }),
  b: { ramp: 'hair', step: 'b', form: 'head' },
  B: { ramp: 'hair', step: 'B', form: 'head' },
  W: own([236, 230, 214], { gloss: 0.9 }),
  G: own([236, 230, 214], { gloss: 0.9, glint: true }),
  w: own([186, 178, 166], { gloss: 0.9 }),
  i: { ramp: 'eyes', step: 'i', form: 'head', gloss: 0.9 },
  p: own([40, 28, 30]),
  e: on('5', [1.035, 0.885, 1.175], { proud: 0.7 }),
  E: on('6', [0.905, 0.76, 1.165], { proud: 0.7 }),
  m: own([66, 24, 28], { gloss: 0.3 }),
  t: own([232, 224, 204], { gloss: 0.3 }),
  T: own([186, 176, 158], { gloss: 0.3 }),
  f: own([214, 206, 184], { lift: 1.3 }),
  F: own([170, 162, 142], { lift: 1.3 }),
  c: cap(steel, 0.85),
  v: cap(mix(steel, FIGURES.steel[1], 0.3), 0.88),
  S: cap(FIGURES.steel[1], 0.9),
  s: cap(shade(steel, 0.75), 0.8),
  C: cap(shade(steel, 0.5), 0.6, 2.6),
  a: { rgb: [128, 130, 136], form: 'worn', lift: 0.3, gloss: 0.5, metal: FACE_LIGHT.steel },
  A: { rgb: [78, 80, 88], form: 'worn', lift: -0.3, gloss: 0.3, metal: FACE_LIGHT.steel },
  k: { rgb: [50, 52, 60], form: 'worn', lift: -0.6, gloss: 0.2, metal: FACE_LIGHT.steel },
  r: own(FIGHT_LOOK.wound, { gloss: 0.35 }),
  R: own(shade(FIGHT_LOOK.wound, 0.66), { gloss: 0.35 }),
  n: own(FIGHT_LOOK.bound, { proud: 0.6 }),
  N: own(shade(FIGHT_LOOK.bound, 0.8), { proud: 0.6 }),
  x: own(mix(FIGHT_LOOK.bound, FIGHT_LOOK.wound, 0.6), { proud: 0.6 }),
};

/** A coat's inks in its own cloth: `o`, shaded or stitched `O`, its edge `q`. */
export function cloth(coat: RGB): Record<string, FaceInk> {
  return {
    o: { rgb: coat, form: 'worn' },
    O: { rgb: shade(coat, 0.75), form: 'worn', lift: -0.3 },
    q: { rgb: shade(coat, 1.2), form: 'worn', lift: 0.3 },
  };
}

/** The dark line round the outside. */
export const EDGE: FaceInk = { rgb: FIGURES.edge, form: 'line' };

/**
 * The relief's numbers, in art pixels: the head is one round form, 1.5 at its edge and 6.5 more across its middle,
 * full 8 pixels in, with the parts' swells on it; the neck and the hair behind the jaw lie flat at 2, so the jaw and
 * chin round off over them; what they wear is a lower round of its own; the line is lowest. A swell's step is half a
 * pixel.
 */
export const SHAPE: Shape = {
  forms: { head: { base: 1.5, round: [6.5, 8], soft: true }, back: { base: 2 }, worn: { base: 1, round: [2.5, 3] } },
  line: 0.8,
  least: 0.5,
  step: 0.5,
};
