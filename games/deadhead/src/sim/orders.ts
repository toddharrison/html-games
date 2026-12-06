// Crew on the deck (SPEC 9.4, 2.1): orders, posts, initiative, and refusal. An order holds until it is done or
// replaced; with none, a hand follows the watch bill in lapse, and otherwise goes back to their post. Trouble in
// their own trade they deal with unasked, at a delay set by temperament (a sleeper hears the alarm later); some
// leave it for someone else. An order is refused when it crosses a line, or when mood and loyalty are low; they
// say why.

import { FATIGUE, ORDERS } from '../content/crew.ts';
import { AIR, HARM, WOUNDS } from '../content/upkeep.ts';
import { asleep, fatigueOf, skillOf } from './body.ts';
import { crewOf, traitPercent, traitPoints } from './crew.ts';
import { canStand, index, inside, nodeAt, tileAt, type Plan } from './deck.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { AIR_POINT, airAt, doorShut, douseSpot, fireAt, nearestFire } from './hazards.ts';
import { findPath, pathCost } from './path.ts';
import { halt, sendTo } from './walk.ts';
import { freeNear, heldBy } from './standing.ts';
import { addLog } from './log.ts';
import { say } from './banter.ts';
import { chance } from './rng.ts';
import { part } from './ship.ts';
import type { GameState, Node, Person } from './state.ts';
import { giveTask, partChoices, partSpot, stationSpot, withSpare } from './tasks.ts';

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

/**
 * In port the watch bill is done with (SPEC 10.3; the user, 2026-12-05): each hand leaves what the bill had them
 * at (a station, a bunk, the bench, the beasts) and, with nothing else to do, goes back to their post. An order
 * holds, and so does work on a fault; someone dropped asleep stays down.
 */
export function standDown(s: GameState): void {
  let any = false;
  for (const p of crewOf(s)) {
    const t = p.task;
    if (!t || t.ordered || p.dozing) continue;
    if (t.kind !== 'man' && t.kind !== 'tend' && t.kind !== 'make' && !(t.kind === 'maintain' && t.until < 0)) continue;
    if (t.kind === 'man' && t.station === p.crew!.post && t.spot === undefined) continue;
    p.task = null;
    halt(p);
    any = true;
  }
  if (any) addLog(s, 'log.stoodDown');
}

/** Is this fault their trade (SPEC 9.4)? Mechanics at a working hand's level. */
function inTrade(p: Person): boolean {
  return p.skills.mechanics >= ORDERS.tradeSkill;
}

/** Each step, for each crew member: initiative on a fault, else back to their post if idle. */
export function crewStep(s: GameState, plan: Plan): void {
  // A fire comes first (M4b): everyone turns to it, a fault in their trade or not.
  const alert = s.alerts.find((a) => a.kind === 'fire') ?? s.alerts.find((a) => a.kind === 'fault');
  for (const p of crewOf(s)) {
    const c = p.crew!;
    const fire = alert?.kind === 'fire';
    const busy = p.task?.kind === 'repair' || p.task?.kind === 'fetch' || p.task?.kind === 'douse' || p.task?.kind === 'suit';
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
    // Fire or thin air where they stand: they get out, and shut the door behind them if nobody is left (M4b).
    if (hazardStep(s, plan, p)) continue;
    // Idle with no plan driving them: back to their post (SPEC 9.4), unless it is in a room on fire or losing its air.
    const post = stationSpot(plan, c.post);
    if (!p.task && p.path.length === 0 && !p.dozing && !(s.plan && !s.plan.broken && s.clock.pace === 'lapse') && post && safeAt(s, plan, post)) {
      // Someone else at work there (the captain at the helm): they stand by beside it (SPEC 9.1).
      if (heldBy(s, post, p)) {
        const near = freeNear(s, plan, post, p);
        if (near.deck !== p.at.deck || near.x !== p.at.x || near.y !== p.at.y) sendTo(plan, p, near);
      } else giveTask(plan, p, { kind: 'man', station: c.post, doing: false });
    }
  }
}

/** Air under this (percent) or fire on or beside the tile, under way: a hand gets out (content/upkeep.ts AIR, FIRE). */
const FLEE_AIR = AIR.thin + 15;
const SAFE_AIR = 60;

function burningNear(s: GameState, plan: Plan, n: Node): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
      if (inside(plan, m) && fireAt(s, index(plan, m)) > 0) return true;
    }
  }
  return false;
}

/** Is a tile safe to be on (SPEC 8.8): air enough, nothing burning by it. */
function safeAt(s: GameState, plan: Plan, n: Node): boolean {
  return (!s.flight || airAt(s, plan, n) >= FLEE_AIR) && !burningNear(s, plan, n);
}

/** A room of air and no fire to get to: the nearest by the walk, and the first door on the way out. */
function refuge(s: GameState, plan: Plan, p: Person): { to: Node; door: number } | null {
  let best: { to: Node; door: number; cost: number } | null = null;
  plan.rooms.forEach((r, i) => {
    if (s.flight && Math.floor((s.air[i] ?? 0) / AIR_POINT) < SAFE_AIR) return;
    if (s.fires.some((f) => plan.roomOf[f.i] === i)) return;
    let to: Node | null = null;
    for (let y = r.y; y < r.y + r.h && !to; y++) for (let x = r.x; x < r.x + r.w && !to; x++) if (canStand(plan, { deck: r.deck, x, y })) to = { deck: r.deck, x, y };
    if (!to) return;
    const path = findPath(plan, p.at, to);
    if (!path) return;
    const cost = pathCost(p.at, path);
    if (best && cost >= best.cost) return;
    const d = path.find((n) => tileAt(plan, n) === 'door');
    best = { to, door: d ? index(plan, d) : -1, cost };
  });
  return best ? { to: (best as { to: Node }).to, door: (best as { door: number }).door } : null;
}

/**
 * Crew in hazards (SPEC 9.4, 8.8, M4b): a hand in thin air without a suit, or by a fire they aren't fighting (or
 * hurt fighting it), gets out to the nearest room with air and nothing burning; the alarm wakes a sleeper in a
 * bunk to do it. Out, if nobody awake is left in the room they fled and it is still burning or losing its air,
 * they go back to the door they came out by and shut it. True if it took their step.
 */
function hazardStep(s: GameState, plan: Plan, p: Person): boolean {
  const c = p.crew!;
  if (p.dozing || p.hurt >= WOUNDS.wounded * 2) return false;
  const f = c.fled;
  // Out: shut the door they came out by, if nobody awake is left in there and it is still burning or losing its air.
  if (f && p.path.length === 0 && !p.task) {
    c.fled = undefined;
    if (f.door >= 0 && f.room >= 0 && !doorShut(s, f.door)) {
      const bad = s.fires.some((x) => plan.roomOf[x.i] === f.room) || (!!s.flight && Math.floor((s.air[f.room] ?? 0) / AIR_POINT) < SAFE_AIR);
      const left = s.people.some((q) => q.id !== p.id && !q.dozing && !q.suit && plan.roomOf[index(plan, q.at)] === f.room);
      const at = nodeAt(plan, f.door);
      if (bad && !left && sendTo(plan, p, at)) {
        const back = p.path.length >= 2 ? p.path[p.path.length - 2]! : { ...p.at };
        p.task = { kind: 'door', at, shut: true, back, doing: false, quiet: true };
        addLog(s, 'log.shutBehind', { person: `#p${p.note}`, room: `@room.${plan.rooms[f.room]!.kind}` });
        return true;
      }
    }
  }
  const thin = !!s.flight && !p.suit && airAt(s, plan, p.at) < FLEE_AIR;
  const fire = burningNear(s, plan, p.at) && (p.task?.kind !== 'douse' || p.hurt >= WOUNDS.wounded);
  if (!(thin || fire) || p.task?.kind === 'door') return false;
  // Already on the way out: let them walk.
  if (c.fled && !p.task && p.path.length > 0) return true;
  const go = refuge(s, plan, p);
  if (!go) return false;
  const room = plan.roomOf[index(plan, p.at)] ?? -1;
  p.task = null;
  if (!sendTo(plan, p, go.to)) return false;
  c.fled = { room, door: go.door };
  c.initiative = -2;
  addLog(s, thin ? 'log.fleeAir' : 'log.fleeFire', { person: `#p${p.note}` });
  say(s, p, thin ? 'say.fleeAir' : 'say.fleeFire', {});
  return true;
}

/** A hand on a fault in their trade, unasked: a repair with the best spare aboard, else a jury-rig; inside work only (nobody goes out on EVA unasked). */
function fixIt(s: GameState, plan: Plan, p: Person, id: ComponentId): boolean {
  if (!part(s, id).fault) return false;
  const chs = partChoices(s, plan, id);
  const ch = chs.find((x) => x.act === 'repair' && x.ok) ?? chs.find((x) => x.act === 'jury' && x.ok);
  const spot = partSpot(s, plan, id);
  if (!ch || !spot || spot.out) return false;
  return giveTask(plan, p, withSpare(s, plan, p, { kind: 'repair', component: id, at: spot.at, out: false, doing: false, ...(ch.act === 'jury' ? { jury: true } : {}) }));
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
