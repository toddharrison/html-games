// The eyes (SPEC 12.8): the `common` pair, of life's size, which the three share, and the same pair with a lash line
// (`lashed`, the ninth round). The common pair: each four pixels wide and two high with its
// lash line a pixel longer at its outer corner. A build sets them as wide apart as its head does (`eye.left`,
// `eye.right`: the left end of each eye's lash line) and says which a hurt shows on (`eye.sore`); the iris is the
// person's own colour.

import type { Part, Piece } from '@html-games/faces';
import { HEADS } from './heads.ts';

/**
 * Rows over both eyes, from `down` rows under the lash line: a row of five is a line corner to corner; a row of four
 * is the eye itself, its outer corner left alone; an empty one leaves its row.
 */
const both = (rows: readonly string[], down = 0): Piece[] => [
  { slot: 'eye.left', at: [0, down], rows: rows.map((r) => (r.length === 4 ? `.${r}` : r)) },
  { slot: 'eye.right', at: [0, down], rows: rows.map((r) => (r.length === 4 ? `${r}.` : r)) },
];

/** Rows written out for each eye, where its outer corner is its own: the picture's left eye's, then the right's. */
const each = (left: readonly string[], right: readonly string[], down = 0): Piece[] => [
  { slot: 'eye.left', at: [0, down], rows: [...left] },
  { slot: 'eye.right', at: [0, down], rows: [...right] },
];

export const EYES: Record<string, Part> = {
  common: {
    fits: HEADS,
    inFlesh: true,
    shows: {
      // The eye's own rows, looking each way.
      ahead: both(['wiiw', 'GiiW'], 1),
      left: both(['iiww', 'iiGW'], 1),
      right: both(['wwii', 'GWii'], 1),
      // The lids over them, for each mood.
      plain: both(['ppppp']),
      // The cheek lifted under the eye.
      well: both(['ppppp', '', '', '3333']),
      // The lid half down.
      sour: both(['44444', 'ppppp']),
      fight: both(['55555', 'ppppp', '', '6666']),
      // A blink, sleep.
      shut: both(['44444', '4444', 'ppppp']),
      // A flinch.
      screwed: both(['55555', 'ppppp', '6666']),
      // The eye on the side a hurt shows, swelling (the lid bruised and half down) and swollen shut.
      puffed: [{ slot: 'eye.sore', at: [0, 0], rows: ['eeeee', 'ppppp', '.....', 'EeeeE'] }],
      sealed: [{ slot: 'eye.sore', at: [0, 0], rows: ['eeeee', 'eEEEe', 'ppppp', 'EeeeE'] }],
    },
  },
  // The same pair with a lash line (SPEC 12.8, "Women's faces"; the ninth round): the lash line comes down a pixel
  // at its outer corner, beside the eye, so the lid is an arch over the eye and not a bar; and the whites are clear
  // in both rows, with no lid's shade on the upper. The same size and place as the common pair, the iris where
  // theirs is; every lid closes over the corner (a blink, a flinch, a swelling leave no lash behind).
  lashed: {
    fits: HEADS,
    inFlesh: true,
    shows: {
      ahead: each(['pWiiW', '.GiiW'], ['WiiWp', 'GiiW.'], 1),
      left: each(['piiWW', '.iiGW'], ['iiWWp', 'iiGW.'], 1),
      right: each(['pWWii', '.GWii'], ['WWiip', 'GWii.'], 1),
      plain: each(['.pppp'], ['pppp.']),
      well: each(['.pppp', '', '', '.3333'], ['pppp.', '', '', '3333.']),
      // The lid half down: the lash line a row lower, its corner with it.
      sour: each(['44444', '.pppp', 'p....'], ['44444', 'pppp.', '....p']),
      fight: each(['55555', '5pppp', 'p....', '.6666'], ['55555', 'pppp5', '....p', '6666.']),
      shut: each(['44444', '44444', 'ppppp'], ['44444', '44444', 'ppppp']),
      screwed: both(['55555', 'ppppp', '6666']),
      puffed: [{ slot: 'eye.sore', at: [0, 0], rows: ['eeeee', 'ppppp', '.....', 'EeeeE'] }],
      sealed: [{ slot: 'eye.sore', at: [0, 0], rows: ['eeeee', 'eEEEe', 'ppppp', 'EeeeE'] }],
    },
  },
};
