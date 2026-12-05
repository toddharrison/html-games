// Way stations (SPEC 10.10, Q63): a bunker moored half way over every charted lane, where the fleet's hulls
// (sim/fleet.ts) and the captain take fuel, dear, as anything hauled out there is. A course plotted to call
// there needs a tank for the longest stretch between bunkers, not the whole way. Under way she comes
// alongside for `FLEET.bunkerStop` hours; the keeper's chit waits to be signed (cash, by the unit, or none).

import { BASE_PRICE, FUEL_UNIT, FUEL_UNITS_PER_TON } from '../content/economy.ts';
import { FLEET } from '../content/fleet.ts';
import { CLASSES } from '../content/ships/classes.ts';
import { HOUR } from '../content/tuning.ts';
import type { Route } from './course.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import type { GameState } from './state.ts';

/** A unit of fuel at a way station. */
export function wayPrice(): number {
  return Math.ceil((BASE_PRICE.fuel * FLEET.wayFuelPercent) / (100 * FUEL_UNITS_PER_TON));
}

/** The lanes a route crosses, in order: a way station on each. */
export function wayLanes(route: Route): number[] {
  return FLEET.wayStations ? route.legs.filter((l) => l.kind === 'lane').map((l) => l.lane) : [];
}

/** The hours between bunkers on a route calling at every way station: the lanes' halves split the way. */
export function stretchHours(route: Route): number[] {
  const out: number[] = [0];
  for (const leg of route.legs) {
    if (leg.kind === 'lane' && FLEET.wayStations) {
      const half = Math.floor(leg.hours / 2);
      out[out.length - 1]! += half;
      out.push(leg.hours - half);
    } else out[out.length - 1]! += leg.hours;
  }
  return out;
}

/** Where on a flight's progress (0 to `need`) each way station lies, with its lane. */
export function stopsOn(route: Route, need: number): { at: number; lane: number }[] {
  const out: { at: number; lane: number }[] = [];
  const per = Math.floor(need / Math.max(1, 2 * route.hours));
  let before = 0;
  for (const leg of route.legs) {
    if (leg.kind === 'lane' && FLEET.wayStations) out.push({ at: per * (2 * before + leg.hours), lane: leg.lane });
    before += leg.hours;
  }
  return out;
}

/** Is she alongside a way station, and on which lane? */
export function alongside(s: GameState): number {
  return s.flight?.along?.lane ?? -1;
}

/** Come alongside (SPEC 10.10): the way is off her, the lapse stops, and the chit waits. */
export function comeAlongside(s: GameState, lane: number): void {
  const f = s.flight!;
  f.along = { lane, left: FLEET.bunkerStop * HOUR, chit: true };
  s.wait = null;
  s.clock.pace = 'action';
  s.clock.paused = true;
  if (s.plan) s.plan.broken = true;
  s.tally.wayStops = (s.tally.wayStops ?? 0) + 1;
  addLog(s, 'log.way.alongside', laneSlots(s, lane));
  s.saveMarks++;
}

/** Time alongside: nothing until the chit is answered, then the hours, then she casts off. */
export function alongsideStep(s: GameState, dt: number): void {
  const a = s.flight?.along;
  if (!a || a.chit) return;
  a.left -= dt;
  if (a.left > 0) return;
  delete s.flight!.along;
  addLog(s, 'log.way.castOff', laneSlots(s, a.lane));
}

/** The two systems a lane joins, for the text. */
export function laneSlots(s: GameState, lane: number): { a: string; b: string } {
  const l = s.sector.lanes[lane]!;
  return { a: `#y${l.a}`, b: `#y${l.b}` };
}

/** The keeper's chit (SPEC 10.10): the price a unit, what she has, the room in the tank, and what the cash runs to. */
export function wayOffer(s: GameState): { lane: number; price: number; aboard: number; tank: number; room: number; afford: number } | null {
  const a = s.flight?.along;
  if (!a || !a.chit) return null;
  const tank = CLASSES[s.setup.applicant.shipClass].tank;
  const aboard = Math.floor(s.ship.fuel / FUEL_UNIT);
  const room = Math.max(0, tank - Math.ceil(s.ship.fuel / FUEL_UNIT));
  const price = wayPrice();
  return { lane: a.lane, price, aboard, tank, room, afford: Math.min(room, Math.max(0, Math.floor(s.money / price))) };
}

/** Sign the chit for `units` (none is an answer): cash on the barrel, no more than the tank holds. */
export function wayFuel(s: GameState, units: number): boolean {
  const o = wayOffer(s);
  if (!o || !Number.isInteger(units) || units < 0 || units > o.afford) return false;
  if (units > 0) {
    spend(s, 'fuel', units * o.price);
    s.ship.fuel += units * FUEL_UNIT;
    addLog(s, 'log.way.bunkered', { n: units, sum: units * o.price });
  } else addLog(s, 'log.way.none');
  s.flight!.along!.chit = false;
  s.saveMarks++;
  return true;
}
