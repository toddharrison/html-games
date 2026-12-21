// The picture desk's demo (dev only): the open page's things (open.ts) as pictures of their own, in three families,
// on the desk, so it can be judged before any game is on it. Each picture is a colour and a height for each pixel,
// nothing shaded; each has an "old picture" made for the demo by painting light into it the old way (a lit edge, a
// shaded edge, a drop shadow), a little bigger than the new. The numbers are the open page's. `window.lightDesk`
// drives it for scripts/shots.mjs.

import { type DeskContent, type DeskEntry, type DeskPicture, type OldPicture, openPictureDesk } from '../src/desk/index.ts';
import type { Sun } from '../src/webgl/index.ts';

type Rgb = readonly [number, number, number];

/** A hash in [0, 1) for drawing, and smooth noise from it (as the open page's). */
function rh(x: number, y: number, k = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, k = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const e = (t: number) => t * t * (3 - 2 * t);
  const fx = e(x - ix);
  const fy = e(y - iy);
  return (rh(ix, iy, k) * (1 - fx) + rh(ix + 1, iy, k) * fx) * (1 - fy) + (rh(ix, iy + 1, k) * (1 - fx) + rh(ix + 1, iy + 1, k) * fx) * fy;
}
const vary = (c: Rgb, x: number, y: number, k: number): Rgb => {
  const t = 0.93 + 0.14 * rh(x, y, k);
  return [c[0] * t, c[1] * t, c[2] * t];
};

/** A thing at a pixel: its height, colour, and the underside where open air is under it. */
type Px = { h: number; c: Rgb; under?: number } | null;

/** A picture `w` × `h` from what stands at each pixel (null: nothing). */
function picture(w: number, h: number, at: (x: number, y: number) => Px): DeskPicture {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  let under: Float32Array | undefined;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      if (!p) continue;
      const i = y * w + x;
      rgba.set([p.c[0], p.c[1], p.c[2], 255], i * 4);
      height[i] = p.h;
      if (p.under) (under ??= new Float32Array(w * h))[i] = p.under;
    }
  }
  return under ? { w, h, rgba, height, under } : { w, h, rgba, height };
}

/** Boxes (x, y, w, h, height, colour), the later on top. */
function boxes(w: number, h: number, list: readonly (readonly [number, number, number, number, number, Rgb])[]): DeskPicture {
  return picture(w, h, (x, y) => {
    let p: Px = null;
    for (const [bx, by, bw, bh, high, c] of list) if (x >= bx && y >= by && x < bx + bw && y < by + bh) p = { h: high, c: vary(c, x, y, 4) };
    return p;
  });
}

/** The old way: the light painted in (lit where the top or left is lower, shaded where the bottom or right is), and a drop shadow down and right. */
function paintedOld(p: DeskPicture): OldPicture {
  const w = p.w + 2;
  const h = p.h + 2;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const there = (x: number, y: number) => x >= 0 && y >= 0 && x < p.w && y < p.h && p.rgba[(y * p.w + x) * 4 + 3]! > 0;
  const hAt = (x: number, y: number) => (there(x, y) ? p.height[y * p.w + x]! : 0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (there(x, y)) {
        const k = y * p.w + x;
        const lit = hAt(x - 1, y) < hAt(x, y) - 1 || hAt(x, y - 1) < hAt(x, y) - 1;
        const dark = hAt(x + 1, y) < hAt(x, y) - 1 || hAt(x, y + 1) < hAt(x, y) - 1;
        const t = lit ? 1.25 : dark ? 0.7 : 1;
        rgba.set([p.rgba[k * 4]! * t, p.rgba[k * 4 + 1]! * t, p.rgba[k * 4 + 2]! * t, 255], o);
      } else if (there(x - 2, y - 2)) rgba.set([0, 0, 0, 90], o);
    }
  }
  return { w, h, rgba };
}

const entry = (name: string, p: DeskPicture): DeskEntry => ({ name, picture: p, old: paintedOld(p) });

const BUILDINGS: DeskEntry[] = [
  // A house with a gabled roof, its ridge east to west: 9 at the eaves, 19 at the ridge.
  entry('house', picture(46, 30, (x, y) => ({ h: 9 + 10 * (1 - Math.abs(y + 0.5 - 15) / 15), c: vary([152, 72, 58], x, y, 5) }))),
  entry('crates', boxes(20, 19, [[0, 0, 10, 10, 7, [150, 112, 66]], [12, 4, 8, 8, 5, [150, 112, 66]], [2, 12, 7, 7, 9, [128, 98, 60]]])),
  entry('shed', boxes(18, 12, [[0, 0, 18, 12, 10, [116, 112, 104]]])),
  entry('bunker', boxes(32, 20, [[0, 0, 32, 20, 8, [146, 146, 136]]])),
  // A mast 44 high on its base: tall and thin.
  entry('mast', boxes(11, 11, [[0, 0, 11, 11, 5, [104, 104, 110]], [4, 4, 3, 3, 44, [84, 86, 96]]])),
  entry('fence', picture(81, 1, (x) => (x % 8 === 0 ? { h: 8, c: [110, 88, 62] } : null))),
];

/** A tree's round crown, `r` across and `high` at its middle. */
const tree = (r: number, high: number) =>
  picture(2 * r + 1, 2 * r + 1, (x, y) => {
    const d = Math.hypot(x + 0.5 - (r + 0.5), y + 0.5 - (r + 0.5)) / r;
    return d < 1 ? { h: high * Math.sqrt(1 - d * d * 0.85), c: vary([50 + 10 * noise(x / 3, y / 3, 6), 90, 44], x, y, 7) } : null;
  });
/** Rocks (middle x, y, radius), 4 high. */
const rocks = (w: number, h: number, list: readonly (readonly [number, number, number])[]) =>
  picture(w, h, (x, y) => (list.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) ? { h: 4, c: vary([132, 128, 120], x, y, 9) } : null));
const GROWING: DeskEntry[] = [
  entry('tree, big', tree(8, 16)),
  entry('tree', tree(7, 15)),
  entry('tree, small', tree(6, 12)),
  entry('rocks', rocks(12, 10, [[3, 3, 3], [9, 7, 2]])),
  entry('rock', rocks(6, 6, [[3, 3, 3]])),
];

/** A head 16 × 12 on four legs 2 across at its corners: its top 24, its underside 18; open under it, or solid. */
const legs = (open: boolean) =>
  picture(16, 12, (x, y) => {
    const leg = (x < 2 || x >= 14) && (y < 2 || y >= 10);
    return { h: 24, c: [92, 96, 108], ...(open && !leg ? { under: 18 } : {}) };
  });
/** Made only when the family is first opened, as a game's large families are. */
const MACHINES = (): DeskEntry[] => [
  entry('head on legs', legs(true)),
  entry('head on legs, solid', legs(false)),
  // Its hull 14 × 12, 6 high; its turret 6 × 6, 9 high.
  entry('vehicle', boxes(14, 12, [[0, 0, 14, 12, 6, [96, 100, 88]], [4, 4, 6, 6, 9, [84, 88, 78]]])),
  entry('squad', boxes(14, 8, [[0, 3, 2, 2, 3, [170, 40, 36]], [6, 0, 2, 2, 3, [170, 40, 36]], [12, 6, 2, 2, 3, [170, 40, 36]]])),
  entry('jeep', boxes(6, 4, [[0, 0, 6, 4, 4, [150, 50, 40]]])),
];

const DEG = Math.PI / 180;
const TIMES: Record<string, Sun> = {
  morning: { bearing: 95 * DEG, elevation: 14 * DEG, color: [1, 0.84, 0.62], strength: 0.78, sky: [0.26, 0.3, 0.4] },
  noon: { bearing: 165 * DEG, elevation: 62 * DEG, color: [1, 0.98, 0.92], strength: 0.72, sky: [0.3, 0.32, 0.38] },
  afternoon: { bearing: 262 * DEG, elevation: 12 * DEG, color: [1, 0.68, 0.42], strength: 0.85, sky: [0.24, 0.22, 0.34] },
  night: { bearing: 220 * DEG, elevation: 38 * DEG, color: [0.6, 0.7, 1], strength: 0.24, sky: [0.05, 0.07, 0.12] },
};

const DESK: DeskContent = {
  title: 'The open page',
  families: [
    { name: 'buildings', pictures: BUILDINGS },
    { name: 'growing things', pictures: GROWING },
    { name: 'machines', pictures: MACHINES },
  ],
  top: 48,
  times: TIMES,
  least: 0.12,
  shadow: 0.7,
  steps: 6,
  look: 'soft',
  lamp: { z: 10, color: [1, 0.84, 0.6], strength: 1.1, reach: 60, add: 0.15, shadows: true },
  ground: [101, 125, 64],
  scale: 3,
};

declare global {
  interface Window {
    lightDesk: unknown;
  }
}
window.lightDesk = openPictureDesk(document.body, DESK);
