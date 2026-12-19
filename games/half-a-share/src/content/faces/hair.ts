// The heads of hair that are nobody's (SPEC 12.8): drawn in the seventh round, for any head, and two more in the
// ninth (the braided crown and the long waves). Aldith's scraped hair and Ivaine's loose hair are in their own files.
//
// Each is in two layers, as theirs are: behind the head (-1), painted whole, the head covering what it covers; and in
// front (1, over a beard), what lies on the head. A cut that hugs the skull is drawn once for each crown (`seams`: the
// piece for another crown is left out), since the skulls differ: the heavy and the square heads' (`broad`), the lean
// (`round`), the oval (`medium`), and the fine (`narrow`). Bound, the linen goes round the brow over the hair, its
// stain on the side that head's hurt shows on.
//
// How a part is written, and `!`: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Piece } from '@html-games/faces';
import { INKS } from './colours.ts';
import { CROWNS } from './heads.ts';

/** A piece drawn for one crown, or for those named. */
const on = (crown: string | readonly string[], piece: Piece): Piece => ({ ...piece, seams: { crown: [crown].flat() } });
/** Pieces in front of the head (layer 1), and behind it (-1). */
const front = (pieces: Piece[]): Piece[] => pieces.map((piece) => ({ ...piece, layer: 1 }));
const behind = (pieces: Piece[]): Piece[] => pieces.map((piece) => ({ ...piece, layer: -1 }));

/** Linen round the brow, over the hair; its stain by the worst wound bound, at the side a hurt shows on that head. */
const LEFT = ['round', 'broad'];
const RIGHT = ['narrow', 'medium'];
const LINEN: Record<string, Piece[]> = {
  band: [{ at: [6, 10], rows: ['NnnnnnnnnnnnnnnnnnnnnnnN', 'nnnnnnnNnnnnnnnnnnnnnnnn', 'NNnnnnnnnnnnnnnnnnNnnnNN'] }],
  stain1: [on(LEFT, { at: [9, 10], rows: ['....', '.x..'] }), on(RIGHT, { at: [22, 10], rows: ['....', '..x.'] })],
  stain2: [on(LEFT, { at: [9, 10], rows: ['.xx.', 'x...'] }), on(RIGHT, { at: [22, 10], rows: ['.xx.', '...x'] })],
  stain3: [on(LEFT, { at: [9, 10], rows: ['...x', '..r.', '.xx.'] }), on(RIGHT, { at: [22, 10], rows: ['x...', '.r..', '.xx.'] })],
};

/** `n` rows of hair in shade, `w` wide: the back of a head of hair, painted whole. */
const back = (w: number, n: number): string[] => Array.from({ length: n }, () => 'H'.repeat(w));

/**
 * Hair drawn back from the face and tight to the skull, for a knot or a braid to be made of: in front, the hair over
 * the crown, combed back from a hairline straight across a row higher than the cropped hair's, its roots dark, and a
 * corner of it at each temple; behind, the hair at the back of the head, a pixel's thickness at each side down to
 * the ear. Drawn for each crown (the oval and the fine heads' skulls are one shape down to the brow).
 */
const DRAWN_BACK: Piece[] = [
  ...behind([
    on('broad', { at: [6, 9], rows: back(24, 7) }),
    on('round', { at: [7, 9], rows: back(22, 7) }),
    on('medium', { at: [8, 9], rows: back(20, 7) }),
    on('narrow', { at: [8, 9], rows: [...back(20, 4), ...back(18, 3).map((row) => `.${row}.`)] }),
  ]),
  ...front([
    on('broad', { at: [6, 5], rows: [
      '......HhhhjjhhhhhH......',
      '....HhhjjjhhhjjjhhhH....',
      '..HhhhjhhHhhhhHhhjhhhH..',
      '.HhhHhHhHHhHhHhHHhHhHhH.',
      '.hhH................Hhh.',
      '.hH..................Hh.',
    ] }),
    on('round', { at: [7, 5], rows: [
      '......HhhjjhhhhH......',
      '....HhhjjhhhjjhhhH....',
      '..HhhhjhHhhhhHhjhhhH..',
      '.HhhHhHhHHhHhHHhHhHhH.',
      '.hhH..............Hhh.',
      '.hH................Hh.',
    ] }),
    on(['medium', 'narrow'], { at: [8, 5], rows: [
      '.....HhhjjhhhhH.....',
      '...HhhjjhhhjjhhhH...',
      '.HhhhjhHhhhhHhjhhhH.',
      'HhhHhHhHHhHhHHhHhHhH',
      '.hhH............Hhh.',
      '.hH..............Hh.',
    ] }),
  ]),
];

/** A plait, three pixels wide, from under the ear to the foot of the picture. */
const PLAIT = ['=+.', ':=+', '=+:', '+:=', ':=+', '=+:', '+:=', ':=+', '=+:', '+:=', ':=+', '=+:', '+:=', ':=+'];

export const HAIR: Record<string, Part> = {
  // Cut short and close to the skull all over: the plain working cut. In front, the hair on the skull down to a low
  // straight hairline, and a short strip down each temple to a point in front of the ear. Behind, the hair at the
  // back of the head, which shows as a pixel's thickness at each side from the hairline to the ear. The ears show.
  cropped: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...behind([
        on('broad', { at: [6, 9], rows: back(24, 8) }),
        on('round', { at: [7, 9], rows: back(22, 8) }),
        on('medium', { at: [8, 9], rows: back(20, 8) }),
        on('narrow', { at: [8, 9], rows: [...back(20, 4), ...back(18, 4).map((row) => `.${row}.`)] }),
      ]),
      ...front([
        on('broad', { at: [6, 5], rows: [
          '......HhhjhhjhhhhH......',
          '....HhhhjhhjhjhhhhhH....',
          '..HhhhhjhhjhhjhhhhhhhH..',
          '.HhhhhjhhhhjhhhjhhhhhhH.',
          '.hhHhhhhHhhhhHhhhhHhhhh.',
          '.hH..................Hh.',
          '.h....................h.',
          '.h....................h.',
          '.h....................h.',
          '.h....................h.',
          '.h....................h.',
          '.h....................h.',
          '.H....................H.',
        ] }),
        on('round', { at: [7, 5], rows: [
          '......HhjhhjhhhH......',
          '....HhhjhhjhjhhhhH....',
          '..HhhhjhhjhhjhhhhhhH..',
          '.HhhhjhhhhjhhhjhhhhhH.',
          '.hhHhhhHhhhhHhhhHhhhh.',
          '.hH................Hh.',
          '.h..................h.',
          '.h..................h.',
          '.h..................h.',
          '.h..................h.',
          '.h..................h.',
          '.h..................h.',
          '.H..................H.',
        ] }),
        on('medium', { at: [8, 5], rows: [
          '.....HhjhhjhhhH.....',
          '...HhhjhhjhjhhhhH...',
          '.HhhhjhhjhhjhhhhhhH.',
          'HHhhjhhhhjhhhjhhhhHH',
          '.hHhhhHhhhhHhhhHhhh.',
          '.hH..............Hh.',
          '.h................h.',
          '.h................h.',
          '.h................h.',
          '.h................h.',
          '.h................h.',
          '.h................h.',
          '.H................H.',
        ] }),
        on('narrow', { at: [8, 5], rows: [
          '.....HhjhhjhhhH.....',
          '...HhhjhhjhjhhhhH...',
          '.HhhhjhhjhhjhhhhhhH.',
          'HHhhjhhhhjhhhjhhhhHH',
          '.hHhhhHhhhhHhhhHhhh.',
          '.hH..............Hh.',
          '.h................h.',
          '.H................H.',
        ] }),
      ]),
    ],
    shows: LINEN,
  },
  // Bald on top, with the hair that is left at the sides and the back: it goes with the marks of age. Set from where
  // a head's ears are. Behind, a tuft each side, painted whole: it stands two pixels out over each ear (three on
  // the oval and the fine heads, which have less of it in front), shows a pixel past the ear behind it, and ends
  // under the lobe. In front, the hair on the side of the skull itself, from the temple to a point in front of the
  // ear: two pixels of it on the wide heads, one on the oval, and on the fine head, whose face is no wider than its
  // brows, only on the cranium above them. The skull is bare, and the ears show.
  receding: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...behind([
        on(['broad', 'round'], { slot: 'ear.left', at: [-1, -5], rows: ['..hhh', '.Hhhh', '.Hhhh', '.Hjhh', '.Hhhh', '.Hhhh', 'HHhhh', 'hHhhh', 'HHhhh', 'hHhhh', 'HHhhh', '.HHhh', '..HHh'] }),
        on(['broad', 'round'], { slot: 'ear.right', at: [-2, -5], rows: ['hhh..', 'hhhH.', 'hhhH.', 'hhhH.', 'hhjH.', 'hhhH.', 'hhhHH', 'hhhHh', 'hhhHH', 'hhhHh', 'hhhHH', 'hhHH.', 'hHH..'] }),
        on(['medium', 'narrow'], { slot: 'ear.left', at: [-1, -5], rows: ['..hhh', 'Hhhhh', 'HHhhh', 'Hhjhh', 'HHhhh', 'Hhhhh', 'HHhhh', 'hHhhh', 'HHhhh', 'hHhhh', 'HHhhh', '.HHhh', '..HHh'] }),
        on(['medium', 'narrow'], { slot: 'ear.right', at: [-2, -5], rows: ['hhh..', 'hhhhH', 'hhhHH', 'hhhhH', 'hhjHH', 'hhhhH', 'hhhHH', 'hhhHh', 'hhhHH', 'hhhHh', 'hhhHH', 'hhHH.', 'hHH..'] }),
      ]),
      ...front([
        on(['broad', 'round'], { slot: 'ear.left', at: [2, -6], rows: ['h.', 'h.', 'hh', 'hj', 'hh', 'hH', 'hh', 'h.', 'H.'] }),
        on(['broad', 'round'], { slot: 'ear.right', at: [-2, -6], rows: ['.h', '.h', 'hh', 'hh', 'jh', 'Hh', 'hh', '.h', '.H'] }),
        on('medium', { slot: 'ear.left', at: [2, -6], rows: ['h', 'h', 'h', 'H', 'h', 'h', 'H', 'h', 'H'] }),
        on('medium', { slot: 'ear.right', at: [-1, -6], rows: ['h', 'h', 'h', 'H', 'h', 'h', 'H', 'h', 'H'] }),
        on('narrow', { slot: 'ear.left', at: [1, -6], rows: ['h', 'h', 'H'] }),
        on('narrow', { slot: 'ear.right', at: [0, -6], rows: ['h', 'h', 'H'] }),
      ]),
    ],
    shows: LINEN,
  },
  // Cut straight round at the jaw with a fringe straight across the brow, as if round the rim of a bowl. One drawing
  // for every head, as wide as the loose hair. In front, the hair combed down from the crown: the fringe, three rows
  // of it over the forehead with a row of forehead left over the brows, and the hair down each side over the temples
  // and the ears to a straight cut level with the mouth; `!` beside it at the height of an ear: none stands out past
  // the hair that covers it. Behind, the hair at the back of the head down to the same cut, painted whole in the
  // head's shadow (`D`): a narrow jaw shows it between itself and the sides.
  bowl: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...behind([{ at: [7, 12], rows: Array.from({ length: 13 }, () => 'D'.repeat(22)) }]),
      ...front([
        { at: [2, 5], rows: [
          '.........HhhhhjjhhhhhhH.........',
          '.......HhhhjjjjjjhhhhhhhH.......',
          '.....HhhhjjjhhhhhhjjjhhhhhH.....',
          '....HhhjjhhhhhhhhhhhhhjjhhhH....',
          '....HhjhhhHhhhhHhhhhHhhhhjhH....',
          '....HhjhhHhhhhHhhhhHhhhhHhjH....',
          '....HhjhHHhHHhHHhHHhHHhHHhjH....',
          '....Hhjh................hjhH....',
          '....Hhjh................hjhH....',
          '....Hhjh................hjhH....',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhjh................hjhH!...',
          '...!Hhhh................hhhH!...',
          '....HHhH................HhHH....',
        ] },
      ]),
    ],
    shows: LINEN,
  },
  // Thick curls, short to middling and untidy: a mass that stands off the skull all round, lumpy at its edge (a
  // pixel in and out, row by row), with locks of it down over the forehead and down each side over the ears to
  // under the lobes. One drawing for every head. In front, the curls: each a light on top (`j`) and a shade under it
  // (`H`). `!` where an ear would stand out past the edge of it. Behind, the hair at the back, painted whole in the
  // head's shadow (`D`): it shows between the curls and a narrow face, and under them beside a narrow jaw. It is
  // wider than a cap over the crown: the cap cuts what would stand out past it there (bram.ts).
  curly: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...behind([{ at: [6, 7], rows: [...Array.from({ length: 14 }, () => 'D'.repeat(24)), `.${'D'.repeat(22)}.`, `..${'D'.repeat(20)}..`] }]),
      ...front([
        { at: [2, 5], rows: [
          '.......HjH.hjhhjjhhjh.HjH.......',
          '.....HjhhHjhhHjhhjHhhjHhhjH.....',
          '....HjhhHhhjHhhjhHhjhhHjhhhH....',
          '...HjhHhjhHhjhhHjhHhhjHhjhHjH...',
          '...HhhjhHhhjHhjhHhhjhHhjhhHhH...',
          '....HjhHhjhHhhjHhjhHhjhHhjhH....',
          '...HjhhHhH..HjH...HjH..HhjhHH...',
          '...HhjhH................HjhhH...',
          '....HhjH................HjhH....',
          '...HjhH..................HjhH...',
          '...HhhjH................HjhhH...',
          '...!HjhH................HhjH!...',
          '...HjhHh................hHhjH...',
          '...HhjhH................HjhhH...',
          '...!HhjH................HjhH!...',
          '...!HjHh................hHjH!...',
          '...!!HHh................hHH!!...',
          '...!!......................!!...',
        ] },
      ]),
    ],
    shows: LINEN,
  },
  // Drawn back and tied in a knot high at the back of the head. The knot stands clear over the crown in the room
  // over the head (rows 1 to 3, a pixel to the picture's right of the middle), round, lit on top, in shade under,
  // and narrows where it is tied (row 4, in shade), so the line comes in under it each side: from the front it is
  // a ball of hair sitting on the head, and the outline tells it from a cropped head and a bare one. It is behind the
  // head, painted down past the tie so the hair over the crown covers its foot on every crown. Under a cap it is
  // pressed flat (the cap cuts it). The ears show.
  knot: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...DRAWN_BACK,
      ...behind([{ at: [16, 1], rows: ['.hjjh.', 'hjhhhH', 'hhhhHH', '.HHHH.', '.HHHH.'] }]),
    ],
    shows: LINEN,
  },
  // Drawn back into one long braid, which comes from behind the ear at the picture's left and hangs forward over
  // the shoulder to the foot of the picture, in front of what is worn. Set from where a head's ear is: on its first
  // row it lies a pixel onto the edge of the face and two clear of it (the wide heads' faces are a pixel wider
  // there, so theirs is set a pixel further out), and hangs clear as the jaw draws in. The plait is the hair's own
  // three steps in inks of its own (`:` lit, `=`, `+` in shade): it hangs at the neck and the shoulder, so for the
  // light it is a low round of its own, as what is worn is, and no part of the head's. The ears show.
  braid: {
    fitsSeams: { crown: CROWNS },
    inks: { ':': { ...INKS.j!, form: 'worn' }, '=': { ...INKS.h!, form: 'worn' }, '+': { ...INKS.H!, form: 'worn' } },
    shape: [
      ...DRAWN_BACK,
      ...front([
        on('broad', { slot: 'ear.left', at: [0, 6], rows: PLAIT }),
        on(['round', 'medium', 'narrow'], { slot: 'ear.left', at: [1, 6], rows: PLAIT }),
      ]),
    ],
    shows: LINEN,
  },
  // Drawn back under a plait laid over the top of the head from temple to temple, as a crown is worn: the braided
  // crown. In front, drawn for each crown over the drawn-back hair: the plait, two rows thick, over the top of the
  // skull and a pixel or two out past where drawn-back hair ends at each side of it, down to the temples, its turns
  // each two pixels of light over two of the middle step with a pixel of the hair's deepest shade between one
  // turn and the next (`-`: the step of the hair behind a head, standing with the hair on it); a line of that shade under it; and under that the hair combed smooth each way from a
  // parting, down over the corners of the forehead to the temples, so the hairline opens from the middle like a
  // tent's door. It keeps under the room over the head, which is the knot's. Under a cap none of it shows: there it
  // is the knot's picture. The ears show.
  coronet: {
    fitsSeams: { crown: CROWNS },
    inks: { '-': { ...INKS.H!, step: 'D' } },
    shape: [
      ...DRAWN_BACK,
      ...front([
        on('broad', { at: [6, 5], rows: [
          '.....j-jj-jjjj-jj-j.....',
          '..j-jh-hh-hhhh-hh-hj-j..',
          '.jjh----------------hjj.',
          'j--hhjjjhhhHHhhhjjjhh--j',
          'hjhHhjjjhH....HhjjjhHhjh',
          '.hHhj..............jhHh.',
        ] }),
        on('round', { at: [7, 5], rows: [
          '.....j-jj-jj-jj-j.....',
          '..j-jh-hh-hh-hh-hj-j..',
          '.jjh--------------hjj.',
          'j--hhjjhhhHHhhhjjhh--j',
          'hjhHhjjhH....HhjjhHhjh',
          '.hHhj............jhHh.',
        ] }),
        on(['medium', 'narrow'], { at: [8, 5], rows: [
          '....j-jj-jj-jj-j....',
          '.j-jh-hh-hh-hh-hj-j.',
          'jjh--------------hjj',
          '--hhjjhhhHHhhhjjhh--',
          'jhHhjjhH....HhjjhHhj',
          'hHhj............jhHh',
        ] }),
      ]),
    ],
    shows: LINEN,
  },
  // Long, parted in the middle, and loose in waves to the shoulders at both sides. One drawing for every head. In
  // front, the hair over the crown, which opens from the parting down each side of the forehead to the temples (a
  // hairline like a tent's door, where the loose hair's lies straight across), and the hair down each side over
  // the temples, the ears, and what is worn: five pixels of it, which swing a pixel out and in as they fall, in
  // toward the cheek under the eye (lower than a swollen eye reaches at its lowest) and out again over the
  // shoulder, each side in its own time. Beside the eyes and the brows it keeps to the loose hair's inner edge, so
  // it covers none of either on any head. `!` beside it at the height of an ear where it has swung in: none stands
  // out past the hair that covers it. Behind, the hair at the back, painted whole in the head's shadow (`D`): a jaw
  // and a neck cover as much of it as they are wide.
  waves: {
    fitsSeams: { crown: CROWNS },
    shape: [
      ...behind([{ at: [9, 10], rows: Array.from({ length: 22 }, () => 'D'.repeat(18)) }]),
      ...front([
        { at: [2, 5], rows: [
          '.........hhjjjhHHhjjjhh.........',
          '.......HhhjjjjhHHhjjjjhhH.......',
          '.....HhhjjjjhhhHHhhhjjjjhhH.....',
          '....HhhjjjhhhhhHHhhhhhjjjhhH....',
          '...HhhjjjhhhhH....HhhhhjjjhhH...',
          '...HhjjjhhhH........HhhhjjjhH...',
          '...HhjjhH..............HhjjhH...',
          '...Hhjjh................hjjhH...',
          '...Hhjjh................hjjhH...',
          '...Hhjhh................hjhH!...',
          '...Hhjjh................hhjH!...',
          '...!Hhjh................hjjhH...',
          '...!Hhjh................hhjhH...',
          '...!Hjhh................hjjhH...',
          '...Hhjjh................hjhH!...',
          '...Hhjhh................hhjH!...',
          '...Hhjjh................hjjhH...',
          '...HhhjhH...............hhjhH...',
          '...!Hhjjh..............HhjhhH...',
          '...!Hhjhh..............hjjhH!...',
          '....HhjhH..............hhjhH....',
          '...HHhjh...............HhjhH....',
          '...Hhjjh................hjhHH...',
          '..HhhjhH................hjjhH...',
          '..Hhjjhh................HhjhhH..',
          '..HhjhhH................hhjjhH..',
          '...Hhjjh................HhhjhH..',
          '...HhjhhH...............hjjhH...',
          '....Hhjjh...............hhjhH...',
          '....Hhjhh..............HhjhhH...',
          '...HHhjh...............hjjhH....',
        ] },
      ]),
    ],
    shows: LINEN,
  },
};
