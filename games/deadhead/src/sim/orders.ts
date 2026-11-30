// Crew on the deck (SPEC 9.4, 2.1): orders, posts, initiative, and refusal. An order holds until it is done or
// replaced; with none, a hand follows the watch bill in lapse, and otherwise goes back to their post. Trouble in
// their own trade they deal with unasked, at a delay set by temperament (a sleeper hears the alarm later); some
// leave it for someone else. An order is refused when it crosses a line, or when mood and loyalty are low; they
// say why.

import { FATIGUE, ORDERS } from '../content/crew.ts';
import { HARM } from '../content/upkeep.ts';
import { asleep, fatigueOf, skillOf } from './body.ts';
import { crewOf, traitPercent, traitPoints } from './crew.ts';
import type { Plan } from './deck.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { douseSpot, nearestFire } from './hazards.ts';
import { addLog } from './log.ts';
import { say } from './banter.ts';
import { chance } from './rng.ts';
import { part } from './ship.ts';
import type { GameState, Person } from './state.ts';
import { giveTask, partChoices, partSpot, stationSpot } from './tasks.ts';

/** Why a person won't take an order now (a text key), or null (SPEC 9.4, 10.6). */
export function refusal(p: Person): string | null {
  if (p.dozing && fatigueOf(p) >= FATIGUE.outUntil) return 'refuse.asleep';
  if (p.dozing && p.hurt >= HARM.wake) return 'refuse.down';
  const c = p.crew;
  if (!c) return null;
  if (c.mood + c.loyalty < ORDERS.refuseUnder + traitPoints(c.traits, 'refuse')) return 'refuse.fedUp';
  return null;
}

/**
 * An order from the player to a crew member: refused (and said) or taken. True if they will do it. A captain
 * dropped asleep can't be told anything until rested (SPEC 10.6); a doze is broken by any order.
 */
export function takesOrder(s: GameState, p: Person): boolean {
  const why = refusal(p);
  if (why) {
    if (p.crew) {
      addLog(s, 'log.refused', { person: `#p${p.note}`, why: `@${why}` });
      say(s, p, why, {});
    }
    return false;
  }
  p.dozing = false;
  return true;
}

/** Is this fault their trade (SPEC 9.4)? Mechanics at a working hand's level. */
function inTrade(p: Person): boolean {
  return p.skills.mechanics >= ORDERS.tradeSkill;
}

/** Each step, for each crew member: initiative on a fault, else back to their post if idle. */
export function crewStep(s: GameState, plan: Plan): void {
  const alert = s.alerts.find((a) => a.kind === 'fault' || a.kind === 'fire');
  for (const p of crewOf(s)) {
    const c = p.crew!;
    const fire = alert?.kind === 'fire';
    const busy = p.task?.kind === 'repair' || p.task?.kind === 'douse' || p.task?.kind === 'suit';
    if (!alert) c.initiative = -1;
    else if ((fire || inTrade(p)) && !busy && !p.task?.ordered) {
      if (c.initiative === -1) {
        // How long until they're on it: temperament, and the alarm reaching a sleeper; or they leave it (-2).
        const skips = traitPoints(c.traits, 'skips') + (c.mood + c.loyalty < 80 ? 20 : 0);
        if (skips > 0 && chance(s.rng.crew, Math.min(90, skips), 100)) c.initiative = -2;
        else c.initiative = s.time + Math.floor((ORDERS.initiativeDs * traitPercent(c.traits, 'initiative')) / 100) + (asleep(plan, p) ? ORDERS.wakeDs : 0);
      }
      if (c.initiative >= 0 && s.time >= c.initiative) {
        if (fatigueOf(p) < FATIGUE.outUntil && p.hurt < HARM.wake) p.dozing = false;
        if (!p.dozing && (fire ? fightFire(s, plan, p) : fixIt(s, plan, p, alert.component!))) {
          addLog(s, fire ? 'log.initiativeFire' : 'log.initiative', { person: `#p${p.note}`, part: alert.component ? `@part.${alert.component}` : '' });
          say(s, p, fire ? 'say.fire' : 'say.onIt', { part: alert.component ? `@part.${alert.component}` : '' });
        }
        c.initiative = -2;
      }
    }
    // Idle with no plan driving them: back to their post (SPEC 9.4).
    if (!p.task && p.path.length === 0 && !p.dozing && !(s.plan && !s.plan.broken && s.clock.pace === 'lapse') && stationSpot(plan, c.post)) {
      giveTask(plan, p, { kind: 'man', station: c.post, doing: false });
    }
  }
}

/** A hand on a fault in their trade, unasked: a repair with the best spare aboard, else a jury-rig; inside work only (nobody goes out on EVA unasked). */
function fixIt(s: GameState, plan: Plan, p: Person, id: ComponentId): boolean {
  if (!part(s, id).fault) return false;
  const chs = partChoices(s, plan, id);
  const ch = chs.find((x) => x.act === 'repair' && x.ok) ?? chs.find((x) => x.act === 'jury' && x.ok);
  const spot = partSpot(s, plan, id);
  if (!ch || !spot || spot.out) return false;
  return giveTask(plan, p, { kind: 'repair', component: id, at: spot.at, out: false, doing: false, ...(ch.act === 'jury' ? { jury: true } : {}) });
}

/** Anyone aboard, on a fire (SPEC 8.8): an extinguisher at the nearest. */
function fightFire(s: GameState, plan: Plan, p: Person): boolean {
  const i = nearestFire(s, plan, p.at);
  const spot = i >= 0 ? douseSpot(s, plan, i, p.at) : null;
  return !!spot && giveTask(plan, p, { kind: 'douse', at: spot, doing: false });
}

/** Help on a repair (SPEC 11.2): someone else working the same component. */
export function helpers(s: GameState, p: Person, component: string): Person[] {
  return s.people.filter((q) => q.id !== p.id && q.task?.kind === 'repair' && q.task.component === component && q.task.doing && skillOf(q, 'mechanics') >= 0);
}
