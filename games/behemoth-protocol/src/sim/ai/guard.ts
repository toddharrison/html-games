import type { GuardDef } from '../../content/behaviors';
import { ENEMY } from '../../content/tuning';
import type { Enemy } from '../entities';
import { clamp, rotateToward } from '../math';
import type { World } from '../world';
import type { Goal } from './nav';
import { skirmisher } from './skirmisher';

/**
 * Guard duty (SPEC §7.6): a gun truck posted with a field battery or behind a Breach wall. It
 * covers the unit it guards nearest the hull (`GuardDef`), standing just beyond it on the line from
 * the hull: what the hull fires at that unit passes over the truck, so its point defense takes the
 * round on, and the unit is between the truck and the hull. Parked, it turns its gun onto the hull.
 * With nothing left to cover (destroyed, or left behind) it comes for the hull as a skirmisher, for
 * good: the role becomes `after`.
 */
export function guard(e: Enemy, d: GuardDef, w: World, dt: number): Goal {
  const b = w.behemoth;
  const post = e.ai.anchor ?? e;
  let ward: Enemy | null = null;
  let best = Infinity;
  for (const o of w.enemies) {
    if (!o.alive || !d.wards.includes(o.def.id) || b.x - o.x > d.leftBehind || Math.hypot(o.x - post.x, o.y - post.y) > d.roam) continue;
    const dist = Math.hypot(o.x - b.x, o.y - b.y);
    if (dist < best) {
      best = dist;
      ward = o;
    }
  }
  if (!ward) {
    e.role = d.after;
    // Its circle is rolled afresh at once (its own behavior had none).
    e.ai.retargetIn = 0;
    return skirmisher(e, d.after, w, dt);
  }
  // A guard, not one of a convoy's column (`separation` lets a column vehicle drive through others).
  e.ai.wardId = ward.id;
  // Below the speed at which a hull swings to its course (`steerHull`, sim/enemies.ts), it turns in place.
  if (Math.hypot(e.vx, e.vy) <= 4) e.heading = rotateToward(e.heading, gunOnHull(e, w), ENEMY.hullTurnRate * dt);
  const r = e.def.radius;
  const x = ward.x + ((ward.x - b.x) / (best || 1)) * d.behind;
  const y = clamp(ward.y + ((ward.y - b.y) / (best || 1)) * d.behind, r, w.terrain.height - r);
  return { x, y, mode: 'arrive' };
}

/** The heading that lays its gun on the hull: tail to it for a gun laid astern (`EnemyDef.tailGun`), else nose to it. */
export function gunOnHull(e: Enemy, w: World): number {
  const b = w.behemoth;
  return Math.atan2(b.y - e.y, b.x - e.x) + (e.def.tailGun ? Math.PI : 0);
}
