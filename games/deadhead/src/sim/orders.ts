// Crew on the deck (SPEC 9.4, 2.1): orders, posts, initiative, and refusal. An order holds until it is done or
// replaced; with none, a hand follows the watch bill in lapse, and otherwise goes back to their post. Trouble in
// their own trade they deal with unasked, at a delay set by temperament (a sleeper hears the alarm later); some
// leave it for someone else. An order is refused when it crosses a line, or when mood and loyalty are low; they
// say why.

import { FATIGUE, ORDERS } from '../content/crew.ts';
import { asleep, fatigueOf, skillOf } from './body.ts';
import { crewOf, traitPercent, traitPoints } from './crew.ts';
import { workSpot, type Plan } from './deck.ts';
import { addLog } from './log.ts';
import { say } from './banter.ts';
import { chance } from './rng.ts';
import { part } from './ship.ts';
import type { GameState, Person } from './state.ts';
import { giveTask, stationSpot } from './tasks.ts';

/** Why a person won't take an order now (a text key), or null (SPEC 9.4, 10.6). */
export function refusal(p: Person): string | null {
  if (p.dozing && fatigueOf(p) >= FATIGUE.outUntil) return 'refuse.asleep';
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
  const alert = s.alerts[0];
  for (const p of crewOf(s)) {
    const c = p.crew!;
    if (!alert) c.initiative = -1;
    else if (inTrade(p) && p.task?.kind !== 'repair' && !p.task?.ordered && s.ship.spares > 0) {
      if (c.initiative === -1) {
        // How long until they're on it: temperament, and the alarm reaching a sleeper; or they leave it (-2).
        const skips = traitPoints(c.traits, 'skips') + (c.mood + c.loyalty < 80 ? 20 : 0);
        if (skips > 0 && chance(s.rng.crew, Math.min(90, skips), 100)) c.initiative = -2;
        else c.initiative = s.time + Math.floor((ORDERS.initiativeDs * traitPercent(c.traits, 'initiative')) / 100) + (asleep(plan, p) ? ORDERS.wakeDs : 0);
      }
      if (c.initiative >= 0 && s.time >= c.initiative && part(s, alert.component).fault && workSpot(plan, alert.component)) {
        if (fatigueOf(p) < FATIGUE.outUntil) p.dozing = false;
        if (!p.dozing && giveTask(plan, p, { kind: 'repair', component: alert.component, doing: false })) {
          addLog(s, 'log.initiative', { person: `#p${p.note}`, part: `@part.${alert.component}` });
          say(s, p, 'say.onIt', { part: `@part.${alert.component}` });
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

/** Help on a repair (SPEC 11.2): someone else working the same component. */
export function helpers(s: GameState, p: Person, component: string): Person[] {
  return s.people.filter((q) => q.id !== p.id && q.task?.kind === 'repair' && q.task.component === component && q.task.doing && skillOf(q, 'mechanics') >= 0);
}
