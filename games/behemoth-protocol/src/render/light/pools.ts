import { LIGHT_MAX, type Rgb } from '@html-games/light/webgl';

/** The most a slope square to a light takes of it on level ground: the package's own (open.ts `SLOPE_MOST`), which its entry does not export. */
const SLOPE_MOST = 2;

/**
 * Cheap pools of light (SPEC §11.5 "The lights"; docs/features/12-streetlights.md "Streetlights"): a
 * steady small light on the ground that costs the layer nothing, for when there are more lamps
 * than the layer takes lights (a street's lamps; section 9's lit windows). Each pool is worked once,
 * on level ground, as the light package works a light all round with no shadow (its fall, `1 −
 * d²/reach²` squared, and its slope term for a lamp `z` over level ground: `lightHeights`, open.ts),
 * into a picture of light fixed to the world's game pixels, and added to the layer's light picture
 * before that is laid over the colours (render/light/pilot.ts `show`): so on bare level ground a
 * pool is the light it stands for, to within a byte of the light picture, and it lights whatever
 * stands in it as if it were level ground, with no shadow. Its colour is laid over the surface too
 * (`add`), as the package lays a light's (`addedOf`).
 *
 * The picture follows the view a game pixel at a time: it is a ring of rows, and only the rows
 * that come into it are worked, from the pools whose reach crosses them, so a steady pool already
 * in it is never worked again. A pool may be given a share of itself (0 to 1) at any time: a
 * flicker, one going out, one eased while its full light comes in; only that pool's own square is
 * worked again. What is worked a frame is the rows the view moved by and the pools that changed,
 * never the number of pools. A pool may be kept to a box (`clip`): light on one side of a wall only,
 * or on a roof only. Pure: no Phaser, no clock, no randomness.
 */

/** A steady small light on the ground. View coordinates (game pixels). */
export interface Pool {
  /** Where it stands: taken to the middle of its game pixel. */
  x: number;
  y: number;
  /** How high it hangs over the ground there, px: only its slope term reads it, as a light's does. */
  z: number;
  /** How far it reaches over the ground, px. */
  reach: number;
  color: Rgb;
  /** As a light's: what it multiplies a surface's colour by straight under it. */
  strength: number;
  /** As a light's: how much of its own colour it lays over what it lights. */
  add: number;
  /**
   * Where its light is kept to, if anywhere: a box of whole view pixels, [x0, x1) × [y0, y1), so
   * one pool can be light on one side of a wall only (a window's spill) or on a roof only (a
   * skylight's glow). Left out, it lights all round.
   */
  clip?: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
}

/** A pool held: where it stands in whole pixels, its fall, and the share of it in the picture now. */
interface Held {
  pool: Pool;
  cx: number;
  cy: number;
  r: number;
  fall: Float32Array;
  share: number;
}

/** Rows of the world a bucket of pools holds (for the rows that come in). */
const CELL = 32;

/** A pool's fall over level ground, a square `2r + 1` across about its pixel: the share of its strength at each pixel (open.ts `point`, level ground, no shadow). */
const falls = new Map<string, Float32Array>();
function fallOf(reach: number, z: number): { r: number; fall: Float32Array } {
  const r = Math.max(0, Math.ceil(reach) - 1);
  const key = `${reach}:${z}`;
  let fall = falls.get(key);
  if (!fall) {
    const n = 2 * r + 1;
    fall = new Float32Array(n * n);
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const d = Math.hypot(i, j);
        if (d >= reach) continue;
        const f = 1 - (d * d) / (reach * reach);
        const up = z / (Math.hypot(d, z) || 1);
        const slope = Math.min(Math.max(up / Math.max(up, 0.25), 0), SLOPE_MOST);
        fall[(j + r) * n + i + r] = f * f * slope;
      }
    }
    falls.set(key, fall);
  }
  return { r, fall };
}

/**
 * The pools of one view, `w` × `h` game pixels: the picture of their light (`bytes`: RGBA, the light
 * as the layer's light picture holds it, over `LIGHT_MAX`, in the first `h` rows; what they add, 0 to
 * 1, in the next `h`), a ring of rows: the world's row `y` is the ring's row `y mod h`, and its column
 * `x` is column `x − x0`.
 */
export class Pools {
  readonly bytes: Uint8ClampedArray;
  /** The world's corner of the picture (set by `view`). */
  x0 = 0;
  y0 = 0;
  /** Game pixels worked since `take` was last asked (the tests' and the table's measure of a frame's work). */
  worked = 0;
  private readonly sum: Float32Array;
  private readonly held = new Map<string, Held>();
  private readonly cells = new Map<number, Set<Held>>();
  private readonly dirty: Uint8Array;
  /** A row of the picture with no light in it. */
  private readonly dark: Uint8ClampedArray;
  private placed = false;
  private most = 0;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.bytes = new Uint8ClampedArray(w * h * 2 * 4);
    for (let i = 3; i < this.bytes.length; i += 4) this.bytes[i] = 255;
    this.dark = this.bytes.slice(0, w * 4);
    this.sum = new Float32Array(w * h * 6);
    this.dirty = new Uint8Array(h);
  }

  /** How many pools are held. */
  get size(): number {
    return this.held.size;
  }

  /** The ring's row the picture's top row (`y0`) is in. */
  get top(): number {
    return this.ring(this.y0);
  }

  /** The share of the pool `key` in the picture (0 if none is held). */
  shareOf(key: string): number {
    return this.held.get(key)?.share ?? 0;
  }

  /**
   * Holds the pool `key` (a new one, or the same one again) at `share` of itself (0 to 1), or lets
   * it go (null). Worked into the picture only where it changes something there.
   */
  set(key: string, pool: Pool | null, share = 1): void {
    const was = this.held.get(key);
    if (!pool) {
      if (!was) return;
      this.stampBy(was, was.share, 0, this.y0, this.y0 + this.h);
      this.unbucket(was);
      this.held.delete(key);
      return;
    }
    if (was && was.pool === pool) {
      if (was.share !== share) this.stampBy(was, was.share, share, this.y0, this.y0 + this.h);
      was.share = share;
      return;
    }
    if (was) this.set(key, null);
    const { r, fall } = fallOf(pool.reach, pool.z);
    const held: Held = { pool, cx: Math.floor(pool.x), cy: Math.floor(pool.y), r, fall, share };
    this.held.set(key, held);
    const cell = Math.floor(held.cy / CELL);
    let bucket = this.cells.get(cell);
    if (!bucket) this.cells.set(cell, (bucket = new Set()));
    bucket.add(held);
    this.most = Math.max(this.most, r);
    this.stampBy(held, 0, share, this.y0, this.y0 + this.h);
  }

  /** Every pool let go, and the picture dark (the next `view` works it afresh). */
  clear(): void {
    this.held.clear();
    this.cells.clear();
    this.sum.fill(0);
    for (let r = 0; r < 2 * this.h; r++) this.bytes.set(this.dark, r * this.w * 4);
    this.dirty.fill(1);
    this.placed = false;
  }

  /**
   * The picture's corner moved to (x0, y0) of the world (whole game pixels): the rows that come in
   * are worked from the pools whose reach crosses them, the rest kept. A new `x0` works it all again.
   */
  view(x0: number, y0: number): void {
    if (!this.placed || x0 !== this.x0 || Math.abs(y0 - this.y0) >= this.h) {
      this.x0 = x0;
      this.y0 = y0;
      this.placed = true;
      this.rows(y0, y0 + this.h);
      return;
    }
    const [from, to] = y0 < this.y0 ? [y0, this.y0] : [this.y0 + this.h, y0 + this.h];
    this.y0 = y0;
    if (from < to) this.rows(from, to);
  }

  /** The pools' light at (x, y) of the world, as the picture holds it (decoded), and what they add there; nothing off the picture. */
  at(x: number, y: number): { light: Rgb; added: Rgb } {
    const i = Math.floor(x) - this.x0;
    const j = Math.floor(y);
    if (i < 0 || i >= this.w || j < this.y0 || j >= this.y0 + this.h) return { light: [0, 0, 0], added: [0, 0, 0] };
    const o = (this.ring(j) * this.w + i) * 4;
    const a = o + this.w * this.h * 4;
    const b = this.bytes;
    return { light: [(b[o]! / 255) * LIGHT_MAX, (b[o + 1]! / 255) * LIGHT_MAX, (b[o + 2]! / 255) * LIGHT_MAX], added: [b[a]! / 255, b[a + 1]! / 255, b[a + 2]! / 255] };
  }

  /** The runs of the ring's rows changed since last asked, `[first, past]` (each in both halves of `bytes`), and the work done since: then none. */
  take(): { rows: [number, number][]; worked: number } {
    const rows: [number, number][] = [];
    for (let r = 0; r < this.h; r++) {
      if (!this.dirty[r]) continue;
      let e = r;
      while (e < this.h && this.dirty[e]) this.dirty[e++] = 0;
      rows.push([r, e]);
      r = e;
    }
    const worked = this.worked;
    this.worked = 0;
    return { rows, worked };
  }

  private ring(y: number): number {
    return ((y % this.h) + this.h) % this.h;
  }

  private unbucket(held: Held): void {
    const cell = Math.floor(held.cy / CELL);
    const bucket = this.cells.get(cell);
    bucket?.delete(held);
    if (bucket?.size === 0) this.cells.delete(cell);
  }

  /** The world's rows [from, to) worked afresh: dark, then every pool whose reach crosses them. */
  private rows(from: number, to: number): void {
    const w = this.w;
    for (let y = from; y < to; y++) {
      const r = this.ring(y);
      this.sum.fill(0, r * w * 6, (r + 1) * w * 6);
      this.bytes.set(this.dark, r * w * 4);
      this.bytes.set(this.dark, (r + this.h) * w * 4);
      this.dirty[r] = 1;
    }
    for (let c = Math.floor((from - this.most) / CELL); c <= Math.floor((to - 1 + this.most) / CELL); c++) {
      for (const held of this.cells.get(c) ?? []) this.stampBy(held, 0, held.share, from, to);
    }
  }

  /** A pool's square, on the world's rows [from, to) inside the picture, from `was` of it to `now` of it. */
  private stampBy(held: Held, was: number, now: number, from: number, to: number): void {
    if (was === now) return;
    const { pool, cx, cy, r, fall } = held;
    const n = 2 * r + 1;
    const box = pool.clip;
    const y0 = Math.max(cy - r, from, this.y0, box ? box.y0 : -Infinity);
    const y1 = Math.min(cy + r + 1, to, this.y0 + this.h, box ? box.y1 : Infinity);
    const x0 = Math.max(cx - r, this.x0, box ? box.x0 : -Infinity);
    const x1 = Math.min(cx + r + 1, this.x0 + this.w, box ? box.x1 : Infinity);
    if (y0 >= y1 || x0 >= x1) return;
    const { w, h, sum, bytes, dirty } = this;
    const half = w * h * 4;
    const c = pool.color;
    const d = (now - was) * pool.strength;
    const [l0, l1, l2] = [c[0] * d, c[1] * d, c[2] * d];
    const [aw, an] = [pool.add * pool.strength * was, pool.add * pool.strength * now];
    // A light value to its byte over `LIGHT_MAX` (`encodeLight`), and what is added to its byte, 0 to 1: the bytes hold each to 0 to 255 and round it.
    const L = 255 / LIGHT_MAX;
    for (let y = y0; y < y1; y++) {
      const row = this.ring(y);
      dirty[row] = 1;
      const at = row * w - this.x0;
      const along = (y - cy + r) * n - cx + r;
      for (let x = x0; x < x1; x++) {
        const k = fall[along + x]!;
        if (k <= 0) continue;
        const p = at + x;
        const s = p * 6;
        const o = p * 4;
        // What it adds, as `addedOf` (its colour, toward white over 1), from `was` of it to `now`.
        const kw = aw * k;
        const kn = an * k;
        const more = (kn > 1 ? kn - 1 : 0) - (kw > 1 ? kw - 1 : 0);
        const dk = kn - kw;
        bytes[o] = (sum[s]! += l0 * k) * L;
        bytes[o + 1] = (sum[s + 1]! += l1 * k) * L;
        bytes[o + 2] = (sum[s + 2]! += l2 * k) * L;
        bytes[o + half] = (sum[s + 3]! += c[0] * dk + more * (1 - c[0])) * 255;
        bytes[o + half + 1] = (sum[s + 4]! += c[1] * dk + more * (1 - c[1])) * 255;
        bytes[o + half + 2] = (sum[s + 5]! += c[2] * dk + more * (1 - c[2])) * 255;
      }
      this.worked += x1 - x0;
    }
  }
}
