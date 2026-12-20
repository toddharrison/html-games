// Brows and a mouth that are nobody's (SPEC 12.8, "Women's faces"): drawn in the ninth round, for any head. The
// three's own are in their files; the eyes are eyes.ts.
//
// How a part is written: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Ink, Part } from '@html-games/faces';
import { HEADS } from './heads.ts';

/** A lip of the bowed mouth: a step of the person's skin, tinted toward rose more than the other mouths' are. */
const lip = (step: string, tint: readonly number[], gloss: number): Ink => ({ ramp: 'skin', step, tint, form: 'head', gloss });

export const BROWS: Record<string, Part> = {
  // A fine brow, one pixel thick, arched: the inner head where the level brows lie, the arch a row above it over the
  // outer half of the eye, the tail a pixel down again. In every mood it keeps some of its arch: lifted (`well`) the
  // whole brow goes up to the arch's row, its tail left low; drawn down (`sour`) the head dips to the crease; in a fight it runs low to the
  // crease (the crease a step lighter than under the other brows); in a flinch the inner heads go up and the tails
  // down, as the others do. Its colour is the brow's own a quarter of the way to the skin's shade: a finer line.
  arched: {
    fits: HEADS,
    inFlesh: true,
    inks: { b: { ramp: 'hair', step: 'b', toward: { ramp: 'skin', step: '4', by: 0.25 }, form: 'head' } },
    shows: {
      plain: [{ slot: 'brows', at: [0, 0], rows: ['.bb..........bb.', 'b..bbb....bbb..b', '................'] }],
      well: [{ slot: 'brows', at: [0, 0], rows: ['..bbbb....bbbb..', 'bb............bb', '................'] }],
      sour: [{ slot: 'brows', at: [0, 0], rows: ['.b............b.', 'b.bb...44...bb.b', '....bb.55.bb....'] }],
      fight: [{ slot: 'brows', at: [0, 0], rows: ['.b............b.', 'b.bbbb.44.bbbb.b', '......b55b......'] }],
      flinch: [{ slot: 'brows', at: [0, 0], rows: ['....bb....bb....', '..bb........bb..', '.b............b.'] }],
    },
  },
};

export const MOUTH: Record<string, Part> = {
  // A small full mouth: four pixels of lip over four, where the small mouth is six over four, its corners a pixel
  // of shade and not of lip; the lower lip lit in its middle. Its lips are its own inks (`L` upper, `l` lower, `X`
  // the lower lip's light): steps of the person's skin, lighter than the other mouths' and tinted further toward
  // rose, so it has colour on every skin and none of its own. Under a moustache or a beard the upper lip is behind
  // the hair, as any mouth's (`L`). Its swell is a fuller lower lip.
  bowed: {
    fits: HEADS,
    inFlesh: true,
    inks: { L: lip('4', [1.08, 0.64, 0.7], 0.3), l: lip('2', [1.1, 0.68, 0.73], 0.35), X: lip('1', [1.12, 0.77, 0.79], 0.4) },
    swells: [{ slot: 'mouth', at: [4, 0], rows: ['.1221.', '123321', '134431', '.1aa1.'] }],
    shows: {
      plain: [{ slot: 'mouth', at: [1, 0], rows: ['............', '...5LLLL5...', '....lXXl....', '............'] }],
      well: [{ slot: 'mouth', at: [1, 0], rows: ['.25......52.', '...LLLLLL...', '....lXXl....', '............'] }],
      sour: [{ slot: 'mouth', at: [1, 0], rows: ['............', '....LLLL....', '...5lXXl5...', '..5......5..'] }],
      fight: [{ slot: 'mouth', at: [1, 0], rows: ['............', '..5LLLLLL5..', '....5555....', '............'] }],
      flinch: [{ slot: 'mouth', at: [1, 0], rows: ['..LLLLLLLL..', '..mttTTttm..', '..mTttttTm..', '...llllll...'] }],
      speak: [{ slot: 'mouth', at: [1, 0], rows: ['....LLLL....', '....mttm....', '....mmmm....', '....lXXl....'] }],
      half: [{ slot: 'mouth', at: [1, 0], rows: ['............', '...5LLLL5...', '....mmmm....', '....lXXl....'] }],
      slack: [{ slot: 'mouth', at: [1, 0], rows: ['............', '....LLLL....', '.....mm.....', '....lXXl....'] }],
    },
  },
};
