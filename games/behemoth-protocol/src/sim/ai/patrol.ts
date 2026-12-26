import type { PatrolDef } from '../../content/behaviors';
import { riverRun } from '../boat';
import type { Enemy } from '../entities';
import { clamp } from '../math';
import type { World } from '../world';
import type { Goal } from './nav';
import { inFrame, tailX } from './steer';

/**
 * A boat on the hull's flank (SPEC §W4, the patrol boat; `PatrolDef`): abeam of the hull on the
 * water, then astern of it, in turn. Its place is the river's own at the hull's place along it, so
 * it follows the river round its bends and across the field at a crossover, and does not give way
 * to a hull that wades in. Getting there over the water is `navigate`'s. Its state is the boat
 * kind's memory (`AiMemory.boat`, sim/boat.ts). One draw a turn (the next spell's length).
 */
export function patrol(e: Enemy, d: PatrolDef, w: World, dt: number): Goal | null {
  // Its first spell is abeam, its length set by the unit's number (no draw as its memory is made).
  const s = (e.ai.boat ??= { station: 'abeam', t: d.abeam.spell[0] + ((e.id % 4) / 4) * (d.abeam.spell[1] - d.abeam.spell[0]) });
  const at = place(e, d, w, s.station);
  // No river's water there for it (a pond it was put on by the dev lever; a deep draft's place over a shoal): it stays where it is.
  if (!at) return null;
  const dist = Math.hypot(at.x - e.x, at.y - e.y);
  s.t -= dt * (dist <= 2 * d.arrive ? 1 : d.adrift);
  if (s.t <= 0) {
    s.station = s.station === 'abeam' ? 'astern' : 'abeam';
    s.t = w.rng.range(...d[s.station].spell);
  }
  return { x: at.x, y: at.y, mode: dist > d.far ? 'speed' : 'pace' };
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
