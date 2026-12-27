import type { EnemyDef } from '../content/enemies';
import { COVER, TERRAIN_GEN, TRENCH } from '../content/tuning';
import { hitched, hullBox, trailerBox } from './behemoth';
import type { Enemy } from './entities';
import type { KillCause } from './events';
import { circleIntersectsBox, clamp } from './math';
import { trenchAt } from './trenches';
import type { World } from './world';

/**
 * The infantry regiment (SPEC §7.12): sixteen riflemen bought as one unit (`EnemyDef.regiment`).
 * Each is an ordinary unit, linked to the rest by the `Regiment` they share (`AiMemory.regiment`).
 * Here: buying one (`muster`), the pack they arrive in, the line they fan out to, the spacing it keeps
 * once they have, and which rifleman's death is the regiment's (the last). Where each one goes is his behavior's
 * (`sim/ai/skirmishLine.ts`); that any hit kills one is `oneHit`, that the reactor's fringe does is
 * `toFringe`, and which of them a field trial counts is `lastLeft`.
 */

/**
 * An infantry regiment comes as all its riflemen, sharing one `Regiment` (SPEC §7.12): packed in one
 * tile at (x, y), fanning out to their line across the field through it. What buying one puts on the
 * field (from `spawnEnemy`, the kind's row in sim/unitKinds.ts); `make` makes one rifleman at a spot.
 * Returns the first.
 */
export function muster(w: World, def: EnemyDef, x: number, y: number, make: (x: number, y: number) => Enemy): Enemy {
  const line = lineSpots(w, def, x, y);
  const men = packSpots(w, def, x, y, line.length).map((at) => make(at.x, at.y));
  const regiment = { id: men[0]!.id, left: men.length };
  for (const m of men) m.ai.regiment = regiment;
  fanOut(w, men, line);
  return men[0]!;
}

/** How far clear of the hull and its trailer a rifleman is put down (units, past his radius). */
const HULL_CLEAR = 8;
/** Where a rifleman with no cover near his place tries instead: these offsets along the line's x, then across. */
const SHIFTS = [0, 8, -8, 16, -16, 24, -24] as const;

/**
 * Where the riflemen of a regiment bought at (x, y) fan out to from their pack: a line across the field through x,
 * centered on y (moved in so it fits), `spacing` apart across it (closer, down to `gap`, on a field
 * too narrow for it) in two ranks, `stagger` either side of x (and up to `jitter` off that). Each takes cover within `cover` of his
 * place if there is any, else open ground at it or a little along; never nearer than `gap` to another
 * rifleman, on the hull or its trailer, or on ground he can't stand on. A place with nowhere to stand
 * is left empty, so a line across rock may be short; never empty (it falls back on (x, y)).
 */
export function lineSpots(w: World, def: EnemyDef, x: number, y: number): { x: number; y: number }[] {
  const r = def.regiment!;
  const t = w.terrain;
  const margin = def.radius + 4;
  const room = t.height - 2 * margin;
  const spacing = Math.max(r.gap, Math.min(r.spacing, room / Math.max(1, r.size - 1)));
  const n = Math.min(r.size, Math.floor(room / spacing) + 1);
  const half = ((n - 1) * spacing) / 2;
  const cy = clamp(y, margin + half, t.height - margin - half);
  const taken = w.enemies.filter((o) => o.alive && o.def.regiment).map((o) => ({ x: o.x, y: o.y }));
  const b = w.behemoth;
  const towed = b.destroyed ? null : hitched(b);
  const ok = (px: number, py: number) =>
    py >= margin &&
    py <= t.height - margin &&
    t.speedAt(px, py, def.mobility) > 0 &&
    taken.every((o) => Math.hypot(o.x - px, o.y - py) >= r.gap) &&
    !circleIntersectsBox(hullBox(b), px, py, def.radius + HULL_CLEAR) &&
    !(towed && circleIntersectsBox(trailerBox(towed), px, py, def.radius + HULL_CLEAR));
  const spots: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    const sx = x + (k % 2 === 0 ? -r.stagger : r.stagger) + w.rng.range(-r.jitter, r.jitter);
    const sy = cy - half + k * spacing;
    let at = coverNear(w, sx, sy, r.cover, ok);
    for (const dx of SHIFTS) {
      if (at) break;
      for (const dy of [0, 4, -4]) if (!at && ok(sx + dx, sy + dy)) at = { x: sx + dx, y: sy + dy };
    }
    if (!at) continue;
    spots.push(at);
    taken.push(at);
  }
  return spots.length > 0 ? spots : [{ x, y }];
}

/**
 * Where `n` riflemen arrive packed: one tile, theirs the tile at (x, y) or, if they can't stand there,
 * the nearest within `PACK_REACH` tiles they can (clear of the hull and its trailer), on a grid across
 * it, overlapping as they must; ordered across the field as the line's places are (`lineSpots`), so
 * each fans out to his without crossing the others' ways. All at (x, y) if no tile near will do.
 */
export function packSpots(w: World, def: EnemyDef, x: number, y: number, n: number): { x: number; y: number }[] {
  const t = w.terrain;
  const ts = TERRAIN_GEN.tileSize;
  const b = w.behemoth;
  const towed = b.destroyed ? null : hitched(b);
  const fits = (c: number, row: number) => {
    const cx = (c + 0.5) * ts;
    const cy = (row + 0.5) * ts;
    return row >= 0 && row < t.rows && t.speedAt(cx, cy, def.mobility) > 0 && !circleIntersectsBox(hullBox(b), cx, cy, ts) && !(towed && circleIntersectsBox(trailerBox(towed), cx, cy, ts));
  };
  const c0 = Math.floor(x / ts);
  const r0 = Math.floor(y / ts);
  let tile: { c: number; row: number } | null = null;
  for (let k = 0; k <= PACK_REACH && !tile; k++) {
    for (let dc = -k; dc <= k && !tile; dc++) for (let dr = -k; dr <= k && !tile; dr++) if (Math.max(Math.abs(dc), Math.abs(dr)) === k && fits(c0 + dc, r0 + dr)) tile = { c: c0 + dc, row: r0 + dr };
  }
  if (!tile) return Array.from({ length: n }, () => ({ x, y }));
  const across = Math.ceil(Math.sqrt(n));
  const step = ts / across;
  return Array.from({ length: n }, (_, i) => ({ x: tile.c * ts + ((i % across) + 0.5) * step, y: tile.row * ts + (Math.floor(i / across) + 0.5) * step }));
}

/** How many tiles out from where it is bought a regiment looks for one to pack in. */
const PACK_REACH = 3;

/**
 * The regiment's riflemen set fanning out from their pack to their places in its line (`AiMemory.fan`),
 * each at his own pace so they all get there together, in its `fan` seconds or as long as the
 * farthest needs at his top speed, whichever is more; they fire on the way (`fanning`), unlike on a later rush (`rushing`).
 */
export function fanOut(w: World, men: readonly Enemy[], line: readonly { x: number; y: number }[]): void {
  const def = men[0]!.def;
  const far = Math.max(0, ...men.map((m, i) => Math.hypot(line[i]!.x - m.x, line[i]!.y - m.y)));
  const until = w.time + Math.max(def.regiment!.fan, far / def.maxSpeed);
  men.forEach((m, i) => {
    m.ai.fan = { x: line[i]!.x, y: line[i]!.y, until };
    m.ai.rushing = true;
  });
}

/** Whether a rifleman is still fanning out from his regiment's pack: the spacing isn't his to keep yet, nor others' to keep from him. */
export function fanning(w: World, e: Enemy): boolean {
  return e.ai.fan !== undefined && w.time < e.ai.fan.until;
}

/**
 * Whether a rifleman may aim and fire this step (from `stepEnemies`, the kind's row in
 * sim/unitKinds.ts): he holds his fire on a rush (SPEC §7.12; in the last stand he closes in as
 * anyone, firing), but not fanning out of the pack into the line: the regiment opens fire as it spreads.
 */
export function firing(w: World, e: Enemy): boolean {
  return !e.ai.rushing || fanning(w, e) || w.lastStand !== null;
}

/**
 * The nearest cover within `reach` of (x, y) where `ok` lets a rifleman stand: a tile that conceals or
 * shelters troops, at a spot jittered within it as a squad's is (`COVER.jitter`). A trench counts as
 * nearer by what it is worth (`TRENCH.prefer` on `COVER.preference`'s scale): the best cover there is
 * (SPEC §4.5 "Trenches"). Null if none.
 */
export function coverNear(w: World, x: number, y: number, reach: number, ok: (x: number, y: number) => boolean): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  let at: { x: number; y: number } | null = null;
  let near = Infinity;
  for (let c = Math.floor((x - reach) / ts); c <= Math.floor((x + reach) / ts); c++) {
    for (let row = Math.max(0, Math.floor((y - reach) / ts)); row <= Math.min(t.rows - 1, Math.floor((y + reach) / ts)); row++) {
      if (!t.isCover(c, row)) continue;
      const cx = (c + 0.5) * ts + w.rng.range(-COVER.jitter, COVER.jitter);
      const cy = (row + 0.5) * ts + w.rng.range(-COVER.jitter, COVER.jitter);
      const d = Math.hypot(cx - x, cy - y);
      const rank = trenchAt(t, cx, cy) ? d - COVER.preference * TRENCH.prefer : d;
      if (d <= reach && rank < near && ok(cx, cy)) [at, near] = [{ x: cx, y: cy }, rank];
    }
  }
  return at;
}

/**
 * Whether a rifleman's move to (x, y) would bring him nearer than his regiment's `gap` to a living
 * rifleman (of any regiment) he is not already nearer to: such a move is refused (`moveEnemy`), so
 * the spacing never closes below it, whatever his rushes, his scatter, or the pushes on him do. Not
 * while either is fanning out of a pack (`fanning`): packed, they are as close as they come.
 */
export function crowds(w: World, e: Enemy, x: number, y: number): boolean {
  if (fanning(w, e)) return false;
  const gap = e.def.regiment!.gap;
  for (const o of w.enemies) {
    if (o === e || !o.alive || !o.def.regiment || fanning(w, o)) continue;
    const d = Math.hypot(x - o.x, y - o.y);
    if (d < gap && d < Math.hypot(e.x - o.x, e.y - o.y)) return true;
  }
  return false;
}

/**
 * The push that keeps a rifleman spread: away from every living rifleman nearer than `spacing`, the
 * harder the nearer, up to `push` × his top speed. On top of his behavior's way, as `separation` is.
 * None while he, or the other, is fanning out of a pack.
 */
export function spread(w: World, e: Enemy): { vx: number; vy: number } {
  const r = e.def.regiment!;
  let vx = 0;
  let vy = 0;
  if (fanning(w, e)) return { vx, vy };
  for (const o of w.enemies) {
    if (o === e || !o.alive || !o.def.regiment || fanning(w, o)) continue;
    const dx = e.x - o.x;
    const dy = e.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d >= r.spacing) continue;
    const k = (r.spacing - d) / r.spacing;
    if (d < 1e-3) vy += (e.id < o.id ? -1 : 1) * k;
    else {
      vx += (dx / d) * k;
      vy += (dy / d) * k;
    }
  }
  const m = Math.hypot(vx, vy);
  const scale = (e.def.maxSpeed * r.push) / Math.max(1, m);
  return { vx: vx * scale, vy: vy * scale };
}

/**
 * A rifleman's kind's threat is his whole regiment's price (SPEC §7.12): his own is his share of it.
 * What he weighs, in place of his kind's figure (from `unitThreat`, sim/spawner.ts: the kind's row
 * in sim/unitKinds.ts).
 */
export function share(e: Enemy): number {
  return e.def.threat / e.def.regiment!.size;
}

/**
 * A rifleman of an infantry regiment has no durability (SPEC §7.12): any hit at all kills him, whatever
 * its class or his cover. What a hit of `amount` deals him (from `damageEnemy`, in place of the common
 * figure: the kind's row in sim/unitKinds.ts).
 */
export function oneHit(_w: World, e: Enemy, amount: number): number {
  return amount > 0 ? e.hp : 0;
}

/**
 * A rifleman of an infantry regiment (SPEC §7.12) dies to any of the reactor's detonation, the fringe
 * too. Whether its fringe kills him outright, as its full reach kills anything (from `detonate`,
 * sim/detonation.ts: the kind's row in sim/unitKinds.ts).
 */
export function toFringe(_w: World, _e: Enemy): boolean {
  return true;
}

/**
 * A regiment's riflemen are one kill, the last's (SPEC §7.12): a field trial counts only that.
 * Whether a rifleman a round has just destroyed is one a trial may count (from `damageEnemy`,
 * sim/projectiles.ts, before his death is asked about, so the count still has him in it: the kind's
 * row in sim/unitKinds.ts). It reads the count and takes nobody off it (`fallen` does that).
 */
export function lastLeft(_w: World, e: Enemy): boolean {
  return (e.ai.regiment?.left ?? 1) <= 1;
}

/**
 * An infantry regiment is one kill, the last of its riflemen's (SPEC §7.12): any before him is none,
 * counted nowhere and paid nothing; he falls as any troop does (`riflemanDown`). Whether a rifleman's
 * death is no kill (from `destroyEnemy`, the kind's row in sim/unitKinds.ts): asked once a death, since
 * asking takes him off his regiment's count.
 */
export function fallen(w: World, e: Enemy, cause: KillCause): boolean {
  if (!lastOfRegiment(e)) {
    w.events.push({ type: 'riflemanDown', id: e.id, x: e.x, y: e.y, cause });
    return true;
  }
  return false;
}

/** A rifleman has died: whether he was the last of his regiment (any other unit is its own last). */
export function lastOfRegiment(e: Enemy): boolean {
  const reg = e.ai.regiment;
  if (!reg) return true;
  reg.left--;
  return reg.left <= 0;
}
