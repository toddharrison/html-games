import { ENEMIES, type EnemyDef, type EnemyId, type GunTarget } from '../content/enemies';
import { blocksChannel } from '../content/terrain';
import { BOATS, TERRAIN_GEN } from '../content/tuning';
import { hullBox } from './behemoth';
import type { Enemy } from './entities';
import { frameRight, inFrame } from './frame';
import { angleDiff, circleIntersectsBox, rotateToward, type Box } from './math';
import { hashSeed } from './rng';
import { WATER, type Terrain, type WaterwayCrossover } from './terrain';
import type { World } from './world';

/**
 * Boats (SPEC §W4; a boat's numbers are `EnemyDef.boat`): units that move on water only. What water
 * a boat floats on is its mobility's, asked of the terrain like any unit's ground
 * (`Terrain.speedAt`, `floats` in content/terrain.ts), so the common move and navigation keep it on
 * the water with no rule of their own. Here: the river's water at a column and the nearest water to
 * a point, the stretches of deep water a deep draft is made in, a road bridge fallen into it
 * (whether its wreck blocks a boat now, which side of one a point of the river is on, and whether one lies between two), where a boat is put on the water (a post's,
 * a wave's, the dev lever's), what a river battle adds to its defenders' mix, and what the kind
 * answers shared code (its row in sim/unitKinds.ts): its top speed beside this hull, what its gun
 * goes for, whether it holds its fire, where a wreck stops it, whether the hull passes over it,
 * whether it sinks, and how far behind it is kept. Where it holds on the water is
 * its behavior (`patrol`, sim/ai/patrol.ts; `holdStretch`, sim/ai/holdStretch.ts). No random draws
 * but the row a shallow draft is put on, on the battle's own stream.
 */

/**
 * A boat's memory (`AiMemory.boat`): a patrol boat's place beside the hull, and the seconds of that
 * spell left (`PatrolDef`); missing until its first step. A boat that holds a stretch (the gunboat)
 * keeps none: its place is worked out from where it is.
 */
export interface BoatState {
  station: 'abeam' | 'astern';
  t: number;
}

/**
 * The rows of a river battle's river a unit of this definition floats on at a tile column: the
 * first and last of the longest unbroken run of them, or null where there is none (a column with no
 * ground laid) or on a battle with no such river. A lake beside the river is never counted. `full`:
 * only the rows it moves on at its full pace (for a deep draft, the deep water: null at a ford or a
 * shoal; for a shallow draft, every row it floats on).
 */
export function riverRun(t: Terrain, def: EnemyDef, col: number, full = false): [number, number] | null {
  const river = t.waterwayColumn(col);
  if (!river) return null;
  const x = (col + 0.5) * t.tileSize;
  let best: [number, number] | null = null;
  let from = -1;
  for (let row = 0; row <= t.rows; row++) {
    const pace = row < t.rows && river[row] !== 0 ? t.speedAt(x, (row + 0.5) * t.tileSize, def.mobility) : 0;
    const wet = full ? pace >= 1 : pace > 0;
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
 * The stretch of deep water a tile column of a river battle's river is in (SPEC §W4): the first and
 * last of the unbroken run of columns that each have deep channel, as the river was generated,
 * between two bars, shallow from bank to bank (a crossover's ford, a reach's shoal; the run under a
 * crossover's bridge, between its two fords, is one). Null at a bar, and on a battle with no such
 * river. A span fallen into a stretch does not make two of it: it parts the water, not the count.
 * Where a deep draft is made (`stretchSpot`); it is not held to it after.
 */
export function stretchAt(t: Terrain, col: number): [number, number] | null {
  const river = t.recipe.river;
  if (!river || !t.waterway()) return null;
  // The river runs on past the extraction line for as long as it is asked: a stretch ends a chunk beyond it.
  const last = river.end + TERRAIN_GEN.chunkCols;
  const deep = (c: number) => c >= 0 && c <= last && t.waterwayColumn(c)!.includes(WATER.channel);
  if (!deep(col)) return null;
  let from = col;
  let to = col;
  while (deep(from - 1)) from--;
  while (deep(to + 1)) to++;
  return [from, to];
}

/**
 * How many of a river battle's crossovers a point of the river is past, going down it from the
 * battle's start. Within the crossover's taper of one (where each reach keeps to its own side of the
 * field, and the run between them goes under the bridge), a point is past it once it is on the far
 * side of the bridge from the reach that comes to it.
 */
export function crossoversPast(t: Terrain, x: number, y: number): number {
  const plan = t.waterway();
  if (!plan) return 0;
  const zone = TERRAIN_GEN.waterway.crossover.taper;
  let past = 0;
  plan.crossovers.forEach((k, i) => {
    const d = x / t.tileSize - (k.col + 0.5);
    const from = i % 2 ? -plan.side : plan.side;
    const deck = ((k.bridge.rows[0] + k.bridge.rows[1]) / 2) * t.tileSize;
    if (d > zone || (d >= -zone && (y - deck) * from < 0)) past++;
  });
  return past;
}

/**
 * Whether the wreck of a road bridge lies in a tile and blocks boats now (SPEC §W4; the user's
 * ruling of Dec 25, 2026: a fallen span blocks while it is on the screen and for a short while
 * after). It blocks from wherever it lies ahead, through the view, until the tile is more than
 * `BOATS.wreck.open` behind the view's trailing edge; from then it is open water to every boat. No
 * memory: the view never goes back but in the last stand, when a wreck it comes back over blocks again.
 */
export function wreckShut(w: World, col: number, row: number): boolean {
  return (col + 1) * w.terrain.tileSize > w.frame.left - BOATS.wreck.open && blocksChannel(w.terrain.tile(col, row)?.sunk);
}

/**
 * Whether a boat may not move to a point (the kind's `crowds`, asked by `moveEnemy` on each axis):
 * its leading edge would come onto a wreck that blocks now (`wreckShut`). One whose middle is on such
 * a wreck already (it was going through as the view came back over it in the last stand) moves
 * freely, so it is never shut in.
 */
export function wreckAhead(w: World, e: Enemy, x: number, y: number): boolean {
  const ts = w.terrain.tileSize;
  if (wreckShut(w, Math.floor(e.x / ts), Math.floor(e.y / ts))) return false;
  const r = e.def.radius;
  return wreckShut(w, Math.floor((x + Math.sign(x - e.x) * r) / ts), Math.floor((y + Math.sign(y - e.y) * r) / ts));
}

/**
 * Whether a boat goes down with a road bridge's span that has just fallen on it (from
 * `sim/hazards.ts`, for a unit on a tile that gave way): it was under the deck.
 */
export function underSpan(t: Terrain, e: Enemy): boolean {
  return e.def.boat !== undefined && blocksChannel(t.tileAt(e.x, e.y)?.sunk);
}

/**
 * How much further behind the view than other units a boat is kept before it is dropped from the
 * battle (from `stepWorld`): one that outruns the hull (`BoatDef.pace` over 1, the patrol boat) is
 * kept `BOATS.leash` further, so one held at a fallen span until its wreck opens can come round
 * through the crossover and catch the hull up. A boat slower than the hull flat out (the gunboat:
 * a little over the hull's cruise, it gains on it at a few units a second at best, and so is left
 * behind once it has fallen back) and every other unit, none.
 */
export function leash(e: Enemy): number {
  return (e.def.boat?.pace ?? 0) > 1 ? BOATS.leash : 0;
}

/** Whether a crossover's road bridge lies in the river and any of its wreck blocks boats now. */
function spanShut(w: World, k: WaterwayCrossover): boolean {
  const row = (k.bridge.rows[0] + k.bridge.rows[1] - 1) >> 1;
  const reach = TERRAIN_GEN.waterway.crossover.run;
  for (let col = k.col - reach; col <= k.col + reach; col++) if (wreckShut(w, col, row)) return true;
  return false;
}

/**
 * The crossover whose fallen road bridge lies in the river between two points of it and blocks
 * boats now (`spanShut`), the nearest to the first (its place in the river's plan); -1 if the water
 * between them is open.
 */
export function wreckBetween(w: World, ax: number, ay: number, bx: number, by: number): number {
  const t = w.terrain;
  const plan = t.waterway();
  if (!plan) return -1;
  const a = crossoversPast(t, ax, ay);
  const b = crossoversPast(t, bx, by);
  for (let i = a; i < b; i++) if (spanShut(w, plan.crossovers[i]!)) return i;
  for (let i = a - 1; i >= b; i--) if (spanShut(w, plan.crossovers[i]!)) return i;
  return -1;
}

/**
 * Where a boat is put on a river battle's river at world x (a post's line, or beyond the frame ahead
 * or astern). A shallow draft: a row of the water it floats on there, drawn on the battle's stream,
 * at that column or the first of the next few with any; null with `BOATS.afloat` such boats on the
 * water already. A deep draft: `stretchSpot`. Null with no such river.
 */
export function riverSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  if (!t.waterway()) return null;
  if (def.boat?.draft === 'deep') return stretchSpot(w, def, x);
  if (w.enemies.filter((e) => e.alive && e.def.boat?.draft === 'shallow').length >= BOATS.afloat) return null;
  const col = Math.floor(x / t.tileSize);
  for (let step = 0; step < 4; step++) {
    const run = riverRun(t, def, col + 2 * step);
    if (run) return { x: (col + 2 * step + 0.5) * t.tileSize, y: (w.rng.int(run[0], run[1]) + 0.5) * t.tileSize };
  }
  return null;
}

/**
 * Where a deep-draft boat bought at world x is put (SPEC §W4, the gunboat; `BOATS.stretch`): mid-channel
 * in the first stretch of deep water from that line on that the hull has not reached (it begins ahead
 * of the bow) and that holds no other deep draft, `margin` columns in from its head, or at the line
 * if that is further along it. The ground is laid as far as that if it was not. No draw. Null from
 * astern or in view (a stretch there is one the hull has reached), with no such stretch beginning
 * within `ahead` columns of the line.
 */
function stretchSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  const b = w.behemoth;
  if (x <= frameRight(w.frame)) return null;
  const { margin, ahead } = BOATS.stretch;
  const line = Math.floor(x / ts);
  const bow = Math.floor((b.x + b.chassis.length / 2) / ts);
  for (let col = line; col <= line + ahead; col++) {
    const s = stretchAt(t, col);
    if (!s) continue;
    const at = Math.max(col, s[0] + margin);
    const held = w.enemies.some((o) => o.alive && o.def.boat?.draft === 'deep' && o.x >= s[0] * ts && o.x < (s[1] + 1) * ts);
    if (s[0] > bow && at <= Math.min(s[1] - margin, line + ahead) && !held) {
      t.ensure(frameRight(w.frame), (at + 1) * ts);
      const run = riverRun(t, def, at, true);
      if (run) return { x: (at + 0.5) * ts, y: ((run[0] + run[1] + 1) / 2) * ts };
    }
    col = s[1];
  }
  return null;
}

/**
 * A battle's mix with what its ground adds or takes (SPEC §W4). On a river battle (`river`) each boat
 * of `BOATS.mix` joins it at its share of the summed weights of the units the mix draws (the common
 * ones: not a unit its battle places, nor one bought on a stream of its own); but a mix that names a
 * boat itself has the boats it names and no other. On any other battle a unit that comes by water
 * (`spawn: 'water'`) is dropped, since it has no river to come by, and so on a river battle whose boats
 * practice takes away (`WorldOptions.boats`, which `createWorld` hands here as no river). A mix neither
 * changes is handed back as it is.
 */
export function groundMix(mix: Partial<Record<EnemyId, number>>, river: boolean): Partial<Record<EnemyId, number>> {
  const ids = Object.keys(mix) as EnemyId[];
  const named = ids.some((id) => ENEMIES[id].spawn === 'water');
  if (!river) return named ? Object.fromEntries(ids.filter((id) => ENEMIES[id].spawn !== 'water').map((id) => [id, mix[id]])) : mix;
  const common = ids.filter((id) => ENEMIES[id].spawn !== 'objective' && !ENEMIES[id].rare && !ENEMIES[id].ownStream);
  const sum = common.reduce((total, id) => total + Math.max(0, mix[id] ?? 0), 0);
  if (named || sum <= 0) return mix;
  return { ...mix, ...Object.fromEntries((Object.entries(BOATS.mix) as [EnemyId, number][]).map(([id, share]) => [id, share * sum])) };
}

/**
 * What of a battle's mix its alert waves and last stand draw: all of it but a boat only the posts
 * field (`BOATS.posted`: the gunboat waits in a stretch ahead and is met there; it never comes as
 * a reinforcement). A mix with none is handed back as it is.
 */
export function waveMix(mix: Partial<Record<EnemyId, number>>): Partial<Record<EnemyId, number>> {
  const ids = Object.keys(mix) as EnemyId[];
  return ids.some((id) => id in BOATS.posted) ? Object.fromEntries(ids.filter((id) => !(id in BOATS.posted)).map((id) => [id, mix[id]])) : mix;
}

/**
 * The most of a posts-only boat (`BOATS.posted`) a battle's posts field: the battle's threat × its
 * figure, rounded down, or up by a draw of the seed's own at the odds of the part left over (so
 * 1.26 is one, and two in about one battle in four). No stream is drawn on.
 */
export function postedMost(seed: number, id: EnemyId, threat: number): number {
  return Math.floor(threat * BOATS.posted[id]! + hashSeed(seed, 0x90b7) / 0x100000000);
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
 * Whether a boat may aim and fire now (from `stepEnemies`): always, but one that holds its fire for
 * the hull's flank (`BoatDef.abaft`, the gunboat) while it still bears less than that off the hull's
 * bow. Waiting, it drops any shot it was lining up, keeps its gun on the hull at its turret's own
 * rate, and loads, so it is laid and ready when the flank comes on. It fires from where it is at a
 * hull in the river or on a bridge over it (a hull that wades at it bows-on would never show a
 * flank), and in the last stand (the hull may never come level).
 */
export function bearsOn(w: World, e: Enemy, dt: number): boolean {
  const abaft = e.def.boat!.abaft;
  const b = w.behemoth;
  const to = Math.atan2(e.y - b.y, e.x - b.x);
  if (abaft === undefined || w.lastStand || Math.abs(angleDiff(b.heading, to)) >= (abaft * Math.PI) / 180 || w.terrain.speedAt(b.x, b.y, 'shallowDraft') > 0) return true;
  e.windup = 0;
  e.salvoLeft = 0;
  e.cooldown = Math.max(0, e.cooldown - dt);
  e.turret = rotateToward(e.turret, to + Math.PI, ((e.def.turretDegPerSec * Math.PI) / 180) * dt);
  return false;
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
