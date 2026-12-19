// The tests' own made-up set of parts, nine pixels by ten (two builds, noses, spots, hats, eyes), and the same parts
// with seams, measures, and `notWith` (`SEAMED`): shared by the maker's tests (faces.test.ts) and the desk's
// (desk.test.ts). Nothing here is any game's.

import type { FaceSet, Recipe, Shape } from '../src/index.ts';

export const W = 9;
export const H = 10;

export const SET: FaceSet = {
  w: W,
  h: H,
  kinds: ['build', 'nose', 'spots', 'hat', 'eyes'],
  marks: 'spots',
  inks: {
    s: { ramp: 'skin', step: 'mid', form: 'head', flesh: true, gloss: 0.1 },
    d: { ramp: 'skin', step: 'dark', form: 'head', flesh: true },
    n: { rgb: [200, 150, 120], form: 'head', flesh: true },
    m: { rgb: [90, 50, 40], form: 'head', flesh: true },
    h: { ramp: 'hair', step: 'h', form: 'head', lift: 1 },
    k: { ramp: 'hair', step: 'deep', form: 'head', lift: 1 },
    c: { rgb: [40, 60, 90], form: 'worn' },
    w: { rgb: [240, 240, 230], form: 'head', gloss: 0.9, glint: true },
    i: { ramp: 'eyes', step: 'i', form: 'head', gloss: 0.9 },
    l: { rgb: [60, 40, 40], form: 'head' },
    r: { rgb: [150, 20, 20], form: 'head', proud: 0.5, metal: 0.8 },
  },
  line: { rgb: [10, 10, 10], form: 'line' },
  ramps: {
    skin: { pale: { mid: [220.6, 180, 150], dark: [160, 120, 100] }, brown: { mid: [150, 100, 70], dark: [100, 60, 40] } },
    hair: { red: { h: [170, 70, 40] }, black: { h: [40, 36, 36], deep: [20, 18, 18] } },
    eyes: { blue: { i: [70, 90, 160] }, hazel: { i: [110, 90, 50] } },
  },
  parts: {
    build: {
      // A round head with a place left for a nose, and a coat under it.
      round: {
        slots: { 'eye.l': [2, 3], 'eye.r': [5, 3], nose: [4, 4] },
        shape: [{ at: [0, 1], rows: ['..sssss..', '.sssssss.', '.sssssss.', '.sss_sss.', '.sssssss.', '..sssss..', '...sss...', '.ccc.ccc.', 'ccccccccc'] }],
        swells: [{ at: [2, 2], rows: ['2...2'] }],
        shows: { blood: [{ at: [0, 2], rows: ['rrr'] }] },
      },
      // A narrow one whose nose is two pixels long, with a nick in its jaw nothing lies under.
      narrow: {
        needs: ['nick'],
        slots: { 'eye.l': [2, 3], 'eye.r': [5, 3], nose: [4, 5] },
        shape: [{ at: [0, 1], rows: ['...sss...', '..sssss..', '..sssss..', '..ss_ss..', '..ss_ss..', '.._ssss..', '...sss...', '.ccc.ccc.', 'ccccccccc'] }],
        shows: { blood: [{ at: [0, 2], rows: ['rrr'] }] },
      },
    },
    nose: {
      snub: { fits: ['round'], shape: [{ slot: 'nose', at: [0, 0], rows: ['n'] }], swells: [{ slot: 'nose', at: [0, 0], rows: ['4'] }] },
      // Set by its tip: on the round head it lies over a pixel of skin above the place left for it.
      long: { fits: ['round', 'narrow'], shape: [{ slot: 'nose', at: [0, -1], rows: ['n', 'n'] }], swells: [{ slot: 'nose', at: [0, -1], rows: ['2', '4'] }] },
    },
    spots: {
      nick: { fits: ['narrow'], shape: [{ at: [2, 6], rows: ['d'] }] },
      mole: { fits: ['round', 'narrow'], shape: [{ slot: 'nose', at: [1, 1], rows: ['m'] }] },
    },
    hat: {
      // A cap: the head must fill it under its crown, and no line is drawn at its left corner.
      cap: { fits: ['round'], shape: [{ at: [0, 0], rows: ['.~hhhhh..', '.h_____h.'] }] },
      // A hood painted in a step only black hair has.
      hood: { fits: ['round', 'narrow'], shape: [{ at: [0, 0], rows: ['...kkk...'] }] },
    },
    eyes: {
      small: {
        fits: ['round', 'narrow'],
        inFlesh: true,
        shows: {
          open: [
            { slot: 'eye.l', at: [0, 0], rows: ['wi'] },
            { slot: 'eye.r', at: [0, 0], rows: ['iw'] },
          ],
          shut: [
            { slot: 'eye.l', at: [0, 0], rows: ['ll'] },
            { slot: 'eye.r', at: [0, 0], rows: ['ll'] },
          ],
        },
      },
      // Three wide: on the narrow head the right one runs past the cheek.
      big: { fits: ['round'], inFlesh: true, shows: { open: [{ slot: 'eye.l', at: [-1, 0], rows: ['wiw'] }, { slot: 'eye.r', at: [0, 0], rows: ['wiw'] }] } },
    },
  },
};

export const SHAPE: Shape = { forms: { head: { base: 1, round: [3, 3], soft: true }, worn: { base: 0.5 } }, line: 0.2, least: 0.1, step: 0.5 };

export const round: Recipe = { parts: { build: 'round', nose: 'snub', hat: 'cap', eyes: 'small' }, marks: [], colours: { skin: 'pale', hair: 'red', eyes: 'blue' } };
export const narrow: Recipe = { parts: { build: 'narrow', nose: 'long', hat: 'hood', eyes: 'small' }, marks: ['nick'], colours: { skin: 'brown', hair: 'black', eyes: 'hazel' } };

/**
 * The same parts with the format's later fields: builds with seams (a crown, a jaw) and measures, a cap and a brim that
 * fit by seam, a nose and a mark that don't go with something. At nought it makes the very heads `SET` makes.
 */
export const SEAMED: FaceSet = {
  ...SET,
  parts: {
    ...SET.parts,
    build: {
      round: {
        ...SET.parts.build!.round!,
        seams: { crown: 'round', jaw: 'wide' },
        measures: {
          'eyes apart': { range: [-1, 1], pick: [-1, 0], moves: { 'eye.l': [-1, 0], 'eye.r': [1, 0] } },
          'eyes lower': { range: [-1, 1], pick: [0, 1], moves: { 'eye.l': [0, 1], 'eye.r': [0, 1] } },
          // Never picked: at 1 the nose leaves its place empty.
          'nose lower': { range: [0, 1], moves: { nose: [0, 1] } },
        },
      },
      narrow: { ...SET.parts.build!.narrow!, seams: { crown: 'narrow', jaw: 'wide' } },
    },
    nose: { ...SET.parts.nose, snub: { ...SET.parts.nose!.snub!, notWith: { spots: ['mole'] } } },
    spots: { ...SET.parts.spots, mole: { ...SET.parts.spots!.mole!, notWith: { eyes: ['big'] } } },
    hat: {
      cap: { fitsSeams: { crown: ['round'] }, shape: SET.parts.hat!.cap!.shape! },
      hood: SET.parts.hat!.hood!,
      // On either crown, over a wide jaw.
      brim: { fitsSeams: { crown: ['round', 'narrow'], jaw: ['wide'] }, shape: [{ at: [0, 0], rows: ['...hhh...'] }] },
    },
  },
};

/**
 * The same parts again with what the layers brought: a tint (`b`, the person's skin with its green and blue halved),
 * a head of hair in two layers (`mane`: three rows behind the head, painted whole, and a fringe in front of its top
 * row; it keeps the eyes from going lower), a mark painted in the tint, and a hat a face is whole without, left off
 * by the pick one time in two.
 */
export const LAYERED: FaceSet = {
  ...SEAMED,
  without: { hat: [1, 2] },
  inks: { ...SET.inks, b: { ramp: 'skin', step: 'mid', tint: [1, 0.5, 0.5], form: 'head', flesh: true } },
  parts: {
    ...SEAMED.parts,
    spots: { ...SEAMED.parts.spots, blush: { fits: ['round', 'narrow'], shape: [{ slot: 'nose', at: [-2, 1], rows: ['b'] }] } },
    hat: {
      ...SEAMED.parts.hat,
      mane: {
        fitsSeams: { crown: ['round', 'narrow'] },
        within: { 'eyes lower': [0, 0] },
        shape: [
          { layer: -1, at: [0, 1], rows: ['hhhhhhhhh', 'hhhhhhhhh', 'hhhhhhhhh'] },
          { at: [0, 1], rows: ['..hhhhh..'] },
        ],
      },
    },
  },
};

/**
 * The same parts again with what facial hair brought: a spot drawn once for each crown (`fringe`: a piece a seam's
 * value, the other left out), a veil over the left eye that takes what is shown on it its own way (`v`: an eye's white
 * as a lash, its iris not at all), and a shade between two of the person's colours (`g`: the skin's mid step, its red
 * halved, then half way to the hair's deep step, which only black hair has).
 */
export const GROWN: FaceSet = {
  ...LAYERED,
  inks: {
    ...LAYERED.inks,
    v: { rgb: [90, 90, 120], form: 'head', flesh: true, takes: { w: 'l', i: '.' } },
    g: { ramp: 'skin', step: 'mid', tint: [0.5, 1, 1], toward: { ramp: 'hair', step: 'deep', by: 0.5 }, form: 'head', flesh: true },
  },
  parts: {
    ...LAYERED.parts,
    spots: {
      ...LAYERED.parts.spots,
      fringe: {
        fitsSeams: { crown: ['round', 'narrow'] },
        shape: [
          { seams: { crown: ['round'] }, at: [1, 2], rows: ['ddddddd'] },
          { seams: { crown: ['narrow'] }, at: [2, 2], rows: ['ddddd'] },
        ],
        swells: [{ seams: { crown: ['narrow'] }, at: [4, 2], rows: ['3'] }],
        shows: { blood: [{ seams: { crown: ['round'] }, at: [4, 2], rows: ['r'] }] },
      },
      veil: { fits: ['round', 'narrow'], shape: [{ slot: 'eye.l', at: [0, 0], rows: ['vv'] }] },
      shade: { fits: ['round', 'narrow'], shape: [{ slot: 'nose', at: [1, 1], rows: ['g'] }] },
    },
  },
};
