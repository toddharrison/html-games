import { EMP } from '../content/tuning';
import type { PulseSpec, WeaponDef } from '../content/weapons';
import { MATERIALS } from '../content/terrain';
import { hullToWorld, hullWidth, type BehemothState } from './behemoth';
import { markFlash } from './conditions';
import { cutVolley } from './enemies';
import { aloft, type Enemy, type HullCharge } from './entities';
import { fryFlung } from './trainCars';
import { trialPulse } from './trials';
import { kindsOf } from './unitKinds';
import type { World } from './world';

/**
 * EMP (SPEC §6 EMP emitter): a pulse out from the emitter that knocks out every vehicle in reach
 * for a few seconds (`Enemy.stunned`: it stops dead, its guns stop tracking, and any shot it was
 * lining up or volley it was firing is lost), fries enemy missiles in flight, and kills the mines
 * in reach for good, swept or not, without setting them off (`Terrain.pulse`; a train flinger's
 * mines in the air too), and so it does sapper charges (SPEC §7.5): one laid on the ground goes dead,
 * one set aboard against a component is gone, its fuse out. Troops on foot aren't affected (so a
 * charge its team still carries isn't), nor is the Behemoth's own jettisoned trailer. `stepEnemies`
 * holds a stunned unit still.
 */

/** Whether a pulse can knock out this unit: any vehicle or emplacement on the ground, never troops on foot, never a unit in the air (SPEC §7.7). */
function empable(e: Enemy): boolean {
  return e.alive && e.def.mobility !== 'foot' && !aloft(e);
}

/** Whether a unit's body is within a pulse's reach from (x, y). */
function inReach(e: Enemy, x: number, y: number, radius: number): boolean {
  return Math.hypot(e.x - x, e.y - y) - e.def.radius <= radius;
}

/** Knock a unit out for `seconds` (never shortening a longer stun), and drop whatever it was firing. */
export function stun(e: Enemy, seconds: number): void {
  e.stunned = Math.max(e.stunned ?? 0, seconds);
  e.vx = 0;
  e.vy = 0;
  for (const g of [e, ...e.guns]) {
    g.windup = 0;
    g.salvoLeft = 0;
    cutVolley(g);
  }
}

/** How far ahead of the hull's middle its path is watched for a mine or a charge: to `EMP.mineAhead` past its nose. */
const pathAhead = (b: BehemothState) => b.chassis.length / 2 + EMP.mineAhead;

/** Whether (x, y) lies in the hull's own path within `EMP.mineAhead` of its nose (the hull's width and half a tile `ts` across): the treads are about to roll onto it. */
function inPath(b: BehemothState, x: number, y: number, ts: number): boolean {
  const fx = Math.cos(b.heading);
  const fy = Math.sin(b.heading);
  const dx = x - b.x;
  const dy = y - b.y;
  const along = dx * fx + dy * fy;
  return along >= 0 && along <= pathAhead(b) && Math.abs(dy * fx - dx * fy) <= hullWidth(b) / 2 + ts / 2;
}

/** Whether a swept, live mine lies in the hull's path (`inPath`) within `radius` of the emitter at (x, y). */
function mineAhead(w: World, x: number, y: number, radius: number): boolean {
  const b = w.behemoth;
  const t = w.terrain;
  const ts = t.tileSize;
  const far = pathAhead(b);
  for (let c = Math.floor((b.x - far) / ts); c <= Math.floor((b.x + far) / ts); c++) {
    for (let r = Math.max(0, Math.floor((b.y - far) / ts)); r <= Math.min(t.rows - 1, Math.floor((b.y + far) / ts)); r++) {
      const tile = t.tile(c, r);
      if (!tile || !tile.seen || tile.state !== 'intact' || !MATERIALS[tile.mat].empTo) continue;
      const cx = (c + 0.5) * ts;
      const cy = (r + 0.5) * ts;
      if (inPath(b, cx, cy, ts) && Math.hypot(cx - x, cy - y) <= radius) return true;
    }
  }
  return false;
}

/** Whether a sapper charge is worth a pulse (SPEC §7.5): one set aboard, or a live one laid in the hull's path (`inPath`), within `radius` of the emitter at (x, y). */
function chargeAhead(w: World, x: number, y: number, radius: number): boolean {
  const b = w.behemoth;
  if (w.hullCharges.some((c) => chargeReached(b, c, x, y, radius))) return true;
  return w.charges.some((c) => c.alive && !c.dead && inPath(b, c.x, c.y, w.terrain.tileSize) && Math.hypot(c.x - x, c.y - y) <= radius);
}

/** Whether a charge set aboard is within a pulse's `radius` of (x, y), and where it sits. */
function chargeReached(b: BehemothState, c: HullCharge, x: number, y: number, radius: number): { x: number; y: number } | null {
  const at = hullToWorld(b, { x: c.hx, y: c.hy });
  return Math.hypot(at.x - x, at.y - y) <= radius ? at : null;
}

/**
 * Whether a pulse on Auto is worth its power now: `EMP.autoMin` working vehicles in reach, a bomb
 * truck, an enemy missile closing, a swept mine or a sapper charge in the hull's path, or a charge
 * set aboard.
 */
export function pulseWorth(w: World, x: number, y: number, spec: PulseSpec): boolean {
  let n = 0;
  for (const e of w.enemies) {
    if (!empable(e) || (e.stunned ?? 0) > EMP.renew || !inReach(e, x, y, spec.radius)) continue;
    // A unit its kind says is worth a pulse by itself (`merits`, asked through the kinds' table, sim/unitKinds.ts: a bomb truck).
    if (kindsOf(e.def).some((k) => k.merits?.(w, e))) return true;
    n++;
  }
  if (n >= EMP.autoMin) return true;
  if (w.projectiles.some((p) => p.alive && p.owner === 'enemy' && p.kind === 'missile' && Math.hypot(p.x - x, p.y - y) <= spec.radius)) return true;
  return mineAhead(w, x, y, spec.radius) || chargeAhead(w, x, y, spec.radius);
}

/** Fire a pulse from (x, y). Pushes a `fire` event (sound) and an `emp` event (the ring, and how many vehicles and mines it caught). */
export function firePulse(w: World, weapon: WeaponDef, x: number, y: number, slot: string): void {
  const spec = weapon.projectile as PulseSpec;
  markFlash(w);
  let caught = 0;
  for (const e of w.enemies) {
    if (!empable(e) || !inReach(e, x, y, spec.radius)) continue;
    stun(e, spec.stun * (spec.stunVs?.[e.def.targetClass] ?? 1));
    caught++;
  }
  trialPulse(w, weapon.id, caught);
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy' || p.kind !== 'missile' || Math.hypot(p.x - x, p.y - y) > spec.radius) continue;
    p.alive = false;
    w.events.push({ type: 'impact', x: p.x, y: p.y });
  }
  const mines = w.terrain.pulse(x, y, spec.radius, w.events) + fryFlung(w, x, y, spec.radius);
  // Sapper charges in reach (SPEC §7.5): one on the ground goes dead where it lies, one set aboard is gone; neither goes off.
  for (const c of w.charges) {
    if (!c.alive || c.dead || Math.hypot(c.x - x, c.y - y) > spec.radius) continue;
    c.dead = true;
    w.events.push({ type: 'chargeFried', x: c.x, y: c.y });
  }
  if (w.hullCharges.length > 0) {
    w.hullCharges = w.hullCharges.filter((c) => {
      const at = chargeReached(w.behemoth, c, x, y, spec.radius);
      if (at) w.events.push({ type: 'chargeFried', x: at.x, y: at.y, component: c.component });
      return !at;
    });
  }
  w.events.push({ type: 'fire', owner: 'player', weapon: weapon.id, x, y, angle: 0, slot });
  w.events.push({ type: 'emp', x, y, radius: spec.radius, caught, mines });
}
