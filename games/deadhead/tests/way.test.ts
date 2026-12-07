// Way stations (SPEC 10.10): a bunker half way over each lane; a course plotted to call there; alongside, the
// keeper's chit; the fuel by the stretch; raiders sheering off under its lamps.

import { afterEach, describe, expect, it } from 'vitest';
import { FUEL_UNIT } from '../src/content/economy.ts';
import { FLEET } from '../src/content/fleet.ts';
import { CLASSES } from '../src/content/ships/classes.ts';
import { HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { courseRefused, estimate, fuelToRun, routeBetween, shipClass } from '../src/sim/course.ts';
import { progressRate, timeToRun } from '../src/sim/flight.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Contact, GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { stopsOn, stretchHours, wayFuel, wayLanes, wayOffer, wayPrice } from '../src/sim/way.ts';
import { player } from '../src/tools/play.ts';
import { playScene } from '../src/tools/scenes.ts';
import { goAshore } from './helpers.ts';
import { PINS } from '../src/tools/pins.ts';

const TANK = CLASSES.dray.tank;
afterEach(() => {
  CLASSES.dray.tank = TANK;
  FLEET.wayStations = true;
});

/** A new run docked, and the nearest port in another system. */
function over(seed = PINS.scene): { s: GameState; here: number; to: number } {
  const s = newGame(seed);
  goAshore(s);
  const here = s.ship.docked!;
  const sys = s.sector.places[here]!.system;
  const to = s.sector.ports
    .map((p) => p.place)
    .filter((p) => s.sector.places[p]!.system !== sys && routeBetween(s.sector, here, p))
    .sort((a, b) => routeBetween(s.sector, here, a)!.hours - routeBetween(s.sector, here, b)!.hours || a - b)[0]!;
  return { s, here, to };
}

/** Alongside a way station, the chit unsigned (the scene), made once and copied. */
let made: string | null = null;
const alongside = (): GameState => {
  made ??= JSON.stringify(playScene('waystation', PINS.wayCall).state);
  return JSON.parse(made) as GameState;
};

describe('way stations on a course (SPEC 10.10)', () => {
  it('one half way over each lane: the stretches add up to the way, the stops lie in order along it', () => {
    const { s, here, to } = over();
    const r = routeBetween(s.sector, here, to)!;
    const lanes = wayLanes(r);
    expect(lanes.length).toBeGreaterThan(0);
    expect(lanes).toEqual(r.legs.filter((l) => l.kind === 'lane').map((l) => l.lane));
    const hours = stretchHours(r);
    expect(hours.length).toBe(lanes.length + 1);
    expect(hours.reduce((a, b) => a + b, 0)).toBe(r.hours);
    const need = 1_000_000_000;
    const stops = stopsOn(r, need);
    expect(stops.map((x) => x.lane)).toEqual(lanes);
    let last = 0;
    for (const x of stops) {
      expect(x.at).toBeGreaterThan(last);
      expect(x.at).toBeLessThan(need);
      last = x.at;
    }
    // The first lies its lane's half past whatever comes before it.
    const before = r.legs.slice(0, r.legs.findIndex((l) => l.kind === 'lane')).reduce((n, l) => n + l.hours, 0);
    const lane = r.legs.find((l) => l.kind === 'lane')!;
    expect(Math.abs(stops[0]!.at / need - (before + lane.hours / 2) / r.hours)).toBeLessThan(0.001);
    // A sector that keeps none has none.
    FLEET.wayStations = false;
    expect(wayLanes(r)).toEqual([]);
    expect(stretchHours(r)).toEqual([r.hours]);
  });

  it('calling, the fuel is reckoned by the stretch and the hours alongside are in the time', () => {
    const { s, here, to } = over();
    const plain = estimate(s, here, to, 'cruise')!;
    const call = estimate(s, here, to, 'cruise', undefined, true)!;
    expect(plain.stops).toBe(0);
    expect(plain.stretches).toEqual([plain.fuel]);
    expect(call.stops).toBe(wayLanes(call.route).length);
    expect(call.stretches.length).toBe(call.stops + 1);
    expect(call.fuel).toBe(call.stretches.reduce((a, b) => a + b, 0));
    // Rounded up a stretch at a time: never less than the whole way's, and hardly more.
    expect(call.fuel).toBeGreaterThanOrEqual(plain.fuel);
    expect(call.fuel).toBeLessThanOrEqual(plain.fuel + call.stops + 1);
    expect(Math.max(...call.stretches)).toBeLessThan(plain.fuel);
    expect(call.totalDs).toBe(plain.totalDs + call.stops * FLEET.bunkerStop * HOUR);
    expect(call.helmDs).toBe(plain.helmDs);
  });

  it('she may go with fuel to the first station and a tank for the longest stretch, not the whole way', () => {
    const { s, here, to } = over();
    const call = estimate(s, here, to, 'cruise', undefined, true)!;
    // Aboard: enough for the first stretch, not for the way.
    s.ship.fuel = call.stretches[0]! * FUEL_UNIT;
    expect(courseRefused(s, to, 'cruise')).toBe('why.fuelShort');
    expect(courseRefused(s, to, 'cruise', true)).toBeNull();
    s.ship.fuel = (call.stretches[0]! - 1) * FUEL_UNIT;
    expect(courseRefused(s, to, 'cruise', true)).toBe('why.fuelShort');
    // A tank too small for the longest stretch can't, whatever is aboard.
    s.ship.fuel = call.fuel * FUEL_UNIT;
    CLASSES.dray.tank = Math.max(...call.stretches) - 1;
    expect(shipClass(s).tank).toBe(CLASSES.dray.tank);
    expect(courseRefused(s, to, 'cruise', true)).toBe('why.tankShort');
  });

  it('the course keeps the call, and the helm casts off on it', () => {
    const { s, to } = over();
    expect(applyCommand(s, { c: 'plot', to, burn: 'cruise', stops: true })).toBe(true);
    expect(s.course).toEqual({ to, burn: 'cruise', stops: true });
    expect(applyCommand(s, { c: 'plot', to, burn: 'cruise' })).toBe(true);
    expect(s.course).toEqual({ to, burn: 'cruise' });
  });
});

describe('alongside a way station (SPEC 10.10)', () => {
  it('she comes alongside half way over: paused at action pace, the plan broken, no way on her, the chit waiting', { timeout: 30_000 }, () => {
    const s = alongside();
    const f = s.flight!;
    expect(f.along).toEqual({ lane: f.along!.lane, left: FLEET.bunkerStop * HOUR, chit: true });
    expect(f.stops).toBeUndefined();
    expect(s.clock.paused).toBe(true);
    expect(s.clock.pace).toBe('action');
    expect(s.plan?.broken).toBe(true);
    expect(s.tally.wayStops).toBe(1);
    expect(s.log.some((l) => l.key === 'log.way.alongside')).toBe(true);
    expect(progressRate(s)).toBe(0);
    expect(timeToRun(s)).toBeNull();
    // About half way: the lane is most of the trip.
    expect(f.done / f.need).toBeGreaterThan(0.3);
    expect(f.done / f.need).toBeLessThan(0.7);
    // Unsigned, nothing moves and nothing burns, however long she lies there.
    const was = { done: f.done, fuel: s.ship.fuel, left: f.along!.left };
    applyCommand(s, { c: 'pause', on: false });
    for (let i = 0; i < 3000; i++) step(s);
    expect(s.flight!.done).toBe(was.done);
    expect(s.ship.fuel).toBe(was.fuel);
    expect(s.flight!.along!.left).toBe(was.left);
  });

  it('the chit: the price, the tank\'s room, what the cash runs to; cash only, and none is an answer', { timeout: 30_000 }, () => {
    const s = alongside();
    const o = wayOffer(s)!;
    expect(o.price).toBe(wayPrice());
    expect(o.aboard).toBe(Math.floor(s.ship.fuel / FUEL_UNIT));
    expect(o.room).toBe(o.tank - Math.ceil(s.ship.fuel / FUEL_UNIT));
    expect(o.afford).toBe(Math.min(o.room, Math.floor(s.money / o.price)));
    const need = fuelToRun(s)!;
    expect(need.rest).toBeGreaterThan(0);
    expect(need.next).toBe(need.rest);
    expect(wayFuel(s, o.room + 1)).toBe(false);
    expect(wayFuel(s, -1)).toBe(false);
    const poor = alongside();
    poor.money = o.price * 3 + 1;
    expect(wayOffer(poor)!.afford).toBe(3);
    expect(wayFuel(poor, 4)).toBe(false);
    expect(wayFuel(poor, 3)).toBe(true);
    expect(poor.money).toBe(1);
    // Signed for ten.
    const money = s.money;
    const fuel = s.ship.fuel;
    const spent = s.tally.spent.fuel;
    expect(applyCommand(s, { c: 'wayFuel', units: 10 })).toBe(true);
    expect(s.money).toBe(money - 10 * o.price);
    expect(s.ship.fuel).toBe(fuel + 10 * FUEL_UNIT);
    expect(s.tally.spent.fuel).toBe(spent + 10 * o.price);
    expect(s.flight!.along!.chit).toBe(false);
    expect(wayOffer(s)).toBeNull();
    expect(applyCommand(s, { c: 'wayFuel', units: 1 })).toBe(false);
    // None: signed, nothing paid.
    const none = alongside();
    expect(applyCommand(none, { c: 'wayFuel', units: 0 })).toBe(true);
    expect(none.money).toBe(money);
    expect(none.log.some((l) => l.key === 'log.way.none')).toBe(true);
  });

  it('signed, she lies there her hours, casts off, and comes in where she was bound, the same every time', { timeout: 60_000 }, () => {
    const run = () => {
      const s = alongside();
      const to = s.flight!.to;
      const t = s.time;
      const p = player(s);
      p.carryOn(() => !s.flight?.along);
      const lay = s.time - t;
      const left = s.log.some((l) => l.key === 'log.way.castOff');
      p.carryOn(() => s.flight === null && s.wait === null);
      return { s, to, lay, left };
    };
    const a = run();
    expect(a.left).toBe(true);
    expect(a.lay).toBeGreaterThanOrEqual(FLEET.bunkerStop * HOUR);
    expect(a.lay).toBeLessThan((FLEET.bunkerStop + 1) * HOUR);
    expect(a.s.ship.docked).toBe(a.to);
    expect(a.s.log.some((l) => l.key === 'log.way.bunkered')).toBe(true);
    expect(a.s.tally.adrift).toBe(0);
    expect(hashValue(run().s)).toBe(hashValue(a.s));
  });

  it('a course not plotted to call passes the station by', { timeout: 60_000 }, () => {
    const { s, to } = over();
    const p = player(s);
    p.bunker(0);
    if (courseRefused(s, to, 'economy')) return;
    p.castOff(to, 'economy');
    expect(s.flight!.stops).toBeUndefined();
    p.carryOn(() => s.flight === null && s.wait === null);
    expect(s.ship.docked).toBe(to);
    expect(s.tally.wayStops ?? 0).toBe(0);
  });

  it('raiders and hunters sheer off under its lamps; the law doesn\'t', { timeout: 30_000 }, () => {
    const s = alongside();
    const contact = (kind: Contact['kind'], id: number): Contact => ({
      id, kind, who: kind === 'patrol' ? '#g0' : '#o0', head: -1, reason: -1, polity: kind === 'patrol' ? 0 : -1, loan: -1, cls: 'cutter', speed: 150,
      wants: 'board', range: 30_000, stage: 'closing', seen: true, known: true, hailed: -1, ran: false, t: s.time, until: s.time + 100 * HOUR, hull: -1,
    } as unknown as Contact);
    s.scope.contacts.push(contact('pirate', 9001), contact('hunter', 9002), contact('patrol', 9003));
    applyCommand(s, { c: 'pause', on: false });
    step(s);
    const stage = (id: number) => s.scope.contacts.find((c) => c.id === id)?.stage;
    expect(stage(9001) ?? 'gone').toBe('gone');
    expect(stage(9002) ?? 'gone').toBe('gone');
    expect(stage(9003)).not.toBe('gone');
    expect(s.log.filter((l) => l.key === 'log.contact.gone.station').length).toBe(2);
  });
});
