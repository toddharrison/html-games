import { SPARSE_TREES } from '../../content/structures';
import { TERRAIN_GEN } from '../../content/tuning';
import type { Tile } from '../../sim/terrain';

/**
 * Soft edges (SPEC §4.6 "Looks"): water, ice, woods, and hedges have rounded outlines instead of the
 * tile grid's steps. Where four tiles meet, a tile that is the odd one out (its two neighbors along
 * the edges and the one across the corner all something else, and those two the same) has that
 * corner rounded off, a quarter circle of half a tile, and the corner shows what's round it: a
 * river's convex corner shows the bank, an open tile in a river's bend fills with water. A one-tile
 * step becomes an S-curve; a lone tile, a disc. Straight edges stay on the tile lines.
 *
 * Pure and shared, so the tile art (render/oldPictures/tileArt.ts cuts the corners out of the frames) and the
 * ground painter (render/views/ground.ts paints what shows through them) agree on every pixel. Cosmetic:
 * the sim's tiles stay square.
 */

/** What a tile is for rounding: classes that can show through a rounded corner, or null (hard). */
export type SoftClass = 'ground' | 'deep' | 'shallow' | 'ice' | 'thinIce' | 'forest' | 'hedge';

/** The radius of a rounded corner (pixels): half a tile, so each corner's quarter circle is centered on the tile. */
export const ROUND = TERRAIN_GEN.tileSize / 2;

/** Materials whose tiles show the painted ground (ground, unseen and swept mines, craters, trenches, traps). */
export const SHOWS_GROUND = new Set<Tile['mat']>(['ground', 'mine', 'crater', 'tankTrap', 'bunker', 'wall', 'wreck', 'trench']);

/** Tile frames that have rounded versions (`<frame>.r<mask>`). */
export const SOFT_FRAMES = ['ice0', 'ice1', 'thinIce_intact', 'thinIce_damaged', 'forest_floor', 'hedge_floor'] as const;

/**
 * A tile's class. A bridge counts as the water under it (the river runs on under the deck), so the
 * banks either side of a bridge don't round off at it. Anything else (buildings, roads, rock, burnt
 * woods, the field's edge) is hard: never rounded, and nothing rounds toward it.
 */
export function softClass(t: Tile | undefined): SoftClass | null {
  if (!t) return null;
  // Dunes and drifts are painted ground too (render/views/ground.ts), so water rounds into them.
  if (SHOWS_GROUND.has(t.mat) || t.mat === 'dune' || t.mat === 'snowdrift') return 'ground';
  switch (t.mat) {
    case 'water':
      return 'deep';
    case 'shallows':
      return 'shallow';
    case 'ice':
    case 'thinIce':
      return t.mat;
    case 'bridge':
    case 'lightBridge':
    case 'railBridge':
    case 'footbridge':
      return t.under === 'water' ? 'deep' : t.under === 'shallows' ? 'shallow' : null;
    case 'forest': {
      // Burning, blown up, or flattened, it's open ground under a scorch (the burning trees stand
      // over it), the trunks lying on it.
      if (t.state !== 'intact') return 'ground';
      const art = t.art;
      // A street tree stands in mown grass: no floor to round.
      if (art?.kind === 'tree' && art.lawn) return null;
      // Thin species (palms, scrub, snags) stand on open ground, painted under them like any open
      // ground (user's playtest, Dec 6, 2026: "the trees in the blasted lands still have the boxes
      // around them": the ground wasn't painted under them, and the woods' litter ringed them).
      if (art?.kind === 'tree' && SPARSE_TREES.has(art.species)) return 'ground';
      return 'forest';
    }
    case 'hedgerow':
      return t.state === 'intact' || t.state === 'damaged' ? 'hedge' : 'ground';
    default:
      return null;
  }
}

/**
 * What the ground layer paints under a tile (render/views/ground.ts): open ground, or the water itself
 * (water and shallows are painted there, their tiles only ripples, so shorelines can wander), also
 * under bridges and thin ice, so a fallen span or broken ice shows water. Null: a tile drawn over it.
 */
export function paints(t: Tile | undefined): SoftClass | null {
  if (!t || SHOWS_GROUND.has(t.mat)) return 'ground';
  if (t.mat === 'thinIce') return 'deep';
  const c = softClass(t);
  // Water, woods gone (their tiles are see-through: a scorch, fallen trunks), and thin trees.
  if (c === 'ground' && (t.mat === 'forest' || t.mat === 'hedgerow')) return 'ground';
  return c === 'deep' || c === 'shallow' ? c : null;
}

/** Whether a tile's own art rounds (bridges count as water for their neighbors but keep square decks). */
function rounds(t: Tile | undefined, c: SoftClass | null): boolean {
  if (!t || !c) return false;
  return c === 'ground' || t.mat === 'water' || t.mat === 'shallows' || t.mat === 'ice' || t.mat === 'thinIce' || t.mat === 'forest' || t.mat === 'hedgerow';
}

/** A tile's rounded corners: bit k set (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right, on screen), and what shows in each. */
export interface Corners {
  mask: number;
  /** What shows through each rounded corner (by bit). */
  other: (SoftClass | null)[];
}

const NONE: Corners = { mask: 0, other: [null, null, null, null] };

/**
 * Tile (col, row)'s rounded corners. Screen x runs with the row; ahead (col + 1) is up.
 */
export function cornersOf(tile: (col: number, row: number) => Tile | undefined, col: number, row: number): Corners {
  const t = tile(col, row);
  const c = softClass(t);
  if (!rounds(t, c)) return NONE;
  let mask = 0;
  const other: (SoftClass | null)[] = [null, null, null, null];
  for (let k = 0; k < 4; k++) {
    const sx = k & 1 ? 1 : -1;
    const dc = k & 2 ? -1 : 1;
    const a = softClass(tile(col, row + sx));
    if (!a || a === c) continue;
    if (softClass(tile(col + dc, row)) !== a) continue;
    const d = softClass(tile(col + dc, row + sx));
    if (d === c) continue;
    mask |= 1 << k;
    other[k] = a;
  }
  return mask ? { mask, other } : NONE;
}

/**
 * Which rounded corner pixel (x, y) of a tile (its center at x + 0.5, y + 0.5) has been cut off in,
 * or -1. A corner's cut is its quadrant outside the circle of radius `ROUND` round the tile's center.
 */
export function cutCorner(mask: number, x: number, y: number, tile: number): number {
  if (!mask) return -1;
  const h = tile / 2;
  const px = x + 0.5 - h;
  const py = y + 0.5 - h;
  const k = (px > 0 ? 1 : 0) | (py > 0 ? 2 : 0);
  if (!((mask >> k) & 1)) return -1;
  return px * px + py * py > ROUND * ROUND ? k : -1;
}

/**
 * Distance (pixels) from point (px, py) to a tile's shape: the box from (x0, y0), `tile` across,
 * with its rounded corners (`mask`) cut. Zero or less inside.
 */
export function distToTile(px: number, py: number, x0: number, y0: number, tile: number, mask: number): number {
  const h = tile / 2;
  const qx = px - x0 - h;
  const qy = py - y0 - h;
  const k = (qx > 0 ? 1 : 0) | (qy > 0 ? 2 : 0);
  const r = (mask >> k) & 1 ? ROUND : 0;
  const ax = Math.abs(qx) - h + r;
  const ay = Math.abs(qy) - h + r;
  const ox = Math.max(ax, 0);
  const oy = Math.max(ay, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(ax, ay), 0) - r;
}

/** A rounded frame's name. */
export const softFrame = (frame: string, mask: number): string => (mask ? `${frame}.r${mask}` : frame);
