import type { ConvoyDef } from '../../content/behaviors';
import { MODES } from '../../content/modes';
import { isWet } from '../../content/terrain';
import { NAV } from '../../content/tuning';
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
 *
 * At a river (the user, Dec 22, 2026: "the convoy that keeps getting stuck on water crossings") a
 * vehicle that sets out for the far bank is making a crossing until it's nearly there (`ai.anchor`:
 * the far bank it's making for), whichever way the route takes it: its guards follow its course, and
 * while the way leads it round (back from the river, for a bridge) it is held back for no one.
 */
export function convoy(e: Enemy, d: ConvoyDef, w: World, _dt: number): Goal {
  const c = MODES.chase.convoy;
  const t = w.terrain;
  // It runs on ahead of the frame, past where the ground is laid, and ground not laid yet reads as
  // open: what it looks at and plans over is laid first, or the frame brings up a river or a wall
  // round a vehicle already standing there.
  t.ensure(e.x, e.x + d.lookAhead + (d.farBank + NAV.pad + 1) * t.tileSize);
  // A hauler's guard rides with it, behind on its side (`guards`); once the hauler's gone, it joins the column.
  if (e.ai.wardId !== undefined && c) {
    const ward = w.enemies.find((o) => o.id === e.ai.wardId && o.alive);
    if (ward) {
      // Its station; driven like the column (toward a point ahead of it, at the hauler's pace plus
      // what it takes to close up), so a wood or a town in the way is worked round, not pushed into.
      const g = c.guards;
      let sx = ward.x - g.behind;
      let sy = ward.y + (e.ai.guardSide ?? 1) * g.across;
      // Squeezed (a street, a gap, a bridge: its place beside the hauler walled off, or in the river):
      // single file behind it, one guard after the other.
      if (t.speedAt(sx, sy, e.def.mobility) <= 0 || wetAt(w, sx, sy) || t.lineBlocked(ward.x, ward.y, sx, sy)) {
        sx = ward.x - g.behind * ((e.ai.guardSide ?? 1) < 0 ? 1.2 : 2.2);
        sy = ward.y;
      }
      // Up the lane with it; or, while it makes a crossing, along its own course, which can lead back
      // along the bank to a bridge (driven up the lane then, a guard stood by the water with its
      // station behind it until the hauler came past again).
      const v = Math.hypot(ward.vx, ward.vy);
      const along = ward.ai.anchor !== null && v > 0;
      const ux = along ? ward.vx / v : 1;
      const uy = along ? ward.vy / v : 0;
      const pace = v + ((sx - e.x) * ux + (sy - e.y) * uy) * c.cohesion.gain;
      const x = sx + ux * d.lookAhead;
      return { x, y: onMainRoad(e, w, x, sy + uy * d.lookAhead), mode: 'speed', speed: clamp(pace, 0, e.def.maxSpeed), brake: true };
    }
    e.ai.wardId = undefined;
  }
  const share = Math.max(0, e.hp / e.def.hp);
  const hurt = c?.hurt ?? 1;
  const base = (w.objective.convoySpeed > 0 ? w.objective.convoySpeed : e.def.maxSpeed * d.idlePace) * (hurt + (1 - hurt) * share);
  let x = e.x + d.lookAhead;
  // The river just ahead: the far bank (`farBank`), so the route weighs a bridge against the ford.
  for (let i = 0; i < d.farBank && wetAt(w, x, t.laneY(x) + (e.ai.laneOffset ?? 0)); i++) x += t.tileSize;
  // A far bank it has set out for is kept until it's nearly there: the way round by a bridge can lead
  // back along the near bank, where the point ahead of it is dry again (the goal fell back short of
  // the river then, and it turned for the ford, and back for the bridge, and so on).
  let round = false;
  if (x > e.x + d.lookAhead) e.ai.anchor = { x, y: t.laneY(x) };
  else if (e.ai.anchor && e.x < e.ai.anchor.x - d.lookAhead - t.tileSize) {
    x = e.ai.anchor.x;
    round = true;
  } else e.ai.anchor = null;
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
      // On its way round it isn't held back: the column is kept by x, and one that has turned back has
      // those behind it ahead of it in x (the lead stood waiting on a follower that had come up level with it).
      if (ahead) pace = clamp(pace + (ahead.x - e.x - c.spacing) * c.cohesion.gain, round ? pace : 0, pace * c.cohesion.max);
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
