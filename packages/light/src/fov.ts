// Field of view by symmetric shadowcasting (after Albert Ford's description of the method): a tile is seen from an
// origin exactly when the origin is seen from it, walls are seen when lit by the scan, and nothing is seen through a
// corner. Slopes are fractions of whole numbers, so every engine gives the same answer. The origin is always seen.
// `radius` limits the scan to tiles whose squared distance is at most `radius * radius`.

import { blocks, inGrid, type LightGrid } from './grid.ts';

/** Called once for each tile seen, with its squared distance from the origin in tiles. */
export type Visit = (x: number, y: number, d2: number) => void;

/** floor(a / b) for whole numbers, b > 0. */
function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

/** ceil(a / b) for whole numbers, b > 0. */
function ceilDiv(a: number, b: number): number {
  return -Math.floor(-a / b);
}

interface Row {
  depth: number;
  /** The start slope as sn / sd and the end slope as en / ed (denominators > 0). */
  sn: number;
  sd: number;
  en: number;
  ed: number;
}

/**
 * Every tile seen from (ox, oy) within `radius`, each visited once. Quadrants are scanned in a fixed order (north,
 * east, south, west) and tiles within a quadrant row by row, so the order of visits is the same every time; a tile on
 * the line between two quadrants is visited once.
 */
export function fieldOfView(g: LightGrid, ox: number, oy: number, radius: number, visit: Visit): void {
  if (!inGrid(g, ox, oy)) return;
  const r2 = radius * radius;
  const seen = new Uint8Array(g.w * g.h);
  const mark = (x: number, y: number) => {
    if (!inGrid(g, x, y)) return;
    const d2 = (x - ox) * (x - ox) + (y - oy) * (y - oy);
    if (d2 > r2) return;
    const i = y * g.w + x;
    if (seen[i]) return;
    seen[i] = 1;
    visit(x, y, d2);
  };
  mark(ox, oy);

  for (let q = 0; q < 4; q++) {
    // Quadrant q's (depth, col) to the grid's (x, y).
    const tx = (depth: number, col: number) => (q === 0 ? ox + col : q === 1 ? ox + depth : q === 2 ? ox + col : ox - depth);
    const ty = (depth: number, col: number) => (q === 0 ? oy - depth : q === 1 ? oy + col : q === 2 ? oy + depth : oy + col);
    const wall = (depth: number, col: number) => blocks(g, tx(depth, col), ty(depth, col));

    const stack: Row[] = [{ depth: 1, sn: -1, sd: 1, en: 1, ed: 1 }];
    while (stack.length > 0) {
      const row = stack.pop()!;
      if (row.depth > radius) continue;
      const d = row.depth;
      // Columns from round-ties-up(depth * start) to round-ties-down(depth * end).
      const minCol = floorDiv(2 * d * row.sn + row.sd, 2 * row.sd);
      const maxCol = ceilDiv(2 * d * row.en - row.ed, 2 * row.ed);
      let sn = row.sn;
      let sd = row.sd;
      let prev: 0 | 1 | 2 = 0; // 0 none yet, 1 wall, 2 floor
      const pending: Row[] = [];
      for (let col = minCol; col <= maxCol; col++) {
        const isWall = wall(d, col);
        // Symmetric: the tile's centre lies within the row's slopes.
        const symmetric = col * sd >= d * sn && col * row.ed <= d * row.en;
        if (isWall || symmetric) mark(tx(d, col), ty(d, col));
        if (prev === 1 && !isWall) {
          // A floor after a wall: the row's start moves to this tile's slope, (2 col - 1) / (2 depth).
          sn = 2 * col - 1;
          sd = 2 * d;
        }
        if (prev === 2 && isWall) {
          // A wall after a floor: scan the next row up to this tile's slope.
          pending.push({ depth: d + 1, sn, sd, en: 2 * col - 1, ed: 2 * d });
        }
        prev = isWall ? 1 : 2;
      }
      if (prev === 2) pending.push({ depth: d + 1, sn, sd, en: row.en, ed: row.ed });
      // Push in reverse so rows are taken in the order they were found.
      for (let i = pending.length - 1; i >= 0; i--) stack.push(pending[i]!);
    }
  }
}

/** A mask of the tiles seen from (x, y) within `radius`: 1 seen, 0 not. */
export function visibleFrom(g: LightGrid, x: number, y: number, radius: number): Uint8Array {
  const out = new Uint8Array(g.w * g.h);
  fieldOfView(g, x, y, radius, (vx, vy) => {
    out[vy * g.w + vx] = 1;
  });
  return out;
}

/** Can (ax, ay) see (bx, by)? Symmetric: the answer is the same both ways. */
export function canSee(g: LightGrid, ax: number, ay: number, bx: number, by: number): boolean {
  if (!inGrid(g, ax, ay) || !inGrid(g, bx, by)) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const r = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
  let seen = false;
  fieldOfView(g, ax, ay, r, (x, y) => {
    if (x === bx && y === by) seen = true;
  });
  return seen;
}
