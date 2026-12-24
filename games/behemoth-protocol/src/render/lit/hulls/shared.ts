import { Rng } from '../../../sim/rng';
import { PAL } from '../../palette';
import { ARMOR_STAGES } from '../../effects/statusFx';
import { HEIGHTS } from '../heights';
import { paint, type LitPicture } from '../picture';

/**
 * What every hull's family draws the same way: the wear on a plate (the Class II's, render/lit/behemoth.ts,
 * as each other hull's). The tread pods every tracked hull shares are the Class II's (`treadFrame`,
 * `treadWreck`), on its own pod's heights.
 */

/** Burnt metal: soot, as the old art's scorch (render/oldPictures/placeholder.ts `CHAR`). */
const CHAR = ['#0c0a09', '#1d1916', '#2b2521', '#3d342e'] as const;

/**
 * A sheet of `ARMOR_STAGES` frames of wear on `surface` inside `region`, each adding to the last
 * (the old art's `makeWear`: the same marks from the same seed): a blotch of soot, or a dent, the
 * surface's own pixel set `HEIGHTS.behemoth.dent` lower. A mark's height is the surface's where it
 * lies, so a dent in a plate on a slope stays on the slope.
 */
export function wearSheet(surface: LitPicture, region: (x: number, y: number) => boolean, perStage: number, seed: number): LitPicture[] {
  const { w, h } = surface;
  const rng = new Rng(seed);
  const cells: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (region(x, y)) cells.push([x, y]);
  const marks = Array.from({ length: perStage * ARMOR_STAGES }, () => {
    const [x, y] = rng.pick(cells);
    return { x, y, scorch: rng.chance(0.55), spread: rng.int(0, 15) };
  });
  const z = (x: number, y: number) => surface.height[y * w + x]!;
  return Array.from({ length: ARMOR_STAGES }, (_, f) =>
    paint(w, h, (p) => {
      const dot = (x: number, y: number, c: string) => {
        if (region(x, y)) p.px(x, y, c, z(x, y));
      };
      for (const m of marks.slice(0, (f + 1) * perStage)) {
        if (m.scorch) {
          dot(m.x, m.y, CHAR[1]);
          ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).forEach(([dx, dy], i) => {
            if (m.spread & (1 << i)) dot(m.x + dx, m.y + dy, CHAR[2]);
          });
        } else {
          const i = m.y * w + m.x;
          p.px(m.x, m.y, PAL.outline, z(m.x, m.y) - HEIGHTS.behemoth.dent);
          p.rgba.set(surface.rgba.subarray(i * 4, i * 4 + 4), i * 4);
        }
      }
    }),
  );
}

/** Whether a picture paints the pixel (x, y), and the four beside it: a plate's own face, off its outline. */
export function faceOf(body: LitPicture): (x: number, y: number) => boolean {
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < body.w && y < body.h && body.rgba[(y * body.w + x) * 4 + 3]! > 0;
  return (x, y) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
}

/** The first `rows` rows of `src`, as a picture of their own (what a flank's wear sheet lies on). */
export function topRows(src: LitPicture, rows: number): LitPicture {
  const n = src.w * rows;
  return { w: src.w, h: rows, rgba: src.rgba.slice(0, n * 4), height: src.height.slice(0, n), ...(src.under ? { under: src.under.slice(0, n) } : {}) };
}
