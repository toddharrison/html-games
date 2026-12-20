import type { CommanderDef } from '../../content/behaviors';
import { commandable } from '../command';
import type { Enemy } from '../entities';
import { frameRight } from '../frame';
import { clamp } from '../math';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * A commander (SPEC §7.13, the command jeep; `CommanderDef`): it runs from a hull that closes on it;
 * else it holds behind the thickest knot of its armed units, on the line from the hull, as far back as
 * the edge of the hull's reach while they stay inside its radius; with none, it keeps pace well off
 * the hull's line, ahead. No random draws: a battle's other rolls are the same with it in.
 */
export function commander(e: Enemy, d: CommanderDef, w: World, dt: number): Goal {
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
  ai.retargetIn -= dt;
  if (ai.retargetIn <= 0) {
    ai.retargetIn = d.recheck;
    ai.anchor = knot(e, d, w);
  }
  const c = ai.anchor;
  if (!c) {
    // Alone: its own side of the hull's line, unless there's no room there.
    const side = e.y >= b.y ? 1 : -1;
    const y = [b.y + side * d.off, b.y - side * d.off].find((v) => v >= r && v <= h - r) ?? clamp(b.y + side * d.off, r, h - r);
    return { x: Math.min(b.x + d.ahead, frameRight(w.frame) - d.inset), y, mode: 'pace' };
  }
  // Beyond its units' middle, away from the hull: as far as `stand` from the hull, at least `back`, at most `within` of its radius.
  const dx = c.x - b.x;
  const dy = c.y - b.y;
  const dc = Math.hypot(dx, dy) || 1;
  const back = clamp(d.stand - dc, d.back, d.within * e.def.command!.radius);
  let x = c.x + (dx / dc) * back;
  const right = frameRight(w.frame) - d.inset;
  // On screen once its units are: there it commands (and can be seen).
  if (x > right && c.x <= right) x = right;
  return { x, y: clamp(c.y + (dy / dc) * back, r, h - r), mode: 'arrive' };
}

/**
 * The middle of the thickest knot of armed units within `gather` of the jeep (those within `within` ×
 * its radius of one of them, the one with the most so near it; the nearer the jeep on a tie), none
 * left behind by the hull; null with none.
 */
function knot(e: Enemy, d: CommanderDef, w: World): { x: number; y: number } | null {
  const b = w.behemoth;
  const near = d.within * e.def.command!.radius;
  const units = w.enemies.filter((u) => u !== e && commandable(u) && u.x >= b.x - d.leftBehind && Math.hypot(u.x - e.x, u.y - e.y) <= d.gather);
  let best: Enemy[] = [];
  let bestD = Infinity;
  for (const u of units) {
    const around = units.filter((o) => Math.hypot(o.x - u.x, o.y - u.y) <= near);
    const du = Math.hypot(u.x - e.x, u.y - e.y);
    if (around.length > best.length || (around.length === best.length && du < bestD)) [best, bestD] = [around, du];
  }
  if (best.length === 0) return null;
  return { x: best.reduce((t, u) => t + u.x, 0) / best.length, y: best.reduce((t, u) => t + u.y, 0) / best.length };
}
