// The event engine (SPEC 14.1): events are data (content/events/); this reads their conditions, fills their
// casts, rolls their checks (SPEC 11.2), and applies their effects. In transit and in port an event is rolled
// for every few hours on `events.transit` or `events.port`; arrival events are rolled on docking. An event
// pauses the game until a choice is made; a chain waits for its place.

import { gearBonus, give } from './gear.ts';
import { fightAt } from './fights.ts';
import { EVENT_ROLL, EVENTS } from '../content/events/index.ts';
import type { Check, Cond, CrewFilter, EventData, Where, Effect } from '../content/events/types.ts';
import { MOOD, PAY } from '../content/crew.ts';
import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { CONDITION_POINT, DAY, FAULT, HOUR } from '../content/tuning.ts';
import { AUTOPILOT_EXTRA_PERCENT } from '../content/tuning.ts';
import { cargoTons, holdTakes, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { earn, spend } from './money.ts';
import { portOf } from './port.ts';
import { chance, nextInt, pick, type RngState } from './rng.ts';
import { part, points } from './ship.ts';
import { alive } from './sector/world.ts';
import type { GameState, Person } from './state.ts';
import { learnFromCheck, learn, skillOf } from './body.ts';
import { bondOf, crewOf, crossLine, personById } from './crew.ts';
import { CAPTAIN } from './newGame.ts';
import { reveal, telling, toldOf } from './talk.ts';
import { planOf } from './plans.ts';
import { fixturesOf } from './deck.ts';
import { hullSkin, raiseFault } from './upkeep.ts';
import { buyPassingFuel, callTow, canCall, passer, passingFuel, towFee, waitAdrift } from './adrift.ts';
import { hullName } from './fleet.ts';
import { aid, aidRefused } from './distress.ts';
import { ADRIFT } from '../content/upkeep.ts';
import type { EventNow } from './state.ts';
import { ideaMoves } from './work.ts';
import { addCharge, chargeHere } from './law.ts';
import { strip } from './salvage.ts';
import { contactOf, meet, moveTrust, peopleHere } from './trust.ts';
import { fronts } from './market.ts';
import { standingAt } from './law.ts';
import { LAW } from '../content/law.ts';
import { calendar } from './clock.ts';
import { wrecksKnown } from './salvage.ts';
import { hear, keep, wreckLies } from './rumours.ts';
import { tellStory } from './stories.ts';
import { moveName, postOf } from './mail.ts';

export function eventById(id: string): EventData | undefined {
  return EVENTS.find((e) => e.id === id);
}

export function holds(s: GameState, c: Cond, cast: Record<string, number> = {}): boolean {
  const role = (r: string) => personById(s, cast[r] ?? -1);
  switch (c.k) {
    case 'crew':
      return crewOf(s).length >= c.min;
    case 'owed':
      return (role(c.role)?.crew?.owed ?? 0) > 0;
    case 'terms':
      return role(c.role)?.crew?.terms === c.terms;
    case 'docked':
      return s.ship.docked !== null;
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
    case 'rationsAbove':
      return s.ship.rations >= c.days * RATION_UNIT;
    case 'conditionBelow':
      return points(part(s, c.part).condition) < c.points;
    case 'comms':
      return canCall(s);
    case 'aid':
      return aidRefused(s, s.event, c.what) === null;
    case 'adrift':
      return s.adrift !== null && s.flight !== null;
    case 'spares':
      return s.ship.spares.new + s.ship.spares.used + s.ship.spares.salvaged >= c.min;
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
    case 'contactHere':
      return contactNear(s, c.min) !== null;
    case 'strangerHere':
      return strangerNear(s) !== null;
    case 'front': {
      const at = placeNow(s);
      return at >= 0 && fronts(s).includes(s.sector.places[at]!.system);
    }
    case 'war':
      return s.sector.wars.some((w) => w.ended < 0);
    case 'trouble': {
      const at = placeNow(s);
      if (at < 0) return false;
      const p = s.sector.places[at]!;
      if (c.what === 'strike') return s.strikes.some((x) => x.place === at && x.until > s.time);
      if (c.what === 'plague') return p.plague >= 0 && s.sector.chronicle[p.plague]!.year >= s.sector.year - 1;
      return p.hunger > 0;
    }
    case 'wanted':
      return s.ship.docked !== null && standingAt(s, s.ship.docked).sum >= LAW.wantedAt;
    case 'hidden':
      return s.ship.cargo.some((l) => l.hidden !== undefined);
    case 'formerHere':
      return formerNear(s) !== null;
    case 'wreckNear':
      return wreckNear(s) !== null;
    case 'founding': {
      const at = placeNow(s);
      const e = at >= 0 ? s.sector.chronicle[s.sector.places[at]!.entry] : undefined;
      return !!e && e.month === calendar(s.time, s.year).month;
    }
    case 'heard':
      return s.tally.heard >= c.min;
    case 'mail':
      return s.ship.mail.reduce((n, b) => n + b.n, 0) >= c.min;
    case 'mailHidden':
      return s.ship.mail.some((b) => b.hidden);
  }
}

// ---- M5b: who and what is near, for the conditions and the slots ----

/** The bag with the most sacks aboard (the first taken among equals), for the mail's effects (SPEC 7.6). */
function biggestBag(s: GameState) {
  return [...s.ship.mail].sort((a, b) => b.n - a.n || a.job - b.job)[0];
}

/** Where she is: docked, or the place she left under way; -1 if neither. */
function placeNow(s: GameState): number {
  return s.ship.docked ?? s.flight?.from ?? -1;
}

/** The contact here (docked; under way, anywhere: they call) who trusts her most, at least `min`; or null. */
function contactNear(s: GameState, min: number): number | null {
  const at = s.ship.docked;
  const c = s.contacts.filter((a) => !a.burned && a.trust >= min && (at === null || a.place === at) && alive(s.sector.people[a.note]!)).sort((a, b) => b.trust - a.trust || a.note - b.note)[0];
  return c ? c.note : null;
}

/** The first person of note at the bar here she hasn't met. */
function strangerNear(s: GameState): number | null {
  if (s.ship.docked === null) return null;
  return peopleHere(s, s.ship.docked).find((n) => !contactOf(s, n)) ?? null;
}

/** A former hand ashore here who bears no grudge. */
function formerNear(s: GameState): number | null {
  const f = s.former.find((x) => x.place === s.ship.docked && !x.grudge && x.how !== 'arrested' && alive(s.sector.people[x.hand.note]!));
  return f ? f.hand.note : null;
}

/** A wreck in the system she is in (or left) that she has no word of. */
function wreckNear(s: GameState): number | null {
  const at = placeNow(s);
  if (at < 0) return null;
  const sys = s.sector.places[at]!.system;
  const known = wrecksKnown(s).map((w) => w.ship);
  const sh = s.sector.ships.find((x) => x.wreck?.system === sys && wreckLies(s, x.id, sys) && !known.includes(x.id) && x.lostEntry >= 0);
  return sh ? sh.id : null;
}

/** Does a crew member fit a role's filter, given the roles already cast? */
function fits(s: GameState, p: Person, f: CrewFilter, cast: Record<string, number>): boolean {
  const c = p.crew;
  if (!c || Object.values(cast).includes(p.id)) return false;
  if (f.trait && !c.traits.includes(f.trait)) return false;
  if (f.skill && p.skills[f.skill] < 2) return false;
  if (f.past && !f.past.includes(c.past.id)) return false;
  if (f.line && !c.lines.some((l) => l.id === f.line)) return false;
  if (f.moodBelow !== undefined && c.mood >= f.moodBelow) return false;
  if (f.moodAbove !== undefined && c.mood <= f.moodAbove) return false;
  if (f.loyaltyBelow !== undefined && c.loyalty >= f.loyaltyBelow) return false;
  if (f.loyaltyAbove !== undefined && c.loyalty <= f.loyaltyAbove) return false;
  if (f.friction && !(cast[f.friction] !== undefined && bondOf(s, p.id, cast[f.friction]!) <= -30)) return false;
  if (f.friend && !(cast[f.friend] !== undefined && bondOf(s, p.id, cast[f.friend]!) >= 30)) return false;
  if (f.owed && c.owed <= 0) return false;
  return true;
}

/**
 * Cast the crew roles (SPEC 14.1), in order: each from those who fit, rolled on `r`, or the first who fits when
 * there is no stream (checking eligibility rolls nothing). Null if a role can't be filled.
 */
function castCrew(s: GameState, e: EventData, r: RngState | null, given: Record<string, number> = {}): Record<string, number> | null {
  const cast: Record<string, number> = { ...given };
  for (const c of e.cast) {
    if (cast[c.role] !== undefined) continue;
    if (c.from === 'talk') return null;
    if (c.from !== 'crew') continue;
    const ok = crewOf(s).filter((p) => fits(s, p, c.filter ?? {}, cast));
    if (!ok.length) return null;
    cast[c.role] = r ? pick(r, ok).id : ok[0]!.id;
  }
  return cast;
}

/** Can this event come now (its conditions, its cooldown, `once`, a cast for its crew roles)? */
export function eligible(s: GameState, e: EventData): boolean {
  const last = s.seen.filter((x) => x.id === e.id).pop();
  if (last && (e.once || s.time - last.t < e.cooldown * DAY)) return false;
  const cast = castCrew(s, e, null);
  return cast !== null && e.when.every((c) => holds(s, c, cast));
}

/** Who rolls a check: the captain, the best aboard (by the skill they have now), or a cast role. */
function roller(s: GameState, c: Check, cast: Record<string, number>): Person {
  if (c.who === 'best') return [...s.people].sort((a, b) => skillOf(b, c.skill) - skillOf(a, c.skill) || a.id - b.id)[0]!;
  return personById(s, c.who === 'captain' ? CAPTAIN : cast[c.who] ?? CAPTAIN) ?? personById(s, CAPTAIN)!;
}

/** SPEC 11.2: chance = 50% + 20% x (skill - difficulty), kept between 5% and 95%; fatigue counts, and a role's loyalty colours it (SPEC 12.4). */
export function checkChance(s: GameState, c: Check, cast: Record<string, number> = {}): number {
  const who = roller(s, c, cast);
  const skill = skillOf(who, c.skill);
  const loyal = c.loyalty ? personById(s, cast[c.loyalty] ?? -1)?.crew?.loyalty : undefined;
  const mod = loyal === undefined ? 0 : Math.floor(((loyal - 50) * 2) / 10);
  // Gear (SPEC 11.6): the roller's best for the skill.
  return clamp(50 + 20 * (skill - c.difficulty) + mod + gearBonus(who, c.skill), 5, 95);
}

function streamFor(s: GameState, where: Where): RngState {
  return where === 'transit' ? s.rng['events.transit'] : s.rng['events.port'];
}

/** Fill an event's slots: its cast, where she is, what she carries. */
function slotsFor(s: GameState, e: EventData, cast: Record<string, number>): Record<string, string | number> {
  const sec = s.sector;
  const at = s.ship.docked ?? s.flight?.to ?? -1;
  const slots: Record<string, string | number> = { place: at >= 0 ? `#l${at}` : '' };
  const lot = s.ship.cargo[0];
  if (lot) slots.good = `@good.${lot.good}`;
  // M5b: who and what is near, for the events that name them.
  const contact = contactNear(s, 0);
  if (contact !== null) slots.contact = `#p${contact}`;
  const stranger = strangerNear(s);
  if (stranger !== null) slots.stranger = `#p${stranger}`;
  const former = formerNear(s);
  if (former !== null) slots.former = `#p${former}`;
  const wreck = wreckNear(s);
  if (wreck !== null) slots.ship = `#s${wreck}`;
  const here = placeNow(s);
  if (here >= 0) slots.system = `#y${s.sector.places[here]!.system}`;
  // Adrift (SPEC 8.7): the tow's fee and port, a passing ship's fuel and its price.
  if (s.adrift && s.flight) {
    const o = passingFuel(s);
    const by = passer(s);
    Object.assign(slots, { fee: towFee(s), passingFee: towFee(s, ADRIFT.passingTowPercent), towTo: `#l${s.adrift.to}`, fuelUnits: o.units, fuelCost: o.units * o.price, passer: by ? hullName(s, by) : '', passerCls: by ? `@class.${by.cls}` : '' });
  }
  for (const c of e.cast) {
    if (c.from === 'captain') slots[c.role] = `#p${personById(s, CAPTAIN)!.note}`;
    else if (c.from === 'lender') slots[c.role] = `#o${s.debt.lender}`;
    else if (c.from === 'fare') slots[c.role] = `@${s.contracts.find((j) => j.kind === 'fare')?.who ?? 'cast.stranger'}`;
    else if (c.from === 'crew' || c.from === 'talk') {
      const p = personById(s, cast[c.role] ?? -1);
      slots[c.role] = p ? `#p${p.note}` : '@cast.stranger';
      if (p?.crew) {
        // What they might tell: the next hidden part, its slots alongside (SPEC 12.3); and their pay.
        const told = toldOf(s, p, telling(s, p));
        Object.assign(slots, told.slots, { [`${c.role}Told`]: `@${told.key}`, [`${c.role}Owed`]: p.crew.owed, [`${c.role}Wage`]: p.crew.wage, [`${c.role}Share`]: p.crew.share });
        if (c.filter?.past) Object.assign(slots, p.crew.past.slots);
      }
    }
    else {
      // An official of the port: its governor if it has one, else a clerk with no name.
      const g = at >= 0 ? sec.places[at]!.governor : -1;
      slots[c.role] = g >= 0 && alive(sec.people[g]!) ? `#p${g}` : '@cast.clerk';
    }
  }
  return slots;
}

/**
 * Show an event: the game pauses until a choice is made. `given` fills crew roles already chosen (the talk's);
 * `extra` adds slots (a bad idea's people and places, a wreck's), and `job` / `wreck` tie it to what it is a step of.
 */
export function fire(s: GameState, e: EventData, given: Record<string, number> = {}, extra: Record<string, string | number> = {}, job?: number, wreck?: number): void {
  const cast = castCrew(s, e, streamFor(s, e.where === 'transit' ? 'transit' : 'port'), given) ?? given;
  s.event = {
    id: e.id, slots: { ...slotsFor(s, e, cast), ...extra }, odds: e.choices.map((c) => (c.check ? checkChance(s, c.check, cast) : -1)), cast,
    ...(job !== undefined ? { job } : {}), ...(wreck !== undefined ? { wreck } : {}),
  };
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
    const cast = e ? castCrew(s, e, null) : null;
    if (e && cast && e.when.every((c) => holds(s, c, cast))) {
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
  // Out at a wreck (M5a), nothing happens in port.
  else if (s.ship.docked !== null && s.wait !== null && !s.salvage.out) draw(s, 'port', EVENT_ROLL.port);
}

/** Why a choice can't be taken, or null. */
export function choiceRefused(s: GameState, i: number): string | null {
  const now = s.event;
  const e = now ? eventById(now.id) : undefined;
  const c = e?.choices[i];
  if (!c) return 'why.noChoice';
  const lacks = c.needs?.find((x) => !holds(s, x, now!.cast));
  if (!lacks) return null;
  // A call for help says what she is short of (SPEC 6.9.10).
  return (lacks.k === 'aid' ? aidRefused(s, now, lacks.what) : null) ?? 'why.cantChoose';
}

/** Time lost: under way, the trip is set back by that much way; in port, the hours pass. */
export function loseHours(s: GameState, n: number): void {
  if (s.flight && s.flight.stage === 'way') s.flight.done = Math.max(0, s.flight.done - n * HOUR * (100 + AUTOPILOT_EXTRA_PERCENT) * 10000);
  else if (s.ship.docked !== null) {
    s.wait = Math.max(s.wait ?? s.time, s.time) + n * HOUR;
    s.clock.pace = 'lapse';
  }
}

function apply(s: GameState, fx: Effect, slots: Record<string, string | number>, cast: Record<string, number>, now: EventNow): void {
  const role = (r: string) => {
    const p = personById(s, cast[r] ?? -1);
    return p?.crew ? p : null;
  };
  const bump = (v: number, n: number) => clamp(v + n, 0, 100);
  switch (fx.k) {
    case 'mood': {
      const p = role(fx.role);
      if (p) p.crew!.mood = bump(p.crew!.mood, fx.n);
      return;
    }
    case 'loyalty': {
      const p = role(fx.role);
      if (p) p.crew!.loyalty = bump(p.crew!.loyalty, fx.n);
      return;
    }
    case 'bond': {
      const a = cast[fx.a];
      const b = cast[fx.b];
      if (a === undefined || b === undefined) return;
      const bd = s.bonds.find((x) => x.a === Math.min(a, b) && x.b === Math.max(a, b));
      if (bd) bd.n = clamp(bd.n + fx.n, -100, 100);
      return;
    }
    case 'crewMood':
      for (const p of crewOf(s)) p.crew!.mood = bump(p.crew!.mood, fx.n);
      return;
    case 'reveal': {
      const p = role(fx.role);
      if (p) reveal(s, p);
      return;
    }
    case 'leave': {
      const p = role(fx.role);
      if (p && !p.crew!.leaving) p.crew!.leaving = fx.why;
      return;
    }
    case 'learn': {
      const p = role(fx.role);
      if (p) learn(s, p, fx.skill, fx.hours * HOUR);
      return;
    }
    case 'defer': {
      // They'll wait for what's owed: the next missed payday isn't held against the captain (SPEC 12.4).
      const p = role(fx.role);
      if (p) p.crew!.missed = -1;
      return;
    }
    case 'switch': {
      const p = role(fx.role);
      if (p) p.crew!.terms = p.crew!.terms === 'wage' ? 'share' : 'wage';
      return;
    }
    case 'raise': {
      const p = role(fx.role);
      if (!p) return;
      const c = p.crew!;
      if (c.terms === 'wage') c.wage = Math.floor((c.wage * (100 + PAY.raise)) / 1000) * 10;
      else c.share = Math.min(PAY.shareMost + 3, c.share + 1);
      c.loyalty = bump(c.loyalty, MOOD.raise);
      return;
    }
    case 'employer':
      s.employer = clamp(s.employer + fx.n, -100, 100);
      return;
    case 'gear': {
      const p = personById(s, fx.role ? cast[fx.role] ?? CAPTAIN : CAPTAIN) ?? personById(s, CAPTAIN)!;
      give(p, fx.kind, fx.quality);
      return;
    }
    case 'fight':
      fightAt(s, { foe: fx.foe, who: '', n: fx.n, quality: fx.quality, loan: -1, polity: -1, sum: Math.min(s.money, fx.sum), where: s.ship.docked !== null ? 'shore' : 'ship' });
      return;
    case 'money':
      if (fx.n >= 0) earn(s, 'event', fx.n);
      else spend(s, 'event', -fx.n);
      return;
    case 'cargo': {
      if (fx.tons > 0) {
        const room = shipClass(s).hold - cargoTons(s);
        const tons = Math.min(room, fx.tons);
        if (tons > 0 && fx.good !== 'aboard' && holdTakes(s, fx.good)) s.ship.cargo.push({ good: fx.good, tons, job: -1, cost: 0 });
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
      s.ship.spares.used = Math.max(0, s.ship.spares.used + fx.n);
      return;
    case 'condition': {
      const c = part(s, fx.part);
      c.condition = clamp(c.condition + fx.points * CONDITION_POINT, 0, c.ceiling);
      return;
    }
    case 'hours':
      loseHours(s, fx.n);
      return;
    case 'aid':
      aid(s, now, fx.what);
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
    case 'tow':
      callTow(s, fx.percent);
      return;
    case 'adriftWait':
      waitAdrift(s);
      return;
    case 'buyFuel':
      buyPassingFuel(s);
      return;
    // M5a (SPEC 7.1, 7.2): a bad idea moves on; a charge here; someone hurt; a wreck stripped; the job's contact's trust.
    case 'idea':
      if (now.job !== undefined) ideaMoves(s, now.job, fx.then);
      return;
    case 'charge': {
      // On the government a bad idea crosses (a blockade's), or here.
      const i = s.contracts.find((x) => x.id === now.job)?.idea;
      if (fx.on === 'idea' && i && i.polity >= 0 && s.ship.docked !== null) addCharge(s, `g${i.polity}`, fx.offence, s.ship.docked);
      else chargeHere(s, fx.offence);
      return;
    }
    case 'hurt': {
      const p = personById(s, fx.role ? cast[fx.role] ?? CAPTAIN : CAPTAIN) ?? personById(s, CAPTAIN)!;
      p.hurt = Math.min(100, p.hurt + fx.n);
      return;
    }
    case 'salvage':
      if (now.wreck !== undefined) strip(s, now.wreck, fx.share, fx.goods);
      return;
    case 'trust': {
      const j = s.contracts.find((x) => x.id === now.job);
      const a = j?.contact === undefined ? null : contactOf(s, j.contact);
      if (a) moveTrust(s, a, fx.n);
      return;
    }
    case 'rumour': {
      const at = placeNow(s);
      if (at >= 0) hear(s, fx.via, fx.via === 'contact' ? String(slots.contact ?? '') : '', at, { subject: fx.subject, lanes: fx.via === 'bar' ? 0 : 1 });
      return;
    }
    case 'story': {
      const at = placeNow(s);
      if (at >= 0) tellStory(s, '', at);
      return;
    }
    case 'meet': {
      const n = Number(String(slots.stranger ?? '').slice(2));
      if (String(slots.stranger ?? '').startsWith('#p')) meet(s, n, 'bar');
      return;
    }
    case 'trustHere': {
      const a = String(slots.contact ?? '').startsWith('#p') ? contactOf(s, Number(String(slots.contact).slice(2))) : null;
      if (a) moveTrust(s, a, fx.n, fx.n > 0);
      return;
    }
    case 'wreckWord': {
      const ref = String(slots.ship ?? '');
      const sh = ref.startsWith('#s') ? s.sector.ships[Number(ref.slice(2))] : undefined;
      if (sh?.wreck) keep(s, { id: s.nextId++, t: s.time, place: placeNow(s), via: 'crew', source: '', told: 'true', claim: { k: 'wreck', ship: sh.id, system: sh.wreck.system }, from: s.time, entry: sh.lostEntry, checked: '' });
      return;
    }
    case 'sacks': {
      // From the biggest bag; one emptied is mail lost, settled so on delivery (SPEC 7.6).
      const bag = biggestBag(s);
      if (bag) bag.n = Math.max(0, bag.n + fx.n);
      s.ship.mail = s.ship.mail.filter((b) => b.n > 0);
      return;
    }
    case 'postName': {
      const at = biggestBag(s)?.from ?? placeNow(s);
      if (at >= 0) moveName(s, postOf(s, at), fx.n);
      return;
    }
    case 'tip': {
      const at = placeNow(s);
      const owner = at >= 0 ? s.sector.places[at]!.owner : -1;
      if (owner >= 0 && !s.law.tips.includes(owner)) s.law.tips.push(owner);
      return;
    }
    case 'fault': {
      const c = part(s, fx.part);
      if (c.fault) return;
      // An event's fault (SPEC 14.1) names a fixture of the part like any other (SPEC 8.2).
      const plan = planOf(s);
      const fxs = fixturesOf(plan, fx.part);
      const at = fxs.find((f) => !f.external && f.use.length > 0) ?? fxs[0];
      raiseFault(s, plan, c, 'event', at?.id ?? '', fx.part === 'hull' ? (hullSkin(plan)[0] ?? -1) : -1);
      c.fault!.need = FAULT.repairDs * 10;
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
    const pass = nextInt(streamFor(s, e.where === 'transit' ? 'transit' : 'port'), 100) < checkChance(s, c.check, now.cast);
    addLog(s, pass ? 'log.checkPass' : 'log.checkFail', { chance: now.odds[i]!, skill: `@skill.${c.check.skill}` });
    learnFromCheck(s, roller(s, c.check, now.cast), c.check.skill, c.check.difficulty, pass);
    if (!pass) fx = c.fail ?? [];
  }
  if (c.crosses) for (const p of crewOf(s)) if (p.crew!.lines.some((l) => l.id === c.crosses)) crossLine(s, p, c.crosses!);
  for (const f of fx) apply(s, f, now.slots, now.cast, now);
  return true;
}
