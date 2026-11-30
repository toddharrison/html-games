// The event engine (SPEC 14.1): events are data (content/events/); this reads their conditions, fills their
// casts, rolls their checks (SPEC 11.2), and applies their effects. In transit and in port an event is rolled
// for every few hours on `events.transit` or `events.port`; arrival events are rolled on docking. An event
// pauses the game until a choice is made; a chain waits for its place.

import { EVENT_ROLL, EVENTS } from '../content/events/index.ts';
import type { Check, Cond, EventData, Where, Effect } from '../content/events/types.ts';
import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { CONDITION_POINT, DAY, FAULT, HOUR } from '../content/tuning.ts';
import { AUTOPILOT_EXTRA_PERCENT } from '../content/tuning.ts';
import { cargoTons, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { earn, spend } from './money.ts';
import { portOf } from './port.ts';
import { chance, nextInt, type RngState } from './rng.ts';
import { part, points } from './ship.ts';
import { alive } from './sector/world.ts';
import type { GameState } from './state.ts';

export function eventById(id: string): EventData | undefined {
  return EVENTS.find((e) => e.id === id);
}

export function holds(s: GameState, c: Cond): boolean {
  switch (c.k) {
    case 'money':
      return s.money >= (c.min ?? -Infinity) && s.money <= (c.max ?? Infinity);
    case 'cargoTons': {
      const t = cargoTons(s);
      return t >= (c.min ?? 0) && t <= (c.max ?? Infinity);
    }
    case 'carrying':
      return s.ship.cargo.some((l) => l.good === c.good);
    case 'fuelBelow':
      return s.ship.fuel < c.units * FUEL_UNIT;
    case 'fuelAbove':
      return s.ship.fuel >= c.units * FUEL_UNIT;
    case 'rationsBelow':
      return s.ship.rations < c.days * RATION_UNIT;
    case 'conditionBelow':
      return points(part(s, c.part).condition) < c.points;
    case 'spares':
      return s.ship.spares >= c.min;
    case 'flag':
      return s.flags.includes(c.flag);
    case 'noFlag':
      return !s.flags.includes(c.flag);
    case 'missed':
      return s.debt.missed >= c.min;
    case 'portSize': {
      const at = s.ship.docked ?? s.flight?.to ?? -1;
      return at >= 0 && (portOf(s, at)?.size ?? 0) >= c.min;
    }
    case 'fares':
      return s.contracts.filter((j) => j.kind === 'fare').length >= c.min;
    case 'deadhead':
      return s.flight?.deadhead === true;
    case 'trips':
      return s.tally.trips >= c.min;
  }
}

/** Can this event come now (its conditions, its cooldown, `once`)? */
export function eligible(s: GameState, e: EventData): boolean {
  const last = s.seen.filter((x) => x.id === e.id).pop();
  if (last && (e.once || s.time - last.t < e.cooldown * DAY)) return false;
  return e.when.every((c) => holds(s, c));
}

/** SPEC 11.2: chance = 50% + 20% x (skill - difficulty), kept between 5% and 95%. */
export function checkChance(s: GameState, c: Check): number {
  const skill = c.who === 'best' ? Math.max(...s.people.map((p) => p.skills[c.skill])) : s.people[0]!.skills[c.skill];
  return clamp(50 + 20 * (skill - c.difficulty), 5, 95);
}

function streamFor(s: GameState, where: Where): RngState {
  return where === 'transit' ? s.rng['events.transit'] : s.rng['events.port'];
}

/** Fill an event's slots: its cast, where she is, what she carries. */
function slotsFor(s: GameState, e: EventData): Record<string, string | number> {
  const sec = s.sector;
  const at = s.ship.docked ?? s.flight?.to ?? -1;
  const slots: Record<string, string | number> = { place: at >= 0 ? `#l${at}` : '' };
  const lot = s.ship.cargo[0];
  if (lot) slots.good = `@good.${lot.good}`;
  for (const c of e.cast) {
    if (c.from === 'captain') slots[c.role] = `#p${s.people[0]!.note}`;
    else if (c.from === 'lender') slots[c.role] = `#o${s.debt.lender}`;
    else if (c.from === 'fare') slots[c.role] = `@${s.contracts.find((j) => j.kind === 'fare')?.who ?? 'cast.stranger'}`;
    else {
      // An official of the port: its governor if it has one, else a clerk with no name.
      const g = at >= 0 ? sec.places[at]!.governor : -1;
      slots[c.role] = g >= 0 && alive(sec.people[g]!) ? `#p${g}` : '@cast.clerk';
    }
  }
  return slots;
}

/** Show an event: the game pauses until a choice is made. */
export function fire(s: GameState, e: EventData): void {
  s.event = { id: e.id, slots: slotsFor(s, e), odds: e.choices.map((c) => (c.check ? checkChance(s, c.check) : -1)) };
  s.seen.push({ id: e.id, t: s.time });
  if (s.seen.length > 80) s.seen.splice(0, s.seen.length - 80);
  s.clock.pace = 'action';
  s.clock.paused = true;
  if (s.plan) s.plan.broken = true;
  s.tally.events++;
}

/** Roll for an event of this kind of place, on its stream; a waiting chain for the place comes first. */
function draw(s: GameState, where: 'transit' | 'arrival' | 'port', odds: number): void {
  if (s.event || (s.ending && !s.ending.flyOn)) return;
  const q = s.queued.findIndex((x) => x.where === where);
  if (q >= 0) {
    const e = eventById(s.queued[q]!.id);
    s.queued.splice(q, 1);
    if (e && e.when.every((c) => holds(s, c))) {
      fire(s, e);
      return;
    }
  }
  const r = streamFor(s, where === 'transit' ? 'transit' : 'port');
  if (!chance(r, odds, 100)) return;
  const cands = EVENTS.filter((e) => e.where === where && eligible(s, e));
  if (!cands.length) return;
  // A recently seen event is damped: half its weight within EVENT_ROLL.damped days.
  const weights = cands.map((e) => (s.seen.some((x) => x.id === e.id && s.time - x.t < EVENT_ROLL.damped * DAY) ? Math.max(1, Math.floor(e.weight / 2)) : e.weight));
  let roll = nextInt(r, weights.reduce((a, b) => a + b, 0));
  const i = weights.findIndex((w) => (roll -= w) < 0);
  fire(s, cands[i]!);
}

/** The first trip has its own trouble (the scripted fault, SPEC 19.1): no events until it is over. */
function firstTrip(s: GameState): boolean {
  return s.flights <= 1 && s.tally.trips <= 1 && (s.flight !== null || s.flights === 1);
}

export function rollArrival(s: GameState): void {
  s.nextEvent = s.time + EVENT_ROLL.everyHours * HOUR;
  if (firstTrip(s)) return;
  draw(s, 'arrival', EVENT_ROLL.arrival);
}

/** Every few hours of time that moves: an event in transit (under way) or in port (passing time). */
export function eventStep(s: GameState): void {
  if (s.time < s.nextEvent) return;
  s.nextEvent = s.time + EVENT_ROLL.everyHours * HOUR;
  if (firstTrip(s)) return;
  if (s.flight?.stage === 'way') draw(s, 'transit', EVENT_ROLL.transit);
  else if (s.ship.docked !== null && s.wait !== null) draw(s, 'port', EVENT_ROLL.port);
}

/** Why a choice can't be taken, or null. */
export function choiceRefused(s: GameState, i: number): string | null {
  const now = s.event;
  const e = now ? eventById(now.id) : undefined;
  const c = e?.choices[i];
  if (!c) return 'why.noChoice';
  if (c.needs && !c.needs.every((x) => holds(s, x))) return 'why.cantChoose';
  return null;
}

function apply(s: GameState, fx: Effect, slots: Record<string, string | number>): void {
  switch (fx.k) {
    case 'money':
      if (fx.n >= 0) earn(s, 'event', fx.n);
      else spend(s, 'event', -fx.n);
      return;
    case 'cargo': {
      if (fx.tons > 0) {
        const room = shipClass(s).hold - cargoTons(s);
        const tons = Math.min(room, fx.tons);
        if (tons > 0 && fx.good !== 'aboard') s.ship.cargo.push({ good: fx.good, tons, job: -1, cost: 0 });
        return;
      }
      let left = -fx.tons;
      for (const l of s.ship.cargo) {
        if (left <= 0) break;
        if (l.job >= 0 || (fx.good !== 'aboard' && l.good !== fx.good)) continue;
        const take = Math.min(left, l.tons);
        l.tons -= take;
        left -= take;
      }
      s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
      return;
    }
    case 'fuel':
      s.ship.fuel = clamp(s.ship.fuel + fx.units * FUEL_UNIT, 0, shipClass(s).tank * FUEL_UNIT);
      return;
    case 'rations':
      s.ship.rations = Math.max(0, s.ship.rations + fx.days * RATION_UNIT);
      return;
    case 'spares':
      s.ship.spares = Math.max(0, s.ship.spares + fx.n);
      return;
    case 'condition': {
      const c = part(s, fx.part);
      c.condition = clamp(c.condition + fx.points * CONDITION_POINT, 0, c.ceiling);
      return;
    }
    case 'hours':
      // Time lost: under way, the trip is set back by that much way; in port, the hours pass.
      if (s.flight && s.flight.stage === 'way') s.flight.done = Math.max(0, s.flight.done - fx.n * HOUR * (100 + AUTOPILOT_EXTRA_PERCENT) * 10000);
      else if (s.ship.docked !== null) {
        s.wait = Math.max(s.wait ?? s.time, s.time) + fx.n * HOUR;
        s.clock.pace = 'lapse';
      }
      return;
    case 'flag':
      if (!s.flags.includes(fx.flag)) s.flags.push(fx.flag);
      return;
    case 'unflag':
      s.flags = s.flags.filter((f) => f !== fx.flag);
      return;
    case 'log':
      addLog(s, fx.key, slots);
      return;
    case 'chain':
      if (fx.at === 'now') {
        const e = eventById(fx.id);
        if (e) fire(s, e);
      } else s.queued.push({ id: fx.id, where: fx.at });
      return;
    case 'fault': {
      const c = part(s, fx.part);
      if (c.fault) return;
      c.fault = { kind: 'event', age: 0, done: 0, need: FAULT.repairDs * 10 };
      s.alerts.push({ id: s.nextId++, kind: 'fault', component: fx.part });
      s.clock.pace = 'action';
      s.clock.paused = true;
      if (s.plan) s.plan.broken = true;
      addLog(s, 'log.fault', { part: `@part.${fx.part}`, fault: '@fault.event' });
      return;
    }
  }
}

/** Make a choice: roll its check, if it has one, and apply what follows. */
export function choose(s: GameState, i: number): boolean {
  if (choiceRefused(s, i)) return false;
  const now = s.event!;
  const e = eventById(now.id)!;
  const c = e.choices[i]!;
  s.event = null;
  s.clock.paused = false;
  let fx = c.pass;
  if (c.check) {
    const pass = nextInt(streamFor(s, e.where === 'transit' ? 'transit' : 'port'), 100) < checkChance(s, c.check);
    addLog(s, pass ? 'log.checkPass' : 'log.checkFail', { chance: now.odds[i]!, skill: `@skill.${c.check.skill}` });
    if (!pass) fx = c.fail ?? [];
  }
  for (const f of fx) apply(s, f, now.slots);
  return true;
}
