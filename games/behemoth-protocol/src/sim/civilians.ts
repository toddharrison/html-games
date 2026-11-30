import { CIVILIANS, TERRAIN_GEN } from '../content/tuning';
import { hitched, hullBox, trailerBox } from './behemoth';
import { applyObstacle } from './collision';
import { circleIntersectsBox } from './math';
import { hashSeed } from './rng';
import { LINK, type Tile } from './terrain';
import type { World } from './world';

/**
 * Civilian traffic (SPEC §4.6 "Settlements"; user's call, Nov 2026: "civilian vehicles running
 * away"). Some of the cars parked along the streets have someone at the wheel: as the Behemoth
 * comes up the road they pull out and flee, along the streets, away from it. Off the way forward
 * down the first side street, then off the edge of the field; one on the boulevard races ahead
 * until it finds a turning. A car with nowhere left to go stops where it is, parked again.
 *
 * They're scenery that moves, not units: nothing targets them, they count for nothing, and
 * nothing but the hull and its trailer can hurt them (run down, they cost what a parked car
 * costs). They take no part in the dead cities of a ruined land (`BiomeDef.ruins`).
 */

export interface Civilian {
  id: number;
  x: number;
  y: number;
  /** Radians, 0 = up the field (+x). */
  heading: number;
  speed: number;
  /** The way it's driving (a `LINK` bit), and the tile it's driving to. */
  dir: number;
  col: number;
  row: number;
  /** Which car it is (the parked car's look). */
  variant: number;
}

const TS = TERRAIN_GEN.tileSize;
const DIRS = [LINK.fwd, LINK.right, LINK.back, LINK.left] as const;
const STEP: Record<number, [number, number]> = { [LINK.fwd]: [1, 0], [LINK.right]: [0, 1], [LINK.back]: [-1, 0], [LINK.left]: [0, -1] };
const OPPOSITE: Record<number, number> = { [LINK.fwd]: LINK.back, [LINK.back]: LINK.fwd, [LINK.left]: LINK.right, [LINK.right]: LINK.left };
const HEADING: Record<number, number> = { [LINK.fwd]: 0, [LINK.right]: Math.PI / 2, [LINK.back]: Math.PI, [LINK.left]: -Math.PI / 2 };
/** How often (ticks) the streets ahead are looked over for cars to wake. */
const SCAN_TICKS = 6;

/** A tile a car can drive onto: paving, a bridge's deck, a level crossing, open ground; nothing standing on it. */
function drivable(t: Tile | undefined): boolean {
  if (!t) return false;
  if (t.mat === 'road' || t.mat === 'bridge' || t.mat === 'lightBridge' || t.mat === 'rail') return true;
  return (t.mat === 'building' || t.mat === 'car') && t.state === 'flattened';
}

const tileKey = (col: number, row: number) => col * 64 + row;

/**
 * Which way a car at a tile goes next, fleeing a hull at row `hullRow`: away from the hull's side
 * of the field before on up the road, never back toward it, straight on when that's as good.
 * 0 when there's nowhere to go.
 */
function nextDir(w: World, col: number, row: number, cur: number, hullRow: number): number {
  const away = row + 0.5 >= hullRow ? LINK.right : LINK.left;
  let best = 0;
  let bestScore = 0;
  for (const d of DIRS) {
    if (d === LINK.back || d === OPPOSITE[cur]) continue;
    const [dc, dr] = STEP[d]!;
    const r = row + dr;
    // Off the edge of the field is the way out.
    const open = r < 0 || r >= w.terrain.rows ? d === away : drivable(w.terrain.tile(col + dc, r));
    if (!open) continue;
    const score = (d === away ? 6 : d === LINK.fwd ? 4 : 1) + (d === cur ? 1 : 0);
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/** Cars ahead of the hull pull out as it nears; those under way drive, are run down, or get away. */
export function stepCivilians(w: World, dt: number): void {
  const b = w.behemoth;
  const t = w.terrain;
  if (!t.inhabited || b.destroyed) return;
  const hullRow = b.y / TS;

  if (w.tick % SCAN_TICKS === 0 && !w.lastStand) {
    const c0 = Math.floor((b.x + CIVILIANS.alarm[0] * 0.5) / TS);
    const c1 = Math.floor((b.x + CIVILIANS.alarm[1]) / TS);
    for (let col = c0; col <= c1; col++) {
      for (let row = 0; row < t.rows; row++) {
        const tile = t.tile(col, row);
        if (!tile || tile.mat !== 'car' || tile.state !== 'intact') continue;
        const key = tileKey(col, row);
        if (w.civilianSpent.has(key)) continue;
        const h = hashSeed(w.seed, col, row, 0xc1f1);
        // Each driver has their own nerve: some go at first sight of it, some wait.
        const alarm = CIVILIANS.alarm[0] + (((h >>> 8) & 0xff) / 255) * (CIVILIANS.alarm[1] - CIVILIANS.alarm[0]);
        if ((h & 0xff) / 256 >= CIVILIANS.share || (col + 0.5) * TS - b.x > alarm) continue;
        w.civilianSpent.add(key);
        // Its first move: along its own street (a car left in the road has links both ways).
        const dir = nextDir(w, col, row, 0, hullRow);
        if (dir === 0) continue;
        t.unpark(col, row);
        const x = (col + 0.5) * TS;
        const y = (row + 0.5) * TS;
        const [dc, dr] = STEP[dir]!;
        w.civilians.push({ id: w.nextId++, x, y, heading: HEADING[dir]!, speed: 0, dir, col: col + dc, row: row + dr, variant: tile.variant & 3 });
        w.events.push({ type: 'civilian', what: 'flees', x, y });
      }
    }
  }

  const trailer = hitched(b);
  const boxes = trailer ? [hullBox(b), trailerBox(trailer)] : [hullBox(b)];
  for (const c of w.civilians) {
    c.speed = Math.min(CIVILIANS.speed, c.speed + CIVILIANS.accel * dt);
    let left = c.speed * dt;
    // Tile center to tile center, choosing again at each.
    while (left > 0 && c.dir !== 0) {
      const tx = (c.col + 0.5) * TS;
      const ty = (c.row + 0.5) * TS;
      const d = Math.abs(tx - c.x) + Math.abs(ty - c.y);
      if (d > left) {
        const [dc, dr] = STEP[c.dir]!;
        c.x += dc * left;
        c.y += dr * left;
        left = 0;
        break;
      }
      c.x = tx;
      c.y = ty;
      left -= d;
      // Off the field: it got away.
      if (c.row < 0 || c.row >= t.rows) {
        c.dir = 0;
        break;
      }
      const dir = nextDir(w, c.col, c.row, c.dir, hullRow);
      if (dir === 0) {
        // Nowhere to go: it stops here, parked (and stays put from now on).
        if (t.park(c.col, c.row)) w.civilianSpent.add(tileKey(c.col, c.row));
        c.dir = 0;
        break;
      }
      // A turn is taken slowly.
      if (dir !== c.dir) c.speed *= CIVILIANS.cornering;
      c.dir = dir;
      c.heading = HEADING[dir]!;
      const [dc, dr] = STEP[dir]!;
      c.col += dc;
      c.row += dr;
    }
    // Under the hull, or the trailer: run down, at a parked car's price.
    if (c.dir !== 0 && boxes.some((box) => circleIntersectsBox(box, c.x, c.y, CIVILIANS.radius))) {
      applyObstacle(b, 'light', w.events, c.x, c.y);
      w.events.push({ type: 'civilian', what: 'crushed', x: c.x, y: c.y });
      c.dir = 0;
    }
  }
  // Gone: away, parked, run down, or left behind the frame.
  const behind = w.frame.left - 4 * TS;
  w.civilians = w.civilians.filter((c) => c.dir !== 0 && c.x > behind);
  if (w.tick % 600 === 0) {
    const col = Math.floor(behind / TS);
    for (const key of w.civilianSpent) if (Math.floor(key / 64) < col) w.civilianSpent.delete(key);
  }
}
