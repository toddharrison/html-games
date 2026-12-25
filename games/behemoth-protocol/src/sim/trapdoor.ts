import { CONCEALMENT, TRAPDOOR } from '../content/tuning';
import { revealRadius } from './behemoth';
import { enemyCanSee } from './conditions';
import type { Enemy } from './entities';
import { inFrame } from './frame';
import { legged } from './strider';
import type { World } from './world';

/**
 * The trapdoor team (SPEC §7.4, `EnemyDef.trapdoor`): a team in a lidded hole. Here: its lid, which
 * says when it may fire (`stepLid`) and when nothing but the treads touches it (`lidDown`, what
 * `sealed` asks, sim/entities.ts); that it stays unseen until the hole is found (`unfound`, what
 * `concealed` asks, sim/concealment.ts); and that nobody keeps clear of it (`underSand`, what
 * `separation` asks, sim/ai/nav.ts): the kind's row in sim/unitKinds.ts.
 */

/**
 * A trapdoor team's memory (`AiMemory.trapdoor`): the lid's state, seconds left in it, and whether the
 * hole has been seen (it stays marked). Made by the team's first step (`stepLid`): until then, and on
 * any other unit, there is no block, which reads as a lid shut and a hole not found.
 */
export interface TrapdoorState {
  lid?: 'shut' | 'lifting' | 'open' | 'lingering';
  lidT?: number;
  marked?: boolean;
}

/**
 * A trapdoor team with its lid down, or still lifting (SPEC §7.4): nothing touches it but the
 * treads. Rounds pass over it, blasts and splash do nothing, and the autos and missile locks pass
 * it by. It's exposed from the moment the team pops up to aim until the lid is down again. Whether
 * its lid seals it off now (from `sealed`, sim/entities.ts: the kind's row in sim/unitKinds.ts).
 */
export function lidDown(e: Enemy): boolean {
  const lid = e.ai.trapdoor?.lid ?? 'shut';
  return lid === 'shut' || lid === 'lifting';
}

/**
 * A trapdoor team is hidden by its lid until the hole is found (SPEC §7.4); then it stays marked.
 * Whether it is hidden now, in place of the common rule of cover and smoke (from `concealed`,
 * sim/concealment.ts: the kind's row in sim/unitKinds.ts).
 */
export function unfound(_w: World, e: Enemy): boolean {
  return !e.ai.trapdoor?.marked;
}

/**
 * A trapdoor hole is under the sand: other units move over it. Whether the units round it need not
 * keep clear of it (from `separation`, sim/ai/nav.ts: the kind's row in sim/unitKinds.ts).
 */
export function underSand(_e: Enemy): boolean {
  return true;
}

/**
 * A trapdoor team's lid (SPEC §7.4): shut until the hull comes level within range and in sight,
 * then it lifts (the telegraph), stays up while the team lines up and fires, lingers a moment, and
 * shuts for a few seconds. The sensors sweeping the hole, or the lid lifting, mark it for good.
 * Returns whether the team may aim and fire this step.
 */
export function stepLid(w: World, e: Enemy, dt: number): boolean {
  const td = e.def.trapdoor!;
  const b = w.behemoth;
  const mem = (e.ai.trapdoor ??= {});
  const d = Math.hypot(b.x - e.x, b.y - e.y);
  if (!mem.marked && d - e.def.radius <= revealRadius(b) * CONCEALMENT.mineSweep) mem.marked = true;
  mem.lidT = (mem.lidT ?? 0) - dt;
  switch (mem.lid ?? 'shut') {
    case 'shut': {
      if (mem.lidT > 0 || w.extractedAt !== null) return false;
      const level = b.x >= e.x - TRAPDOOR.lead;
      if (!inFrame(w.frame, e) || !level || d > e.def.fireRange || !enemyCanSee(w, e) || w.terrain.lineBlocked(e.x, e.y, b.x, b.y, legged(b))) return false;
      mem.lid = 'lifting';
      mem.lidT = td.lift;
      mem.marked = true;
      e.turret = Math.atan2(b.y - e.y, b.x - e.x);
      w.events.push({ type: 'lidOpen', id: e.id, x: e.x, y: e.y });
      return false;
    }
    case 'lifting':
      if (mem.lidT > 0) return false;
      mem.lid = 'open';
      mem.lidT = td.maxOpen;
      e.cooldown = 0;
      return true;
    case 'open':
      if (incoming(w, e)) return duck(w, e);
      // Fired (the shot set the reload going) or waited long enough: hold a moment, then down.
      if ((e.cooldown > 0 && e.windup <= 0 && e.salvoLeft <= 0) || mem.lidT <= 0) {
        mem.lid = 'lingering';
        mem.lidT = td.linger;
      }
      return true;
    case 'lingering':
      if (incoming(w, e)) return duck(w, e);
      if (mem.lidT > 0) return true;
      mem.lid = 'shut';
      mem.lidT = w.rng.range(td.shut[0], td.shut[1]);
      e.windup = 0;
      e.salvoLeft = 0;
      return false;
  }
}

/**
 * Fire coming for a trapdoor team that it can see in time (`TRAPDOOR.duck`): a player round whose
 * course passes within reach of the hole, arriving no sooner than the team can react.
 */
function incoming(w: World, e: Enemy): boolean {
  const { react, look, margin } = TRAPDOOR.duck;
  const reach = e.def.radius + margin;
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'player') continue;
    const speed2 = p.vx * p.vx + p.vy * p.vy;
    if (speed2 <= 0) continue;
    // Closest approach along the round's course, and when.
    const t = ((e.x - p.x) * p.vx + (e.y - p.y) * p.vy) / speed2;
    if (t < react || t > look) continue;
    if (Math.hypot(p.x + p.vx * t - e.x, p.y + p.vy * t - e.y) <= reach) return true;
  }
  return false;
}

/** Down with the lid: sealed again at once, the shot it was lining up dropped, and a full wait before the next lift. */
function duck(w: World, e: Enemy): false {
  const td = e.def.trapdoor!;
  e.ai.trapdoor!.lid = 'shut';
  e.ai.trapdoor!.lidT = w.rng.range(td.shut[0], td.shut[1]);
  e.windup = 0;
  e.salvoLeft = 0;
  w.events.push({ type: 'lidDuck', id: e.id, x: e.x, y: e.y });
  return false;
}
