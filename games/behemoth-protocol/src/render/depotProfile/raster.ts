/** A rectangle in the profile's local game pixels (its origin: `PROFILE_ORIGIN`). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Whole-pixel drawing for the depot's profile: shapes are painted into a bitmap (rectangles,
 * polygons, discs, stepped lines), and what's drawn comes back as rectangles of whole pixels: the
 * shape's fill, its edge (the pixels on its border), its inside, or a halo just outside it. So every
 * line and curve is a staircase of game pixels, never Phaser's anti-aliased lines or sub-pixel
 * polygons. Pure: no Phaser here.
 */

interface Op {
  /** What it is, for the cache. */
  sig: string;
  /** The pixels it may touch: x0 ≤ x < x1, y0 ≤ y < y1. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  paint(set: (x: number, y: number) => void): void;
}

/** The pixels of a line between two pixels, ends included (Bresenham). */
export function linePixels(x0: number, y0: number, x1: number, y1: number, each: (x: number, y: number) => void): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    each(x, y);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Whether a point is inside a polygon (even-odd). */
export function insidePolygon(poly: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * What shapes came to, by their primitives: the profile redraws every frame (its scan line), and the
 * same shapes would otherwise be painted again each time. Emptied when it grows past a limit.
 */
const CACHE = new Map<string, readonly Box[]>();
const CACHE_LIMIT = 4000;

/** A shape made of whole pixels, built up from primitives in local coordinates. */
export class Mask {
  private readonly ops: Op[] = [];
  private bits: Uint8Array | null = null;
  /** The bitmap's corner and size: the shapes' bounds and a pixel all round, for the halo. */
  private bx = 0;
  private by = 0;
  private bw = 0;
  private bh = 0;

  rect(x: number, y: number, w: number, h: number): this {
    if (w <= 0 || h <= 0) return this;
    return this.op(`r${x},${y},${w},${h}`, x, y, x + w, y + h, (set) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j);
    });
  }

  /** A polygon with corners at pixel corners: a pixel is in it when its center is. */
  poly(points: readonly (readonly [number, number])[]): this {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const y0 = Math.floor(Math.min(...ys));
    const y1 = Math.ceil(Math.max(...ys));
    return this.op(`p${points.join(';')}`, Math.floor(Math.min(...xs)), y0, Math.ceil(Math.max(...xs)), y1, (set) => {
      for (let y = y0; y < y1; y++) {
        const yc = y + 0.5;
        const cross: number[] = [];
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i]!;
          const [xj, yj] = points[j]!;
          if (yi > yc !== yj > yc) cross.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
        }
        cross.sort((a, b) => a - b);
        for (let k = 0; k + 1 < cross.length; k += 2) {
          for (let x = Math.ceil(cross[k]! - 0.5); x <= Math.floor(cross[k + 1]! - 0.5); x++) set(x, y);
        }
      }
    });
  }

  /** A disc about a point (pixel corners are whole numbers): a pixel is in it when its center is. */
  disc(cx: number, cy: number, r: number): this {
    return this.op(`d${cx},${cy},${r}`, Math.floor(cx - r), Math.floor(cy - r), Math.ceil(cx + r), Math.ceil(cy + r), (set) => {
      for (let y = Math.floor(cy - r); y < cy + r; y++) {
        for (let x = Math.floor(cx - r); x < cx + r; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) set(x, y);
      }
    });
  }

  /** A stepped line between two pixels, `brush` pixels thick (a square stamped along it). */
  line(x0: number, y0: number, x1: number, y1: number, brush = 1): this {
    const lo = -Math.floor((brush - 1) / 2);
    return this.op(`l${x0},${y0},${x1},${y1},${brush}`, Math.min(x0, x1) + lo, Math.min(y0, y1) + lo, Math.max(x0, x1) + lo + brush, Math.max(y0, y1) + lo + brush, (set) =>
      linePixels(x0, y0, x1, y1, (x, y) => {
        for (let j = 0; j < brush; j++) for (let i = 0; i < brush; i++) set(x + lo + i, y + lo + j);
      }),
    );
  }

  /** Every pixel of the shape. */
  fill(): readonly Box[] {
    return this.cached('f', (x, y) => this.at(x, y));
  }

  /** The shape's border: its pixels with a side open to the outside. */
  edge(): readonly Box[] {
    return this.cached('e', (x, y) => this.at(x, y) && !(this.at(x - 1, y) && this.at(x + 1, y) && this.at(x, y - 1) && this.at(x, y + 1)));
  }

  /** The shape inside its border. */
  inner(): readonly Box[] {
    return this.cached('i', (x, y) => this.at(x, y) && this.at(x - 1, y) && this.at(x + 1, y) && this.at(x, y - 1) && this.at(x, y + 1));
  }

  /** A ring one pixel wide just outside the shape, corners included. */
  halo(): readonly Box[] {
    return this.cached('h', (x, y) => {
      if (this.at(x, y)) return false;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (this.at(x + i, y + j)) return true;
      return false;
    });
  }

  private cached(kind: string, pick: (x: number, y: number) => boolean): readonly Box[] {
    const key = `${kind}:${this.ops.map((o) => o.sig).join('|')}`;
    let out = CACHE.get(key);
    if (!out) {
      if (CACHE.size >= CACHE_LIMIT) CACHE.clear();
      CACHE.set(key, (out = this.runs(pick)));
    }
    return out;
  }

  private op(sig: string, x0: number, y0: number, x1: number, y1: number, paint: Op['paint']): this {
    this.ops.push({ sig, x0, y0, x1, y1, paint });
    this.bits = null;
    return this;
  }

  private build(): Uint8Array {
    if (this.bits) return this.bits;
    if (this.ops.length === 0) {
      this.bw = this.bh = 0;
      return (this.bits = new Uint8Array(0));
    }
    this.bx = Math.min(...this.ops.map((o) => o.x0)) - 1;
    this.by = Math.min(...this.ops.map((o) => o.y0)) - 1;
    this.bw = Math.max(...this.ops.map((o) => o.x1)) + 1 - this.bx;
    this.bh = Math.max(...this.ops.map((o) => o.y1)) + 1 - this.by;
    const bits = new Uint8Array(this.bw * this.bh);
    const set = (x: number, y: number) => {
      const i = x - this.bx;
      const j = y - this.by;
      if (i >= 0 && j >= 0 && i < this.bw && j < this.bh) bits[j * this.bw + i] = 1;
    };
    for (const o of this.ops) o.paint(set);
    return (this.bits = bits);
  }

  private at(x: number, y: number): boolean {
    const bits = this.build();
    const i = x - this.bx;
    const j = y - this.by;
    return i >= 0 && j >= 0 && i < this.bw && j < this.bh && bits[j * this.bw + i] === 1;
  }

  /** The pixels a test picks, as rectangles: runs along each row, a run that repeats in the next row stretched down over it. */
  private runs(pick: (x: number, y: number) => boolean): Box[] {
    this.build();
    const out: Box[] = [];
    let open = new Map<string, Box>();
    for (let y = this.by; y < this.by + this.bh; y++) {
      const next = new Map<string, Box>();
      let x = this.bx;
      while (x < this.bx + this.bw) {
        if (!pick(x, y)) {
          x++;
          continue;
        }
        const start = x;
        while (x < this.bx + this.bw && pick(x, y)) x++;
        const key = `${start},${x}`;
        let run = open.get(key);
        if (run) run.h++;
        else out.push((run = { x: start, y, w: x - start, h: 1 }));
        next.set(key, run);
      }
      open = next;
    }
    return out;
  }
}
