// The square head (SPEC 12.8, "The heads"): wide and hard, drawn in the sixth round for nobody in particular. The
// soldier, the smith, the carter. As wide as the heavy head and on the same skull, so every hair and headgear that
// sits on the heavy head sits on it; under the skull it is everything the heavy head is not: a low heavy brow ridge
// over deep sockets, strong cheekbones over flat cheeks, the side of the face a plane of its own in shade, and a jaw
// that runs straight down to a corner under the mouth, three rows past where the heavy jaw starts to round, then
// turns in two pixels a side to a broad flat chin a row shorter than the heavy one's, on a thick neck. Its eyes sit
// closer than the heavy head's, so there is more face round them. A hurt shows on its right (the picture's left).
//
// How a part is written: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Recipe } from '@html-games/faces';
import { BROW_LINEN } from './aldith.ts';

/**
 * A plain person on the square head, to try parts on and to look the head over by (the sheets, the tests): nobody's
 * recipe, and no fourth of the three. No hair and no hat, so the head shows.
 */
export const SQUARE_PLAIN: Recipe = {
  parts: { build: 'square', ears: 'plain', nose: 'broken', dress: 'quilted', brows: 'thick', eyes: 'common', mouth: 'thin' },
  marks: [],
  colours: { skin: 'weathered', hair: 'black', eyes: 'blue' },
};

export const SQUARE: Record<string, Record<string, Part>> = {
  build: {
    // A bare head, whole from the top of its skull to the foot of its neck. The skull is the heavy head's, row for
    // row in its outline (so its crown is the heavy head's: `broad`). The face is 22 wide from the temple to the
    // jaw's corner (row 26, three rows under the lower lip) and 18 across the chin under it (row 27); the neck 14,
    // from row 28, so its shadow shows under the chin over any collar. Painted in planes:
    // the brow a lit ridge, the front of the face one flat step, the side of the face three pixels of shade from
    // the temple to the jaw's corner, a hard light along the cheekbone and a shade under it. Its swells: the brow's
    // shelf (a bar right across) and the sockets, the bridge, the cheekbones, the side of the face raised so the
    // front lies flat and turns to the side at an edge, the jaw's corner, a broad chin. Its measures: the eyes a
    // pixel apart either way (a step out is where the heavy head's sit) and a row up or down; the mouth a row up or
    // down. Blood by the worst open wound, down its right side (the picture's left).
    square: {
      seams: { crown: 'broad', jaw: 'cornered' },
      slots: { brows: [10, 14], 'eye.left': [11, 17], 'eye.right': [20, 17], 'eye.sore': [11, 17], nose: [13, 24], mouth: [11, 26], 'ear.left': [5, 16], 'ear.right': [29, 16], 'cheek.left': [10, 22], 'cheek.right': [24, 22], side: [7, 13] },
      measures: {
        'eyes apart': { range: [-1, 1], pick: [0, 1], moves: { 'eye.left': [-1, 0], 'eye.right': [1, 0], 'eye.sore': [-1, 0] } },
        'eyes high': { range: [-1, 1], pick: [-1, 1], moves: { brows: [0, -1], 'eye.left': [0, -1], 'eye.right': [0, -1], 'eye.sore': [0, -1] } },
        'mouth high': { range: [-1, 1], pick: [-1, 1], moves: { mouth: [0, -1] } },
      },
      shape: [
        { at: [2, 5], rows: [
          '...........4444444444...........',
          '.........44333333333344.........',
          '.......443333333333333344.......',
          '......54333333322333333345......',
          '.....5433333222222223333345.....',
          '.....5443322222222222233445.....',
          '.....5443322222222222233445.....',
          '.....5443332222222222333445.....',
          '.....5443333333333333333445.....',
          '.....5443322222222222233445.....',
          '.....5544333333223333334455.....',
          '.....5444555555225555554445.....',
          '.....4444555555215555554444.....',
          '.....4444555555215555554444.....',
          '.....4444555555215555554444.....',
          '.....4333444443213444443334.....',
          '.....4322223333213333222234.....',
          '.....5444433333223333344445.....',
          '.....5444333333333333334445.....',
          '.....5444333333333333334445.....',
          '.....5444333333333333334445.....',
          '.....5444333333443333334445.....',
          '.....5444333333333333334445.....',
          '.....5544333333333333334455.....',
          '.....5544333345555433334455.....',
          '.....5554433322222233344555.....',
          '.......655444333333444556.......',
          '.........YYYYYYYYYYYYYY.........',
          '.........YYyyyyyyyyyyYY.........',
          '.........YYyyyyyyyyyyYY.........',
          '.........YYyyyyyyyyyyYY.........',
        ] },
      ],
      swells: [
        { at: [7, 14], rows: [
          '.32................23.',
          '.32................23.',
          '.32................23.',
          '.32......2442......23.',
          '.32......2552......23.',
          '.32......2552......23.',
          '.32......3663......23.',
          '.34443...2442...34443.',
          '.34321...1221...12343.',
          '.32................23.',
          '.32................23.',
          '.32................23.',
          '.32................23.',
          '.32................23.',
          '.33................33.',
          '.343..............343.',
          '.3321.1234554321.1233.',
          '......1234444321......',
        ] },
        // The brow's shelf and the sockets go where the brows go: the shelf a bar right across.
        { slot: 'brows', at: [-2, 0], rows: [
          '33333333333333333333',
          '55555555555555555555',
          '44444444433444444444',
          '..cddddc....cddddc..',
          '..cddddc....cddddc..',
          '..bccccb....bccccb..',
          '...bbbb......bbbb...',
        ] },
      ],
      shows: {
        blood1: [{ at: [8, 14], rows: ['.Rr', '.r.', 'r..', 'r..', 'R..', 'r..'] }],
        blood2: [{ at: [7, 14], rows: ['.r...', '...r.', '..R..', '..r..', '.....', '.r...', '.R...', 'r....', 'r....', 'R....', 'r....', 'r....', 'R....', '.r...'] }],
        blood3: [
          { at: [15, 25], rows: ['r', 'R', 'r'] },
          { at: [9, 28], rows: ['r.', 'R.', 'r.', '.r'] },
          { at: [23, 15], rows: ['r.', '.R', '.r'] },
        ],
        ...BROW_LINEN,
      },
    },
  },
};
