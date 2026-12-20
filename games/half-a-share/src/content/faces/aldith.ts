// Aldith Corrow, the blade who leads, cut into parts (SPEC 12.8). Every pixel that shows on her is from her picture as
// it was drawn whole; what was painted since lies under her nose and her scar, and under her braids on the collar, so
// her head and her collar go on other people. Lean, and a little longer and squarer in the jaw than life: a long face, the skull its widest part, hard
// cheekbones over cheeks a little hollow, a long nose, a firm square jaw and chin, a thin level mouth. Past forty and
// weathered. A thin pale seam of a scar from the hairline over her left brow (the picture's right), parting the brow,
// and on down the cheek; a nose broken once, its ridge set a pixel aside half way down. Bareheaded as in the Deep, her
// dark hair scraped tight back with a grey streak in it, a thin braid each side hanging clear of the jaw; the quilted
// collar of the faded red coat standing round her neck. A hurt shows on her right (the picture's left).
//
// How a part is written, and `_` and `~`: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Piece, Recipe } from '@html-games/faces';
import { cloth } from './colours.ts';
import { CROWNS, HEADS, JAWS } from './heads.ts';

/** Aldith as a recipe. */
export const ALDITH_RECIPE: Recipe = {
  parts: { build: 'lean', ears: 'plain', nose: 'broken', dress: 'quilted', hair: 'scraped', brows: 'level', eyes: 'common', mouth: 'thin' },
  marks: ['scar'],
  colours: { skin: 'weathered', hair: 'dark', eyes: 'grey' },
};

/**
 * Linen round the brow, with its stain by the worst wound bound, at her right (the picture's left): what her hair
 * shows when she is bound, and a bare lean or heavy head.
 */
export const BROW_LINEN: Record<string, Piece[]> = {
  band: [{ at: [6, 10], rows: ['NnnnnnnnnnnnnnnnnnnnnnnN', 'nnnnnnnNnnnnnnnnnnnnnnnn', 'NNnnnnnnnnnnnnnnnnNnnnNN'] }],
  stain1: [{ at: [9, 10], rows: ['....', '.x..'] }],
  stain2: [{ at: [9, 10], rows: ['.xx.', 'x...'] }],
  stain3: [{ at: [9, 10], rows: ['...x', '..r.', '.xx.'] }],
};

/** Her parts, by kind. */
export const ALDITH: Record<string, Record<string, Part>> = {
  build: {
    // The head's own skin, hairline to neck, whole: under her nose the bridge carries on down from between the eyes
    // and fades into the cheeks' own step, and under her scar the skin is its own side's, mirrored from the other
    // (painted in the second round: none of it shows on her). Its swells: the brow's shelf, the sockets, the bridge
    // between the eyes and on down under the nose, cheekbones, hollow cheeks, the chin. Its seams: the crown its
    // hair was drawn on, the jaw and neck its collar was. Its measures move the eyes (the brows with them when they
    // go up or down, and a scar with the brows) and the mouth (a mole with it); the rest stays where it is. Blood by
    // the worst open wound, down her right side.
    lean: {
      seams: { crown: 'round', jaw: 'long' },
      slots: { brows: [10, 13], 'eye.left': [11, 16], 'eye.right': [20, 16], 'eye.sore': [11, 16], nose: [13, 25], mouth: [11, 26], 'cheek.left': [11, 21], 'cheek.right': [22, 22], 'ear.left': [6, 16], 'ear.right': [28, 16], side: [7, 13] },
      measures: {
        'eyes apart': { range: [-1, 1], pick: [0, 1], moves: { 'eye.left': [-1, 0], 'eye.right': [1, 0], 'eye.sore': [-1, 0] } },
        'eyes high': { range: [-1, 1], pick: [-1, 1], moves: { brows: [0, -1], 'eye.left': [0, -1], 'eye.right': [0, -1], 'eye.sore': [0, -1] } },
        'mouth high': { range: [-1, 0], pick: [-1, 0], moves: { mouth: [0, -1] } },
      },
      shape: [
        { at: [2, 5], rows: [
          '............44444444............',
          '..........443333333344..........',
          '........4433333333333344........',
          '.......443333333333333344.......',
          '......54444433333333444445......',
          '......44433322222222333444......',
          '......44332222111122223344......',
          '......44332221111112223344......',
          '......44332222211222223344......',
          '......44333333322333333344......',
          '......44344455422455444344......',
          '......44455555522555555444......',
          '......44455555521555555444......',
          '......44455555521555555444......',
          '......43344444321344444334......',
          '......43222333321333322234......',
          '......54323333322333332345......',
          '.......554433332233334455.......',
          '.......555433333333334555.......',
          '.......555433333333334555.......',
          '.......555433333333334455.......',
          '.......655443334433344556.......',
          '........5544333333334455........',
          '........6544333333334456........',
          '.........65443455543456.........',
          '.........65433222233456.........',
          '..........654332233456..........',
          '...........6554444556...........',
          '............YYYYYYYY............',
          '............YYyyyyYY............',
          '............YYyyyyYY............',
        ] },
      ],
      swells: [
        { at: [9, 14], rows: [
          '..................',
          '.......1341.......',
          '.......1341.......',
          '.......1451.......',
          '.......1561.......',
          '.......1561.......',
          '122221.1451.122221',
          '122221.1341.122221',
          '..11...1221...11..',
          '.aa.....11.....aa.',
          '.aa............aa.',
          '.aba..........aba.',
          '.aba..........aba.',
          '.aa............aa.',
          '..a............a..',
          '..................',
          '....1234554321....',
          '....2345665432....',
          '.....12344321.....',
        ] },
        // The brow's shelf and the sockets go where the brows go.
        { slot: 'brows', at: [-1, 1], rows: [
          '222222222222222222',
          '333333332233333333',
          '.cccccc....cccccc.',
          '.cccccc....cccccc.',
          '.bccccb....bccccb.',
          '.1bbbb......bbbb1.',
        ] },
      ],
      shows: {
        blood1: [{ at: [9, 11], rows: ['..Rr.', '..rR.', '.r...', '.R...', 'r....', 'r....', 'R....'] }],
        blood2: [
          { at: [9, 10], rows: [
            '..rr.',
            '.r..r',
            '.R...',
            '..R..',
            '.....',
            '.....',
            '.....',
            '.....',
            'r....',
            'R....',
            '.r...',
            'r....',
            'r....',
            'R....',
            'r....',
            'R....',
          ] },
          { at: [10, 27], rows: ['.r', '.R', '.r'] },
        ],
        blood3: [
          { at: [14, 26], rows: ['..r', '..R', '...', 'r..', 'R..', 'r..'] },
          { at: [21, 21], rows: ['r.', '.R', '.r'] },
          { at: [13, 11], rows: ['r.', 'Rr', '.R'] },
        ],
        ...BROW_LINEN,
      },
    },
  },
  nose: {
    // From under the eyes to the nostrils, set by its nostrils: the ridge six wide, the tip eight, nostrils and
    // wings ten. The longest of the three: on the other two heads it runs up between the eyes.
    broken: {
      fits: HEADS,
      shape: [{ slot: 'nose', at: [0, -5], rows: ['..341243..', '..341243..', '..341243..', '..341243..', '.34321243.', '3457437543'] }],
      swells: [{ slot: 'nose', at: [2, -5], rows: ['.1761.', '.2871.', '.2872.', '.3983.', '.4994.', '259952'] }],
    },
  },
  marks: {
    // The seam, from the hairline over the brow and on down the cheek, set from where the build's brows sit: it
    // skips the eye's three rows. Where it crosses the brow it parts it (`brow`: set on over the brows, in every
    // state), so the gap is wherever the scar is and on no one without it.
    scar: {
      fits: HEADS,
      shape: [{ slot: 'brows', at: [12, -4], rows: ['z..', 'z..', '.z.', '.z.', '.z.', '.z.', '.z.', '...', '...', '...', '.z.', '.z.', '..z', '..z', '..z', '..z'] }],
      shows: { brow: [{ slot: 'brows', at: [13, 0], rows: ['z', 'z', 'z'] }] },
    },
  },
  dress: {
    // The collar and coat, standing round the neck: its tips come up beside the jaw, and a neck shows down its
    // opening. Drawn round her own jaw; it goes on any head with a neck, a wider jaw lying over its tips. The
    // shoulders run off the picture at each side (drawn out to its sides in the ninth round).
    quilted: {
      fitsSeams: { jaw: JAWS },
      inks: cloth([140, 64, 54]),
      shape: [
        { at: [0, 32], rows: [
          '.........qqq............qqq.........',
          'OooqooooOooOoq........qoOooOooooqooO',
          'oOoooOoooOoooOoq....qoOoooOoooOoooOo',
          'OoooOoooOoooOoooq..qoooOoooOoooOoooO',
        ] },
      ],
    },
  },
  hair: {
    // Hair scraped tight back, with a thin braid each side (the grey streak is the hair's own colour, whatever
    // colour the hair is). In two layers. Behind the head, the hair at the back of it, painted whole: a head shows
    // as much of it at each side as it is narrower than the hair, and its ears lie over it. In front (layer 1, over
    // a beard), the hair over the crown down to the hairline and round the temples, and the braids, which hang over
    // what is worn. Bound,
    // the linen goes round the brow, over the hair at each side.
    scraped: {
      fitsSeams: { crown: CROWNS },
      shape: [
        { layer: -1, at: [7, 9], rows: [
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
          'HhHHHHHHHHHHHHHHHHHHhH',
        ] },
        { layer: 1, at: [2, 5], rows: [
          '...........HhgjjhhhhH...........',
          '.........HhhhggjjhhhhhH.........',
          '.......HhhhhhggjhhhhhhhhH.......',
          '......HhhhhHHHggHHHHHhhhhH......',
          '.....HhhH..............HhhH.....',
          '.....Hh..................hH.....',
        ] },
        { layer: 1, at: [2, 22], rows: [
          '....jh....................hj....',
          '....hH....................Hh....',
          '....Hh....................hH....',
          '....jh....................hj....',
          '....hH....................Hh....',
          '....Hh....................hH....',
          '....jh....................hj....',
          '....hH....................Hh....',
          '....Hh....................hH....',
          '....jh....................hj....',
          '....Hh....................hH....',
          '....jh....................hj....',
        ] },
      ],
      shows: BROW_LINEN,
    },
  },
  brows: {
    // Three rows over both eyes, for each mood, a fight, and a flinch. Whole: the gap in hers is her scar's.
    level: {
      fits: HEADS,
      inFlesh: true,
      shows: {
        plain: [{ slot: 'brows', at: [0, 0], rows: ['................', 'bbbbbb....bbbbbb', '................'] }],
        well: [{ slot: 'brows', at: [0, 0], rows: ['.bbbbb....bbbbb.', 'b..............b', '................'] }],
        sour: [{ slot: 'brows', at: [0, 0], rows: ['................', 'bbbb...55...bbbb', '....bbb66bbb....'] }],
        fight: [{ slot: 'brows', at: [0, 0], rows: ['................', 'bbbbbb.55.bbbbbb', '..bbbbb66bbbb...'] }],
        flinch: [{ slot: 'brows', at: [0, 0], rows: ['....bbb..bbb....', '.bbb........bbb.', 'b..............b'] }],
      },
    },
  },
  mouth: {
    // Four rows; `speak` and `half` are the speaker's, turn about. Its swell is the lips and the dip under them.
    // Too wide for the fine chin.
    thin: {
      fits: ['lean', 'heavy', 'oval', 'square'],
      inFlesh: true,
      swells: [{ slot: 'mouth', at: [3, 0], rows: ['..1331..', '12222221', '12333321', '1.aaaa.1'] }],
      shows: {
        plain: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '...LLLLLLLL...', '....llllll....', '..............'] }],
        well: [{ slot: 'mouth', at: [0, 0], rows: ['32L........L23', '...LLLLLLLL...', '...llllllll...', '..............'] }],
        sour: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '...LLLLLLLL...', '..7llllllll7..', '.7..........7.'] }],
        fight: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '.7LLLLLLLLLL7.', '6..55555555..6', '..............'] }],
        flinch: [{ slot: 'mouth', at: [0, 0], rows: ['..LLLLLLLLLL..', '..mttTttTttm..', '..mTttTttTtm..', '...llllllll...'] }],
        speak: [{ slot: 'mouth', at: [0, 0], rows: ['...LLLLLLLL...', '...mttttttm...', '...mmmmmmmm...', '....llllll....'] }],
        half: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '...LLLLLLLL...', '...mmmmmmmm...', '....llllll....'] }],
        slack: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '....LLLLLL....', '.....mmmm.....', '.....llll.....'] }],
      },
    },
  },
};
