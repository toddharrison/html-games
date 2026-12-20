import type { Rng } from '../../sim/rng';

/**
 * A picture for the light (SPEC §11.5 "The rule"): what colour every pixel is and how high it
 * stands, and nothing lit or shaded by hand. Plain data made by pure code (no Phaser, no canvas), so
 * it is made and tested in Node and is the same bytes every time.
 *
 * More per pixel is one more optional array here and one more painter method, and pictures that
 * don't paint it go on without it: `under` is one such (open air beneath a thing); what glows of
 * itself would be another.
 */
export interface LitPicture {
  readonly w: number;
  readonly h: number;
  /** RGBA, row by row, as `getImageData` gives it. */
  readonly rgba: Uint8ClampedArray;
  /** Per pixel, game pixels above the ground (one game pixel is one unit of the world); 0 where transparent. */
  readonly height: Float32Array;
  /**
   * Per pixel, how high the underside of what stands there is, where there is open air under it (a
   * head on a mast): light and shadows pass between that and whatever stands beneath. 0 where it
   * stands on the ground. Left out by a picture with no air under any of it.
   */
  readonly under?: Float32Array;
}

/** A height: one number, or one per pixel (its column and row in the picture). */
export type Z = number | ((x: number, y: number) => number);

export type Rgba = readonly [r: number, g: number, b: number, a: number];

const parsed = new Map<string, Rgba>();

/** `#rrggbb` as RGBA. */
export function rgbaOf(color: string): Rgba {
  let c = parsed.get(color);
  if (!c) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`not a #rrggbb colour: ${color}`);
    const n = parseInt(color.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
    parsed.set(color, c);
  }
  return c;
}

/**
 * Lays colour and height down together, a pixel at a time. `px`, `rect`, `disc`, and `shape` lay
 * both; `mark` recolours what is there and keeps its height (markings, panel lines, lamps, dirt);
 * `lift` changes a height and keeps the colour. Anything outside the picture is dropped.
 */
export class LitPainter {
  readonly rgba: Uint8ClampedArray;
  readonly height: Float32Array;
  /** Made when `hollow` is first called. */
  private under: Float32Array | undefined;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.rgba = new Uint8ClampedArray(w * h * 4);
    this.height = new Float32Array(w * h);
  }

  private in(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  opaque(x: number, y: number): boolean {
    return this.in(x, y) && this.rgba[(y * this.w + x) * 4 + 3]! > 0;
  }

  /** The height at a pixel (0 outside the picture). */
  z(x: number, y: number): number {
    return this.in(x, y) ? this.height[y * this.w + x]! : 0;
  }

  px(x: number, y: number, color: string, z: Z): void {
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    this.rgba.set(rgbaOf(color), i * 4);
    this.height[i] = Math.max(0, typeof z === 'number' ? z : z(x, y));
  }

  rect(x: number, y: number, w: number, h: number, color: string, z: Z): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, color, z);
  }

  /** A filled disc: every pixel whose centre is within `r` of (cx, cy). */
  disc(cx: number, cy: number, r: number, color: string, z: Z): void {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) this.px(x, y, color, z);
    }
  }

  /** Every pixel where `inside` holds; those on its edge take `outline`, if given. */
  shape(inside: (x: number, y: number) => boolean, color: string, z: Z, outline?: string): void {
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && inside(x, y);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!at(x, y)) continue;
        const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
        this.px(x, y, outline && edge ? outline : color, z);
      }
    }
  }

  /** Recolour a pixel already painted, keeping its height. */
  mark(x: number, y: number, color: string): void {
    if (this.opaque(x, y)) this.rgba.set(rgbaOf(color), (y * this.w + x) * 4);
  }

  markRect(x: number, y: number, w: number, h: number, color: string): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.mark(i, j, color);
  }

  /** Set the height of a pixel already painted, keeping its colour. */
  lift(x: number, y: number, z: Z): void {
    if (this.opaque(x, y)) this.height[y * this.w + x] = Math.max(0, typeof z === 'number' ? z : z(x, y));
  }

  /** Everything painted so far is held up off the ground: open air under it up to `under` (and never less than a pixel thick). */
  hollow(under: number): void {
    this.under ??= new Float32Array(this.w * this.h);
    for (let i = 0; i < this.height.length; i++) if (this.height[i]! > 0) this.under[i] = Math.max(0, Math.min(under, this.height[i]! - 1));
  }

  clear(x: number, y: number): void {
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    this.rgba.fill(0, i * 4, i * 4 + 4);
    this.height[i] = 0;
  }

  /** `n` pixels in the rect recoloured (only where something is painted), from a seeded stream. */
  speckle(rng: Rng, x: number, y: number, w: number, h: number, n: number, color: string): void {
    for (let i = 0; i < n; i++) this.mark(x + rng.int(0, w - 1), y + rng.int(0, h - 1), color);
  }

  picture(): LitPicture {
    return { w: this.w, h: this.h, rgba: this.rgba, height: this.height, ...(this.under ? { under: this.under } : {}) };
  }
}

/** A picture made in a `w`×`h` painter. */
export function paint(w: number, h: number, draw: (p: LitPainter) => void): LitPicture {
  const p = new LitPainter(w, h);
  draw(p);
  return p.picture();
}

/**
 * A new picture made pixel by pixel from `src`'s painted pixels: `map` gives each one's colour and
 * height, or null to drop it (how the plates are cut from the hull, and the stubs charred). Open air
 * under a pixel of `src` stays under it (a barrel's stub still stands off the deck).
 */
export function derive(src: LitPicture, map: (x: number, y: number, c: Rgba, z: number) => readonly [Rgba, number] | null): LitPicture {
  const rgba = new Uint8ClampedArray(src.w * src.h * 4);
  const height = new Float32Array(src.w * src.h);
  const under = src.under && new Float32Array(src.w * src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const i = y * src.w + x;
      if (src.rgba[i * 4 + 3] === 0) continue;
      const out = map(x, y, [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!, src.rgba[i * 4 + 3]!], src.height[i]!);
      if (!out) continue;
      rgba.set(out[0], i * 4);
      height[i] = Math.max(0, out[1]);
      if (under) under[i] = Math.max(0, Math.min(src.under![i]!, height[i]! - 1));
    }
  }
  return { w: src.w, h: src.h, rgba, height, ...(under ? { under } : {}) };
}

/**
 * How far each pixel of a shape is from its outside, in pixels (pixel centre to the nearest pixel
 * centre outside it; the picture's border counts as outside): 1 on the edge, more inward, 0 outside.
 * What a bevel, a dome, or a hip roof is made of.
 */
export function inset(w: number, h: number, inside: (x: number, y: number) => boolean): Float32Array {
  const d = new Float32Array(w * h);
  const out: [number, number][] = [];
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (x < 0 || y < 0 || x >= w || y >= h || !inside(x, y)) out.push([x, y]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      let best = Infinity;
      for (const [ox, oy] of out) best = Math.min(best, (ox - x) ** 2 + (oy - y) ** 2);
      d[y * w + x] = Math.sqrt(best);
    }
  }
  return d;
}

/** A dome's rise at `t` of the way in from its edge (0) to its middle (1): steep at the edge, flat on top. */
export const dome = (t: number) => Math.sqrt(Math.max(0, Math.min(1, t) * (2 - Math.min(1, t))));
