// The measures of a face that tests/strips.test.ts takes of the three and tests/made-faces.test.ts of a made person:
// where its skin lies and where its eyes are, read off its relief.

import { type Face, FACE_ART, faceRelief } from '../src/render/faces.ts';

/** Where a face's skin lies in a row, ears and all (by its gloss: hair, linen, and cloth are dry), and how wide that is. */
export function skinIn(f: Face, y: number): { from: number; to: number; wide: number } {
  const r = faceRelief(f);
  const xs = Array.from({ length: FACE_ART.w }, (_, x) => x).filter((x) => r.gloss[y * FACE_ART.w + x]! > 0);
  return { from: xs[0]!, to: xs.at(-1)!, wide: xs.at(-1)! - xs[0]! + 1 };
}

/** The row of a face's eyes, and the columns of their whites and irises in it. */
export function eyesIn(f: Face): { y: number; xs: number[] } {
  const r = faceRelief(f);
  const y = Math.floor([...r.glint].indexOf(1) / FACE_ART.w);
  return { y, xs: Array.from({ length: FACE_ART.w }, (_, x) => x).filter((x) => r.gloss[y * FACE_ART.w + x]! > 0.85) };
}
