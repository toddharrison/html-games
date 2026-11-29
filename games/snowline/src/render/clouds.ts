// The cloud shadows' texture (SPEC 12.1): soft patches of shade, drawn repeating over the ground. It has to
// tile with no seam and no fold. The first one, 2D noise fed sin and cos of the position, wrapped by
// mirroring: every blot was a Rorschach print with a crease down it, and the creases read as lines on the
// ground (2026-11-28, the user: "i see lines in the cloud render, where it doesn't line up right"). This
// is value noise on lattices that wrap, a few octaves of it: seamless, and the same shape nowhere twice.

import { hash2f } from '../sim/rng.ts';

/** Eight gradient directions, so no trigonometry is needed. */
const GRAD: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7071, 0.7071],
  [-0.7071, 0.7071],
  [0.7071, -0.7071],
  [-0.7071, -0.7071],
];

/** Gradient noise on a `cells`×`cells` lattice that wraps; `x`, `y` in [0, 1). About −0.7 to 0.7. */
function wrapNoise(seed: number, x: number, y: number, cells: number): number {
  const fx = x * cells;
  const fy = y * cells;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const dot = (i: number, j: number, dx: number, dy: number) => {
    const g = GRAD[Math.floor(hash2f(seed, ((i % cells) + cells) % cells, ((j % cells) + cells) % cells, cells) * 8)]!;
    return g[0] * dx + g[1] * dy;
  };
  // Quintic easing, so the lattice lines leave no ridge.
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const top = dot(x0, y0, tx, ty) + (dot(x0 + 1, y0, tx - 1, ty) - dot(x0, y0, tx, ty)) * sx;
  const bottom = dot(x0, y0 + 1, tx, ty - 1) + (dot(x0 + 1, y0 + 1, tx - 1, ty - 1) - dot(x0, y0 + 1, tx, ty - 1)) * sx;
  return top + (bottom - top) * sy;
}

/**
 * The texture's alpha, `n`×`n`, tiling seamlessly: octaves of wrapped noise, the patches where it's high,
 * their edges soft. `cover` (0–1) is about how much of the ground is under a cloud.
 */
export function cloudAlpha(n: number, cover = 0.4): Uint8ClampedArray {
  const octaves: [number, number][] = [
    [4, 1],
    [8, 0.5],
    [16, 0.2],
    [32, 0.06],
  ];
  const v = new Float64Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let sum = 0;
      for (const [cells, w] of octaves) sum += wrapNoise(907, x / n, y / n, cells) * w;
      v[y * n + x] = sum;
    }
  }
  // Shade where the noise is highest, `cover` of the ground, with a soft edge: from nothing at the value a
  // little below that line to full a little above it (by the texture's own spread, so it never goes hard).
  const sorted = Float64Array.from(v).sort();
  const at = (q: number) => sorted[Math.max(0, Math.min(n * n - 1, Math.floor(q * n * n)))]!;
  const from = at(1 - cover - 0.2);
  const to = at(1 - cover + 0.22);
  const out = new Uint8ClampedArray(n * n);
  for (let i = 0; i < n * n; i++) {
    const k = Math.max(0, Math.min(1, (v[i]! - from) / (to - from)));
    out[i] = Math.round(k * k * (3 - 2 * k) * 255);
  }
  return out;
}
