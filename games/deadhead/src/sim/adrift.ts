// Adrift (SPEC 8.7): under way with no thrust (the tank dry, the drive dead or shut down) she makes no way. It
// is an event chain, not an ending: the alert and the slip ("call for a tow" at a steep fee, or "wait for a
// passing ship"), then, waiting, a ship may come by and sell fuel or offer a cheaper tow. A tow takes her to
// the nearer port. Every can't-pay goes through `shortOfCash` (money.ts): the application for an advance comes
// by comms (SPEC 7.3; none with dead comms). Put away, or never come, the tow's fallback is the towing crew
// taking what cash and cargo there is, and putting her name about among lenders.

import { moment } from './moments.ts';
import { BASE_PRICE, DOCKING_DS, FUEL_UNIT, FUEL_UNITS_PER_TON } from '../content/economy.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { ADRIFT } from '../content/upkeep.ts';
import { FLEET } from '../content/fleet.ts';
import { whereNow } from './contacts.ts';
import { routeBetween, shipClass, wayRate } from './course.ts';
import { eventById, fire } from './events.ts';
import { addLog } from './log.ts';
import { shortOfCash, spend } from './money.ts';
import { creditName } from './credit.ts';
import { CREDIT } from '../content/credit.ts';
import { chance } from './rng.ts';
import type { GameState, Hull } from './state.ts';
import { hullMaster, hullName, hullOf, hullsNear, tugFor } from './fleet.ts';
import { driveThrust, perf } from './upkeep.ts';
import { inField } from './terrain.ts';

/** The port nearer by the way still to go: back where she came from, or on to where she was bound. */
function nearerPort(s: GameState): number {
  const f = s.flight!;
  return f.done * 2 < f.need ? f.from : f.to;
}

/** Hours at cruise to the nearer port from where she drifts. */
function hoursToNearer(s: GameState): number {
  const f = s.flight!;
  const r = routeBetween(s.sector, f.from, f.to);
  const total = r?.hours ?? 24;
  const share = f.done * 2 < f.need ? f.done : f.need - f.done;
  return Math.max(1, Math.ceil((total * share) / Math.max(1, f.need)));
}

/** The hull of the fleet making way on her water now that may heave to for her (SPEC 6.9.10): the lowest number, or null. */
export function passer(s: GameState): Hull | null {
  const at = whereNow(s);
  return (at ? hullsNear(s, at).find((h) => h.cls !== FLEET.tender) : null) ?? null;
}

/** A tow's fee (SPEC 8.7, tuning): a call-out and the hours of the trip, at `percent` (a passing ship's is cheaper). */
export function towFee(s: GameState, percent = 100): number {
  return Math.floor(((ADRIFT.base + ADRIFT.perHour * hoursToNearer(s)) * percent) / 100);
}

/** Fuel a passing ship sells: enough to reach the nearer port and a little more, and its price a unit. */
export function passingFuel(s: GameState): { units: number; price: number } {
  const f = s.flight!;
  const left = f.done * 2 < f.need ? f.done : f.need - f.done;
  const ds = Math.ceil(left / Math.max(1, wayRate(s, f.burn) * 100));
  const units = Math.ceil((ds * shipClass(s).fuelPerDay) / DAY) + ADRIFT.fuelSpare;
  return { units, price: Math.ceil((BASE_PRICE.fuel * ADRIFT.fuelPercent) / 100 / FUEL_UNITS_PER_TON) };
}

/** Can she call anyone (SPEC 8.3: comms; 5.10.5: not from inside a dead star's field)? */
export function canCall(s: GameState): boolean {
  return perf(s, 'comms') > 0 && !inField(s);
}

/** Each step time moves under way: adrift begins, ends, the tow comes, a ship passes. */
export function adriftStep(s: GameState, dt: number): void {
  const f = s.flight;
  const a = s.adrift;
  if (!f) {
    if (a && a.tow !== -2) s.adrift = null;
    return;
  }
  if (f.stage !== 'way') return;
  if (!a) {
    if (driveThrust(s) > 0) return;
    s.adrift = { since: s.time, tow: -1, fee: towFee(s), to: nearerPort(s), asked: false, offered: false };
    s.tally.adrift++;
    moment(s, 'moment.adrift', { from: `#l${f.from}`, to: `#l${f.to}` });
    s.alerts.push({ id: s.nextId++, kind: 'adrift', component: null, room: -1 });
    s.clock.pace = 'action';
    s.clock.paused = true;
    if (s.plan) s.plan.broken = true;
    addLog(s, s.ship.fuel <= 0 ? 'log.adriftDry' : 'log.adrift');
    const e = eventById('adrift');
    if (e && !s.event) fire(s, e);
    return;
  }
  if (a.tow >= 0 && s.time >= a.tow) {
    // The tow is here: under tow to the nearer port, docking there.
    a.tow = -2;
    f.to = a.to;
    f.done = f.need;
    f.stage = 'dock';
    f.stageLeft = DOCKING_DS;
    s.alerts = s.alerts.filter((x) => x.kind !== 'adrift');
    const tug = a.tug === undefined ? null : hullOf(s, a.tug);
    addLog(s, tug ? 'log.towedBy' : 'log.towed', { place: `#l${a.to}`, ship: tug ? hullName(s, tug) : '' });
    return;
  }
  if (a.tow < 0 && driveThrust(s) > 0) {
    s.adrift = null;
    s.alerts = s.alerts.filter((x) => x.kind !== 'adrift');
    addLog(s, 'log.makingWay');
    return;
  }
  // Waiting, a ship may come by (SPEC 8.7), each hour.
  const hours = Math.floor((s.time + dt) / HOUR) - Math.floor(s.time / HOUR);
  if (hours > 0 && a.asked && a.tow < 0 && !s.event && chance(s.rng['events.transit'], ADRIFT.passing, 100)) {
    // Only a hull that is there (SPEC 6.9.10): one of the fleet making way on her water.
    const e = passer(s) ? eventById('passingShip') : null;
    if (e) fire(s, e);
  }
}

/**
 * The slip's answers (SPEC 8.7). A tow called comes in a few hours and half the trip. Its fee is more than the
 * cash: the application for an advance comes by comms, once a tow (SPEC 7.3).
 */
export function callTow(s: GameState, percent: number): void {
  const a = s.adrift;
  if (!a || !s.flight) return;
  a.asked = true;
  a.fee = towFee(s, percent);
  a.to = nearerPort(s);
  s.tally.tows++;
  s.alerts = s.alerts.filter((x) => x.kind !== 'adrift');
  // The tow she calls is a yard's tug (SPEC 8.9.1): the nearest Mule in her berth, out of it until she is back.
  // A passing ship's tow is the passing ship's. The hours are 8.8's, whichever yard she comes from (Q78: her real
  // passage was tried, 6.9.10, and the nearest free Mule was at times weeks off).
  const tug = percent >= 100 ? tugFor(s, a.to) : null;
  const near = hoursToNearer(s);
  const out = ADRIFT.hours + Math.ceil(near / 2);
  a.tow = s.time + out * HOUR;
  delete a.tug;
  if (tug) {
    a.tug = tug.id;
    tug.out = a.tow + near * HOUR;
    addLog(s, 'log.towCalledTug', { fee: a.fee, place: `#l${a.to}`, ship: hullName(s, tug), master: hullMaster(s, tug), from: `#l${tug.at}`, hours: out });
  } else addLog(s, 'log.towCalled', { fee: a.fee, place: `#l${a.to}` });
  if (a.fee > s.money && !a.offered) {
    a.offered = true;
    shortOfCash(s, 'tow', a.fee - s.money);
  }
}

export function waitAdrift(s: GameState): void {
  if (!s.adrift) return;
  s.adrift.asked = true;
  s.alerts = s.alerts.filter((x) => x.kind !== 'adrift');
  addLog(s, 'log.adriftWait');
}

/**
 * Buy a passing ship's fuel: all she offers. Short, the application comes by comms while the ship stands by
 * (`ask`), and the fuel is bought when it is signed; put away (or with no form), as much as the cash runs to.
 */
export function buyPassingFuel(s: GameState, ask = true): void {
  if (!s.adrift || !s.flight) return;
  const o = passingFuel(s);
  let units = o.units;
  if (units * o.price > s.money) {
    if (ask && !shortOfCash(s, 'fuel', units * o.price - s.money, { k: 'passingFuel' }) && s.credit.form) return;
    units = Math.min(units, Math.max(0, Math.floor(s.money / o.price)));
  }
  if (units <= 0) return;
  spend(s, 'fuel', units * o.price);
  s.ship.fuel += units * FUEL_UNIT;
  addLog(s, 'log.fuelBought', { units, cost: units * o.price });
}

/**
 * Docked after a tow: the fee. Short (the application, which came by comms when the tow was called, put away or
 * never come), the towing crew take the cash there is and her own cargo for the rest, and put her name about:
 * her name with lenders falls (SPEC 8.7, 7.3, provisional).
 */
export function settleTow(s: GameState): void {
  const a = s.adrift;
  if (!a || a.tow !== -2) return;
  s.adrift = null;
  if (s.money >= a.fee) {
    spend(s, 'upkeep', a.fee);
    addLog(s, 'log.towPaid', { fee: a.fee });
    return;
  }
  const cash = Math.max(0, s.money);
  if (cash > 0) spend(s, 'upkeep', cash);
  const own = s.ship.cargo.filter((l) => l.job < 0);
  s.ship.cargo = s.ship.cargo.filter((l) => l.job >= 0);
  creditName(s, CREDIT.name.tow);
  addLog(s, own.length ? 'log.towTookCargo' : 'log.towTookCash', { fee: a.fee, cash, tons: own.reduce((n, l) => n + l.tons, 0) });
}
