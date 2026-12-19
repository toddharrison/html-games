// The oval head (SPEC 12.8, "The heads"): the ordinary face, drawn in the sixth round for nobody in particular.
// Medium and soft, where the lean head is medium and angular: between the fine head and the lean one in width (18
// pixels at the skull and the cheek, where they are 16 and 20), the skull and the cheek one width with no step at the
// temple, the cheeks neither full nor hollow, a jaw that rounds in under the mouth to a rounded chin, an ordinary
// neck. A row shorter in the face than the lean head and two longer than the fine. A hurt shows on its left (the
// picture's right).
//
// How a part is written: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Recipe } from '@html-games/faces';
import { BROW_LINEN } from './ivaine.ts';

/**
 * A plain person on the oval head, to try parts on and to look the head over by (the sheets, the tests): nobody's
 * recipe, and no fourth of the three.
 */
export const OVAL_PLAIN: Recipe = {
  parts: { build: 'oval', ears: 'plain', nose: 'straight', dress: 'quilted', hair: 'scraped', brows: 'level', eyes: 'common', mouth: 'thin' },
  marks: [],
  colours: { skin: 'weathered', hair: 'brown', eyes: 'hazel' },
};

export const OVAL: Record<string, Record<string, Part>> = {
  build: {
    // A bare head, whole from the top of its skull to the foot of its neck. The skull is the fine head's to its
    // eighth row and then keeps its width to the cheek; under the cheekbone the face is two pixels narrower, and
    // holds that to the lower lip, then rounds in over three rows to a chin eight wide. Its swells: the brow's
    // shelf, the sockets, the bridge between the eyes and on down under a nose, soft cheekbones, a round chin; no
    // hollow under the cheekbone and no fullness. Its eyes sit where the lean and the fine heads' do; its nose and
    // mouth a row higher than the lean head's, as the fine head's. Its measures: the eyes a pixel apart either way
    // and a row up or down; the mouth a row down (a row up, it meets the nose). Blood by the worst open wound, down
    // its left side (the picture's right).
    oval: {
      seams: { crown: 'medium', jaw: 'rounded' },
      slots: { brows: [10, 13], 'eye.left': [11, 16], 'eye.right': [20, 16], 'eye.sore': [20, 16], nose: [13, 24], mouth: [11, 25], 'cheek.left': [11, 21], 'cheek.right': [23, 21], 'ear.left': [7, 16], 'ear.right': [27, 16], side: [25, 13] },
      measures: {
        'eyes apart': { range: [-1, 1], pick: [0, 1], moves: { 'eye.left': [-1, 0], 'eye.right': [1, 0], 'eye.sore': [1, 0] } },
        'eyes high': { range: [-1, 1], pick: [-1, 1], moves: { brows: [0, -1], 'eye.left': [0, -1], 'eye.right': [0, -1], 'eye.sore': [0, -1] } },
        'mouth high': { range: [-1, 0], pick: [-1, 0], moves: { mouth: [0, -1] } },
      },
      shape: [
        { at: [2, 5], rows: [
          '............44444444............',
          '..........443333333344..........',
          '........4433333333333344........',
          '.......443333333333333344.......',
          '.......543333322223333345.......',
          '.......443332222222233344.......',
          '.......443322211112223344.......',
          '.......443322111111223344.......',
          '.......443322221122223344.......',
          '.......443333332233333344.......',
          '.......434445542245544434.......',
          '.......445555552255555544.......',
          '.......445555552155555544.......',
          '.......445555552155555544.......',
          '.......434444432134444434.......',
          '.......432233332133332234.......',
          '.......443233332233332344.......',
          '........4433333223333344........',
          '........5433333333333345........',
          '........5433333333333345........',
          '........5443333443333445........',
          '........5443333333333445........',
          '........6544333333334456........',
          '.........65434555543456.........',
          '.........65443322334456.........',
          '..........654433334456..........',
          '............65544556............',
          '............YYYYYYYY............',
          '............YYyyyyYY............',
          '............YYyyyyYY............',
          '............YYyyyyYY............',
        ] },
      ],
      swells: [
        { at: [10, 14], rows: [
          '................',
          '......1341......',
          '......1341......',
          '......1451......',
          '......1561......',
          '......1561......',
          '12221.1451.12221',
          '12221.1341.12221',
          '.111..1221..111.',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '....12344321....',
          '.....123321.....',
        ] },
        // The brow's shelf and the sockets go where the brows go.
        { slot: 'brows', at: [0, 1], rows: [
          '2222222222222222',
          '3333333223333333',
          '.ccccc....ccccc.',
          '.ccccc....ccccc.',
          '.bcccb....bcccb.',
          '.1bbb......bbb1.',
        ] },
      ],
      shows: {
        blood1: [{ at: [22, 11], rows: ['..Rr.', '...rR', '....r', '....R', '....r', '....r', '....R'] }],
        blood2: [
          { at: [22, 11], rows: [
            '.rr..',
            '..r..',
            '...R.',
            '.....',
            '.....',
            '.....',
            '.....',
            '....r',
            '....R',
            '....r',
            '...r.',
            '...R.',
            '...r.',
            '...R.',
            '...r.',
            '..r..',
          ] },
        ],
        blood3: [
          { at: [19, 25], rows: ['r', 'R', 'r'] },
          { at: [17, 29], rows: ['r', 'R'] },
          { at: [21, 11], rows: ['r.', '.R', '.r'] },
        ],
        ...BROW_LINEN,
      },
    },
  },
};
