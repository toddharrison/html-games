// Noise for the art (the drawing's own; the sim's is sim/deep/noise.ts): the same at a place every time, quick enough
// to ask several times a pixel.

const SIZE = 256;
const lattice = new Float32Array(SIZE * SIZE);
{
  let s = 0x2f6e2b1;
  for (let i = 0; i < lattice.length; i++) {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x1b873593;
    s = Math.imul(s ^ (s >>> 12), 0x297a2d39);
    lattice[i] = ((s ^ (s >>> 15)) >>> 0) / 4294967296;
  }
}

/** A roll at a whole place, 0 to 1. `k` picks another roll at the same place. */
export function rollAt(x: number, y: number, k = 0): number {
  return lattice[((y + k * 57) & 255) * SIZE + ((x + k * 131) & 255)]!;
}

/** Smooth noise, 0 to 1, varying over about one unit. */
export function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const r0 = (iy & 255) * SIZE;
  const r1 = ((iy + 1) & 255) * SIZE;
  const x0 = ix & 255;
  const x1 = (ix + 1) & 255;
  return (lattice[r0 + x0]! * (1 - fx) + lattice[r0 + x1]! * fx) * (1 - fy) + (lattice[r1 + x0]! * (1 - fx) + lattice[r1 + x1]! * fx) * fy;
}

/** Three octaves of it. */
export function fbm(x: number, y: number): number {
  return noise(x, y) * 0.57 + noise(x * 2.03 + 17.3, y * 2.03 + 5.1) * 0.29 + noise(x * 4.1 + 41.7, y * 4.1 + 29.9) * 0.14;
}

/** Ease from 0 at `a` to 1 at `b` (either way round). */
export function ramp(a: number, b: number, v: number): number {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

/** Scattered stones: how far up the dome of the stone here (0 none, 1 its top), and that stone's own roll. */
export function stones(x: number, y: number, share: number, k = 0): [number, number] {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let best = 0;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const roll = rollAt(cx, cy, k + 3);
      if (roll >= share) continue;
      const size = 0.2 + 0.3 * rollAt(cx, cy, k + 4);
      const dx = x - cx - 0.2 - 0.6 * rollAt(cx, cy, k + 5);
      const dy = y - cy - 0.2 - 0.6 * rollAt(cx, cy, k + 6);
      // Each a little longer one way than the other.
      const a = rollAt(cx, cy, k + 7) * 3.14;
      const u = dx * Math.cos(a) + dy * Math.sin(a);
      const v = (dy * Math.cos(a) - dx * Math.sin(a)) * 1.45;
      const d = (u * u + v * v) / (size * size);
      if (d < 1 && 1 - d > best) {
        best = 1 - d;
        id = rollAt(cx, cy, k + 8);
      }
    }
  }
  return [Math.sqrt(best), id];
}
