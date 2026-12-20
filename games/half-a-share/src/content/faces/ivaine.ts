// Ivaine Sarn, the wick, cut into parts (SPEC 12.8). Every pixel that shows on her is from her picture as it was drawn
// whole; what was painted since lies under her nose, her burn, and her mole, and under her hair on the coat, so her
// head and her coat go on other people. Fine-boned, and a little narrower than life: a narrow oval face drawing in to a small chin, on a long slim neck; a
// high clear forehead, a thin straight nose, a small mouth; the youngest of them, and tired under the eyes. A shiny
// burn on her right cheek (the picture's left), where a flame answered once; a mole by the left corner of her mouth.
// Her fair hair parted, thick and loose on her right, its braid over her left shoulder as in the Deep, and over it a
// linen band (headgear of its own: it goes over any hair, or none); the blue-grey coat open at the throat. A hurt
// shows on her left (the picture's right).
//
// How a part is written, and `_` and `~`: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Piece, Recipe } from '@html-games/faces';
import { cloth } from './colours.ts';
import { CROWNS, HEADS, JAWS } from './heads.ts';

/** Ivaine as a recipe. */
export const IVAINE_RECIPE: Recipe = {
  parts: { build: 'fine', ears: 'plain', nose: 'straight', dress: 'open', hair: 'loose', headgear: 'band', brows: 'slight', eyes: 'common', mouth: 'small' },
  marks: ['burn', 'mole'],
  colours: { skin: 'weathered', hair: 'fair', eyes: 'green' },
};

/** Linen round the brow, with its stain by the worst wound bound, at her left (the picture's right): what her hair shows when she is bound, and a bare fine or oval head. */
export const BROW_LINEN: Record<string, Piece[]> = {
  band: [{ at: [6, 10], rows: ['NnnnnnnnnnnnnnnnnnnnnnnN', 'nnnnnnnnnNnnnnnnnnnnnnnn', 'NNnnnnnnnnnnnnnnnnNnnnNN'] }],
  stain1: [{ at: [22, 10], rows: ['....', '..x.'] }],
  stain2: [{ at: [22, 10], rows: ['.xx.', '...x'] }],
  stain3: [{ at: [22, 10], rows: ['x...', '.r..', '.xx.'] }],
};

/** Her parts, by kind. */
export const IVAINE: Record<string, Record<string, Part>> = {
  build: {
    // The head's own skin, brow to neck, whole: under her nose the bridge carries on, under her burn and her mole
    // the skin is the other side's. Its mouth has no measure: a row up it meets the nose, a row down it runs
    // off the chin; its eyes go no further apart: a pixel out they reach the edge of so narrow a face.
    fine: {
      seams: { crown: 'narrow', jaw: 'slight' },
      slots: { brows: [10, 13], 'eye.left': [11, 16], 'eye.right': [20, 16], 'eye.sore': [20, 16], nose: [13, 24], mouth: [11, 25], 'cheek.left': [11, 21], 'cheek.right': [23, 21], 'ear.left': [8, 16], 'ear.right': [26, 16], side: [25, 13] },
      measures: {
        'eyes apart': { range: [-1, 0], pick: [0, 0], moves: { 'eye.left': [-1, 0], 'eye.right': [1, 0], 'eye.sore': [1, 0] } },
        'eyes high': { range: [-1, 1], pick: [-1, 1], moves: { brows: [0, -1], 'eye.left': [0, -1], 'eye.right': [0, -1], 'eye.sore': [0, -1] } },
      },
      shape: [
        { at: [2, 5], rows: [
          '............44444444............',
          '..........443333333344..........',
          '........5433333333333345........',
          '.......543333333333333345.......',
          '.......543333322223333345.......',
          '.......544333222222333445.......',
          '.......443322211112223344.......',
          '.......543322111111223345.......',
          '........4332222112222334........',
          '........4333333223333334........',
          '........4344454224544434........',
          '........4555555225555554........',
          '........4555554214555554........',
          '........4555554214555554........',
          '........3455543213455543........',
          '........3223333213333223........',
          '........4333333223333334........',
          '........4433333223333344........',
          '.........54333333333345.........',
          '.........54333333333345.........',
          '.........54333344333345.........',
          '..........543333333345..........',
          '..........543333333345..........',
          '...........5434444345...........',
          '............54322345............',
          '...........Yy654456yY...........',
          '............YYyyyyYY............',
          '............YyyyyyyY............',
          '.............YyyyyY.............',
          '.............YyyyyY.............',
          '.............YyyyyY.............',
        ] },
      ],
      swells: [
        { at: [11, 14], rows: [
          '..............',
          '.....1441.....',
          '.....1441.....',
          '.....2552.....',
          '.....2662.....',
          '.....2662.....',
          '2221.2552.1222',
          '1221.1331.1221',
          '.11...11...11.',
          '.aa........aa.',
          '.a..........a.',
          '.a..........a.',
          '..............',
          '..............',
          '..............',
          '....123321....',
          '.....1221.....',
        ] },
        // The brow's shelf and the sockets go where the brows go.
        { slot: 'brows', at: [1, 1], rows: [
          '22222222222222',
          '33333322333333',
          'ccccc....ccccc',
          'ccccc....ccccc',
          'bcccb....bcccb',
          '1bbb......bbb1',
        ] },
      ],
      shows: {
        blood1: [{ at: [21, 11], rows: ['..Rr.', '...rR', '....r', '....R', '....r', '....r', '....R'] }],
        blood2: [
          { at: [21, 11], rows: [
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
            '..r..',
          ] },
        ],
        blood3: [
          { at: [19, 25], rows: ['r', 'R', 'r'] },
          { at: [17, 29], rows: ['r', 'R'] },
          { at: [20, 11], rows: ['r.', '.R', '.r'] },
        ],
        ...BROW_LINEN,
      },
    },
  },
  nose: {
    // Thin and straight. A row shorter than Aldith's: on her head the head's own bridge shows above it.
    straight: {
      fits: HEADS,
      shape: [{ slot: 'nose', at: [0, -4], rows: ['..332133..', '..332133..', '..332133..', '.34321343.', '4347437433'] }],
      swells: [{ slot: 'nose', at: [2, -4], rows: ['.2662.', '.2662.', '.2772.', '.3773.', '236632'] }],
    },
  },
  marks: {
    // On the picture's left cheek, level with the skin and shinier. It goes on any cheek.
    burn: {
      fits: HEADS,
      shape: [{ slot: 'cheek.left', at: [0, 0], rows: ['zZz.', 'ZzzZ', '.zZ.', '.Z..'] }],
    },
    // By the corner of the small mouth, placed from where the build's mouth sits. Never with a wide mouth, whose
    // corner covers it when it turns down, or with a beard or a moustache: the beard hides it whole, and the
    // moustache's end hangs over it or beside it.
    mole: {
      fits: HEADS,
      notWith: { mouth: ['thin', 'full'], 'facial hair': ['moustache', 'beard'] },
      shape: [{ slot: 'mouth', at: [11, 2], rows: ['M'] }],
    },
  },
  dress: {
    // The coat open at the throat, the neck showing down its opening. Drawn round her own neck; it goes on any
    // head with a neck, a wider chin lying behind its collar. The shoulders run off the picture at each side.
    open: {
      fitsSeams: { jaw: JAWS },
      inks: cloth([106, 118, 128]),
      shape: [
        { at: [0, 32], rows: [
          'oooqoooOooOoqq........qqoOoooOooqooo',
          'ooOoooOoooOooqq......qqOoooOoooOoooO',
          'oOoooOoooOoooOoq....qoOoooOoooooooOo',
          'OoooOoooOoooOoooq..qoooOoooOooOooOoo',
        ] },
      ],
    },
  },
  hair: {
    // Fair hair parted in the middle and loose at each side, its braid over the picture's right shoulder. In two
    // layers. Behind the head and neck, the hair that hangs at the back, painted whole in the jaw's shadow (`D`): a
    // jaw and a neck cover as much of it as they are wide. In front (layer 1, over a beard), the hair over the crown, swept from the parting
    // down to a hairline that rises over the middle of the brow (the two rows that were under her band, drawn in the
    // fourth round), and the hair that falls down each side over the temples, the ears, and what is worn; `!` beside
    // it at the height of an ear: none stands out past the hair that covers it. Bound, the linen goes round the brow.
    loose: {
      fitsSeams: { crown: CROWNS },
      shape: [
        { layer: -1, at: [10, 10], rows: [
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDD.',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
          'DDDDDDDDDDDDDDDDD',
        ] },
        { layer: 1, at: [2, 5], rows: [
          '.........hhjjjhHHhjjjhh.........',
          '.......HhhjjjjhHHhjjjjhhH.......',
          '.....HhhhjjjjjhHHhjjjjjhhhH.....',
          '....HhhjjjjhhhhHHhhhhjjjjhhH....',
          '....Hhjjhh............hhjjhH....',
          '....Hhjh................hjhH....',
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
          '...!Hhjh................hjhH!...',
          '...!Hhjh.................jhH!...',
          '...!Hhjh.................hHj!...',
          '....Hhjh.................Hjh....',
          '....Hhjh.................jhH....',
          '....Hhjh.................hHj....',
          '....Hhjh.................Hjh....',
          '....Hhjh.................jhH....',
          '....Hhjh.................hHj....',
          '....Hhjh.................Hjh....',
          '....hjh..................jhH....',
          '.........................hHj....',
          '.........................Hjh....',
          '.........................jhH....',
        ] },
      ],
      shows: BROW_LINEN,
    },
  },
  headgear: {
    // The linen band she wears round her head over her hair, across the top of the brow. Laid onto what is there
    // (`onto`): over her loose hair it is the hair's width, as it was drawn; over hair scraped back, or on a bare
    // head, it takes that width, so it is never wider than what it is tied round. (Written a pixel wider each side
    // than her hair, for a thicker head of hair than hers: the curls.) It has no binding of its own:
    // while a wound is bound it is off, and the linen round the brow is the hair's or the head's (render/faces.ts).
    band: {
      fitsSeams: { crown: CROWNS },
      shape: [{ layer: 1, at: [2, 8], onto: true, rows: ['...FFffffffffffffffffffffffFF...', '...FFFffffffFffffffFffffffFFF...'] }],
    },
  },
  brows: {
    // A pixel shorter at each outer end than Aldith's.
    slight: {
      fits: HEADS,
      inFlesh: true,
      shows: {
        plain: [{ slot: 'brows', at: [0, 0], rows: ['................', '.bbbbb....bbbbb.', '................'] }],
        well: [{ slot: 'brows', at: [0, 0], rows: ['..bbbb....bbbb..', '.b............b.', '................'] }],
        sour: [{ slot: 'brows', at: [0, 0], rows: ['................', '.bbb...55...bbb.', '....bbb66bbb....'] }],
        fight: [{ slot: 'brows', at: [0, 0], rows: ['................', '.bbbbb.55.bbbbb.', '...bbbb66bbbb...'] }],
        flinch: [{ slot: 'brows', at: [0, 0], rows: ['....bbb..bbb....', '..bb........bb..', '.b............b.'] }],
      },
    },
  },
  mouth: {
    // Twelve wide, set a pixel in from where a build's mouth sits.
    small: {
      fits: HEADS,
      inFlesh: true,
      swells: [{ slot: 'mouth', at: [4, 0], rows: ['.1221.', '122221', '123321', '.1aa1.'] }],
      shows: {
        plain: [{ slot: 'mouth', at: [1, 0], rows: ['............', '...LLLLLL...', '....llll....', '............'] }],
        well: [{ slot: 'mouth', at: [1, 0], rows: ['.2L......L2.', '...LLLLLL...', '...llllll...', '............'] }],
        sour: [{ slot: 'mouth', at: [1, 0], rows: ['............', '...LLLLLL...', '..7llllll7..', '.7........7.'] }],
        fight: [{ slot: 'mouth', at: [1, 0], rows: ['............', '.7LLLLLLLL7.', '...555555...', '............'] }],
        flinch: [{ slot: 'mouth', at: [1, 0], rows: ['..LLLLLLLL..', '..mttTTttm..', '..mTttttTm..', '...llllll...'] }],
        speak: [{ slot: 'mouth', at: [1, 0], rows: ['...LLLLLL...', '...mttttm...', '...mmmmmm...', '....llll....'] }],
        half: [{ slot: 'mouth', at: [1, 0], rows: ['............', '...LLLLLL...', '...mmmmmm...', '....llll....'] }],
        slack: [{ slot: 'mouth', at: [1, 0], rows: ['............', '....LLLL....', '.....mm.....', '....llll....'] }],
      },
    },
  },
};
