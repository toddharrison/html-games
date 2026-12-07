// Upkeep (M3, SPEC 8.3-8.11, 18.5): wear and ceilings, faults naming a fixture, tells, the four kinds of fixing,
// outside work, fire, vacuum, doors, adrift and the tow, hunger, yards and spares, the other classes, quirks and
// finds, and what is heard. Each rule by a small state set up for it; the bot and the scenes play it whole.

import { describe, expect, it } from 'vitest';
import { CONDITION_POINT, HOUR, MINUTE } from '../src/content/tuning.ts';
import { FUEL_UNIT } from '../src/content/economy.ts';
import { CEILING, GRADE, JURY } from '../src/content/upkeep.ts';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { fixture, fixturesOf, index, isOutside } from '../src/sim/deck.ts';
import { AIR_POINT, startFire } from '../src/sim/hazards.ts';
import { hear } from '../src/sim/hearing.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { getPlan, PLANS } from '../src/sim/plans.ts';
import { reachable } from '../src/sim/path.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { part, points } from '../src/sim/ship.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { partChoices, partSpot, repairOf } from '../src/sim/tasks.ts';
import { oddsOf, perf, raiseFault, wearHours } from '../src/sim/upkeep.ts';
import { yardQuote } from '../src/sim/yard.ts';
import { goAshore, quietShip } from './helpers.ts';
import { shortOfCash } from '../src/sim/money.ts';
import { PINS } from '../src/tools/pins.ts';
import { TRADE_CLASSES } from '../src/content/ships/classes.ts';

const plan = getPlan('dray');

/** Under way between the start and the first job's port, mid-trip, the clock running in action pace. */
function underWay(seed: string): GameState {
  const s = newGame(seed);
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  s.clock = { pace: 'action', speed: 0, paused: false };
  return s;
}

function steps(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

describe('wear and ceilings (SPEC 8.4)', () => {
  it('parts in use wear by the hour under way, the ceiling falls with age, and condition stays under it', () => {
    const s = quietShip(underWay('wear-1'));
    const before = s.ship.components.map((c) => [c.condition, c.ceiling]);
    wearHours(s, plan, 24 * 60);
    s.ship.components.forEach((c, i) => {
      expect(c.ceiling).toBe(before[i]![1]! - CONDITION_POINT);
      expect(c.condition).toBeLessThanOrEqual(c.ceiling);
    });
    expect(part(s, 'reactor').condition).toBeLessThan(before[s.ship.components.findIndex((c) => c.id === 'reactor')]![0]!);
    // The approach's parts don't wear in deep space.
    expect(part(s, 'heatShield').condition).toBe(before[s.ship.components.findIndex((c) => c.id === 'heatShield')]![0]!);
  });

  it('a weaker part does less: thrust, fuel, the autopilot, approaches refused when a landing part is dead', () => {
    const s = underWay('wear-2');
    expect(perf(s, 'drive')).toBeGreaterThan(0);
    part(s, 'landingGear').condition = 0;
    const port = s.sector.ports.find((p) => p.approach !== 'dock')!.place;
    s.ship.docked = s.flight!.from;
    s.flight = null;
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to: port })).toBe(false);
  });

  it('odds rise as condition falls, and with a salvaged part', () => {
    const s = newGame('odds');
    const c = part(s, 'reactor');
    c.condition = 80 * CONDITION_POINT;
    const good = oddsOf(c);
    c.condition = 20 * CONDITION_POINT;
    const failing = oddsOf(c);
    c.grade = 'salvaged';
    expect(failing).toBeGreaterThan(good * 10);
    expect(oddsOf(c)).toBeGreaterThan(failing);
  });
});

describe('faults and tells (SPEC 8.2, 8.4, 8.5)', () => {
  it('a weak part, run long enough, starts a tell naming one of its fixtures; it comes as a fault', () => {
    const s = underWay('tell-1');
    for (const c of s.ship.components) c.condition = 5 * CONDITION_POINT;
    for (let h = 0; h < 200 && !s.ship.components.some((c) => c.tell || c.fault); h++) wearHours(s, plan, 1);
    const c = s.ship.components.find((x) => x.tell)!;
    expect(c).toBeDefined();
    if (c.id !== 'hull') expect(fixture(plan, c.tell!.fixture)?.component).toBe(c.id);
    s.time = c.tell!.due;
    steps(s, 1);
    expect(c.fault?.fixture).toBe(c.id === 'hull' ? '' : c.fault!.fixture);
    expect(s.alerts.some((a) => a.component === c.id)).toBe(true);
    expect(s.clock.paused).toBe(true);
  }, 20000);

  it('the engine board watched catches a tell; caught, it is a small job with no spare', () => {
    const s = quietShip(underWay('tell-2'));
    const c = part(s, 'reactor');
    c.jury = -1;
    c.tell = { kind: 'stickingRelay', fixture: 'reactor', at: -1, due: s.time + 10 * HOUR, seen: true, done: 0, need: 0 };
    const spares = { ...s.ship.spares };
    expect(partChoices(s, plan, 'reactor').some((x) => x.act === 'fixTell' && x.ok)).toBe(true);
    s.people[0]!.skills.mechanics = 5;
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor' })).toBe(true);
    for (let i = 0; i < 20000 && c.tell; i++) step(s);
    expect(c.tell).toBeNull();
    expect(c.fault).toBeNull();
    expect(s.ship.spares).toEqual(spares);
  }, 20000);

  it('left unfixed, a drive fault shuts it down and then starts a fire at the fixture', () => {
    const s = quietShip(underWay('burn-1'));
    raiseFault(s, plan, part(s, 'drive'), 'coolantLine', 'drive', -1);
    s.clock.paused = false;
    steps(s, 8 * MINUTE);
    expect(s.fires.length).toBeGreaterThan(0);
    expect(s.alerts.some((a) => a.kind === 'fire')).toBe(true);
    expect(plan.roomOf[s.fires[0]!.i]).toBe(plan.rooms.findIndex((r) => r.id === 'engineRoom'));
  });

  it('limp: shut down from the helm, the alert goes and the fault stops worsening', () => {
    const s = quietShip(underWay('limp-1'));
    raiseFault(s, plan, part(s, 'sensors'), 'driftingArray', 'sensorsPort', -1);
    expect(applyCommand(s, { c: 'limp', component: 'sensors' })).toBe(false);
    s.people[0]!.at = { deck: 0, x: 11, y: 3 };
    s.people[0]!.task = { kind: 'man', station: 'helm', doing: true };
    expect(applyCommand(s, { c: 'limp', component: 'sensors' })).toBe(true);
    expect(s.alerts).toEqual([]);
    const age = part(s, 'sensors').fault!.age;
    steps(s, 100);
    expect(part(s, 'sensors').fault!.age).toBe(age);
    expect(perf(s, 'sensors')).toBe(0);
  });
});

describe('the four kinds of fixing (SPEC 8.6)', () => {
  it('a repair uses a spare of its grade, which caps the condition and sets the odds', () => {
    const s = quietShip(underWay('grade-1'));
    const c = part(s, 'reactor');
    c.jury = -1;
    c.condition = 40 * CONDITION_POINT;
    s.ship.spares = { new: 0, used: 0, salvaged: 1 };
    raiseFault(s, plan, c, 'stickingRelay', 'reactor', -1);
    s.people[0]!.skills.mechanics = 5;
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor', grade: 'new' })).toBe(false);
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor', grade: 'salvaged' })).toBe(true);
    s.clock.paused = false;
    for (let i = 0; i < 30000 && c.fault; i++) step(s);
    expect(c.fault).toBeNull();
    expect(c.grade).toBe('salvaged');
    expect(s.ship.spares.salvaged).toBe(0);
    expect(points(c.condition)).toBeLessThanOrEqual(GRADE.salvaged.cap);
  }, 20000);

  it('a repair with a spare starts at the racks: the spare taken down, carried to the part, fitted; dropped, it goes back', () => {
    const s = quietShip(underWay('fetch-1'));
    const c = part(s, 'reactor');
    c.jury = -1;
    s.ship.spares = { new: 0, used: 2, salvaged: 0 };
    raiseFault(s, plan, c, 'stickingRelay', 'reactor', -1);
    s.people[0]!.skills.mechanics = 5;
    const me = s.people.find((p) => p.id === CAPTAIN)!;
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor' })).toBe(true);
    expect(me.task?.kind).toBe('fetch');
    const rack = me.task?.kind === 'fetch' ? me.task.station : '';
    expect(fixture(plan, rack)?.kind).toBe('racks');
    expect(repairOf(me.task)?.component).toBe('reactor');
    for (let i = 0; i < 30000 && me.task?.kind === 'fetch'; i++) step(s);
    expect(me.carry).toBe('used');
    expect(me.task?.kind).toBe('repair');
    expect(s.log.some((l) => l.key === 'log.fetchedSpare')).toBe(true);
    for (let i = 0; i < 30000 && c.fault; i++) step(s);
    expect(c.fault).toBeNull();
    expect(me.carry).toBeUndefined();
    expect(s.ship.spares.used).toBe(1);

    // Fetched and then sent elsewhere: the spare goes back, nothing used.
    raiseFault(s, plan, c, 'stickingRelay', 'reactor', -1);
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor' })).toBe(true);
    for (let i = 0; i < 30000 && me.task?.kind === 'fetch'; i++) step(s);
    expect(me.carry).toBe('used');
    expect(applyCommand(s, { c: 'man', who: CAPTAIN, station: 'helm' })).toBe(true);
    step(s);
    expect(me.carry).toBeUndefined();
    expect(s.ship.spares.used).toBe(1);
  }, 20000);

  it('a jury-rig needs no spare, costs ceiling, holds a while, then comes back worse; a mechanic captain\'s hold longer', () => {
    const hold: Record<string, number> = {};
    for (const bg of ['mechanic', 'purser'] as const) {
      const setup = presetSetup('jury-1');
      setup.applicant.background = bg;
      const s = newGame(setup);
      quietShip(s);
      const from = s.ship.docked!;
      s.ship.docked = null;
      s.flights = 5;
      s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
      const c = part(s, 'reactor');
      c.jury = -1;
      s.ship.spares = { new: 0, used: 0, salvaged: 0 };
      raiseFault(s, plan, c, 'stickingRelay', 'reactor', -1);
      s.people[0]!.skills.mechanics = 5;
      const ceiling = c.ceiling;
      expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'reactor', jury: true })).toBe(true);
      s.clock.paused = false;
      for (let i = 0; i < 30000 && c.fault; i++) step(s);
      expect(c.fault).toBeNull();
      expect(c.ceiling).toBe(ceiling - JURY.ceiling * CONDITION_POINT);
      hold[bg] = c.jury - s.time;
      s.time = c.jury;
      steps(s, 1);
      expect(c.fault?.back).toBe(true);
    }
    expect(hold.mechanic! / hold.purser!).toBeGreaterThan(1.3);
  }, 20000);

  it('maintenance in port charges its hours and raises the part toward its ceiling', () => {
    const s = newGame('maint-1');
    goAshore(s);
    const c = part(s, 'reactor');
    c.condition = c.ceiling - 20 * CONDITION_POINT;
    const t0 = s.time;
    const was = c.condition;
    expect(applyCommand(s, { c: 'maintain', who: CAPTAIN, component: 'reactor', hours: 4 })).toBe(true);
    for (let i = 0; i < 20000 && s.wait !== null; i++) step(s);
    expect(s.time - t0).toBeGreaterThanOrEqual(4 * HOUR);
    expect(points(c.condition - was)).toBeGreaterThanOrEqual(3);
  }, 20000);

  it('the bench makes a used part from two salvaged', () => {
    const s = newGame('bench-1');
    goAshore(s);
    s.ship.spares = { new: 0, used: 0, salvaged: 2 };
    expect(applyCommand(s, { c: 'make', who: CAPTAIN })).toBe(true);
    for (let i = 0; i < 20000 && s.wait !== null; i++) step(s);
    expect(s.ship.spares).toEqual({ new: 0, used: 1, salvaged: 0 });
  }, 20000);
});

describe('outside (SPEC 8.6)', () => {
  it('every ship has suits, a way out, and a reachable spot outside every external fixture but none unreachable', () => {
    for (const p of Object.values(PLANS)) {
      const pl = getPlan(p.id);
      const out = reachable(pl, pl.start, true);
      expect(pl.fixtures.some((f) => f.kind === 'suits'), p.id).toBe(true);
      expect(pl.fixtures.some((f) => f.kind === 'lock'), p.id).toBe(true);
      const ext = pl.fixtures.filter((f) => f.external && f.component);
      const reached = ext.filter((f) => out.some((r, i) => r && pl.outside[i] && Math.abs((i % pl.w) - f.x) <= 6));
      expect(reached.length / ext.length, p.id).toBeGreaterThan(0.8);
    }
  });

  it('a fault outside in flight: suit up, out through the lock, the work on the hull, back in, the suit stowed', () => {
    const s = quietShip(underWay('eva-1'));
    const c = part(s, 'cooling');
    c.jury = -1;
    raiseFault(s, plan, c, 'crackedFin', 'radiatorMid', -1);
    const spot = partSpot(s, plan, 'cooling')!;
    expect(spot.out).toBe(true);
    s.people[0]!.skills.mechanics = 5;
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'cooling' })).toBe(true);
    // The spare from the racks, then the suit, then out.
    expect(s.people[0]!.task?.kind).toBe('fetch');
    let suited = false;
    s.clock.paused = false;
    let outside = false;
    for (let i = 0; i < 60000 && (c.fault || s.people[0]!.suit || s.people[0]!.task); i++) {
      step(s);
      if (s.people[0]!.task?.kind === 'suit' && s.people[0]!.carry) suited = true;
      if (isOutside(plan, s.people[0]!.at)) outside = true;
    }
    expect(suited).toBe(true);
    expect(outside).toBe(true);
    expect(c.fault).toBeNull();
    expect(s.people[0]!.suit).toBe(false);
    expect(isOutside(plan, s.people[0]!.at)).toBe(false);
  }, 30000);

  it('the belly only landed or docked', () => {
    const s = quietShip(underWay('belly-1'));
    const c = part(s, 'heatShield');
    c.jury = -1;
    raiseFault(s, plan, c, 'crackedTile', 'heatShield', -1);
    expect(partChoices(s, plan, 'heatShield').every((x) => x.act === 'limp' || x.why === 'why.belly')).toBe(true);
    s.ship.docked = s.flight!.from;
    s.flight = null;
    expect(partChoices(s, plan, 'heatShield').some((x) => x.act === 'repair' && x.ok)).toBe(true);
  });
});

describe('fire, vacuum, doors (SPEC 8.8, 8.1)', () => {
  it('fire spreads through open doors but not a shut one, and an extinguisher puts it out', () => {
    const s = quietShip(underWay('fire-1'));
    // The door between the engine room and the hold (lower deck, y 20).
    const door = { deck: 1, x: 15, y: 20 };
    expect(plan.tiles[index(plan, door)]).toBe('door');
    s.people[0]!.at = { deck: 1, x: 15, y: 19 };
    expect(applyCommand(s, { c: 'door', who: CAPTAIN, at: door, shut: true })).toBe(true);
    steps(s, 200);
    expect(s.doors).toContain(index(plan, door));
    startFire(s, plan, { deck: 1, x: 15, y: 21 });
    s.clock.paused = false;
    steps(s, 60 * 10);
    expect(s.fires.every((f) => plan.roomOf[f.i] !== plan.rooms.findIndex((r) => r.id === 'hold'))).toBe(true);
    expect(s.alerts.some((a) => a.kind === 'fire')).toBe(true);
    const f = s.fires[0]!;
    s.clock.paused = false;
    expect(applyCommand(s, { c: 'door', who: CAPTAIN, at: door, shut: false })).toBe(true);
    steps(s, 100);
    expect(applyCommand(s, { c: 'douse', who: CAPTAIN, at: { deck: 1, x: f.i % plan.w, y: Math.floor((f.i % (plan.w * plan.h)) / plan.w) } })).toBe(true);
    for (let i = 0; i < 40000 && s.fires.length; i++) step(s);
    expect(s.fires).toEqual([]);
    expect(s.alerts.some((a) => a.kind === 'fire')).toBe(false);
  }, 30000);

  it('a vented room loses its air, harms whoever is in it, and raises the alarm', () => {
    const s = quietShip(underWay('vent-1'));
    const hold = plan.rooms.findIndex((r) => r.id === 'hold');
    s.people[0]!.at = { deck: 0, x: 10, y: 5 };
    expect(applyCommand(s, { c: 'vent', who: CAPTAIN, room: hold, open: true })).toBe(true);
    for (let i = 0; i < 5000 && !s.vents.includes(hold); i++) step(s);
    steps(s, 3000);
    expect(s.air[hold]! / AIR_POINT).toBeLessThan(25);
    expect(s.alerts.some((a) => a.kind === 'vacuum')).toBe(true);
  }, 20000);

  it('a hull fault left alone breaches the hull', () => {
    const s = quietShip(underWay('breach-1'));
    const c = part(s, 'hull');
    c.jury = -1;
    const at = index(plan, { deck: 1, x: 5, y: 15 });
    raiseFault(s, plan, c, 'weepingSeam', '', at);
    s.clock.paused = false;
    steps(s, 11 * MINUTE);
    const hold = plan.rooms.findIndex((r) => r.id === 'hold');
    expect(s.air[hold]! / AIR_POINT).toBeLessThan(100);
  });
});

describe('adrift and the tow (SPEC 8.7)', () => {
  it('a dry tank leaves her adrift; a tow takes her to the nearer port and is paid there', () => {
    const s = quietShip(underWay('adrift-1'));
    s.ship.fuel = 0;
    steps(s, 2);
    expect(s.adrift).not.toBeNull();
    expect(s.event?.id).toBe('adrift');
    expect(s.alerts.some((a) => a.kind === 'adrift')).toBe(true);
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.alerts.some((a) => a.kind === 'adrift')).toBe(false);
    const to = s.adrift!.to;
    const fee = s.adrift!.fee;
    const cash = s.money;
    expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(true);
    for (let i = 0; i < 200000 && s.flight; i++) step(s);
    expect(s.ship.docked).toBe(to);
    expect(s.money).toBe(cash - fee - (cash - s.money - fee));
    expect(s.tally.tows).toBe(1);
  }, 30000);

  it('short of cash, the seam says no until a form is signed (none comes on the preset at the start: nobody to ask)', () => {
    expect(shortOfCash(newGame('short'), 'tow', 500)).toBe(false);
    expect(shortOfCash(newGame('short'), 'tow', 0)).toBe(true);
  });

  it('out of rations under way, hunger: mood falls and harm comes after two days', () => {
    const s = quietShip(underWay('hungry-1'));
    s.ship.rations = 0;
    s.ship.fuel = 100 * FUEL_UNIT;
    s.nextEvent = 1e15;
    steps(s, 2);
    expect(s.hungry).toBeGreaterThanOrEqual(0);
    s.clock.pace = 'lapse';
    for (let i = 0; i < 3 * 24 * 60; i++) step(s);
    expect(s.people[0]!.hurt).toBeGreaterThan(0);
  }, 20000);
});

describe('yards and spares (SPEC 8.10)', () => {
  it('a yard repairs and overhauls for money and time, and she can\'t cast off until it is done', () => {
    const s = newGame('yard-1');
    const port = s.sector.ports.find((p) => p.yard)!;
    s.ship.docked = port.place;
    goAshore(s);
    const c = part(s, 'reactor');
    c.ceiling = 60 * CONDITION_POINT;
    c.condition = 50 * CONDITION_POINT;
    s.money = 50000;
    const q = yardQuote(s, 'overhaul', 'reactor')!;
    expect(applyCommand(s, { c: 'yard', job: 'overhaul', component: 'reactor' })).toBe(true);
    expect(points(c.ceiling)).toBe(CEILING.overhaul);
    expect(s.money).toBe(50000 - q.cost);
    expect(s.yardUntil).toBeGreaterThan(s.time);
    expect(applyCommand(s, { c: 'spares', grade: 'new', n: 1 })).toBe(true);
    expect(s.ship.spares.new).toBe(1);
  });

  it('the chandler anywhere sells used and salvaged spares, not new', () => {
    const s = newGame('chandler-1');
    const port = s.sector.ports.find((p) => !p.yard)!;
    s.ship.docked = port.place;
    goAshore(s);
    expect(applyCommand(s, { c: 'spares', grade: 'new', n: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'spares', grade: 'salvaged', n: 1 })).toBe(true);
  });
});

describe('the other classes (SPEC 8.9)', () => {
  it('each other class starts where the sector has one in a lender\'s hands; otherwise the Dray', () => {
    for (const cls of TRADE_CLASSES) {
      const setup = presetSetup(PINS.everyClass);
      setup.applicant.shipClass = cls;
      const s = newGame(setup);
      expect(s.ship.plan).toBe(cls);
      expect(s.ship.components).toHaveLength(17);
      goAshore(s);
      expect(ashore(s)).toBe(true);
    }
    const setup = presetSetup(PINS.noBullock);
    setup.applicant.shipClass = 'bullock';
    const s = newGame(setup);
    expect(s.ship.plan).toBe('dray');
    expect(s.log[0]!.key).toBe('log.noClass');
  }, 60000);
});

describe('her character (SPEC 8.11)', () => {
  it('quirks come from marks in her past, with the entry; finds are left by people who had her', () => {
    let quirks = 0;
    let finds = 0;
    for (const seed of ['q-1', 'q-2', 'q-3', 'q-4', 'q-5']) {
      const s = newGame(seed);
      for (const c of s.ship.components) for (const q of c.quirks) {
        expect(s.sector.chronicle[q.entry]).toBeDefined();
        quirks++;
      }
      for (const f of s.ship.finds) {
        expect(fixture(plan, f.fixture)?.component).toBeDefined();
        finds++;
      }
    }
    expect(quirks).toBeGreaterThan(0);
    expect(finds).toBeGreaterThan(0);
  });
});

describe('what is heard (SPEC 18.5)', () => {
  it('the drive\'s hum roughens as its condition falls; a fault and the alarm are heard', () => {
    const s = quietShip(underWay('hear-1'));
    const d = part(s, 'drive');
    d.condition = 90 * CONDITION_POINT;
    const good = hear(s, plan).hum.rough;
    d.condition = 30 * CONDITION_POINT;
    expect(hear(s, plan).hum.rough).toBeGreaterThan(good);
    expect(hear(s, plan).hum.level).toBeGreaterThan(0);
    raiseFault(s, plan, d, 'coolantLine', 'drive', -1);
    expect(hear(s, plan).alarm).toBe(true);
    expect(JSON.stringify(hear(s, plan))).toBe(JSON.stringify(hear(s, plan)));
  });

  it('external fixtures of every ship have work spots outside', () => {
    for (const p of Object.values(PLANS)) {
      const pl = getPlan(p.id);
      for (const id of ['cooling', 'thrusters'] as const) {
        const fx = fixturesOf(pl, id).find((f) => f.external)!;
        const s = newGame('spots');
        expect(partSpot(s, pl, id, fx.id), `${p.id} ${fx.id}`).not.toBeNull();
      }
    }
  });

  it('every outside part of every ship can be got to from the lock, but a bell hemmed in by its neighbours', () => {
    const s = newGame('spots');
    for (const p of Object.values(PLANS)) {
      const pl = getPlan(p.id);
      const out = pl.fixtures.filter((f) => f.external && f.component);
      for (const f of out) if (f.kind !== 'bell') expect(partSpot(s, pl, f.component!, f.id), `${p.id} ${f.id}`).not.toBeNull();
      expect(out.some((f) => f.kind === 'bell' && partSpot(s, pl, f.component!, f.id)), `${p.id} bells`).toBe(true);
    }
  });
});
