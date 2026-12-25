import { hullBox } from './behemoth';
import { destroyEnemy } from './enemies';
import type { Enemy } from './entities';
import type { KillCause } from './events';
import { distanceToBox } from './math';
import type { World } from './world';

/**
 * The bomb truck (SPEC §7.4, `EnemyDef.bomb`): a truck that drives at the hull and goes up against
 * it. Here: what the enemy step asks of it, whose fire can set it off, the blast it leaves
 * however it dies, what running it down costs, and what it is worth to an EMP on Auto (the kind's
 * row in sim/unitKinds.ts). Its run is its behavior's (`charge`, sim/ai/charge.ts), and what the
 * bomb does to a hull it touches is `stepHazards`' (sim/hazards.ts).
 */

/**
 * A bomb truck's memory (`AiMemory.bomb`): within `BOMB.close` of the hull, the last stretch of its
 * run (its strobe quickens). Made and set by its behavior each step (`charge`, sim/ai/charge.ts).
 * That its run has started is `AiMemory.charging`, loose: a train's abandoned vehicle shares it.
 */
export interface BombState {
  close?: boolean;
}

/**
 * Enemy fire never sets off a bomb truck (SPEC §7.4, user's call), a laser tower's beam included: only
 * the Behemoth can. Whether a hit from this cause does a truck nothing (from `damageEnemy`, asked
 * first of a hit: the kind's row in sim/unitKinds.ts).
 */
export function ownFire(_w: World, _e: Enemy, cause: KillCause): boolean {
  return cause === 'friendly' || cause === 'laser';
}

/**
 * A bomb goes up however its carrier dies (SPEC §7.4 bomb truck); `stepHazards` sets it off. From
 * `destroyEnemy`, once the kill is counted and called and before the wreck burns.
 */
export function goesUp(w: World, e: Enemy): void {
  const bomb = e.def.bomb;
  if (bomb) w.blasts.push({ x: e.x, y: e.y, radius: bomb.radius, damage: bomb.damage, fuse: 0, bomb: true });
}

/**
 * A bomb truck that reaches the hull goes up against it, whatever the hull's speed: the hull
 * does not run it down (the user, Dec 24, 2026: "a bomb truck should explode, not get run down
 * by the behemoth"). Every truck on its run ends here, before the treads reach it (it stops
 * against the hull at its own radius, so a little slack). From `stepEnemies`, after the truck
 * has moved: returns whether it went up, which ends its step.
 */
export function againstHull(w: World, e: Enemy): boolean {
  if (distanceToBox(hullBox(w.behemoth), e.x, e.y) <= e.def.radius + 1) {
    destroyEnemy(w, e, 'crushed');
    return true;
  }
  return false;
}

/**
 * The treads only reach a bomb truck that is standing still, stunned or frozen (one on its run
 * goes up against the hull first, `againstHull`), and then its bomb goes off under the nose all
 * the same: the bomb does the damage. Whether
 * a truck under the hull or its trailer is destroyed with no obstacle paid for (from `crushUnder`,
 * sim/collision.ts: the kind's row in sim/unitKinds.ts).
 */
export function runDown(_w: World, _e: Enemy): boolean {
  return true;
}

/**
 * One bomb truck is worth a pulse (SPEC §6 EMP emitter). Whether a truck in an emitter's reach, not
 * knocked out already, is worth its power on Auto by itself (from `pulseWorth`, sim/emp.ts: the
 * kind's row in sim/unitKinds.ts).
 */
export function worthPulse(_w: World, _e: Enemy): boolean {
  return true;
}
