import type { ConvoyDef } from '../../content/behaviors';
import { MODES } from '../../content/modes';
import { isWet } from '../../content/terrain';
import type { Enemy } from '../entities';
import { clamp } from '../math';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * Convoy (SPEC §4.4 Chase): drive up the guaranteed lane for the far end at the convoy's pace,
 * keeping its own place across the lane (`navigate` finds the ford or bridge where a river crosses,
 * and the way round a town in the lane). Damage slows it (shoot the haulers to catch them); it
 * never turns to fight. The Chase mode's rules (`MODES.chase.convoy`) hold the convoy together:
 * - the column: a healthy vehicle closes up behind the nearest healthy one ahead (the lead never waits);
 * - the alarm: with the Behemoth near, healthy vehicles sprint and spread across the lane;
 * - triage: a badly hurt vehicle gives way, pulling aside out of the column, and is left behind.
 * A mine layer (`mines`) steers onto the hull's line while the hull is close behind it. A hauler's
 * guards (`guards`) ride with it instead, and join the column once it's gone.
 */
export function convoy(e: Enemy, d: ConvoyDef, w: World, _dt: number): Goal {
  const c = MODES.chase.convoy;
  // A hauler's guard rides with it, behind on its side (`guards`); once the hauler's gone, it joins the column.
  if (e.ai.wardId !== undefined && c) {
    const ward = w.enemies.find((o) => o.id === e.ai.wardId && o.alive);
    if (ward) {
      // Its station; driven like the column (toward a point ahead of it, at the hauler's pace plus
      // what it takes to close up), so a wood or a town in the way is worked round, not pushed into.
      const g = c.guards;
      const t = w.terrain;
      let sx = ward.x - g.behind;
      let sy = ward.y + (e.ai.guardSide ?? 1) * g.across;
      // Squeezed (a street, a gap, a bridge: its place beside the hauler walled off, or in the river):
      // single file behind it, one guard after the other.
      if (t.speedAt(sx, sy, e.def.mobility) <= 0 || wetAt(w, sx, sy) || t.lineBlocked(ward.x, ward.y, sx, sy)) {
        sx = ward.x - g.behind * ((e.ai.guardSide ?? 1) < 0 ? 1.2 : 2.2);
        sy = ward.y;
      }
      const pace = Math.hypot(ward.vx, ward.vy) + (sx - e.x) * c.cohesion.gain;
      return { x: sx + d.lookAhead, y: onMainRoad(e, w, sx + d.lookAhead, sy), mode: 'speed', speed: clamp(pace, 0, e.def.maxSpeed), brake: true };
    }
    e.ai.wardId = undefined;
  }
  const share = Math.max(0, e.hp / e.def.hp);
  const hurt = c?.hurt ?? 1;
  const base = (w.objective.convoySpeed > 0 ? w.objective.convoySpeed : e.def.maxSpeed * d.idlePace) * (hurt + (1 - hurt) * share);
  const t = w.terrain;
  let x = e.x + d.lookAhead;
  // The river just ahead: the far bank (`farBank`), so the route weighs a bridge against the ford.
  for (let i = 0; i < d.farBank && wetAt(w, x, t.laneY(x) + (e.ai.laneOffset ?? 0)); i++) x += t.tileSize;
  const lane = t.laneY(x);
  let offset = e.ai.laneOffset ?? 0;
  let pace = base;
  if (c) {
    const side = Math.sign(offset) || e.ai.orbitDir;
    if (share < c.hurtAt) {
      offset = side * c.aside;
    } else {
      if (w.objective.alarm > 0) {
        pace *= c.sprint;
        offset = side * Math.max(Math.abs(offset), c.spread);
      }
      const ahead = nextAhead(e, w, c.hurtAt);
      if (ahead) pace = clamp(pace + (ahead.x - e.x - c.spacing) * c.cohesion.gain, 0, pace * c.cohesion.max);
    }
  }
  let y = lane + offset;
  const m = d.mines;
  const b = w.behemoth;
  if (m && e.x > b.x && e.x - b.x <= m.range) {
    // Where the hull will be when it reaches this spot, on its present course.
    const t = Math.min(m.lead, (e.x - b.x) / Math.max(1, b.vx));
    y = b.y + b.vy * t;
  }
  return { x, y: onMainRoad(e, w, x, y), mode: 'speed', speed: Math.min(pace, e.def.maxSpeed), brake: true };
}

/** In a city, a goal's y kept on the boulevard at x, the unit's width in from its edges (`ConvoyDef.mainRoad`). */
function onMainRoad(e: Enemy, w: World, x: number, y: number): number {
  const band = w.terrain.mainRoad(x);
  if (!band) return y;
  const inset = e.def.radius + 2;
  const lo = band[0] + inset;
  const hi = band[1] - inset;
  return lo > hi ? (band[0] + band[1]) / 2 : clamp(y, lo, hi);
}

function wetAt(w: World, x: number, y: number): boolean {
  const tile = w.terrain.tileAt(x, y);
  return tile !== undefined && isWet(tile.mat);
}

/** The nearest healthy convoy vehicle ahead of this one (the one it keeps station on). */
function nextAhead(e: Enemy, w: World, hurtAt: number): Enemy | null {
  let best: Enemy | null = null;
  for (const o of w.enemies) {
    // Guards ride with their haulers, not in the column.
    if (o === e || !o.alive || o.def.behavior.kind !== 'convoy' || o.ai.wardId !== undefined || o.x <= e.x || o.hp / o.def.hp < hurtAt) continue;
    if (!best || o.x < best.x) best = o;
  }
  return best;
}
