import { stackHeight } from '@html-games/light/webgl';

/**
 * The battlefield's picture of heights (SPEC §11.5), built afresh each frame for the light: a game
 * pixel a pixel, each holding how high what stands there is, as a level from 0 (the ground) to 255
 * (`LIGHT.top`). Every standing thing's height picture is placed into it where, and turned as, its
 * colours are drawn, and the taller is on top. A thing with open air under it (the laser tower's
 * head on its mast) says how high its underside is, and the pixel keeps that and the top of what
 * stands beneath, so light passes between (the light package's `stackHeight`). No Phaser and no
 * canvas here, so placing is tested in Node.
 */

/**
 * The picture of heights, row by row: a `Uint32Array` lying over an `ImageData`'s bytes, as the light
 * package reads it: the top of what stands there in the red (low) byte, the underside of that thing
 * in the green, and the top of what stands under it in the blue.
 */
export interface HeightField {
  w: number;
  h: number;
  data: Uint32Array;
}

/** A picture's heights as levels: 0 where nothing stands. `unders`: its undersides, where it has open air beneath it. */
export interface HeightPicture {
  w: number;
  h: number;
  levels: Uint8Array;
  unders?: Uint8Array;
}

/** A transform, as Phaser's matrix holds one: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** Heights in game pixels as levels of `top`: whatever stands at all is at least level 1, so it is never taken for the ground. */
export function levelsOf(height: ArrayLike<number>, top: number): Uint8Array {
  const out = new Uint8Array(height.length);
  for (let i = 0; i < out.length; i++) {
    const h = height[i]!;
    if (h > 0) out[i] = Math.min(255, Math.max(1, Math.round((h / top) * 255)));
  }
  return out;
}

/** `parent` with a child's place in it applied: moved to (x, y), turned, and scaled (a negative scale mirrors it). */
export function within(parent: Affine, x: number, y: number, rotation: number, scaleX: number, scaleY: number): Affine {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const [a, b, c, d, e, f] = parent;
  const [la, lb, lc, ld] = [cos * scaleX, sin * scaleX, -sin * scaleY, cos * scaleY];
  return [a * la + c * lb, b * la + d * lb, a * lc + c * ld, b * lc + d * ld, a * x + c * y + e, b * x + d * y + f];
}

/**
 * Places a picture's heights in the field. `m` takes the picture's pixels (its corner at 0, 0) to the
 * field's; each pixel of the field whose middle falls in the picture takes the picture's pixel
 * there, as the colours are drawn (nearest, no blending). The taller is on top, whichever is placed
 * first, and where the picture has nothing the field is left as it was.
 *
 * `sink` makes it an overlay lying on the part it belongs to (a wear sheet on its plate, whose dents
 * are lower than the plate): its height is the one kept, unless what is there stands more than
 * `sink` levels over it (something else, taller, drawn there first).
 */
export function place(field: HeightField, pic: HeightPicture, m: Affine, sink?: number): void {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0) return;
  const xs = [e, a * pic.w + e, c * pic.h + e, a * pic.w + c * pic.h + e];
  const ys = [f, b * pic.w + f, d * pic.h + f, b * pic.w + d * pic.h + f];
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(field.w - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(field.h - 1, Math.ceil(Math.max(...ys)));
  // The field's pixel back to the picture's: one step along a row of the field moves (ua, va) in the picture.
  const [ua, va, uc, vc] = [d / det, -b / det, -c / det, a / det];
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - f;
    let u = ua * (x0 + 0.5 - e) + uc * py;
    let v = va * (x0 + 0.5 - e) + vc * py;
    let at = y * field.w + x0;
    for (let x = x0; x <= x1; x++, u += ua, v += va, at++) {
      if (u < 0 || v < 0 || u >= pic.w || v >= pic.h) continue;
      const i = Math.floor(v) * pic.w + Math.floor(u);
      const level = pic.levels[i]!;
      if (level === 0) continue;
      const there = field.data[at]!;
      if (sink === undefined) field.data[at] = stackHeight(there, level, pic.unders?.[i] ?? 0);
      // An overlay lies on something solid: its top replaces that thing's.
      else if ((there & 0xff) <= level + sink) field.data[at] = ((there & 0xffffff00) | level) >>> 0;
    }
  }
}
