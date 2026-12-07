import type { DodgeDef } from '../../content/behaviors';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Velocity } from './nav';

/**
 * Dodging the hull's fire (`DodgeDef`; hovercraft): the round of the Behemoth's that will hit it
 * soonest in the next `look` s (its path passing within `margin` of the unit's edge, or a shell's
 * burst catching it) is seen `chance` of the time (rolled once a round; a main gun's `bigChance`); seen,
 * the unit sidesteps across its path, away from it, until it has gone by (at least `hold` s), with
 * `thrust` × its acceleration, then won't flinch again for `rest` s. Aimed at, it also jinks across
 * the hull's line of fire (`jink`), so it's already moving when the gun goes off.
 */
export function dodge(e: Enemy, d: DodgeDef, w: World, dt: number, v: Velocity): Velocity {
  return sidestepRounds(e, d, w, dt, jink(e, d.jink, w, dt, v));
}

/** Aimed at (the cursor near it, or an automatic weapon on it): a jink across the hull's line of fire, flipping now and then. */
function jink(e: Enemy, j: DodgeDef['jink'], w: World, dt: number, v: Velocity): Velocity {
  const ai = e.ai;
  const b = w.behemoth;
  const aimed = Math.hypot(w.aim.x - e.x, w.aim.y - e.y) <= e.def.radius + j.aim || (ai.targetedAt !== undefined && w.time - ai.targetedAt <= 2 * dt + 1e-9);
  if (aimed) {
    if (!(ai.jinkT && ai.jinkT > 0)) {
      ai.jink = w.rng.sign();
      ai.jinkFlip = w.rng.range(...j.flip);
    }
    ai.jinkT = j.linger;
  }
  if (!ai.jinkT || ai.jinkT <= 0) return v;
  ai.jinkT -= dt;
  ai.jinkFlip = (ai.jinkFlip ?? 0) - dt;
  if (ai.jinkFlip <= 0) {
    ai.jink = ai.jink === 1 ? -1 : 1;
    ai.jinkFlip = w.rng.range(...j.flip);
  }
  // Across the line from the hull to it.
  const dx = e.x - b.x;
  const dy = e.y - b.y;
  const n = Math.hypot(dx, dy) || 1;
  let s: number = ai.jink ?? 1;
  // Not off the field.
  const py = (dx / n) * s;
  if ((py < 0 && e.y < e.def.radius + 16) || (py > 0 && e.y > w.terrain.height - e.def.radius - 16)) s = -s;
  return { vx: v.vx - (dy / n) * s * j.speed, vy: v.vy + (dx / n) * s * j.speed };
}

function sidestepRounds(e: Enemy, d: DodgeDef, w: World, dt: number, v: Velocity): Velocity {
  const ai = e.ai;
  ai.dodgeRest = Math.max(0, (ai.dodgeRest ?? 0) - dt);
  const threat = nearestThreat(e, d, w);
  // A main-gun round is always rolled for, even mid-sidestep, and seen `bigChance` of the time.
  const fresh = threat && threat.id !== ai.dodgeSeen && (threat.big || ((ai.dodgeT ?? 0) <= 0 && ai.dodgeRest <= 0));
  if (fresh) {
    ai.dodgeSeen = threat.id;
    if (w.rng.chance(threat.big ? d.bigChance : d.chance)) {
      // Away from where it would be hit: across the round's path, on the side the unit already is.
      let dx = threat.ax;
      let dy = threat.ay;
      // Not off the field: the other way instead.
      const edge = e.def.radius + 12;
      if ((dy < 0 && e.y < edge * 2) || (dy > 0 && e.y > w.terrain.height - edge * 2)) {
        dx = -dx;
        dy = -dy;
      }
      ai.dodgeX = dx;
      ai.dodgeY = dy;
      ai.dodgeBig = threat.big;
      // Until the round has gone by or burst, at least `hold`.
      ai.dodgeT = Math.max(w.rng.range(...d.hold), threat.t + 0.1);
    }
  }
  if ((ai.dodgeT ?? 0) > 0) {
    ai.dodgeT! -= dt;
    if (ai.dodgeT! <= 0) ai.dodgeRest = d.rest;
    return { vx: v.vx * d.keep + (ai.dodgeX ?? 0) * d.speed, vy: v.vy * d.keep + (ai.dodgeY ?? 0) * d.speed };
  }
  return v;
}

/**
 * The round of the hull's that will hit it soonest within `look` s, and the way out of it: one whose
 * path will pass within `margin` of its edge, or (a shell) whose burst will catch it, wherever it
 * will be by then on its present course. `big`: from a main gun.
 */
function nearestThreat(e: Enemy, d: DodgeDef, w: World): { id: number; t: number; ax: number; ay: number; big: boolean } | null {
  let best: { id: number; t: number; ax: number; ay: number; big: boolean } | null = null;
  const reach = e.def.radius + d.margin;
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'player') continue;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 1) continue;
    const ux = p.vx / speed;
    const uy = p.vy / speed;
    // Relative to the unit's own motion: when it passes nearest, and how near.
    const rx = e.x - p.x;
    const ry = e.y - p.y;
    const vx = p.vx - e.vx;
    const vy = p.vy - e.vy;
    const s2 = vx * vx + vy * vy;
    const spec = p.weapon.projectile;
    const blast = spec.kind === 'shell' ? spec.blastRadius : 0;
    const left = p.fuse - p.traveled;
    let t = Infinity;
    const tc = s2 > 0 ? (rx * vx + ry * vy) / s2 : -1;
    if (tc > 0 && tc * speed <= left && Math.abs(rx * vy - ry * vx) / Math.sqrt(s2) <= reach) t = tc;
    // A shell's burst at the end of its fuse, where it'll be by then.
    if (blast > 0) {
      const tb = left / speed;
      if (Math.hypot(e.x + e.vx * tb - (p.x + ux * left), e.y + e.vy * tb - (p.y + uy * left)) <= blast + reach) t = Math.min(t, tb);
    }
    if (t > d.look || (best && t >= best.t)) continue;
    // Else across the path, to the side it's on (a coin toss dead on the line).
    const side = rx * -uy + ry * ux;
    const sgn = Math.abs(side) > 0.5 ? Math.sign(side) : w.rng.sign();
    best = { id: p.id, t, ax: -uy * sgn, ay: ux * sgn, big: p.weapon.role === 'main' };
  }
  return best;
}
