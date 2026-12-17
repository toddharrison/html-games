// The level's ground, baked once: its colours, and the shape the light works on (the rock's true outline, slopes,
// what stands up, how wet). One surface, not tiles: each kind of ground runs into the next, and every mark on it is
// where the level's history put it (SPEC 8.1, 8.7): stone fallen at the walls' feet, damp round the water, terraces
// where it spills, flowstone where a joint weeps, picks' marks where miners cut. Unlit: the light layer lights it.

import { distanceAt, makeRelief, type Relief, rockField, type RockField, wayOut } from '@html-games/light/webgl';
import { DETAIL, KIND, KINDS } from '../content/deep.ts';
import type { Level } from '../sim/deep/level.ts';
import { fbm, noise, ramp, rollAt, stones } from './noise.ts';

/** Pixels of art a tile. */
export const ART = 16;

export interface Ground {
  picture: HTMLCanvasElement;
  rock: RockField;
  relief: Relief;
  /** Distance from the water's edge in tiles, below 0 in it; null where the level has none. */
  water: RockField | null;
}

type Rgb = readonly [number, number, number];
const CAVE: Rgb = [132, 121, 104];
const CLAY: Rgb = [112, 84, 58];
const CALCITE: Rgb = [196, 182, 154];
const DUG: Rgb = [104, 84, 62];
const FACE: Rgb = [146, 134, 116];
const DUG_FACE: Rgb = [120, 102, 82];
const DEEP_ROCK: Rgb = [24, 22, 22];
const BED: Rgb = [150, 146, 122];
const SHOAL: Rgb = [174, 184, 156];
const WOOD: Rgb = [122, 86, 52];
const IRON: Rgb = [128, 98, 80];

/** One of a crystal's blades, in tiles: from its root, the way it points, its length and half its width. */
export interface Blade {
  x: number;
  y: number;
  dx: number;
  dy: number;
  long: number;
  half: number;
}

/** The crystal's blades, growing out of the wall into the open. */
export function blades(l: Level): Blade[] {
  const ox = l.crystalFront.x - l.crystal.x;
  const oy = l.crystalFront.y - l.crystal.y;
  const out: Blade[] = [];
  for (let i = 0; i < 7; i++) {
    const lean = ((i * 4) % 7) / 6 - 0.5;
    const a = Math.atan2(oy, ox) + lean * 2.1;
    const r = rollAt(l.crystal.x + i, l.crystal.y, 60);
    out.push({
      x: l.crystal.x + 0.5 + ox * 0.22 - oy * lean * 0.5,
      y: l.crystal.y + 0.5 + oy * 0.22 + ox * lean * 0.5,
      dx: Math.cos(a),
      dy: Math.sin(a),
      long: 0.34 + 0.3 * r + 0.22 * (1 - Math.abs(lean) * 2),
      half: 0.065 + 0.045 * r,
    });
  }
  return out;
}

/** Where a point is along and across a blade, or null off it: `a` 0 at its root to 1 at its tip, `b` -1 to 1. */
export function onBlade(b: Blade, x: number, y: number): { a: number; b: number } | null {
  const a = ((x - b.x) * b.dx + (y - b.y) * b.dy) / b.long;
  if (a < 0 || a > 1) return null;
  const half = b.half * (a > 0.66 ? (1 - a) / 0.34 : 1);
  const c = (y - b.y) * b.dx - (x - b.x) * b.dy;
  return Math.abs(c) <= half ? { a, b: half > 0 ? c / half : 0 } : null;
}

export function bakeGround(l: Level): Ground {
  const { w, h } = l;
  const is = (...kinds: number[]) => l.kind.map((k) => (kinds.includes(k) ? 1 : 0));
  const dug = is(KIND.gallery, KIND.rubble);
  /** A share of a kind of ground at a point, blended between tiles. */
  const share = (mask: readonly number[], x: number, y: number) => {
    const u = Math.max(0, Math.min(w - 1.001, x - 0.5));
    const v = Math.max(0, Math.min(h - 1.001, y - 0.5));
    const i = Math.floor(v) * w + Math.floor(u);
    const fx = u - Math.floor(u);
    const fy = v - Math.floor(v);
    return (mask[i]! * (1 - fx) + mask[i + 1]! * fx) * (1 - fy) + (mask[i + w]! * (1 - fx) + mask[i + w + 1]! * fx) * fy;
  };
  // Rock the miners cut is straighter than rock water cut.
  const rock = rockField(w, h, l.kind.map((k) => (KINDS[k]!.opaque ? 1 : 0)), 8, (x, y) => ((fbm(x * 0.85 + 7, y * 0.85) - 0.5) * 5 + (noise(x * 4, y * 4) - 0.5) * 0.7) * (1 - 0.72 * Math.min(1, share(dug, x, y) * 2)));
  const pools = is(KIND.water);
  const wet = pools.some((v) => v === 1) ? rockField(w, h, pools, 8, (x, y) => (fbm(x * 0.9 + 60, y * 0.9) - 0.5) * 2.6) : null;
  const rim = is(KIND.rimstone);
  // The shallows: the rimstone tiles' own outline, every one of their centres inside it and every other tile's out.
  const shoal = rim.some((v) => v === 1) ? rockField(w, h, rim, 8, (x, y) => (fbm(x * 0.9 + 140, y * 0.9) - 0.5) * 0.6) : null;
  const rubble = is(KIND.rubble);
  const flow = is(KIND.flowstone);
  const column = is(KIND.column);
  const vein = l.detail.map((d) => (d & DETAIL.vein ? 1 : 0));

  const W = w * ART;
  const H = h * ART;
  const col = new Float32Array(W * H * 3);
  const shape = new Float32Array(W * H);
  const stand = new Float32Array(W * H);
  const gloss = new Float32Array(W * H);

  for (let py = 0; py < H; py++) {
    const y = (py + 0.5) / ART;
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / ART;
      const i = py * W + px;
      const s = distanceAt(rock, x, y);
      let r = DEEP_ROCK[0];
      let g = DEEP_ROCK[1];
      let b = DEEP_ROCK[2];
      const to = (c: Rgb, k: number) => {
        r += (c[0] - r) * k;
        g += (c[1] - g) * k;
        b += (c[2] - b) * k;
      };
      const dim = (k: number) => {
        r *= k;
        g *= k;
        b *= k;
      };
      let up = 0;
      let gl = 0;
      let tall = 0;
      const cut = ramp(0.2, 0.6, share(dug, x, y));
      const grain = rollAt(px, py, 1) - 0.5;
      if (s >= 0) {
        // ---- Floors ----
        const broad = fbm(x * 0.32 + 11, y * 0.32);
        const mid = fbm(x * 1.15, y * 1.15 + 31);
        r = CAVE[0];
        g = CAVE[1];
        b = CAVE[2];
        to(CLAY, 0.6 * ramp(0.46, 0.68, broad));
        to(CALCITE, 0.7 * ramp(0.6, 0.76, mid));
        // Beds of the limestone, worn back one behind another.
        const bed = fbm(x * 0.5 + 50, y * 0.5) * 8;
        const lip = bed - Math.floor(bed);
        up = 0.12 * mid + 0.03 * (Math.floor(bed) + ramp(0, 0.3, lip)) + 0.022 * noise(x * 7, y * 7);
        if (lip < 0.12) dim(0.94);
        // A crack here and there, opening and closing along its length.
        const crack = Math.abs(fbm(x * 0.6 + 90, y * 0.6 + 4) - 0.5) / Math.max(0.001, 0.009 * ramp(0.48, 0.7, noise(x * 0.5 + 33, y * 0.5)));
        if (crack < 1) {
          dim(0.72);
          up -= 0.025;
        }
        if (cut > 0) {
          to(DUG, cut);
          up = up * (1 - 0.7 * cut) + 0.05 * cut * fbm(x * 2.6, y * 2.6);
          dim(1 - 0.22 * cut * ramp(0.45, 0.7, fbm(x * 0.9 + 3, y * 2.2)));
        }
        dim(0.9 + 0.2 * mid + grain * 0.14);
        const edge = wet ? distanceAt(wet, x, y) : 99;
        const damp = ramp(1.7, 0.1, edge + 0.5 * (mid - 0.5));
        dim(1 - 0.42 * damp);
        gl = 0.5 * damp;
        // Stone: fallen at the walls' feet, spoil where they dug, heaps of it in a stope.
        const heap = ramp(0.25, 0.7, share(rubble, x, y));
        const few = (0.05 + 0.4 * ramp(0.55, 0.1, s) * noise(x * 0.8 + 5, y * 0.8)) * (1 - damp * 0.6) + 0.12 * cut;
        for (const [per, k, sz] of [[2.1, 20, 0.2], [4.6, 40, 0.09]] as const) {
          const [dome, id] = stones(x * per, y * per, per < 3 ? few * 0.5 + 0.8 * heap : few + 0.5 * heap, k);
          if (dome <= 0) continue;
          const tone = 0.72 + 0.5 * id;
          r = (cut > 0.5 ? 122 : 142) * tone;
          g = (cut > 0.5 ? 106 : 130) * tone;
          b = (cut > 0.5 ? 88 : 112) * tone;
          dim((0.75 + 0.25 * dome) * (1 - 0.3 * damp));
          up += dome * sz;
          tall = Math.max(tall, dome * sz * (1.1 + 0.8 * id));
        }
        // Where the pool spills: terraces, each lip pale; on the rimstone itself a thin sheet of still water stands
        // behind each lip, its bed seen through it. Off the rimstone the terraces are dry.
        const step = share(rim, x, y);
        const sheet = shoal ? distanceAt(shoal, x, y) : 99;
        if ((step > 0.12 || sheet < 0) && edge > 0) {
          const q = edge * 2.5 + 0.9 * fbm(x * 1.5 + 70, y * 1.5);
          const f = q - Math.floor(q);
          const ridge = Math.exp(-(((f - 0.5) / 0.13) ** 2));
          const k = ramp(0.12, 0.5, step);
          up += 0.13 * ridge * k;
          if (sheet < -0.05 && ridge < 0.5) {
            // Its bed, pale calcite seen through water shallower than the pool's own margin, greened a little by it;
            // the light layer lays the water on it by its depth.
            r = SHOAL[0];
            g = SHOAL[1];
            b = SHOAL[2];
            dim(0.9 + 0.14 * noise(x * 3, y * 3) + grain * 0.06);
            to([214, 200, 170], 0.5 * ridge);
            gl = 1;
            tall = 0.025 + 0.03 * ramp(0.05, 0.3, -sheet) * (0.5 + noise(x * 1.3 + 20, y * 1.3));
            up = 0;
          } else if (sheet < 0 && ridge < 0.5) {
            // Its edge: a pale wet line where the sheet meets the floor.
            to(CALCITE, 0.55);
            gl = 0.8;
          } else {
            to([214, 200, 170], k * (0.3 + 0.7 * ridge));
            gl = Math.max(gl, 0.55 * k);
            tall = Math.max(tall, 0.1 * ridge * k);
          }
        }
        if (edge < 0) {
          // The pool: what is drawn is its bed; the light layer lays the water over it by its depth.
          r = BED[0];
          g = BED[1];
          b = BED[2];
          dim(0.78 + 0.4 * mid + grain * 0.1);
          const [dome, id] = stones(x * 3.3, y * 3.3, 0.4, 80);
          if (dome > 0) dim(0.7 + 0.55 * id * dome);
          gl = 1;
          tall = 0.06 + 0.85 * ramp(0, 1.5, -edge) * (0.75 + 0.5 * noise(x * 1.4, y * 1.4));
          up = 0;
        } else if (edge < 0.07) to(CALCITE, 0.15 + 0.6 * ramp(0.1, 0.5, step));
        dim(0.62 + 0.38 * ramp(0, 0.32, s));
      } else {
        // ---- Rock: a face that rises from the floor, and the dark of the rock behind it ----
        const deep = -s;
        const crag = fbm(x * 2.1, y * 2.1);
        const back = ramp(0.28, 0.72, deep + 0.3 * (crag - 0.5));
        r = FACE[0];
        g = FACE[1];
        b = FACE[2];
        to(DUG_FACE, ramp(0.05, 0.3, share(dug, x, y)));
        dim(0.8 + 0.5 * crag + grain * 0.12);
        // Its beds show as broken ledges down the face.
        const bed = (deep + 0.5 * fbm(x * 1.3, y * 1.3 + 8)) * 5;
        const ledge = bed - Math.floor(bed);
        if (ledge < 0.2) dim(0.84);
        up = 0.75 * ramp(-0.1, 0.6, deep) + 0.34 * crag + 0.05 * ramp(0, 0.25, ledge) + 0.07 * noise(x * 6, y * 6);
        if (cut > 0 && Math.sin((x + y) * 34 + 8 * noise(x * 3, y * 3)) > 0.75) {
          // The picks' marks.
          dim(0.8);
          up -= 0.02;
        }
        const sheet = ramp(0.2, 0.6, share(flow, x, y));
        const pillar = ramp(0.2, 0.6, share(column, x, y));
        if (sheet > 0 || pillar > 0) {
          // Flowstone in folds down the way the water ran; a column is the same stone, all round.
          const [nx, ny] = wayOut(rock, x, y);
          const along = pillar > sheet ? Math.atan2(ny, nx) * 0.55 : y * nx - x * ny;
          const fold = 0.5 + 0.5 * Math.sin(along * 24 + 5 * noise(x * 1.5, y * 1.5));
          const k = Math.max(sheet, pillar);
          to([222, 204, 168], k);
          dim(1 - k * 0.28 * (1 - fold));
          up += 0.07 * fold * k;
          gl = 0.62 * k;
          // A column goes up out of the light.
          if (pillar > 0.3) dim(1 - 0.5 * ramp(0.08, 0.42, deep));
        }
        if (share(vein, x, y) > 0.35) {
          const seam = Math.abs(fbm(x * 1.7 + 12, y * 1.7) - 0.5);
          if (seam < 0.04) {
            // Ore: a dull seam with a bright face in it here and there.
            const bright = noise(x * 9, y * 9) > 0.72;
            to(bright ? [196, 148, 96] : [112, 84, 66], 0.85);
            gl = bright ? 0.8 : 0.5;
          } else if (seam < 0.06) to([100, 116, 96], 0.45);
        }
        if (pillar < 0.3) to(DEEP_ROCK, back * (1 - 0.35 * sheet));
        dim(0.75 + 0.25 * ramp(0, 0.12, deep));
      }
      col[i * 3] = r;
      col[i * 3 + 1] = g;
      col[i * 3 + 2] = b;
      shape[i] = up;
      stand[i] = tall;
      gloss[i] = gl;
    }
  }

  // ---- What stands on it ----
  /** Run `paint` over the pixels of a rectangle in tiles; it gets each one's place and index. */
  const over = (x0: number, y0: number, x1: number, y1: number, paint: (x: number, y: number, i: number) => void) => {
    for (let py = Math.max(0, Math.floor(y0 * ART)); py < Math.min(H, Math.ceil(y1 * ART)); py++) {
      for (let px = Math.max(0, Math.floor(x0 * ART)); px < Math.min(W, Math.ceil(x1 * ART)); px++) paint((px + 0.5) / ART, (py + 0.5) / ART, py * W + px);
    }
  };
  const set = (i: number, c: Rgb, k: number) => {
    col[i * 3] = c[0] * k;
    col[i * 3 + 1] = c[1] * k;
    col[i * 3 + 2] = c[2] * k;
  };

  // The rails, one line from the mouth to the last of them, bending where the gallery does.
  const line: number[] = [];
  for (let x = 0; x < w; x++) {
    let at = -1;
    for (let y = 0; y < h; y++) if (l.detail[y * w + x]! & DETAIL.rail) at = y + 0.5;
    if (at < 0) break;
    line.push(at);
  }
  if (line.length > 1) {
    const way = (x: number) => {
      const u = Math.max(0, Math.min(line.length - 1.001, x - 0.5));
      const i = Math.floor(u);
      return line[i]! + (line[i + 1]! - line[i]!) * ramp(0, 1, u - i);
    };
    over(0, Math.min(...line) - 1, line.length, Math.max(...line) + 1, (x, y, i) => {
      if (distanceAt(rock, x, y) < 0.02) return;
      const slope = (way(x + 0.05) - way(x - 0.05)) / 0.1;
      const e = (y - way(x)) / Math.sqrt(1 + slope * slope);
      const n = x * 2.6;
      const tie = Math.floor(n);
      if (n - tie < 0.36 && Math.abs(e) < 0.36 && rollAt(tie, 0, 30) > 0.08) {
        set(i, WOOD, 0.5 + 0.25 * noise(x * 4, y * 22));
        shape[i] = shape[i]! + 0.035;
        stand[i] = Math.max(stand[i]!, 0.03);
      }
      if (Math.abs(Math.abs(e) - 0.22) < 0.034) {
        set(i, IRON, 0.85 + 0.3 * noise(x * 3, y * 3));
        shape[i] = shape[i]! + 0.07;
        stand[i] = 0.08;
        gloss[i] = 0.8;
      }
    });
  }

  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const t = ty * w + tx;
      const k = l.kind[t]!;
      const d = l.detail[t]!;
      if (d & DETAIL.straws && rollAt(tx, ty, 10) < 0.45) {
        // Under soda straws, the drip has splashed a pale saucer with a wet pit in it.
        const cx = tx + 0.3 + 0.4 * rollAt(tx, ty, 11);
        const cy = ty + 0.3 + 0.4 * rollAt(tx, ty, 12);
        const wide = 0.12 + 0.15 * rollAt(tx, ty, 15);
        over(tx, ty, tx + 1, ty + 1, (x, y, i) => {
          if (distanceAt(rock, x, y) < 0.05 || (wet && distanceAt(wet, x, y) < 0.05)) return;
          const e = (Math.hypot(x - cx, y - cy) + 0.16 * (noise(x * 5, y * 5) - 0.5)) / wide;
          if (e > 1) return;
          const ring = ramp(1, 0.4, e);
          const j = i * 3;
          for (const c of [0, 1, 2] as const) col[j + c] = col[j + c]! + (CALCITE[c] * 0.82 - col[j + c]!) * ring * 0.7;
          shape[i] = shape[i]! + 0.03 * ring - 0.06 * ramp(0.4, 0.1, e);
          gloss[i] = e < 0.35 ? 0.95 : 0.45;
          stand[i] = e < 0.35 ? 0.05 : 0.02;
        });
      }
      if (k === KIND.stalagmite) {
        // One of some size, and what began beside it.
        for (let n = 0; n < 3; n++) {
          const big = n === 0;
          const a = rollAt(tx, ty, 13) * 6.3 + n * 2.4;
          const cx = tx + 0.5 + (big ? 0 : 0.34 * Math.cos(a));
          const cy = ty + 0.5 + (big ? 0 : 0.34 * Math.sin(a));
          const size = big ? 0.27 + 0.09 * rollAt(tx, ty, 14) : 0.09 + 0.07 * rollAt(tx, ty, 14 + n);
          const high = big ? 0.6 + 0.4 * rollAt(tx, ty, 17) : size * 1.6;
          over(cx - size * 1.7, cy - size * 1.7, cx + size * 1.7, cy + size * 1.7, (x, y, i) => {
            if (distanceAt(rock, x, y) < 0) return;
            const e = (Math.hypot(x - cx, y - cy) / size) * (1 + 0.16 * (noise(x * 5, y * 5) - 0.5));
            if (e < 1) {
              const up = high * (1 - e) ** 0.8;
              const ring = up * 11 - Math.floor(up * 11);
              set(i, [226, 208, 172], (0.66 + 0.36 * (1 - e)) * (ring < 0.25 ? 0.86 : 1));
              shape[i] = up * 0.75 + (ring < 0.25 ? -0.02 : 0);
              stand[i] = Math.max(gloss[i]! > 0.9 ? 0 : stand[i]!, up);
              gloss[i] = 0.5 + 0.2 * (1 - e);
            } else if (big && e < 1.6) {
              const j = i * 3;
              const m = 0.55 * ramp(1.6, 1, e);
              for (const c of [0, 1, 2] as const) col[j + c] = col[j + c]! + (CALCITE[c] * 0.85 - col[j + c]!) * m;
            }
          });
        }
      }
      if (d & DETAIL.timber && (ty === 0 || !(l.detail[t - w]! & DETAIL.timber))) {
        // A set: a post at each wall, and the cap across between them.
        let last = ty;
        while (last + 1 < h && l.detail[(last + 1) * w + tx]! & DETAIL.timber) last++;
        const cx = tx + 0.5;
        const lean = 0.16 * (rollAt(tx, ty, 18) - 0.5);
        over(tx, ty - 0.2, tx + 1, last + 1.2, (x, y, i) => {
          const e = (x - cx - lean * (y - ty - 1)) / 0.11;
          if (Math.abs(e) >= 1) return;
          set(i, WOOD, (0.6 + 0.4 * Math.sqrt(1 - e * e)) * (0.72 + 0.5 * noise(x * 26, y * 1.6 + tx)));
          shape[i] = 0.5 + 0.12 * Math.sqrt(1 - e * e);
          stand[i] = 0;
          gloss[i] = 0.1;
        });
        for (const cy of [ty + 0.06, last + 0.94]) {
          over(cx - 0.17, cy - 0.17, cx + 0.17, cy + 0.17, (x, y, i) => {
            const e = Math.hypot(x - cx, y - cy) / 0.17;
            if (e > 1) return;
            set(i, WOOD, (e > 0.8 ? 0.55 : 0.95) * (0.8 + 0.25 * Math.sin(e * 16)));
            shape[i] = 0.75 - 0.15 * e * e;
            stand[i] = 0.95;
            gloss[i] = 0.1;
          });
        }
      }
      if (d & DETAIL.cart) {
        // A tub of planks on an iron frame, full of ore.
        const cy = line[tx] ?? ty + 0.5;
        over(tx, cy - 0.5, tx + 1, cy + 0.5, (x, y, i) => {
          const u = Math.abs(x - tx - 0.5);
          const v = Math.abs(y - cy);
          if (u < 0.46 && v < 0.37) {
            const wall = u > 0.39 || v > 0.3;
            if (wall) {
              const band = u > 0.39 ? v < 0.04 || v > 0.3 : Math.abs(u - 0.2) < 0.035;
              set(i, band ? IRON : WOOD, 0.7 + 0.4 * noise(x * 5, y * 5));
              shape[i] = 0.5;
              stand[i] = 0.5;
              gloss[i] = band ? 0.7 : 0.12;
            } else {
              const [dome, id] = stones(x * 5, y * 5, 0.95, 90);
              const ore = id > 0.5;
              set(i, ore ? [172, 128, 84] : [122, 114, 104], 0.55 + 0.5 * dome);
              shape[i] = 0.44 + 0.07 * dome;
              stand[i] = 0.5;
              gloss[i] = ore ? 0.75 : 0.2;
            }
          } else if (u > 0.2 && u < 0.36 && v < 0.43) {
            set(i, IRON, 0.5);
            stand[i] = 0.2;
            gloss[i] = 0.6;
          }
        });
      }
    }
  }

  // The crystal, its longest blades on top.
  for (const b of blades(l).sort((p, q) => p.long - q.long)) {
    over(b.x - 1, b.y - 1, b.x + 1, b.y + 1, (x, y, i) => {
      const at = onBlade(b, x, y);
      if (!at) return;
      const lit = at.b > 0 ? 1 : 0.62;
      set(i, [196, 166, 244], lit * (0.6 + 0.4 * at.a));
      shape[i] = 0.5 + 0.3 * at.a + (1 - Math.abs(at.b)) * b.half * 1.4;
      stand[i] = 0;
      gloss[i] = 0.84;
    });
  }

  const picture = document.createElement('canvas');
  picture.width = W;
  picture.height = H;
  const g = picture.getContext('2d')!;
  const img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    img.data[i * 4] = col[i * 3]!;
    img.data[i * 4 + 1] = col[i * 3 + 1]!;
    img.data[i * 4 + 2] = col[i * 3 + 2]!;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { picture, rock, relief: makeRelief(ART, W, H, shape, stand, gloss), water: wet };
}
