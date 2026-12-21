import { decodeLight, encodeLight, LONGEST_SHADOW } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import { HEIGHTS } from './heights';
import type { LitSet, LitSheet } from './index';
import type { LitPicture } from './picture';

/**
 * The pictures lit once (SPEC §11.5 "Outside the battle", "Slow machines and old browsers"): each
 * lit picture with its colours lit by one fixed light from the upper left (`LIGHT.once`), worked
 * once in plain JavaScript, so a page with no light worked each frame (quality off, a browser
 * without WebGL2) and the screens outside the battle show the new pictures with a lit side and a
 * dark one, never flat. A picture lit once is the lit picture with new colours: the same size,
 * heights, and open air; what is clear stays clear (no drop shadow is painted). Pure, no Phaser:
 * made and tested in Node, the same bytes every time.
 *
 * The light is the light package's soft look (`lightHeights` in its open.ts, the CPU twin of the
 * layer the battle is lit by) for a sun alone, worked here only where a picture paints and on its
 * heights as they are: the package's lights every pixel of a picture of whole levels and costs some
 * 1.6 µs a pixel, which for the boot's 610,000 is a second; this is the same arithmetic in a tenth
 * of that, and agrees with it within a byte (tests/render/litOnce.test.ts).
 */

/** The package's soft look's own numbers (open.ts: `EDGE`, `SLOPE_MOST`, `SOFT_SIDE`, `SOFT_SPREAD`), which it does not export. */
const EDGE = 1;
const SLOPE_MOST = 2;
const SOFT_SIDE = 1 / 3;
const SOFT_SPREAD = 0.03;
const RAD = Math.PI / 180;

/** The package's `slopeAcross` (open.ts): the slope across a point at height c, from the heights two and one before it and one and two after. */
function slopeAcross(a2: number, a1: number, c: number, b1: number, b2: number): number {
  const a = c - a1;
  const b = b1 - c;
  if (Math.max(a1 - a2, a, b, b2 - b1) - Math.min(a1 - a2, a, b, b2 - b1) <= EDGE) return (b2 - a2) / 4;
  if (Math.abs(a - b) <= EDGE) return (a + b) / 2;
  return a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;
}

const smooth = (e0: number, e1: number, v: number): number => {
  const t = Math.min(Math.max((v - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Colours lit once from `rgba` and its heights (`height`, and `under` where it has open air beneath),
 * `w` × `h`. `edges`: what lies past the picture's edge, for the light to read: `clear` (nothing,
 * the ground: a thing standing in its own frame) or `repeat` (more of the same, the edge's heights
 * carried on: a tile or a stretch of painted ground that joins its neighbours, so no seam is lit
 * along its edge). Only what is painted is lit; a clear pixel stays as it is. `shaded`: the pixels
 * (by index) taken to lie in shadow whatever the walk toward the light finds.
 */
export function lightOnce(rgba: Uint8ClampedArray, height: Float32Array, w: number, h: number, edges: 'clear' | 'repeat', under?: Float32Array, shaded?: ReadonlySet<number>): Uint8ClampedArray {
  const o = LIGHT.once;
  const [bearing, elevation] = [o.bearing * RAD, o.elevation * RAD];
  const ce = Math.cos(elevation);
  const toSun = [Math.sin(bearing) * ce, -Math.cos(bearing) * ce, Math.sin(elevation)] as const;
  const flat = Math.hypot(toSun[0], toSun[1]) || 1;
  const [dx, dy] = [toSun[0] / flat, toSun[1] / flat];
  const rise = elevation > 0 ? Math.tan(elevation) : 0;
  const repeat = edges === 'repeat';
  // The tallest of everything the walk toward the light can still pass, from each texel on: all of the
  // picture on the light's side of it, both ways (with the edge's own carried on, past it). The walk
  // ends once it is over that, which changes nothing it finds and spares most of a tall picture's walks.
  const [sx, sy] = [dx <= 0 ? 1 : -1, dy <= 0 ? 1 : -1];
  const ahead = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const y = sy > 0 ? j : h - 1 - j;
    for (let k = 0; k < w; k++) {
      const x = sx > 0 ? k : w - 1 - k;
      const i = y * w + x;
      ahead[i] = Math.max(height[i]!, k > 0 ? ahead[i - sx]! : 0, j > 0 ? ahead[i - sy * w]! : 0);
    }
  }
  /** A texel's place in the picture: off it, nothing (-1), or the nearest edge's (`repeat`). */
  const at = (x: number, y: number): number => {
    if (repeat) return Math.min(Math.max(y, 0), h - 1) * w + Math.min(Math.max(x, 0), w - 1);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const topAt = (x: number, y: number): number => {
    const i = at(x, y);
    return i < 0 ? 0 : height[i]!;
  };
  /**
   * How much of a way at height `ray` the texels round (x, y) stop, softly over `soft` (the
   * package's `blockOf` on `cellBetween`): their top, underside, and what is beneath, mixed between
   * their centres. A texel with no open air under it is solid to the ground.
   */
  const blockAt = (x: number, y: number, ray: number, soft: number): number => {
    const qx = x - 0.5;
    const qy = y - 0.5;
    const bx = Math.floor(qx);
    const by = Math.floor(qy);
    const fx = qx - bx;
    const fy = qy - by;
    let t = 0;
    let u = 0;
    let b = 0;
    for (let k = 0; k < 4; k++) {
      const i = at(bx + (k & 1), by + (k >> 1));
      const share = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      if (i < 0 || share === 0) continue;
      const top = height[i]!;
      t += top * share;
      // As the package holds a picture with open air in it: a solid texel's underside and what is beneath it are the ground.
      u += (under ? under[i]! : top) * share;
      b += (under ? 0 : top) * share;
    }
    if (u > b) return Math.max(smooth(0, soft, b - ray), smooth(0, soft, t - ray) * smooth(-soft, 0, ray - u));
    return smooth(0, soft, t - ray);
  };
  /** How much of the light reaches (px, py) at z0: the soft look's walk toward it. */
  const reaches = (px: number, py: number, z0: number): number => {
    let vis = 1;
    for (let t = 1; t <= LONGEST_SHADOW; t++) {
      const ray = z0 + rise * t;
      const qx = px + dx * t;
      const qy = py + dy * t;
      const r = SOFT_SIDE + SOFT_SPREAD * t;
      // Its three looks, each between four texels, lie within this many of where it is.
      const m = Math.ceil(r) + 2;
      const ax = Math.min(Math.max(Math.floor(qx) + sx * m, 0), w - 1);
      const ay = Math.min(Math.max(Math.floor(qy) + sy * m, 0), h - 1);
      if (rise > 0 && ray > ahead[ay * w + ax]!) break;
      const soft = 0.4 + 0.12 * t;
      const block = (blockAt(qx, qy, ray, soft) + blockAt(qx - dy * r, qy + dx * r, ray, soft) + blockAt(qx + dy * r, qy - dx * r, ray, soft)) / 3;
      vis = Math.min(vis, 1 - block);
      if (vis <= 0) return 0;
    }
    return vis;
  };
  const out = rgba.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (rgba[i * 4 + 3] === 0) continue;
      const z0 = height[i]!;
      const gx = slopeAcross(topAt(x - 2, y), topAt(x - 1, y), z0, topAt(x + 1, y), topAt(x + 2, y));
      const gy = slopeAcross(topAt(x, y - 2), topAt(x, y - 1), z0, topAt(x, y + 1), topAt(x, y + 2));
      const nl = Math.hypot(gx, gy, 1);
      const slope = Math.min(Math.max((-gx * toSun[0] - gy * toSun[1] + toSun[2]) / nl / Math.max(toSun[2], 0.25), 0), SLOPE_MOST);
      const lit = shaded?.has(i) ? 0 : reaches(x + 0.5, y + 0.5, z0);
      const direct = elevation > 0 ? o.strength * slope * (1 - LIGHT.shadow * (1 - lit)) : 0;
      for (let c = 0; c < 3; c++) {
        const light = encodeLight(Math.max(o.sky[c]! + o.color[c]! * direct, LIGHT.least));
        out[i * 4 + c] = Math.round(rgba[i * 4 + c]! * decodeLight(light));
      }
    }
  }
  return out;
}

/** A lit picture lit once, standing on its own (`edges` as `lightOnce`'s). */
export function pictureOnce(pic: LitPicture, edges: 'clear' | 'repeat' = 'clear'): LitPicture {
  return { ...pic, rgba: lightOnce(pic.rgba, pic.height, pic.w, pic.h, edges, pic.under) };
}

/**
 * A wear overlay lit once as it lies on its plate (`plate`, a picture at least as tall, its top
 * rows under the overlay): each of its pixels lit as the plate under it is, by the plate's heights
 * (so a scorch, at the plate's own height and slope, comes out as the plate under it does). A
 * dent, lower than the plate round it, is in the plate's colour (render/lit/hulls/shared.ts
 * `wearSheet`), and lit by its own heights it would not show: a pit a pixel wide is level to the
 * light, and too shallow (0.8 px) to fall in its rim's shadow under a light 45° up. So a dent is
 * lit as the plate there would be in shadow, a dark pock in it, as the old art's dark pixel was.
 */
export function overlayOnce(overlay: LitPicture, plate: LitPicture): LitPicture {
  const { w, h } = overlay;
  const dents = new Set<number>();
  for (let i = 0; i < w * h; i++) if (overlay.rgba[i * 4 + 3]! > 0 && overlay.height[i]! < plate.height[i]! - 1e-4) dents.add(i);
  // Over the whole plate, the rows past the overlay's (a flank's wear lies on a hull's top rows) clear, so its edge is lit as the plate's.
  const rgba = new Uint8ClampedArray(plate.w * plate.h * 4);
  rgba.set(overlay.rgba);
  return { ...overlay, rgba: lightOnce(rgba, plate.height, plate.w, plate.h, 'clear', plate.under, dents).slice(0, w * h * 4) };
}

/**
 * Whether `plate` is the one `overlay` lies on: as wide, at least as tall, and under every pixel
 * the overlay paints it paints too, at the overlay's height (a scorch) or a dent's depth over it
 * (render/lit/hulls/shared.ts `wearSheet`).
 */
function liesOn(overlay: LitPicture, plate: LitPicture): boolean {
  if (plate.w !== overlay.w || plate.h < overlay.h) return false;
  const dent = HEIGHTS.behemoth.dent;
  for (let i = 0; i < overlay.w * overlay.h; i++) {
    if (overlay.rgba[i * 4 + 3] === 0) continue;
    if (plate.rgba[i * 4 + 3] === 0) return false;
    const d = plate.height[i]! - overlay.height[i]!;
    if (Math.abs(d) > 1e-4 && Math.abs(d - dent) > 1e-4) return false;
  }
  return true;
}

/**
 * Every picture of a boot set lit once, under the same keys and frames. A wear overlay (`overlays`)
 * is lit over the plate it lies on, found in the set: of the pictures every frame of it lies on,
 * the one that paints most (a hull's whole body before a plate cut from it). An overlay that lies
 * on none of them is lit on its own, its dents as flat as the plate (the Dreadnought's flank wear,
 * which lies over two of its pods side by side, a picture the set does not hold).
 */
export function setOnce(set: LitSet, overlays: ReadonlySet<string>): LitSet {
  const pictures = [...set].flatMap(([key, frames]) => (overlays.has(key) ? [] : [...frames.values()]));
  const painted = (p: LitPicture) => p.rgba.reduce((n, v, i) => n + (i % 4 === 3 && v > 0 ? 1 : 0), 0);
  const out = new Map<string, ReadonlyMap<string, LitPicture>>();
  for (const [key, frames] of set) {
    if (!overlays.has(key)) {
      out.set(key, new Map([...frames].map(([name, pic]) => [name, pictureOnce(pic)])));
      continue;
    }
    const plate = pictures.filter((p) => [...frames.values()].every((o) => liesOn(o, p))).sort((a, b) => painted(b) - painted(a))[0];
    out.set(key, new Map([...frames].map(([name, pic]) => [name, plate ? overlayOnce(pic, plate) : pictureOnce(pic)])));
  }
  return out;
}

/** A biome and look's two terrain sheets lit once: a ground tile (and a road's bend) joins its neighbours (`repeat`), what stands over the tiles stands on its own (`clear`). */
export function sheetOnce(sheet: LitSheet): LitSheet {
  return {
    tiles: new Map([...sheet.tiles].map(([name, pic]) => [name, pictureOnce(pic, 'repeat')])),
    // A road's bend lies on the ground across its tile and half of each beside it, and joins them.
    clumps: new Map([...sheet.clumps].map(([name, pic]) => [name, pictureOnce(pic, name.startsWith('bend.') ? 'repeat' : 'clear')])),
  };
}
