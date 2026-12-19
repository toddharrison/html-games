// Facial hair, in degrees (SPEC 12.8): none, stubble, a moustache, a beard with its moustache. A kind of its own, in
// the person's hair colour, on any head. Each is drawn once for each jaw (`seams`: the piece for another jaw is left
// out), a pixel at a time, since no one drawing serves every jaw: the lean head's (`long`), the heavy (`wide`), the
// fine (`slight`), the oval (`rounded`), and the square head's (`cornered`). What is set from the mouth alone (a
// moustache, a smile's lift, a frown) is one drawing for two jaws whose mouths are as wide: the lean and the oval,
// the heavy and the square.
//
// Stubble lies on the skin, under the person's marks (a mole or a scar shows through it); a moustache and a beard lie
// in front of the face (layer 1), over the marks and over what is worn, and under the hair that falls in front.
//
// Stubble is the jaw's own skin in shade (`u`, deeper `U`) with bristle scattered in it (`P`: the shade taken half
// way to the hair's colour, so it is dark on a fair skin and light on a dark one as the hair is): the paint of a jaw
// not shaven for some days, from under the nose to under the chin, the lips showing through it.
//
// A moustache and a beard are hair (`J` lit, `d`, `K` in shade, `Q` deepest), standing a little off the skin. The
// moustache sits where the build's mouth sits, on the row over the upper lip (two rows on the heavy head, which has
// the room), its ends hanging down past the corners of the mouth. The beard is that moustache joined to the hair of
// the cheeks, jaw, and chin, which is drawn where the jaw is: it stops under the cheekbone, leaves the lips their
// place (skin, where the mouth is set), fills the chin out a pixel each side, and hangs below it over the neck and
// whatever is worn, to the foot of the picture, and rounded off short of it on the fine head's long neck. With either, the mouth sits no higher than the build set it (`within`): a row up it would be
// under the nose with no room for the moustache.
//
// What the mouth shows on hair is the hair's to take (`takes`, colours.ts): the lips are behind it, a crease is its
// own deepest shade, a cheek lifted in a smile its lightest; teeth, an open mouth, the lower lip, blood, and linen
// show as they do anywhere. On stubble a lifted cheek is lit stubble (`I`). A smile also moves the hair itself
// (`shows.well`), and a frown is cut into a beard (`shows.sour`).

import type { Part, Piece } from '@html-games/faces';
import { JAWS } from './heads.ts';

/** A piece drawn for one jaw, or for those named. */
const on = (jaw: string | readonly string[], piece: Piece): Piece => ({ ...piece, seams: { jaw: [jaw].flat() } });
/** A piece of a moustache or a beard: in front of the face (layer 1), over its marks and what is worn, under the hair that falls over it. */
const grown = (pieces: Piece[]): Piece[] => pieces.map((piece) => ({ ...piece, layer: 1 }));

/** The moustache alone, on each jaw: from where the build's mouth sits. */
const MOUSTACHE: Piece[] = [
  on(['long', 'rounded'], { slot: 'mouth', at: [0, 0], rows: ['..KdJddddJdK..', '.dK........Kd.', '.K..........K.'] }),
  on(['wide', 'cornered'], { slot: 'mouth', at: [0, -1], rows: ['...KdJddJdK...', '.KdJddddddJdK.', 'Kd..........dK', 'K............K'] }),
  on('slight', { slot: 'mouth', at: [0, 0], rows: ['...KdJddJdK...', '..dK......Kd..', '..K........K..'] }),
];

/** A beard's moustache, joined to the cheeks, and the lips' place under it, bare. */
const LIPS: Piece[] = [
  on(['long', 'rounded'], { slot: 'mouth', at: [0, 0], rows: ['.dKdJddddJdKd.', '..Q44444444Q..', '..Q44444444Q..'] }),
  on(['wide', 'cornered'], { slot: 'mouth', at: [0, -1], rows: ['...KdJddJdK...', 'dKdJddddddJdKd', '..Q44444444Q..', '..Q44444444Q..'] }),
  on('slight', { slot: 'mouth', at: [0, 0], rows: ['..dKdJddJdKd..', '...Q444444Q...', '...Q444444Q...'] }),
];

/** A beard's cheeks, jaw, and chin, on each jaw: where the jaw is. */
const JAW: Piece[] = [
  on('long', { at: [2, 22], rows: [
    '.......K................K.......',
    '.......KK..............KK.......',
    '.......QKd............dKQ.......',
    '.......KKdd..........ddKK.......',
    '.......KKdd..........ddKK.......',
    '........KKddKKKKKKKKddKK........',
    '........QKdJdKKKKKKdJdKQ........',
    '........KKdJdKQQQQKdJdKK........',
    '........QKdJJdJJJJdJJdKQ........',
    '.........KKdJdJddJdJdKK.........',
    '.........QKddJdJJdJddKQ.........',
    '..........KKdJddddJdKK..........',
    '...........QKddJJddKQ...........',
    '............QKKddKKQ............',
  ] }),
  on('wide', { at: [2, 23], rows: [
    '.....K....................K.....',
    '.....KK..................KK.....',
    '.....QKd................dKQ.....',
    '.....KKdd..............ddKK.....',
    '.....KKddJddKKKKKKKKddJddKK.....',
    '......QKdJddKKKKKKKKddJdKQ......',
    '......KKddJddKQQQQKddJddKK......',
    '......QKdJddJdJJJJdJddJdKQ......',
    '.......KKdJdJJdJJdJJdJdKK.......',
    '........QKdJddJddJddJdKQ........',
    '.........KKddJdJJdJddKK.........',
    '..........QKddJddJddKQ..........',
    '...........QKKddddKKQ...........',
  ] }),
  on('slight', { at: [2, 23], rows: [
    '.........K............K.........',
    '.........KK..........KK.........',
    '.........QKd........dKQ.........',
    '..........KKdKKKKKKdKK..........',
    '..........QKdKKKKKKdKQ..........',
    '..........KKdJKQQKJdKK..........',
    '..........QKdJJJJJJdKQ..........',
    '...........KKdJddJdKK...........',
    '...........QKdJJJJdKQ...........',
    '............KKddddKK............',
    '.............QKKKKQ.............',
  ] }),
  on('rounded', { at: [2, 21], rows: [
    '.......K................K.......',
    '........KK............KK........',
    '........QKd..........dKQ........',
    '........KKdd........ddKK........',
    '........KKdd........ddKK........',
    '........KKddKKKKKKKKddKK........',
    '........QKdJdKKKKKKdJdKQ........',
    '........KKdJdKQQQQKdJdKK........',
    '........QKdJJdJJJJdJJdKQ........',
    '.........KKdJdJddJdJdKK.........',
    '.........QKddJdJJdJddKQ.........',
    '..........KKdJdJJdJdKK..........',
    '..........QKdJddddJdKQ..........',
    '...........QKddJJddKQ...........',
    '............QKKddKKQ............',
  ] }),
  on('cornered', { at: [2, 23], rows: [
    '.....K....................K.....',
    '.....KK..................KK.....',
    '.....QKd................dKQ.....',
    '.....KKdd..............ddKK.....',
    '.....KKddJddKKKKKKKKddJddKK.....',
    '.....QKdJdddKKKKKKKKdddJdKQ.....',
    '.....KKddJddKKQQQQKKddJddKK.....',
    '.....QKdJddJdJdJJdJdJddJdKQ.....',
    '......KKdJdJdJJddJJdJdJdKK......',
    '........QKdJdJddJdJdJdKQ........',
    '.........KKddJdJJdJddKK.........',
    '..........QKddJddJddKQ..........',
    '...........QKKddddKKQ...........',
  ] }),
];

/**
 * A smile under a moustache: its ends go light and turn up a pixel beside the nose. Under a beard: the hair over the
 * lifted cheeks, at each side of the moustache, goes light. Set on after the mouth (render/faces.ts), by the mouth's
 * own name for what it shows.
 */
const SMILE: Record<'moustache' | 'beard', Piece[]> = {
  moustache: [
    on(['long', 'rounded'], { slot: 'mouth', at: [0, -1], rows: ['.J..........J.', '.JJJ......JJJ.', '.JJ........JJ.'] }),
    on(['wide', 'cornered'], { slot: 'mouth', at: [0, -1], rows: ['J............J', 'JJJ........JJJ', 'JJ..........JJ'] }),
    on('slight', { slot: 'mouth', at: [0, -1], rows: ['.J..........J.', '..JJ......JJ..', '..JJ......JJ..'] }),
  ],
  beard: [
    on(['long', 'rounded'], { slot: 'mouth', at: [0, 0], rows: ['JJ..........JJ', '.J..........J.'] }),
    on(['wide', 'cornered'], { slot: 'mouth', at: [0, 0], rows: ['JJ..........JJ', '.J..........J.'] }),
    on('slight', { slot: 'mouth', at: [0, 0], rows: ['.JJ........JJ.', '..J........J..'] }),
  ],
};

/** A frown in a beard: the creases that run out and down from the corners of the mouth, in the hair's deepest shade. */
const FROWN: Piece[] = [
  on(['long', 'rounded'], { slot: 'mouth', at: [0, 2], rows: ['.Q..........Q.', 'QQ..........QQ'] }),
  on(['wide', 'cornered'], { slot: 'mouth', at: [0, 2], rows: ['.Q..........Q.', 'QQ..........QQ'] }),
  on('slight', { slot: 'mouth', at: [0, 2], rows: ['..Q........Q..', '.QQ........QQ.'] }),
];

/** The parts of the kind, clean being none of them. */
export const FACIAL: Record<string, Part> = {
  stubble: {
    fitsSeams: { jaw: JAWS },
    shape: [
      on('long', { at: [2, 25], rows: [
        '.......UP..............uU.......',
        '.......UuuPuuPuuuPuuPuPuU.......',
        '........UPuuPuuuuuuPuuUU........',
        '........UUuPuuuuuuuuPuPU........',
        '.........UPuuUUUUUUuPuU.........',
        '.........UUuPuuPuuPuuUU.........',
        '..........UPuuPuuuPuPU..........',
        '...........UUPUUPUUUU...........',
      ] }),
      // Bram's own, as it was drawn on his jaw, with the bristle in it.
      on('wide', { at: [8, 25], rows: [
        'UuP..uPuuuPuuPu..PuU',
        'UPuuPuuuPuuPuuuPuuPU',
        'UUuPuuPuuuuuuPuuPuUU',
        'UUPuuPuuuuuuuuPuuPUU',
        'UUUPuuUUUUUUUUuuPUUU',
        '.UUPuPuu....uuPuPUU.',
        '..UUPUuPuuPuuPUPUU..',
        '......UPUUPUUU......',
      ] }),
      on('slight', { at: [2, 24], rows: [
        '.........U............U.........',
        '.........UPuuPuuuPuuPuU.........',
        '..........UuPuuuuuuPuU..........',
        '..........UPuuuuuuuuPU..........',
        '...........UUPUUUUPUU...........',
        '............UPuPuuPU............',
        '.............UUPUUU.............',
      ] }),
      on('rounded', { at: [2, 24], rows: [
        '........UP............uU........',
        '........UuPuuPuuuPuuPuPU........',
        '........UPuPuuuuuuuPuuUU........',
        '........UUuPuuuuuuuuPuPU........',
        '.........UPuUUUUUUUuPuU.........',
        '.........UUPuuPuuPuuuUU.........',
        '..........UPuPuuuPuPUU..........',
        '............UPUUPUUU............',
      ] }),
      on('cornered', { at: [7, 25], rows: [
        '.UuP..uPuuuPuuPu..PuU.',
        '.UPuuPuuuPuuPuuuPuuPU.',
        '.UUuPuuPuuuuuuPuuPuUU.',
        '.UUPuuPuuuuuuuuPuuPUU.',
        '.UUUPuuUUUUUUUUuuPUUU.',
        '.UUUPuPuuPuuPuuPuPUUU.',
        '...UUPUUPUUPUUPUPUU...',
      ] }),
    ],
  },
  moustache: { fitsSeams: { jaw: JAWS }, within: { 'mouth high': [0, 1] }, shape: grown(MOUSTACHE), shows: { well: SMILE.moustache } },
  beard: { fitsSeams: { jaw: JAWS }, within: { 'mouth high': [0, 1] }, shape: grown([...JAW, ...LIPS]), shows: { well: SMILE.beard, sour: FROWN } },
};
