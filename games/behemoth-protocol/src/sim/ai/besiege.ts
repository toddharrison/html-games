import { behaviorBand, type SiegeDef } from '../../content/behaviors';
import { LAST_STAND } from '../../content/tuning';
import { hitched, hullWidth, towedFootprint } from '../behemoth';
import type { Enemy } from '../entities';
import { angleDiff } from '../math';
import type { World } from '../world';
import { bestCover } from './ambusher';
import type { Goal } from './nav';
import { inFrame } from './steer';

/**
 * Last-stand behavior (SPEC §5.1): once the Behemoth is Immobilized, every unit drops its usual
 * behavior and closes in to a ring at its siege range (`SiegeDef`), from any side. Vehicles circle slowly
 * on the ring; troops dig into cover on it if there is some in reach, or stand on it in the open.
 * Everyone steers around the stranded hull rather than into it (`navigate` routes round rock,
 * buildings, and the hull itself).
 */
export function besiege(e: Enemy, s: SiegeDef, w: World, dt: number): Goal {
  const ai = e.ai;
  ai.retargetIn -= dt;

  if (e.def.canHide) {
    if (!ai.anchor || ai.retargetIn <= 0) {
      ai.retargetIn = LAST_STAND.coverRecheck;
      const ts = w.terrain.tileSize;
      const lost = ai.anchor && !w.terrain.isCover(Math.floor(ai.anchor.x / ts), Math.floor(ai.anchor.y / ts));
      if (!ai.anchor || lost) ai.anchor = siegeCover(e, s, w) ?? ringPoint(e, w);
    }
    const t = aroundHull(e, w, ai.anchor.x, ai.anchor.y);
    return { x: t.x, y: t.y, mode: 'arrive' };
  }

  if (ai.retargetIn <= 0) {
    ai.retargetIn = w.rng.range(...LAST_STAND.replan.every);
    if (w.rng.chance(LAST_STAND.replan.flip)) ai.orbitDir = ai.orbitDir === 1 ? -1 : 1;
    ai.orbitRange = w.rng.range(s.minRange, s.maxRange);
  }
  ai.orbitAngle += ai.orbitDir * s.angularSpeed * dt;
  const ring = ringPoint(e, w);
  const t = aroundHull(e, w, ring.x, ring.y);
  return { x: t.x, y: t.y, mode: 'pace' };
}

/** Switch a unit over to the last stand: it closes in from wherever it is now. */
export function joinSiege(e: Enemy, w: World): void {
  const b = w.behemoth;
  const ai = e.ai;
  const s = e.def.behavior.siege ?? { minRange: 0, maxRange: 0 };
  ai.orbitAngle = Math.atan2(e.y - b.y, e.x - b.x);
  ai.orbitRange = w.rng.range(s.minRange, s.maxRange);
  ai.retargetIn = w.rng.range(...LAST_STAND.replan.every);
  ai.anchor = null;
}

/** The siege is over (the drones revived the Behemoth): back to the unit's usual behavior. */
export function leaveSiege(e: Enemy, w: World): void {
  const b = w.behemoth;
  const ai = e.ai;
  ai.orbitAngle = Math.atan2(e.y - b.y, e.x - b.x);
  const band = behaviorBand(e.def.behavior);
  ai.orbitRange = w.rng.range(band.minRange, band.maxRange);
  ai.retargetIn = w.rng.range(...LAST_STAND.release);
  ai.anchor = null;
}

/** The unit's spot on its siege ring, kept inside the visible frame. */
function ringPoint(e: Enemy, w: World): { x: number; y: number } {
  const b = w.behemoth;
  return inFrame(e, w, b.x + Math.cos(e.ai.orbitAngle) * e.ai.orbitRange, b.y + Math.sin(e.ai.orbitAngle) * e.ai.orbitRange);
}

/** Cover within walking reach that sits inside the siege ring; nearest first. */
function siegeCover(e: Enemy, s: SiegeDef, w: World): { x: number; y: number } | null {
  const b = w.behemoth;
  const { minRange, maxRange } = s;
  return bestCover(e, w, s.coverReach, (x, y, d) => {
    const r = Math.hypot(x - b.x, y - b.y);
    return r < minRange || r > maxRange ? null : d;
  });
}

/**
 * Keep a unit off the hull: a target inside the clearance circle is pushed out to it, and a path
 * that would cross the hull goes via a waypoint around the side the unit is already on. With a
 * trailer still in tow the circle is round the two of them (they slid along the trailer before,
 * Dec 2026).
 */
function aroundHull(e: Enemy, w: World, tx: number, ty: number): { x: number; y: number } {
  const k = LAST_STAND.aroundHull;
  // The middle of what's stranded, and the distance from it inside which a unit would be touching it.
  const towed = !w.behemoth.destroyed && hitched(w.behemoth) ? towedFootprint(w.behemoth) : null;
  const b = towed ? { x: (towed.x0 + towed.x1) / 2, y: (towed.y0 + towed.y1) / 2 } : w.behemoth;
  const half = towed ? Math.hypot(towed.x1 - towed.x0, towed.y1 - towed.y0) / 2 : Math.hypot(w.behemoth.chassis.length / 2, hullWidth(w.behemoth) / 2);
  const clear = half + e.def.radius + k.clearance;
  const ta = Math.atan2(ty - b.y, tx - b.x);
  if (Math.hypot(tx - b.x, ty - b.y) < clear) {
    tx = b.x + Math.cos(ta) * clear;
    ty = b.y + Math.sin(ta) * clear;
  }
  // Closest approach of the straight path to the hull's center.
  const dx = tx - e.x;
  const dy = ty - e.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return { x: tx, y: ty };
  const s = Math.max(0, Math.min(1, ((b.x - e.x) * dx + (b.y - e.y) * dy) / len2));
  const near = Math.hypot(e.x + dx * s - b.x, e.y + dy * s - b.y);
  if (near >= clear) return { x: tx, y: ty };
  const ua = Math.atan2(e.y - b.y, e.x - b.x);
  const wa = ua + Math.sign(angleDiff(ua, ta) || 1) * k.wayAngle;
  return { x: b.x + Math.cos(wa) * clear * k.wayOut, y: b.y + Math.sin(wa) * clear * k.wayOut };
}
