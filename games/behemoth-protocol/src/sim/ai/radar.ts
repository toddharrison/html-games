import type { SpotterDef } from '../../content/behaviors';
import type { Enemy } from '../entities';
import { clamp } from '../math';
import { lineToHull, parkSpots, radarGround } from '../radar';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * A spotter (SPEC §7.8, the mobile radar; `SpotterDef`): it runs from a hull that closes on it; else
 * it parks by the nearest gun it serves, on the gun's side away from the hull's line, or with none
 * keeps pace well off that line, a little ahead; and it moves round that point to keep a line to the
 * hull. No random draws: a battle's other rolls are the same with it in.
 */
export function spotter(e: Enemy, d: SpotterDef, w: World, dt: number): Goal {
  const b = w.behemoth;
  const ai = e.ai;
  const r = e.def.radius;
  const h = w.terrain.height;
  const dist = Math.hypot(e.x - b.x, e.y - b.y) || 1;
  if (dist < d.run) ai.fleeing = true;
  else if (dist > d.safe) ai.fleeing = false;
  if (ai.fleeing) {
    const vx = (e.x - b.x) / dist + d.lean;
    const vy = (e.y - b.y) / dist;
    const m = Math.hypot(vx, vy);
    return { x: e.x + (vx / m) * d.safe, y: clamp(e.y + (vy / m) * d.safe, r, h - r), mode: 'speed' };
  }
  const gun = servedGun(e, d, w);
  // The point it keeps to: the gun, or its place off the hull's line (its own side, unless there's no room there).
  let base: { x: number; y: number };
  if (gun) base = gun;
  else {
    const side = e.y >= b.y ? 1 : -1;
    const y = [b.y + side * d.off, b.y - side * d.off].find((v) => v >= r && v <= h - r) ?? clamp(b.y + side * d.off, r, h - r);
    base = { x: b.x + d.ahead, y };
  }
  const of = gun?.id ?? 0;
  const mem = (ai.radar ??= {});
  if (mem.spot?.of !== of) {
    mem.spot = { ...(gun ? parkSpots(w, gun, d.park)[0]! : { dx: 0, dy: 0 }), of };
    ai.retargetIn = 0;
  }
  ai.retargetIn -= dt;
  if (ai.retargetIn <= 0) {
    ai.retargetIn = d.recheck;
    const at = (s: { dx: number; dy: number }) => ({ x: base.x + s.dx, y: base.y + s.dy });
    const good = (s: { dx: number; dy: number }) => radarGround(w, e.def, at(s).x, at(s).y) && lineToHull(w, at(s).x, at(s).y);
    if (!good(mem.spot)) {
      const spots = gun ? parkSpots(w, gun, d.park) : [0, 1, -1, 2, -2, 3, -3].map((k) => ({ dx: k * d.park, dy: 0 }));
      const s = spots.find(good);
      if (s) mem.spot = { ...s, of };
    }
  }
  const x = base.x + mem.spot.dx;
  const y = clamp(base.y + mem.spot.dy, r, h - r);
  if (!gun) return { x, y, mode: 'pace' };
  return gun.def.maxSpeed > 0 ? { x, y, mode: 'pace', vel: { vx: gun.vx, vy: gun.vy } } : { x, y, mode: 'arrive' };
}

/** The nearest live gun of a kind it serves within its reach, not left behind by the hull. */
function servedGun(e: Enemy, d: SpotterDef, w: World): Enemy | null {
  const radar = e.def.radar;
  if (!radar) return null;
  let best: Enemy | null = null;
  let bestD = radar.reach;
  for (const o of w.enemies) {
    if (!o.alive || !radar.serves[o.def.id] || w.behemoth.x - o.x > d.leftBehind) continue;
    const dd = Math.hypot(o.x - e.x, o.y - e.y);
    if (dd <= bestD) {
      best = o;
      bestD = dd;
    }
  }
  return best;
}
