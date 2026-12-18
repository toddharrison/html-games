// What hangs from the roof (SPEC 12.1, "what is overhead is drawn overhead"): the cap of each of the mine's timber
// sets, the beam across the gallery's roof from post to post, and the soda straws over the chamber's floor. Baked once
// from the level as a picture of its own, apart from the ground; each frame it is laid over everything on the floor,
// only on the tiles the hireling sees, a little see-through over anyone beneath it (`overheadSolid`), and the light
// layer lights it from below (`LayerFrame.overhead`). Unlit, like the ground; no DOM, so it is tested in Node.

import type { Store } from '@html-games/core/platform';
import { DETAIL } from '../content/deep.ts';
import { OVERHEAD } from '../content/light.ts';
import type { Level } from '../sim/deep/level.ts';
import { ART } from './ground.ts';
import { noise, rollAt } from './noise.ts';

/** What hangs overhead, over the whole level at `ART` pixels a tile: each pixel of it (by its index) and its colour. */
export interface Overhead {
  w: number;
  h: number;
  at: Int32Array;
  rgb: Uint8ClampedArray;
}

/** RGBA pixels, as an ImageData has them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const WOOD = [122, 86, 52] as const;
/** A straw's tube, wet calcite darker than the floor under it, and its tip, pale where the drop hangs. */
const STRAW = [150, 108, 70] as const;
const TIP = [238, 228, 204] as const;

export function bakeOverhead(l: Level): Overhead {
  const { w, h } = l;
  const W = w * ART;
  const H = h * ART;
  const px = new Map<number, readonly [number, number, number]>();
  /** Paint over the pixels of a rectangle in tiles; `paint` gives each one's colour, or null to leave it. */
  const over = (x0: number, y0: number, x1: number, y1: number, paint: (x: number, y: number) => readonly [number, number, number] | null) => {
    for (let py = Math.max(0, Math.floor(y0 * ART)); py < Math.min(H, Math.ceil(y1 * ART)); py++) {
      for (let p = Math.max(0, Math.floor(x0 * ART)); p < Math.min(W, Math.ceil(x1 * ART)); p++) {
        const c = paint((p + 0.5) / ART, (py + 0.5) / ART);
        if (c) px.set(py * W + p, c);
      }
    }
  };
  const tone = (c: readonly number[], k: number) => [c[0]! * k, c[1]! * k, c[2]! * k] as const;
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const t = ty * w + tx;
      const d = l.detail[t]!;
      if (d & DETAIL.timber && (ty === 0 || !(l.detail[t - w]! & DETAIL.timber))) {
        // The cap, across from the post at one wall to the post at the other, its ends in the rock: wood and its
        // grain only, for the light layer lights it from below.
        let last = ty;
        while (last + 1 < h && l.detail[(last + 1) * w + tx]! & DETAIL.timber) last++;
        const cx = tx + 0.5;
        const lean = 0.16 * (rollAt(tx, ty, 18) - 0.5);
        over(tx, ty - 0.2, tx + 1, last + 1.2, (x, y) => (Math.abs((x - cx - lean * (y - ty - 1)) / 0.11) < 1 ? tone(WOOD, 0.72 + 0.5 * noise(x * 26, y * 1.6 + tx)) : null));
      }
      if (d & DETAIL.straws) {
        // A clutch of soda straws, seen end on from above: thin tubes of wet calcite, each with its pale tip where
        // the drop hangs, most round where the drip falls (the ground's saucer, when it has one).
        const cx = tx + 0.3 + 0.4 * rollAt(tx, ty, 11);
        const cy = ty + 0.3 + 0.4 * rollAt(tx, ty, 12);
        const n = 8 + Math.floor(rollAt(tx, ty, 19) * 9);
        for (let k = 0; k < n; k++) {
          const a = rollAt(tx + k, ty, 20) * 6.3;
          const r = 0.06 + 0.3 * rollAt(tx, ty + k, 21) ** 1.5;
          const x = Math.min(tx + 0.9, Math.max(tx + 0.03, cx + Math.cos(a) * r));
          const y = Math.min(ty + 0.9, Math.max(ty + 0.03, cy + Math.sin(a) * r));
          const at = Math.floor(y * ART) * W + Math.floor(x * ART);
          const k2 = 0.85 + 0.3 * rollAt(tx + k, ty + k, 22);
          px.set(at, tone(STRAW, k2));
          px.set(at + W + 1, tone(TIP, k2));
        }
      }
    }
  }
  const at = Int32Array.from([...px.keys()].sort((a, b) => a - b));
  const rgb = new Uint8ClampedArray(at.length * 3);
  at.forEach((i, k) => rgb.set(px.get(i)!, k * 3));
  return { w: W, h: H, at, rgb };
}

/**
 * How solid what hangs overhead is over someone beneath it, 0 to 1: the page's `?overhead=<0 to 100>` (`asked`, a
 * percent, kept within 0 to 100) sets it and is kept in `store` for the next visit; `?overhead=` with no value forgets
 * it; with neither (or not a number), what was kept, or else `OVERHEAD.solid`.
 */
export function overheadSolid(asked: string | null, store: Store): number {
  if (asked === '') store.remove('overhead');
  else if (asked !== null && asked.trim() !== '' && Number.isFinite(Number(asked))) store.set('overhead', Math.max(0, Math.min(100, Math.round(Number(asked)))));
  const kept = store.get<unknown>('overhead', null);
  return typeof kept === 'number' && kept >= 0 && kept <= 100 ? kept / 100 : OVERHEAD.solid;
}

/**
 * Lay what is overhead into `out`, a picture whose top-left pixel is the level's art pixel (`x0`, `y0`): cleared, then
 * each overhead pixel on a tile the hireling sees (`seenAt`), solid, or only `solid` so (0 to 1) where `under` (one a
 * pixel of `out`) marks someone or something of theirs beneath.
 */
export function layOverhead(o: Overhead, out: Pixels, x0: number, y0: number, seenAt: (x: number, y: number) => boolean, under: Uint8Array | null, solid: number): void {
  out.data.fill(0);
  const over = Math.round(255 * solid);
  for (let k = 0; k < o.at.length; k++) {
    const i = o.at[k]!;
    const px = (i % o.w) - x0;
    const py = Math.floor(i / o.w) - y0;
    if (px < 0 || py < 0 || px >= out.width || py >= out.height) continue;
    if (!seenAt(Math.floor((i % o.w) / ART), Math.floor(i / o.w / ART))) continue;
    const j = py * out.width + px;
    out.data[j * 4] = o.rgb[k * 3]!;
    out.data[j * 4 + 1] = o.rgb[k * 3 + 1]!;
    out.data[j * 4 + 2] = o.rgb[k * 3 + 2]!;
    out.data[j * 4 + 3] = under?.[j] ? over : 255;
  }
}
