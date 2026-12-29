import type { PatrolDef } from '../../content/behaviors';
import { BOATS, TERRAIN_GEN } from '../../content/tuning';
import { crossoversPast, riverRun, wreckBetween } from '../boat';
import type { Enemy } from '../entities';
import { clamp } from '../math';
import type { World } from '../world';
import type { Goal } from './nav';
import { inFrame, tailX } from './steer';

/**
 * A boat on the hull's flank (SPEC §W4, the patrol boat; `PatrolDef`): abeam of the hull on the
 * water, then astern of it, in turn. Its place is the river's own at the hull's place along it, so
 * it follows the river round its bends and across the field at a crossover, and does not give way
 * to a hull that wades in. Getting there over the water is `navigate`'s. A road bridge fallen into
 * the river between it and its place stops it while the wreck blocks (`wreckBetween`): it holds
 * short of the wreckage (`shortOf`) until the wreck opens, then goes on. Its state
 * is the boat kind's memory (`AiMemory.boat`, sim/boat.ts). One draw a turn (the next spell's length).
 */
export function patrol(e: Enemy, d: PatrolDef, w: World, dt: number): Goal | null {
  // Its first spell is abeam, its length set by the unit's number (no draw as its memory is made).
  const s = (e.ai.boat ??= { station: 'abeam', t: d.abeam.spell[0] + ((e.id % 4) / 4) * (d.abeam.spell[1] - d.abeam.spell[0]) });
  const at = place(e, d, w, s.station);
  // No river's water there for it: on a battle with no river, where the dev lever or `?spawn` put it on a pond or a lake
  // (`waterNear`), it stays where it is. On a river battle it floats on the river's open water anywhere, over the fords
  // and shoals too: the one boat with this behavior, the patrol boat, is a shallow draft (the gunboat, the deep draft, holds a stretch).
  if (!at) return null;
  const dist = Math.hypot(at.x - e.x, at.y - e.y);
  s.t -= dt * (dist <= 2 * d.arrive ? 1 : d.adrift);
  if (s.t <= 0) {
    s.station = s.station === 'abeam' ? 'astern' : 'abeam';
    s.t = w.rng.range(...d[s.station].spell);
  }
  // A fallen span in the way: it goes to its place short of the wreckage and stops there, its gun still on what it was.
  // In the way to its place abeam counts in an astern spell too, so a held boat does not leave its place for one astern on its own side and come back.
  let wreck = wreckBetween(w, e.x, e.y, at.x, at.y);
  const beside = wreck < 0 && s.station === 'astern' ? place(e, d, w, 'abeam') : null;
  if (beside) wreck = wreckBetween(w, e.x, e.y, beside.x, beside.y);
  if (wreck >= 0) return { ...shortOf(e, d, w, wreck), mode: 'arrive' };
  return { x: at.x, y: at.y, mode: dist > d.far ? 'speed' : 'pace' };
}

/**
 * Where a boat holds short of the road bridge fallen at a crossover (SPEC §W4): on its own side of
 * the wreckage, `BOATS.wreck.clear` rows off it, in the middle of the river's water across that
 * row; the boats held on that side lined up along it `spacing` apart, in the order they were made.
 * A place that does not move, whatever the hull does, until the wreck opens. With no water for it
 * in that row, where it is.
 */
function shortOf(e: Enemy, d: PatrolDef, w: World, crossover: number): { x: number; y: number } {
  const t = w.terrain;
  const ts = t.tileSize;
  const k = t.waterway()!.crossovers[crossover]!;
  const [first, end] = k.bridge.rows;
  const row = e.y < ((first + end) / 2) * ts ? first - BOATS.wreck.clear : end - 1 + BOATS.wreck.clear;
  const y = (row + 0.5) * ts;
  const wet = (col: number) => (t.waterwayColumn(col)?.[row] ?? 0) !== 0 && t.speedAt((col + 0.5) * ts, y, e.def.mobility) > 0;
  // The run across the field is `run` columns from bend to bend: its water in this row is within that of the bridge's middle.
  const reach = TERRAIN_GEN.waterway.crossover.run;
  let from: number | null = null;
  for (let off = 0; off <= reach && from === null; off++) from = wet(k.col - off) ? k.col - off : wet(k.col + off) ? k.col + off : null;
  if (from === null) return { x: e.x, y: e.y };
  let to = from;
  while (k.col - from < reach && wet(from - 1)) from--;
  while (to - k.col < reach && wet(to + 1)) to++;
  const lo = from * ts + e.def.radius + 1;
  const hi = (to + 1) * ts - e.def.radius - 1;
  const side = crossoversPast(t, e.x, e.y);
  let slot = 0;
  for (const o of w.enemies) if (o.alive && o.id < e.id && o.ai.boat && crossoversPast(t, o.x, o.y) === side) slot++;
  // The first in the middle, the next either side of it, and so on outward.
  const off = (slot % 2 ? -1 : 1) * Math.ceil(slot / 2) * d.spacing;
  return { x: clamp((lo + hi) / 2 + off, lo, hi), y };
}

/**
 * Where on the water a boat holds: `station`'s place along the hull, kept in view, the boats
 * wanting the same one spaced out along it in the order they were made; then across the water.
 * Abeam, the middle of what it floats on there, or its edge nearest the hull's line once the hull is
 * out of its gun's reach from the middle. Astern, that nearest edge; but until it is behind the tail
 * it drops back along the line it is on, and only then moves across (it would cut under a hull at
 * the bank's edge on its way).
 */
function place(e: Enemy, d: PatrolDef, w: World, station: 'abeam' | 'astern'): { x: number; y: number } | null {
  const b = w.behemoth;
  const t = w.terrain;
  const ts = t.tileSize;
  let rank = 0;
  for (const o of w.enemies) if (o.alive && o.id < e.id && o.def.boat && o.ai.boat?.station === station) rank++;
  const along = station === 'abeam' ? b.x + d.abeam.ahead + rank * d.spacing : tailX(b) - d.astern.behind - rank * d.spacing;
  const x = inFrame(e, w, along, e.y).x;
  const run = riverRun(t, e.def, Math.floor(x / ts));
  if (!run) return null;
  const lo = (run[0] + 0.5) * ts;
  const hi = (run[1] + 0.5) * ts;
  const mid = (lo + hi) / 2;
  const y = station === 'abeam' ? (Math.hypot(x - b.x, mid - b.y) <= d.reach * e.def.fireRange ? mid : clamp(b.y, lo, hi)) : clamp(e.x < tailX(b) ? b.y : e.y, lo, hi);
  return { x, y };
}
