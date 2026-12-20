// Bram Oake, the shield, cut into parts (SPEC 12.8). Every pixel that shows on him is from his picture as it was drawn
// whole; what was painted since lies under his nose, his wart, and his stubble, so his head goes on other people.
// Heavy: a broad face, full in the cheek and as wide at the mouth as at the eyes, on a wide round jaw blue with
// stubble; a thick brow under the cap's rim, eyes set wide, a full lower lip, a tooth gone. A nose broken flat; a wart
// on his left cheek (the picture's right); his right ear (the picture's left) bitten short at the top. The steel cap
// of the Deep, low on the brow: plain, dark, and cold beside his skin, its shine one small hard highlight; mail to the
// chin and the green coat at the picture's corners. A hurt shows on his right (the picture's left); bound, the linen
// goes down that cheek from under the cap.
//
// How a part is written, and `_` and `~`: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part, Recipe } from '@html-games/faces';
import { BROW_LINEN } from './aldith.ts';
import { cloth, INKS } from './colours.ts';
import { CROWNS, HEADS, JAWS } from './heads.ts';

/** Bram as a recipe. */
export const BRAM_RECIPE: Recipe = {
  parts: { build: 'heavy', ears: 'bitten', nose: 'flat', dress: 'mail', 'facial hair': 'stubble', headgear: 'cap', brows: 'thick', eyes: 'common', mouth: 'full' },
  marks: ['wart'],
  colours: { skin: 'weathered', hair: 'brown', eyes: 'brown' },
};

/** His parts, by kind. */
export const BRAM: Record<string, Record<string, Part>> = {
  build: {
    // The head's own skin from under the cap's rim to the chin, whole: the jaw under his stubble is shaven skin in
    // the stubble's own light and shade a step lighter, its edge a step darker, a shadow under the lip round the
    // chin he already had; under the nose the bridge carries on, under the wart the cheek is the other cheek's
    // (painted in the second round: none of it shows on him). No skull above the rim and no neck were ever drawn
    // (the mail's line sits where a neck would), so only his cap and his mail go on it. The only build with a
    // place for ears. Its measures: the eyes can't go higher, for the rim.
    heavy: {
      seams: { crown: 'broad', jaw: 'wide' },
      slots: { brows: [10, 14], 'eye.left': [10, 17], 'eye.right': [21, 17], 'eye.sore': [10, 17], nose: [13, 24], mouth: [11, 26], 'ear.left': [5, 16], 'ear.right': [29, 16], 'cheek.left': [10, 22], 'cheek.right': [25, 22], side: [7, 13] },
      measures: {
        'eyes apart': { range: [-1, 0], pick: [-1, 0], moves: { 'eye.left': [-1, 0], 'eye.right': [1, 0], 'eye.sore': [-1, 0] } },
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
          '.....5433322222222222233345.....',
          '.....5433322222222222233345.....',
          '.....5433332222222222333345.....',
          '.....5444433333333333344445.....',
          '.....5544444444444444444455.....',
          '.....5443333333223333333445.....',
          '.....5445555554334555555445.....',
          '.....4445555554224555555444.....',
          '.....4445555554224555555444.....',
          '.....4445555554224555555444.....',
          '.....4334444443223444444334.....',
          '.....4332223333223333222334.....',
          '.....4332233333223333322334.....',
          '.....4433333333333333333344.....',
          '.....5443333333333333333445.....',
          '.....5433443333333333443345.....',
          '.....5433333333333333333345.....',
          '.....5443333333333333333445.....',
          '......54433333333333333445......',
          '......54433344444444333445......',
          '.......544333443344333445.......',
          '........5544333333334455........',
          '..........665444444566..........',
          '...........YYYYYYYYYY...........',
          '...........YyyyyyyyyY...........',
          '...........YyyyyyyyyY...........',
        ] },
      ],
      swells: [
        { at: [8, 14], rows: [
          '....................',
          '....................',
          '....................',
          '........3553........',
          '........3663........',
          '........3663........',
          '........4774........',
          '12332...2442...23321',
          '12332...1221...23321',
          '1222............2221',
          '....................',
          '......12333321......',
          '....................',
          '....................',
          '....................',
          '....................',
          '....123455554321....',
          '.....1234554321.....',
          '......12333321......',
        ] },
        // The brow's shelf and the sockets go where the brows go.
        { slot: 'brows', at: [-2, 0], rows: [
          '33333333333333333333',
          '55555555544555555555',
          '44444444433444444444',
          '.cddddc......cddddc.',
          '.cddddc......cddddc.',
          '.bccccb......bccccb.',
          '..bbbb........bbbb..',
        ] },
      ],
      shows: {
        blood1: [{ at: [8, 14], rows: ['.Rr', '.r.', 'r..', 'r..', 'R..'] }],
        blood2: [{ at: [7, 14], rows: ['.r...', '...r.', '..R..', '..r..', '.....', '.r...', '.R...', 'r....', 'r....', 'R....', 'r....', '.R...'] }],
        blood3: [
          { at: [15, 25], rows: ['r', 'R', 'r'] },
          { at: [10, 28], rows: ['r.', 'R.', '.r'] },
          { at: [24, 15], rows: ['r.', '.R', '.r'] },
        ],
        ...BROW_LINEN,
      },
    },
  },
  ears: {
    // Both ears, the picture's left one bitten short: its top row gone and a notch in it. `~`: no line is drawn
    // over the top of either. Drawn on the heavy head; the square head's ears sit where its do, so it goes on that too.
    bitten: { fits: ['heavy', 'square'], shape: [
      { slot: 'ear.left', at: [0, 1], rows: ['~.', '34', '.5', '35', '45', '.5'] },
      { slot: 'ear.right', at: [0, 0], rows: ['.~', '43', '43', '53', '53', '54', '5.'] },
    ] },
    // A plain pair, small: the rim lit, the hollow by the head in shade. On any head, where the head says its ears
    // are; hair that falls over the side of the head covers them.
    plain: { fits: HEADS, shape: [
      { slot: 'ear.left', at: [0, 1], rows: ['34', '35', '35', '45', '.5'] },
      { slot: 'ear.right', at: [0, 1], rows: ['43', '53', '53', '54', '5.'] },
    ] },
  },
  nose: {
    // Broken flat, and the shortest of the three: on a longer face the head's own bridge shows above it.
    flat: {
      fits: HEADS,
      shape: [{ slot: 'nose', at: [0, -3], rows: ['..432234..', '..432234..', '.43222234.', '4574334754'] }],
      swells: [{ slot: 'nose', at: [0, -3], rows: ['..357753..', '..357753..', '.24688642.', '1357997531'] }],
    },
  },
  marks: {
    // On the cheek, standing off it. Never with the scar, which runs down that cheek.
    wart: {
      fits: HEADS,
      notWith: { marks: ['scar'] },
      shape: [{ slot: 'cheek.right', at: [0, 0], rows: ['V', 'M'] }],
      swells: [{ slot: 'cheek.right', at: [0, 0], rows: ['4', '4'] }],
    },
  },
  dress: {
    // Mail to the chin and the coat at the corners. In two layers. In front, the mail over the shoulders and
    // chest. Behind the head, the mail standing round the neck, painted whole in its shade: a jaw covers as much of
    // it as it is wide, and a neck shows above the chest.
    mail: {
      fitsSeams: { jaw: JAWS },
      inks: cloth([66, 88, 54]),
      shape: [
        { layer: -1, at: [9, 31], rows: [
          'AkAkAkAkAkAkAkAkAk',
          'kAkAkAkAkAkAkAkAkA',
          'AkAkAkAkAkAkAkAkAk',
        ] },
        { at: [0, 31], rows: [
          'AaAaAaAaA..................aAaAaAaAa',
          'aAaAaAaAaAa..............AaAaAaAaAaA',
          'AaAaAaAaAaAa............AaAaAaAaAaAa',
          'aAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaA',
          'OoooOoooOoAaAaAaAaAaAaAaAaoOoooOoooO',
        ] },
      ],
    },
  },
  headgear: {
    // The steel cap, low on the brow, over a whole head and whatever hair is on it: it goes on any. Laid after the
    // hair in the same layer (1, in front of the face), it hides the hair over the crown, and what hangs below its rim shows (the hair behind
    // the head, at the temples, the braids). Hair that stands out past it over the crown (curls, a knot) it presses
    // down: `!` all round it from the top of the picture to its rim, so nothing shows beside or above it there.
    // Bound, the linen goes down the side of the head from under it (`side`:
    // where a build says that is), over any hair there. Its rim is a row above where the brows rest, so it keeps
    // them from going higher.
    cap: {
      fitsSeams: { crown: CROWNS },
      within: { 'eyes high': [-1, 0] },
      shape: [
        { layer: 1, at: [0, 0], rows: [
          '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
          '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
          '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
          '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
          '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
          '!!!!!!!!!!!ssccvvvvccccss!!!!!!!!!!!',
          '!!!!!!!!!ssccvSSvvvcccccsss!!!!!!!!!',
          '!!!!!!!ssccccvSvvvvcccccccsss!!!!!!!',
          '!!!!!!sscccccvvvvvvccccccccsss!!!!!!',
          '!!!!!!ssccccccvvvvccccccccssss!!!!!!',
          '!!!!!!ssssccccccccccccccssssss!!!!!!',
          '!!!!!!ssccvvvvvvvvvvvvvvccssss!!!!!!',
          '!!!!!!CCCCCCCCCCCCCCCCCCCCCCCC!!!!!!',
        ] },
      ],
      shows: {
        band: [
          { slot: 'side', at: [0, 0], rows: [
            'nnN',
            'nnN',
            'nnN',
            'nnN',
            'NnN',
            'nnN',
            'nnN',
            'nnN',
            'nNN',
            'nnN',
            'nnN',
            'nnN',
            'NnN',
            'nnN',
            'nnN',
            'nnN',
            'nNN',
            'nnN',
          ] },
        ],
        stain1: [{ slot: 'side', at: [0, 4], rows: ['.x.'] }],
        stain2: [{ slot: 'side', at: [0, 3], rows: ['xx.', 'x..'] }],
        stain3: [{ slot: 'side', at: [0, 2], rows: ['.x.', '..x', '.rx', 'xx.'] }],
      },
    },
  },
  brows: {
    // Heavy brows, two pixels thick in every state, where the others are one: the upper row in the brow's colour,
    // the lower, nearer the eye, a step darker (`B`), tapering to a single row at the outer tail; a pixel wider each
    // side than the others. At rest they sit low over the eyes, the lower row on the lid's shelf; lifted (`well`) the
    // whole brow goes up a row; drawn down (`sour`) they slant, the tails up and the inner heads down at the crease;
    // set in a fight, both rows run low and level in to the crease; in a flinch the inner heads go up and the tails down. They stand a
    // little proud of the skin (their own `b` and `B`).
    thick: {
      fits: HEADS,
      inFlesh: true,
      inks: { b: { ...INKS.b!, proud: 0.3 }, B: { ...INKS.B!, proud: 0.3 } },
      shows: {
        plain: [{ slot: 'brows', at: [-1, 0], rows: ['..................', '..bbbbb....bbbbb..', '.bBBBBB....BBBBBb.'] }],
        well: [{ slot: 'brows', at: [-1, 0], rows: ['..bbbbb....bbbbb..', '.bBBBBB....BBBBBb.', '..................'] }],
        sour: [{ slot: 'brows', at: [-1, 0], rows: ['.bbb..........bbb.', '..bbbbb.55.bbbbb..', '....BBBB66BBBB....'] }],
        fight: [{ slot: 'brows', at: [-1, 0], rows: ['..................', '.bbbbbbb55bbbbbbb.', '..BBBBBB66BBBBBB..'] }],
        flinch: [{ slot: 'brows', at: [-1, 0], rows: ['....bbbb..bbbb....', '..bbBBB....BBBbb..', '.bb............bb.'] }],
      },
    },
  },
  mouth: {
    // The gap of his missing tooth is in its own rows (`m` among the teeth). Too wide for the fine chin.
    full: {
      fits: ['lean', 'heavy', 'oval', 'square'],
      inFlesh: true,
      swells: [{ slot: 'mouth', at: [1, 0], rows: ['.1222222221.', '123333333321', '.1234444321.', '..1.aaaa.1..'] }],
      shows: {
        plain: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '.7LLLLLLLLLL7.', '...llllllll...', '..............'] }],
        well: [{ slot: 'mouth', at: [0, 0], rows: ['7L..........L7', '.LtttttmttttL.', '..llllllllll..', '..............'] }],
        sour: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '...LLLLLLLL...', '.7llllllllll7.', '7............7'] }],
        fight: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '7LLLLLLLLLLLL7', '..5555555555..', '..............'] }],
        flinch: [{ slot: 'mouth', at: [0, 0], rows: ['.LLLLLLLLLLLL.', '.mttTttmTttTm.', '.mTttTttTttTm.', '..llllllllll..'] }],
        speak: [{ slot: 'mouth', at: [0, 0], rows: ['..LLLLLLLLLL..', '..mtttmttttm..', '..mmmmmmmmmm..', '...llllllll...'] }],
        half: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '..LLLLLLLLLL..', '..mmmmmmmmmm..', '...llllllll...'] }],
        slack: [{ slot: 'mouth', at: [0, 0], rows: ['..............', '....LLLLLL....', '.....mmmm.....', '....llllll....'] }],
      },
    },
  },
};
