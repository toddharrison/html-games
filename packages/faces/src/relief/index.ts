// `@html-games/faces/relief`: a face's shape for a light (`@html-games/light/webgl`'s `lightSprite` takes these
// planes as they are). Floats and a square root, so not for a sim: a game's drawing calls it.
//
// Each form the game names is its own thing: it stands at its `base`, and a round one rises from its own outline,
// steep at its edge and level across its middle, so a light's edge follows the head and not a line down its middle.
// A soft form (the head) takes the parts' swells on top of that and is eased once, so they turn the light over a
// pixel or two. An ink's `lift` stands it proud of its form; what is set into the face later (`proud`) stands out
// of whatever it lies on. The line is lowest.

import { type Written, LINE, NOTHING } from '../make.ts';
import type { Shape } from '../parts.ts';

/** How far each pixel of `form` is, in pixels, from the nearest pixel that isn't (1 at its edge): by chamfer, 3 a step and 4 a diagonal. */
function depths(face: Written, form: string): Float32Array {
  const { w, h } = face;
  const d = new Float32Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]!);
  for (let i = 0; i < w * h; i++) d[i] = face.made[i]! > LINE && face.inks[face.made[i]!]!.form === form ? 1e6 : 0;
  for (const way of [1, -1]) {
    for (let k = 0; k < w * h; k++) {
      const i = way === 1 ? k : w * h - 1 - k;
      const [x, y] = [i % w, Math.floor(i / w)];
      d[i] = Math.min(d[i]!, at(x - way, y) + 3, at(x, y - way) + 3, at(x - way, y - way) + 4, at(x + way, y - way) + 4);
    }
  }
  return d.map((v) => v / 3);
}

/** How far up a round edge a pixel `d` in from it has come, 0 to 1 at `full` pixels in: steep at the edge, level at the top. */
const rise = (d: number, full: number) => Math.sqrt(1 - (1 - Math.min(1, (d - 0.5) / full)) ** 2);

/**
 * The shape of `face` by the game's numbers, each plane the face's size, row by row from the top left, pixel for
 * pixel with its paint. `height`: how far each pixel stands toward the viewer, in pixels; 0 where there is no face.
 * `gloss`, 0 dry to 1, and `metal`, 0 to 1: the inks' own, of what shows. `glint`: 1 where an ink that shows catches
 * a light in the dark.
 */
export function reliefOf(face: Written, shape: Shape): { height: Float32Array; gloss: Float32Array; glint: Uint8Array; metal: Float32Array } {
  const { w, h, inks, made, top } = face;
  const out = { height: new Float32Array(w * h), gloss: new Float32Array(w * h), glint: new Uint8Array(w * h), metal: new Float32Array(w * h) };
  const deep: Record<string, Float32Array> = {};
  const soft: Record<string, Float32Array> = {};
  for (const [name, form] of Object.entries(shape.forms)) {
    if (form.round) deep[name] = depths(face, name);
    if (!form.soft) continue;
    // A soft form before it is eased: its base, each ink's lift, its roundness, and the swell.
    const raw = (soft[name] = new Float32Array(w * h));
    for (let i = 0; i < w * h; i++) {
      const ink = inks[made[i]!]!;
      if (made[i]! <= LINE || ink.form !== name) continue;
      raw[i] = form.base + (ink.lift ?? 0) + (form.round ? form.round[0] * rise(deep[name]![i]!, form.round[1]) : 0) + shape.step * face.swell[i]!;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (made[i] === NOTHING) continue;
      const ink = inks[made[i]!]!;
      const form = made[i] === LINE ? undefined : shape.forms[ink.form];
      let z = shape.line;
      if (form?.soft) {
        // Eased: each pixel with its neighbours of the same form, itself counting four times, its sides twice.
        const raw = soft[ink.form]!;
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [nx, ny] = [x + dx, y + dy];
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (made[j]! <= LINE || inks[made[j]!]!.form !== ink.form) continue;
            const k = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
            sum += raw[j]! * k;
            n += k;
          }
        }
        z = sum / n;
      } else if (form) z = form.base + (form.round ? form.round[0] * rise(deep[ink.form]![i]!, form.round[1]) : 0) + (ink.lift ?? 0);
      const shown = inks[top[i]!]!;
      if (made[i] !== LINE) z += shown.proud ?? 0;
      out.height[i] = Math.max(shape.least, z);
      if (top[i] === LINE) continue;
      out.gloss[i] = shown.gloss ?? 0;
      out.glint[i] = shown.glint ? 1 : 0;
      out.metal[i] = shown.metal ?? 0;
    }
  }
  return out;
}
