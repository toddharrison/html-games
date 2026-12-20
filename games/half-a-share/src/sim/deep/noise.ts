// Smooth noise in whole numbers for the Deep's making: corners of a coarse grid from the position hash, blended
// across each cell. No stream is rolled, so it is the same whatever order tiles are asked in.

import { hash2 } from '@html-games/core';

/** 0 to 255 at (x, y) (x, y ≥ 0), varying over about `cell` tiles. */
export function valueNoise(seed: number, x: number, y: number, cell: number, salt: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x - gx * cell;
  const fy = y - gy * cell;
  const c = (i: number, j: number) => hash2(seed, gx + i, gy + j, salt) & 255;
  const top = c(0, 0) * (cell - fx) + c(1, 0) * fx;
  const bottom = c(0, 1) * (cell - fx) + c(1, 1) * fx;
  return Math.floor((top * (cell - fy) + bottom * fy) / (cell * cell));
}

/** 0 to `n` - 1 at (x, y), with no smoothing: a per-tile roll. */
export function tileRoll(seed: number, x: number, y: number, salt: number, n: number): number {
  return (hash2(seed, x, y, salt) >>> 0) % n;
}
