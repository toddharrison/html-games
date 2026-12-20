// The rock's true outline, finer than tiles, and how far every point is from it. A grid's opaque tiles are squares;
// rock isn't. `rockField` rounds the squares into one surface, lets a game roughen it, and gives the signed distance
// to it (in tiles: above 0 in the open, below 0 inside the rock). A game paints its walls from the same field the
// layer casts shadows from, so the shadow always starts at the painted edge. Whatever the roughness, every tile's
// centre stays on its own side, so the outline never contradicts the sim's tiles. No WebGL here: tested in Node.

export interface RockField {
  /** Samples: `w × per` by `h × per`. Sample (i, j) is at ((i + 0.5) / per, (j + 0.5) / per) in tiles. */
  w: number;
  h: number;
  /** Samples a tile. */
  per: number;
  /** Signed distance in tiles: above 0 in the open. */
  d: Float32Array;
}

const FAR = 1e12;

/** Squared distance to the nearest zero of a row, in place (Felzenszwalb and Huttenlocher's lower envelope). */
function edt1(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const r = v[k]!;
      s = (f[q]! + q * q - (f[r]! + r * r)) / (2 * q - 2 * r);
      if (s <= z[k]! && k > 0) k--;
      else break;
    }
    if (s <= z[k]!) s = z[k]!;
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const r = v[k]!;
    out[q] = (q - r) * (q - r) + f[r]!;
  }
}

/** Distance in samples from every sample to the nearest one where `solid` is `to`. */
function distanceTo(solid: Uint8Array, w: number, h: number, to: 0 | 1): Float64Array {
  const g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = solid[i] === to ? 0 : 1e9;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const out = new Float64Array(n);
  const v = new Int32Array(n + 1);
  const z = new Float64Array(n + 2);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x]!;
    edt1(f, h, out, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = out[y]!;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x]!;
    edt1(f, w, out, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(out[x]!);
  }
  return g;
}

/**
 * The field of the tiles `inside` marks (non-zero), rounded. `rough(x, y)`, in tiles, pushes the edge: above 0 swells
 * the marked side, below 0 eats it (about -1 to 1). Beyond the grid, the edge tiles carry on.
 */
export function rockField(w: number, h: number, inside: ArrayLike<number>, per = 8, rough?: (x: number, y: number) => number): RockField {
  const fw = w * per;
  const fh = h * per;
  const solid = new Uint8Array(fw * fh);
  const at = (x: number, y: number) => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return (inside[cy * w + cx] ?? 0) !== 0 ? 1 : 0;
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  // Half from the four tiles round a point, half from a wider blur of sixteen, which turns a staircase of tiles into
  // a slope. At a tile's centre the first half is all its own, so the sum always falls on its own side.
  const wide = [0, 0, 0, 0];
  const weights = (t: number, out: number[]) => {
    out[0] = ((1 - t) * (1 - t) * (1 - t)) / 6;
    out[1] = (4 - 6 * t * t + 3 * t * t * t) / 6;
    out[3] = (t * t * t) / 6;
    out[2] = 1 - out[0]! - out[1]! - out[3]!;
  };
  const tall = [0, 0, 0, 0];
  for (let j = 0; j < fh; j++) {
    const ty = (j + 0.5) / per;
    const y0 = Math.floor(ty - 0.5);
    const fy = ease(ty - 0.5 - y0);
    weights(ty - 0.5 - y0, tall);
    for (let i = 0; i < fw; i++) {
      const tx = (i + 0.5) / per;
      const x0 = Math.floor(tx - 0.5);
      const a = at(x0, y0);
      const b = at(x0 + 1, y0);
      const c = at(x0, y0 + 1);
      const e = at(x0 + 1, y0 + 1);
      const fx = ease(tx - 0.5 - x0);
      const near = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
      weights(tx - 0.5 - x0, wide);
      let far = 0;
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) far += at(x0 - 1 + u, y0 - 1 + v) * wide[u]! * tall[v]!;
      let v = 0.5 * near + 0.5 * far;
      // Roughness is strongest at the edge, and too weak at a tile's centre to carry it over.
      if (rough && v > 0 && v < 1) v += Math.max(-1, Math.min(1, rough(tx, ty))) * v * (1 - v) * (1 - 0.8 * Math.abs(2 * near - 1));
      solid[j * fw + i] = v > 0.5 ? 1 : 0;
    }
  }
  const toSolid = distanceTo(solid, fw, fh, 1);
  const toOpen = distanceTo(solid, fw, fh, 0);
  let d = new Float32Array(fw * fh);
  for (let i = 0; i < d.length; i++) d[i] = (solid[i] ? 0.5 - toOpen[i]! : toSolid[i]! - 0.5) / per;
  // The samples' own staircase smoothed away, so the edge's slope turns evenly.
  for (let pass = 0; pass < 2; pass++) {
    const s = new Float32Array(d.length);
    for (let y = 0; y < fh; y++) {
      const up = (y > 0 ? y - 1 : y) * fw;
      const dn = (y < fh - 1 ? y + 1 : y) * fw;
      const r = y * fw;
      for (let x = 0; x < fw; x++) {
        const l = x > 0 ? x - 1 : x;
        const n = x < fw - 1 ? x + 1 : x;
        s[r + x] =
          (d[r + x]! * 4 + (d[r + l]! + d[r + n]! + d[up + x]! + d[dn + x]!) * 2 + d[up + l]! + d[up + n]! + d[dn + l]! + d[dn + n]!) / 16;
      }
    }
    d = s;
  }
  return { w: fw, h: fh, per, d };
}

/** The distance at (x, y), in tiles, smooth between samples. */
export function distanceAt(f: RockField, x: number, y: number): number {
  const u = Math.max(0, Math.min(f.w - 1, x * f.per - 0.5));
  const v = Math.max(0, Math.min(f.h - 1, y * f.per - 0.5));
  const x0 = Math.min(Math.floor(u), f.w - 2);
  const y0 = Math.min(Math.floor(v), f.h - 2);
  const fx = u - x0;
  const fy = v - y0;
  const i = y0 * f.w + x0;
  return (f.d[i]! * (1 - fx) + f.d[i + 1]! * fx) * (1 - fy) + (f.d[i + f.w]! * (1 - fx) + f.d[i + f.w + 1]! * fx) * fy;
}

/** The way out of the rock (or away from the nearest of it) at (x, y): a unit vector, or [0, 0] on level ground. */
export function wayOut(f: RockField, x: number, y: number): [number, number] {
  const e = 1 / f.per;
  const gx = distanceAt(f, x + e, y) - distanceAt(f, x - e, y);
  const gy = distanceAt(f, x, y + e) - distanceAt(f, x, y - e);
  const n = Math.hypot(gx, gy);
  return n < 1e-6 ? [0, 0] : [gx / n, gy / n];
}

/** (x, y) moved out of the rock until it stands at least `clear` tiles off it: a flame held against a wall. */
export function keepClear(f: RockField, x: number, y: number, clear: number): [number, number] {
  for (let k = 0; k < 4; k++) {
    const d = distanceAt(f, x, y);
    if (d >= clear) break;
    const [nx, ny] = wayOut(f, x, y);
    x += nx * (clear - d);
    y += ny * (clear - d);
  }
  return [x, y];
}
