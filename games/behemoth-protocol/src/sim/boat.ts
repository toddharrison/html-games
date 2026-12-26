import { ENEMIES, type EnemyDef, type EnemyId, type GunTarget } from '../content/enemies';
import { BOATS } from '../content/tuning';
import { hullBox } from './behemoth';
import type { Enemy } from './entities';
import { inFrame } from './frame';
import { circleIntersectsBox, type Box } from './math';
import type { Terrain } from './terrain';
import type { World } from './world';

/**
 * Boats (SPEC §W4; a boat's numbers are `EnemyDef.boat`): units that move on water only. What water
 * a boat floats on is its mobility's, asked of the terrain like any unit's ground
 * (`Terrain.speedAt`, `floats` in content/terrain.ts), so the common move and navigation keep it on
 * the water with no rule of their own. Here: the river's water at a column and the nearest water to
 * a point, where a boat is put on the water (a post's, a wave's, the dev lever's), what a river
 * battle adds to its defenders' mix, and what the kind answers shared code (its row in
 * sim/unitKinds.ts): its top speed beside this hull, what its gun goes for, whether the hull passes
 * over it, and whether it sinks. Where it holds on the water is its behavior (`patrol`,
 * sim/ai/patrol.ts). No random draws but the row a boat is put on, on the battle's own stream.
 */

/** A boat's memory (`AiMemory.boat`): the place it holds beside the hull, and the seconds of that spell left (`PatrolDef`); missing until its first step. */
export interface BoatState {
  station: 'abeam' | 'astern';
  t: number;
}

/**
 * The rows of a river battle's river a unit of this definition floats on at a tile column: the
 * first and last of the longest unbroken run of them, or null where there is none (a deep draft at
 * a ford, a column with no ground laid) or on a battle with no such river. A lake beside the river is
 * never counted.
 */
export function riverRun(t: Terrain, def: EnemyDef, col: number): [number, number] | null {
  const river = t.waterwayColumn(col);
  if (!river) return null;
  const x = (col + 0.5) * t.tileSize;
  let best: [number, number] | null = null;
  let from = -1;
  for (let row = 0; row <= t.rows; row++) {
    const wet = row < t.rows && river[row] !== 0 && t.speedAt(x, (row + 0.5) * t.tileSize, def.mobility) > 0;
    if (wet && from < 0) from = row;
    if (!wet && from >= 0) {
      if (!best || row - from > best[1] - best[0] + 1) best = [from, row - 1];
      from = -1;
    }
  }
  return best;
}

/**
 * The middle of the nearest tile to (x, y) a unit of this definition floats on, within `reach` of
 * it, in view, not under the hull, and not where another unit is; null if there is none (the dev
 * lever's and `?spawn=`'s place for a boat, on any battle's water).
 */
export function waterNear(w: World, def: EnemyDef, x: number, y: number, reach: number): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  const k = Math.ceil(reach / ts);
  const c0 = Math.floor(x / ts);
  const r0 = Math.floor(y / ts);
  const hull = w.behemoth.destroyed ? null : hullBox(w.behemoth);
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let c = c0 - k; c <= c0 + k; c++) {
    for (let r = Math.max(0, r0 - k); r <= Math.min(t.rows - 1, r0 + k); r++) {
      const cx = (c + 0.5) * ts;
      const cy = (r + 0.5) * ts;
      const d = Math.hypot(cx - x, cy - y);
      if (d > reach || d >= bestD || t.speedAt(cx, cy, def.mobility) <= 0 || !inFrame(w.frame, { x: cx, def })) continue;
      if (hull && circleIntersectsBox(hull, cx, cy, def.radius)) continue;
      if (w.enemies.some((o) => o.alive && Math.hypot(o.x - cx, o.y - cy) < o.def.radius + def.radius)) continue;
      best = { x: cx, y: cy };
      bestD = d;
    }
  }
  return best;
}

/**
 * Where a boat is put on a river battle's river at world x (a post's line, or beyond the frame ahead
 * or astern): a row of the water it floats on there, drawn on the battle's stream, at that column or
 * the first of the next few with any (a deep draft's column may be a ford). Null with no such river,
 * with no water for it there, or with `BOATS.afloat` boats on the water already.
 */
export function riverSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  if (!t.waterway() || w.enemies.filter((e) => e.alive && e.def.boat).length >= BOATS.afloat) return null;
  const col = Math.floor(x / t.tileSize);
  for (let step = 0; step < 4; step++) {
    const run = riverRun(t, def, col + 2 * step);
    if (run) return { x: (col + 2 * step + 0.5) * t.tileSize, y: (w.rng.int(run[0], run[1]) + 0.5) * t.tileSize };
  }
  return null;
}

/**
 * A battle's mix with what its ground adds or takes (SPEC §W4). On a river battle (`river`) each boat
 * of `BOATS.mix` joins it at its share of the summed weights of the units the mix draws (the common
 * ones: not a unit its battle places, nor one bought on a stream of its own), unless the mix names it
 * already. On any other battle a unit that comes by water (`spawn: 'water'`) is dropped, since it has
 * no river to come by. A mix neither changes is handed back as it is.
 */
export function groundMix(mix: Partial<Record<EnemyId, number>>, river: boolean): Partial<Record<EnemyId, number>> {
  const ids = Object.keys(mix) as EnemyId[];
  if (!river) return ids.some((id) => ENEMIES[id].spawn === 'water') ? Object.fromEntries(ids.filter((id) => ENEMIES[id].spawn !== 'water').map((id) => [id, mix[id]])) : mix;
  const common = ids.filter((id) => ENEMIES[id].spawn !== 'objective' && ENEMIES[id].spawn !== 'water' && !ENEMIES[id].rare && !ENEMIES[id].ownStream);
  const sum = common.reduce((total, id) => total + Math.max(0, mix[id] ?? 0), 0);
  const out = { ...mix };
  for (const [id, share] of Object.entries(BOATS.mix) as [EnemyId, number][]) if (out[id] === undefined && sum > 0) out[id] = share * sum;
  return out;
}

/**
 * A boat's top speed now (from `moveEnemy`, in place of its definition's): `BoatDef.pace` × the
 * hull's own rated top speed, whatever state its treads are in, and never more than its `maxSpeed`.
 */
export function boatSpeed(w: World, e: Enemy): number {
  return Math.min(e.def.maxSpeed, e.def.boat!.pace * w.behemoth.chassis.speed.top);
}

/**
 * What a boat's main gun goes for now (from the common aim, in place of its definition's): astern,
 * what is behind the hull (a drone that is out, the trailer, then the hull: `gunTarget`'s 'support');
 * anywhere else, the hull.
 */
export function boatTarget(e: Enemy): GunTarget {
  return e.ai.boat?.station === 'astern' ? 'support' : 'behemoth';
}

/**
 * Whether the hull's box, or its trailer's, passes over a boat untouched (from `crushUnder`): the
 * boat is under a bridge's deck (the tile under its middle is built over another, `Tile.under`), or
 * the box is up on one (the middle of the box, of its front, or of its back is over a deck) and the
 * boat is on the water beside it, under the part of the box that overhangs the deck's edge. Anywhere
 * else a boat is run down as any light vehicle is.
 */
export function underDeck(w: World, e: Enemy, box: Box): boolean {
  const deck = (x: number, y: number) => w.terrain.tileAt(x, y)?.under !== undefined;
  return deck(e.x, e.y) || [-1, 0, 1].some((k) => deck(box.x + k * box.hl * box.c, box.y + k * box.hl * box.s));
}

/**
 * Whether a boat goes down where it dies and leaves no wreck to burn (from `destroyEnemy`): in deep
 * water, or under a deck built over deep water (SPEC §W4: sunk, it leaves nothing to drive over; its
 * salvage is paid at once, as any kill's is). Anywhere else it is in the shallows, and leaves what a
 * light vehicle does. Under a deck over shallows nothing burns either: the fire would be the deck's.
 */
export function goesDown(w: World, e: Enemy): boolean {
  const tile = w.terrain.tileAt(e.x, e.y);
  return !!tile && (tile.under !== undefined || tile.mat === 'water');
}
