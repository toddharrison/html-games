import type { MaterialId } from '../../content/terrain';
import { HALL_STYLES, type TileArt } from '../../content/structures';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed } from '../rng';
import { ART_SALT, cellNoise, inRanges } from './draws';
import type { Feature } from './features';
import { inKeep } from './fortress';
import type { Resolved } from './recipe';
import { onRoad } from './roads';
import { townLot, treeOf, yardLot } from './settlements';

/** What each kind of feature paints over a cell, and how it draws what it painted. */

/** Distance from point p to segment ab. */
function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

const SOFT: ReadonlySet<MaterialId> = new Set(['ground', 'farmland']);
/**
 * What rock (outcrops, ridges, cliffs) never claims: towns and industrial buildings. Everything else
 * it paints over, so rock keeps the shape it would have on open ground (holes cut by rails or
 * defenses would leave notches a hull gets wedged in).
 */
const ROCK_SPARES: ReadonlySet<MaterialId> = new Set(['building', 'road', 'car', 'factory', 'fuelTank', 'fuelStation']);
/** What a country road runs over (it goes round everything else; rock, rivers, and towns paint over it). */
const ROAD_CLAIMS: ReadonlySet<MaterialId> = new Set(['ground', 'farmland', 'forest', 'hedgerow']);
const LAKE_CLAIMS: ReadonlySet<MaterialId> = new Set(['ground', 'forest', 'farmland', 'crater', 'snowdrift']);

/**
 * What a feature paints over a cell that currently holds `cur`, or null if it leaves the cell alone
 * (outside it, or a material it doesn't claim).
 */
export function featurePaint(seed: number, ci: number, f: Feature, col: number, row: number, cur: MaterialId): MaterialId | null {
  const noise = cellNoise(seed, col, row, ci * 1000 + f.id);
  switch (f.kind) {
    case 'forest': {
      if (!SOFT.has(cur)) return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise > d * d * 0.85 ? 'forest' : null;
    }
    case 'rock': {
      if (ROCK_SPARES.has(cur)) return null;
      const d = segmentDistance(col + 0.5, row + 0.5, f.ax, f.ay, f.bx, f.by);
      // Mostly solid with a slightly ragged edge.
      return d < f.r * (0.8 + 0.4 * noise) ? 'rock' : null;
    }
    case 'town':
      return townLot(f, col, row)?.mat ?? null;
    case 'road': {
      if (!ROAD_CLAIMS.has(cur) || !onRoad(f, col, row)) return null;
      return noise < f.cars ? 'car' : 'road';
    }
    case 'craters': {
      if (!SOFT.has(cur) && cur !== 'forest') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.craterField.density * (1 - d * 0.5) ? 'crater' : null;
    }
    case 'mines': {
      // Open ground only: a hidden mine is drawn as plain ground, so on crops it would show.
      if (cur !== 'ground') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.minefield.density ? 'mine' : null;
    }
    case 'lake': {
      if (!LAKE_CLAIMS.has(cur)) return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry) + (noise - 0.5) * 0.25;
      if (d >= 1) return null;
      return d < TERRAIN_GEN.lake.core ? 'thinIce' : 'ice';
    }
    case 'dune': {
      // Long ridges blown across the field, ragged along their crests.
      if (cur !== 'ground') return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry);
      return d < 1 && noise > d * d * 0.5 ? 'dune' : null;
    }
    case 'blast': {
      // Whatever stood here is gone: glass at the heart, craters around it.
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry) + (noise - 0.5) * 0.2;
      if (d >= 1) return null;
      if (d < TERRAIN_GEN.blastSite.core) return 'glass';
      return noise < 0.55 ? 'crater' : 'ground';
    }
    case 'wrecks': {
      if (!SOFT.has(cur) && cur !== 'crater') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.wreckField.density ? 'wreck' : null;
    }
    case 'oilfield': {
      // Derricks on a loose grid, three tiles apart: each goes up on its own (a blast falls just
      // short of the next), unlike a tank farm.
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows || cur !== 'ground') return null;
      return dc % 3 === 1 && dr % 3 === 1 && noise < 0.8 ? 'derrick' : null;
    }
    case 'drift': {
      if (cur !== 'ground') return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry);
      return d < 1 && noise > d * d * 0.7 ? 'snowdrift' : null;
    }
    case 'hedge': {
      if (!SOFT.has(cur)) return null;
      const on = f.across ? col === f.col && row >= f.row && row < f.row + f.len : row === f.row && col >= f.col && col < f.col + f.len;
      return on && noise >= TERRAIN_GEN.hedgerow.gap ? 'hedgerow' : null;
    }
    case 'farm': {
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows || !SOFT.has(cur)) return null;
      const edge = dc === 0 || dr === 0 || dc === f.cols - 1 || dr === f.rows - 1;
      const yard = yardLot(f, col, row);
      if (yard) return yard.mat;
      return f.walled && edge && noise >= TERRAIN_GEN.farm.gap ? 'hedgerow' : 'farmland';
    }
    case 'factory': {
      // The hall, a road around it, and (walled) a compound wall with a gate front and back.
      const dc = col - f.col0;
      const dr = row - f.row0;
      const ring = f.walled ? 2 : 1;
      if (dc < -ring || dr < -ring || dc >= f.cols + ring || dr >= f.rows + ring) return null;
      if (dc >= 0 && dr >= 0 && dc < f.cols && dr < f.rows) return 'factory';
      const outer = dc === -2 || dr === -2 || dc === f.cols + 1 || dr === f.rows + 1;
      const gate = (dc === -2 || dc === f.cols + 1) && Math.abs(dr - (f.rows - 1) / 2) <= 1.5;
      return outer && !gate ? 'wall' : 'road';
    }
    case 'tanks': {
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= 2 * f.cols - 1 || dr >= 2 * f.rows - 1) return null;
      return dc % 2 === 0 && dr % 2 === 0 ? 'fuelTank' : 'road';
    }
    case 'fort': {
      const g = TERRAIN_GEN.fortLine;
      // (The whole field, but on a river battle, where a line stops at the bank.)
      if (row < f.rows[0] || row >= f.rows[1]) return null;
      if (col === f.col && f.embrasures && inRanges(f.embrasures, row)) return 'ground';
      if (col === f.col) return inRanges(f.gates, row) ? (cur === 'forest' || SOFT.has(cur) ? null : 'ground') : 'wall';
      if (col === f.col + g.bunkerBehind) return f.bunkers.includes(row) ? 'bunker' : null;
      // The command post's pad: paved, clearing whatever stood there.
      if (inKeep(f, col, row)) return 'road';
      if (col === f.col - g.trapsAhead || col === f.col - g.trapsAhead - 1) return (col + row) % 2 === 0 && !inRanges(f.trapGates, row) ? 'tankTrap' : null;
      return null;
    }
    case 'traps': {
      if (col !== f.col && col !== f.col + 1) return null;
      if (row < f.rows[0] || row >= f.rows[1]) return null;
      return (col + row) % 2 === 0 && !inRanges(f.gates, row) ? 'tankTrap' : null;
    }
  }
}

/**
 * How a feature draws a cell it just painted `mat` (cosmetic, SPEC §4.6 "Settlements"): a
 * structure's piece, a tree species, a road's surface; undefined for the plain look.
 */
export function featureArt(seed: number, ci: number, f: Feature, col: number, row: number, mat: MaterialId, rc: Resolved): TileArt | undefined {
  switch (f.kind) {
    case 'town':
      return townLot(f, col, row)?.art;
    case 'farm':
      return yardLot(f, col, row)?.art;
    case 'road':
      return { kind: 'road', style: f.style };
    case 'forest': {
      // A wood is mostly one species, with others mixed in.
      const own = treeOf(rc, cellNoise(seed, ci, f.id, ART_SALT.trees));
      const species = cellNoise(seed, col, row, ART_SALT.trees) < 0.75 ? own : treeOf(rc, cellNoise(seed, col, row, ART_SALT.trees + 1));
      return { kind: 'tree', species };
    }
    case 'factory': {
      if (mat !== 'factory') return undefined;
      const style = hashSeed(seed, ci, f.id, ART_SALT.hall) % HALL_STYLES;
      return { kind: 'hall', style, cols: f.cols, rows: f.rows, dc: col - f.col0, dr: row - f.row0 };
    }
    default:
      return undefined;
  }
}
