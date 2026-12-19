// Age, as marks (SPEC 12.8): sunken cheeks and age lines. Each goes on any head, each drawn once for each jaw
// (`seams`), in the skin's own steps, so it is on any skin what it is on the three's.
//
// Sunken cheeks: the hollow under the cheekbone, each side. In the paint, the cheek's shade a step deeper and a
// pixel further in, from under the cheekbone down toward the corner of the mouth; in the relief (`swells`), the
// cheek sunk there, so a light from the side leaves it dark under a lit cheekbone. It is where the cheek is.
//
// Age lines: two across the brow, set from where the build's brows sit; one above and one below the outer corner of
// each eye, set from the eye; and one each side from the wing of the nose down past the corner of the mouth, set
// from the mouth. Each pixel of a line is the skin a step or two deeper than the skin it was drawn on and set a
// little into it (`@` `#` `$` `%` `^`, colours.ts), so in an even light it is a step of shade and a light from the
// side finds a fine crease. Laid over the hollow of a sunken cheek, and under every other mark, the brows, the eyes,
// and whatever the mouth shows; under a cap or a band, hair, a moustache, or a beard, what is covered is covered.

import type { Part, Piece } from '@html-games/faces';
import { HEADS } from './heads.ts';

/** A piece drawn for one jaw, or for those named. */
const on = (jaw: string | readonly string[], piece: Piece): Piece => ({ ...piece, seams: { jaw: [jaw].flat() } });

/** The marks of age, in the order they are laid: the hollow, then the lines over it. */
export const AGE: Record<string, Part> = {
  'sunken cheeks': {
    fits: HEADS,
    shape: [
      on('long', { at: [9, 22], rows: [
        '.6554........4556.',
        '66654........45666',
        '.6654........4566.',
        '..654........456..',
        '...5..........5...',
      ] }),
      on('wide', { at: [8, 23], rows: [
        '544..............445',
        '5544............4455',
        '554..............455',
        '.44..............44.',
      ] }),
      on('slight', { at: [10, 22], rows: [
        '554..........455',
        '.654........456.',
        '.65..........56.',
        '..5..........5..',
      ] }),
      on('rounded', { at: [10, 22], rows: [
        '5544........4455',
        '6654........4566',
        '6654........4566',
        '.654........456.',
        '..55........55..',
      ] }),
      on('cornered', { at: [7, 23], rows: [
        '.5554............4555.',
        '.56554..........45565.',
        '.56554..........45565.',
        '..554............455..',
        '...54............45...',
      ] }),
    ],
    swells: [
      on('long', { at: [9, 22], rows: [
        '.abba........abba.',
        'abccb........bccba',
        'abccb........bccba',
        '.bccb........bccb.',
        '.abba........abba.',
        '..aa..........aa..',
      ] }),
      on('wide', { at: [7, 23], rows: [
        '.abba............abba.',
        '.bccb............bccb.',
        '.bccb............bccb.',
        '.abba............abba.',
        '..aa..............aa..',
      ] }),
      on('slight', { at: [10, 22], rows: [
        'abb..........bba',
        '.bcb........bcb.',
        '.bcb........bcb.',
        '.abb........bba.',
        '..aa........aa..',
      ] }),
      on('rounded', { at: [10, 22], rows: [
        '.abb........bba.',
        'abcb........bcba',
        'abcb........bcba',
        '.bcb........bcb.',
        '.abb........bba.',
        '..aa........aa..',
      ] }),
      on('cornered', { at: [7, 23], rows: [
        '.21ab............ba12.',
        '.20bba..........abb02.',
        '.20bba..........abb02.',
        '.21aa............aa12.',
      ] }),
    ],
  },
  // Never with the mole, which sits where the line by the mouth ends and reads as part of it.
  'age lines': {
    fits: HEADS,
    notWith: { marks: ['mole'] },
    shape: [
      // Across the brow.
      on(['long', 'rounded'], { slot: 'brows', at: [2, -3], rows: ['...######...', '............', '.##@@..@@##.'] }),
      on(['wide', 'cornered'], { slot: 'brows', at: [3, -4], rows: ['..######..', '..........', '####..####'] }),
      on('slight', { slot: 'brows', at: [3, -3], rows: ['..######..', '..........', '##@@..@@##'] }),
      // At the outer corner of each eye.
      on(['long', 'wide', 'cornered'], { slot: 'eye.left', at: [-2, 0], rows: ['%', '.', '.', '$'] }),
      on(['long', 'wide', 'cornered'], { slot: 'eye.right', at: [6, 0], rows: ['%', '.', '.', '$'] }),
      on(['slight', 'rounded'], { slot: 'eye.left', at: [-1, 0], rows: ['%', '.', '.', '$'] }),
      on(['slight', 'rounded'], { slot: 'eye.right', at: [5, 0], rows: ['%', '.', '.', '$'] }),
      // From the nose past the corners of the mouth.
      on('long', { slot: 'mouth', at: [1, -1], rows: ['..%......%..', '.^........^.', '^..........^', '^..........^'] }),
      on('wide', { slot: 'mouth', at: [-1, -1], rows: ['..%..........%..', '.%............%.', '$..............$', '%..............%'] }),
      on('cornered', { slot: 'mouth', at: [-1, -1], rows: ['..%..........%..', '.%............%.', '%..............%', '^..............^'] }),
      on('slight', { slot: 'mouth', at: [2, -1], rows: ['.$......$.', '%........%', '^........^'] }),
      on('rounded', { slot: 'mouth', at: [1, -1], rows: ['..%......%..', '.%........%.', '%..........%', '^..........^'] }),
    ],
  },
};
