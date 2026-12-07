// A refit at a yard (SPEC 8.12): a list of changes drawn on her own plan, the yard's rules over the plan checks,
// the estimate by what differs, the command, and the save settled onto the new plan.

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FIT, FIXED_KINDS, PATTERNS, REFIT } from '../src/content/refit.ts';
import { CLASSES, OWN_CLASSES } from '../src/content/ships/classes.ts';
import type { FixtureKind } from '../src/content/ships/format.ts';
import { TEXT } from '../src/content/text/text.ts';
import { HOUR } from '../src/content/tuning.ts';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { courseRefused, shipClass } from '../src/sim/course.ts';
import { berthSpots, captainBed, crewOf } from '../src/sim/crew.ts';
import { index } from '../src/sim/deck.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import { checkPlan } from '../src/sim/plan.ts';
import { CARRIED, getPlan, measure, ownPlan, planOf, statsOf } from '../src/sim/plans.ts';
import { drawRefit, planRefit, refitRefused, skinOf, turned } from '../src/sim/refit.ts';
import type { GameState, RefitChange } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { crewed, goAshore, quietShip } from './helpers.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A Dray ashore at a yard with money, `hands` signed on. */
function atYard(hands = 0): GameState {
  const s = hands > 0 ? crewed('refit-1', hands) : newGame('refit-1');
  s.ship.docked = s.sector.ports.find((p) => p.yard)!.place;
  if (hands === 0) goAshore(s);
  s.money = 50000;
  return quietShip(s);
}

/** The quarters stripped and made a hold: four berths for eighteen bays. */
const QUARTERS_TO_HOLD: RefitChange[] = [
  { k: 'remove', id: 'bunkPort' },
  { k: 'remove', id: 'bunkStar' },
  { k: 'remove', id: 'lockerPort' },
  { k: 'remove', id: 'lockerStar' },
  { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
];

describe('a refit drawn (SPEC 8.12)', () => {
  it('a fitting turns a quarter at a time, its use spots with it', () => {
    const head = PATTERNS.head!;
    expect(turned(head, 0)).toEqual(head);
    // Two squares across with the spot below: turned, two squares down with the spot to their left, facing them.
    expect(turned(head, 1)).toEqual({ shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }] });
    expect(turned(head, 2)).toEqual({ shape: ['XX'], use: [{ x: 1, y: -1, facing: 's' }] });
    for (const kind of Object.keys(PATTERNS) as FixtureKind[]) expect(turned(PATTERNS[kind]!, 4)).toEqual(PATTERNS[kind]);
  });

  it('every class as drawn passes the refit\'s rules, and the yard has a price for every fitting it may move', () => {
    const s = atYard();
    s.ship.cargo = [];
    s.ship.rations = 0;
    for (const cls of OWN_CLASSES) {
      Object.assign(s.ship, { plan: cls, ...ownPlan(cls) });
      const r = planRefit(s, []);
      expect(r.problems, cls).toEqual([]);
      expect(r.estimate).toEqual({ lines: [], price: 0, hours: 0 });
      expect(r.stats).toEqual(CLASSES[cls]);
      for (const f of getPlan(cls).fixtures) if (!f.external && !FIXED_KINDS.includes(f.kind)) expect(FIT[f.kind], `${cls} ${f.kind}`).toBeDefined();
    }
    for (const kind of Object.keys(PATTERNS) as FixtureKind[]) expect(FIT[kind], kind).toBeDefined();
  });

  it('the skin is the class\'s: one bulkhead, a Mastiff\'s two', () => {
    const plan = getPlan('mastiff');
    const thin = skinOf('dray', plan).filter(Boolean).length;
    const thick = skinOf('mastiff', plan).filter(Boolean).length;
    expect(thick).toBeGreaterThan(thin);
    const s = atYard();
    // The cabin's outer bulkhead, a ladder, a tile of space.
    const r = planRefit(s, [
      { k: 'tile', deck: 0, x: 5, y: 7, to: 'floor' },
      { k: 'tile', deck: 0, x: 11, y: 8, to: 'wall' },
      { k: 'tile', deck: 0, x: 0, y: 0, to: 'floor' },
      { k: 'tile', deck: 0, x: 999, y: 0, to: 'floor' },
    ]);
    expect(r.problems.map((p) => p.rule)).toEqual(['refit.skin', 'refit.fixedTile', 'refit.fixedTile', 'refit.off']);
    expect(r.estimate.lines).toEqual([]);
    expect(r.plan.tiles).toEqual(planOf(s).tiles);
  });

  it('what goes through the hull stays, a system is moved but not taken out, and nothing leaves the plan', () => {
    const s = atYard();
    const rules = (changes: RefitChange[]) => planRefit(s, changes).problems.map((p) => p.rule);
    expect(rules([{ k: 'move', id: 'drive', deck: 1, x: 12, y: 22 }])).toEqual(['refit.fixedFixture']);
    expect(rules([{ k: 'remove', id: 'lock' }])).toEqual(['refit.fixedFixture']);
    expect(rules([{ k: 'move', id: 'wingPort', deck: 1, x: 12, y: 12 }])).toEqual(['refit.fixedFixture']);
    expect(rules([{ k: 'remove', id: 'breakers' }])).toEqual(['refit.system']);
    expect(rules([{ k: 'remove', id: 'nobody' }])).toEqual(['refit.noFixture']);
    expect(rules([{ k: 'add', kind: 'reactor', deck: 0, x: 14, y: 4 }])).toEqual(['refit.noPattern']);
    expect(rules([{ k: 'add', kind: 'locker', deck: 0, x: 400, y: 4 }])).toEqual(['refit.off']);
    expect(rules([{ k: 'move', id: 'desk', deck: 7, x: 9, y: 6 }])).toEqual(['refit.off']);
    expect(rules([{ k: 'room', id: 'airlock', kind: 'hold', deck: 1, x: 17, y: 5, w: 2, h: 3 }])).toEqual(['refit.fixedRoom']);
    expect(rules([{ k: 'unroom', id: 'airlock' }])).toEqual(['refit.fixedRoom']);
    expect(rules([{ k: 'room', id: 'big', kind: 'hold', deck: 0, x: 0, y: 0, w: 1e9, h: 1e9 }])).toEqual(['refit.off']);
    // The breakers across the bridge: a system moved.
    const r = planRefit(s, [{ k: 'move', id: 'breakers', deck: 0, x: 14, y: 4 }]);
    expect(r.problems).toEqual([]);
    expect(r.estimate.lines.map((l) => l.key)).toEqual(['refit.line.survey', 'refit.line.move']);
  });

  it('the plan checks are the red pencil: a fitting on a bulkhead, a room walled off', () => {
    const s = atYard();
    expect(planRefit(s, [{ k: 'add', kind: 'locker', deck: 0, x: 10, y: 6 }]).problems.map((p) => p.rule)).toContain('fixtureOnWall');
    // The cabin's door bricked up: nobody can reach it.
    expect(planRefit(s, [{ k: 'tile', deck: 0, x: 10, y: 7, to: 'wall' }]).problems.map((p) => p.rule)).toContain('unreachable');
    expect(refitRefused(s, [{ k: 'tile', deck: 0, x: 10, y: 7, to: 'wall' }])).toBe('why.refitRed');
  });

  it('the estimate prices what differs, not what was pencilled', () => {
    const s = atYard();
    // A wall put up in the mess and rubbed out again: nothing to pay for.
    const idle: RefitChange[] = [
      { k: 'tile', deck: 0, x: 12, y: 13, to: 'wall' },
      { k: 'tile', deck: 0, x: 12, y: 13, to: 'floor' },
    ];
    expect(planRefit(s, idle).estimate.lines).toEqual([]);
    expect(refitRefused(s, idle)).toBe('why.refitNothing');
    expect(refitRefused(s, [])).toBe('why.refitNothing');
    // The bulkhead between the cabin and the corridor cut through, a door hung beside it, a bunk fitted, a bunk out.
    const r = planRefit(s, [
      { k: 'tile', deck: 0, x: 10, y: 6, to: 'floor' },
      { k: 'tile', deck: 0, x: 10, y: 8, to: 'door' },
      { k: 'add', kind: 'bunk', deck: 0, x: 14, y: 8 },
      { k: 'remove', id: 'bunkStar' },
    ]);
    expect(r.problems).toEqual([]);
    const by = Object.fromEntries(r.estimate.lines.map((l) => [l.key, l]));
    expect(Object.keys(by)).toEqual(['refit.line.survey', 'refit.line.wallDown', 'refit.line.doorIn', 'refit.line.out', 'refit.line.fit']);
    expect(by['refit.line.wallDown']).toMatchObject({ n: 1, ...REFIT.wallDown });
    expect(by['refit.line.doorIn']).toMatchObject({ n: 1, ...REFIT.doorIn });
    expect(by['refit.line.fit']).toMatchObject({ ...FIT.bunk, slots: { fixture: '@fixture.bunk', n: 1 } });
    expect(by['refit.line.out']!.price).toBe(Math.ceil((FIT.bunk!.price * REFIT.removePercent) / 100));
    expect(r.estimate.price).toBe(r.estimate.lines.reduce((n, l) => n + l.price, 0));
    expect(r.estimate.hours).toBe(r.estimate.lines.reduce((n, l) => n + l.hours, 0));
    // A bunk out and a bunk in: the same berths.
    expect(r.stats.berths).toBe(6);
    for (const l of r.estimate.lines) expect(TEXT[l.key], l.key).toBeDefined();
    for (const rule of ['off', 'skin', 'fixedTile', 'noFixture', 'fixedFixture', 'system', 'noPattern', 'fixedRoom', 'berths', 'noBed', 'hold', 'stores']) expect(TEXT[`check.refit.${rule}`], rule).toBeDefined();
  });

  it('her numbers follow the drawing, and the refit\'s own rules hold her to what she carries', () => {
    const s = atYard();
    const bays = measure(getPlan('dray')).bays;
    const r = planRefit(s, QUARTERS_TO_HOLD);
    expect(r.problems).toEqual([]);
    expect(measure(r.plan).bays).toBe(bays + 18);
    expect(r.stats.hold).toBe(Math.round((60 * (bays + 18)) / bays));
    expect(r.stats.berths).toBe(2);
    // Two hands aboard: three people want three berths.
    const crew = atYard(2);
    expect(planRefit(crew, QUARTERS_TO_HOLD).problems.map((p) => p.rule)).toEqual(['refit.berths']);
    // No bed for the captain.
    expect(planRefit(s, [{ k: 'remove', id: 'captainBed' }, { k: 'remove', id: 'berthBed' }]).problems.map((p) => p.rule)).toContain('refit.noBed');
    // Rations aboard and the galley's cold store and the racks out: the stores won't take them.
    const stores = planRefit(s, [{ k: 'remove', id: 'coldStore' }, { k: 'remove', id: 'racks' }, { k: 'remove', id: 'racksAft' }]);
    expect(stores.stats.stores).toBeLessThan(statsOf(s).stores);
    s.ship.rations = statsOf(s).stores * 1000000;
    expect(planRefit(s, [{ k: 'remove', id: 'coldStore' }]).problems.map((p) => p.rule)).toContain('refit.stores');
  });
});

describe('a refit signed for (SPEC 8.12)', () => {
  it('she is paid for, changed, held in the yard, and it is in her history', () => {
    const s = atYard();
    const r = planRefit(s, QUARTERS_TO_HOLD);
    const entries = s.sector.chronicle.length;
    expect(applyCommand(s, { c: 'refit', changes: QUARTERS_TO_HOLD })).toBe(true);
    expect(s.money).toBe(50000 - r.estimate.price);
    expect(s.tally.spent.upkeep).toBeGreaterThanOrEqual(r.estimate.price);
    expect(planOf(s).id).toBe(r.plan.id);
    expect(checkPlan(planOf(s), CARRIED)).toEqual([]);
    expect(shipClass(s).hold).toBe(r.stats.hold);
    expect(shipClass(s).berths).toBe(2);
    expect(s.yardUntil).toBe(s.time + r.estimate.hours * HOUR);
    expect(courseRefused(s, s.sector.ports.find((p) => p.place !== s.ship.docked)!.place, 'cruise')).toBe('why.inYard');
    expect(ashore(s)).toBe(true);
    const e = s.sector.chronicle[entries]!;
    // Known well enough (fame 1) to stand in the logbook's account of her.
    expect(e).toMatchObject({ kind: 'altered', fame: 1, slots: { ship: `#s${s.ship.note}`, hold: r.stats.hold, berths: 2 } });
    expect(TEXT['chron.altered']).toBeDefined();
    expect(s.log.some((l) => l.key === 'log.refit')).toBe(true);
    expect(TEXT['log.refit']).toBeDefined();
    // A save loaded reads the same ship; the class's drawing is as it was.
    const loaded = copy(s);
    expect(planOf(loaded)).toBe(planOf(s));
    expect(statsOf(loaded)).toEqual(statsOf(s));
    expect(measure(getPlan('dray')).berths).toBe(6);
    // The same changes again: nothing to do (the fittings are gone).
    expect(applyCommand(s, { c: 'refit', changes: QUARTERS_TO_HOLD })).toBe(false);
  });

  it('refused, nothing changes: no yard, no money, red pencil, a list that is no list', () => {
    const s = atYard();
    const before = hashValue(s);
    const no = (changes: unknown) => {
      expect(applyCommand(s, { c: 'refit', changes: changes as RefitChange[] })).toBe(false);
      expect(hashValue(s)).toBe(before);
    };
    no([{ k: 'tile', deck: 0, x: 5, y: 7, to: 'floor' }]);
    no([{ k: 'tile', deck: 0, x: 10, y: 7, to: 'wall' }]);
    no('walls');
    no([null, 7, { k: 'zap' }, { k: 'tile', deck: 0.5, x: 1, y: 1, to: 'floor' }, { k: 'tile', deck: 0, x: 12, y: 13, to: 'lava' }]);
    no([{ k: 'add', kind: 'locker', deck: 0, x: 14, y: 4, turn: 9 }]);
    no(new Array(REFIT.most + 1).fill({ k: 'add', kind: 'locker', deck: 0, x: 14, y: 4 }));
    s.money = 10;
    expect(refitRefused(s, QUARTERS_TO_HOLD)).toBe('why.short');
    s.money = 50000;
    s.ship.docked = s.sector.ports.find((p) => !p.yard)!.place;
    expect(refitRefused(s, QUARTERS_TO_HOLD)).toBe('why.noYard');
  });

  it('the save is settled onto the new plan: berths, people, doors, seams, and what the yard\'s hands find', { timeout: 30_000 }, () => {
    const s = atYard(2);
    const hands = crewOf(s);
    expect(hands.map((p) => p.crew!.berth.station)).toEqual(['bunkPort', 'bunkPort']);
    // Someone stood where the new bulkhead goes; a shut door where the door comes out; a stash behind the breakers.
    hands[0]!.task = null;
    hands[0]!.path = [];
    hands[0]!.at = { deck: 0, x: 12, y: 13 };
    s.doors = [index(planOf(s), { deck: 0, x: 10, y: 7 })];
    s.ship.finds = [{ kind: 'stash', fixture: 'breakers', slots: { person: '#p0', year: 1, ship: `#s${s.ship.note}`, marks: 250 }, found: -1 }];
    const changes: RefitChange[] = [
      { k: 'remove', id: 'bunkPort' },
      { k: 'tile', deck: 0, x: 12, y: 13, to: 'wall' },
      { k: 'tile', deck: 0, x: 10, y: 7, to: 'floor' },
      { k: 'tile', deck: 0, x: 10, y: 6, to: 'floor' },
      { k: 'move', id: 'breakers', deck: 0, x: 14, y: 4 },
    ];
    const r = planRefit(s, changes);
    expect(r.problems).toEqual([]);
    expect(applyCommand(s, { c: 'refit', changes })).toBe(true);
    const plan = planOf(s);
    // Each hand has a berth that is there, and no two the same.
    const berths = crewOf(s).map((p) => p.crew!.berth);
    for (const b of berths) expect(berthSpots(plan)).toContainEqual(b);
    expect(new Set(berths.map((b) => `${b.station}:${b.spot}`)).size).toBe(2);
    expect(berths.every((b) => b.station !== captainBed(plan))).toBe(true);
    for (const p of s.people) expect(plan.walkable[index(plan, p.at)] || plan.useOnly[index(plan, p.at)], `person ${p.id}`).toBe(true);
    expect(s.doors).toEqual([]);
    expect(s.ship.seams).toEqual([index(plan, { deck: 0, x: 10, y: 6 })]);
    expect(s.ship.finds[0]!.found).toBe(s.time);
    expect(s.money).toBe(50000 - r.estimate.price + 250);
    expect(s.log.some((l) => l.key === 'log.yardFind.stash')).toBe(true);
    expect(TEXT['log.yardFind.stash']).toBeDefined();
    // The days pass and the ship is lived in as she now is.
    for (let i = 0; i < 4000; i++) step(s);
    for (const p of s.people) expect(plan.walkable[index(plan, p.at)] || plan.useOnly[index(plan, p.at)], `person ${p.id} later`).toBe(true);
    // A seam goes when a bulkhead is put back on it.
    s.yardUntil = -1;
    s.wait = null;
    for (let i = 0; i < 2000 && !ashore(s); i++) step(s);
    if (ashore(s) && !s.event && s.alerts.length === 0) {
      expect(applyCommand(s, { c: 'refit', changes: [{ k: 'tile', deck: 0, x: 10, y: 6, to: 'wall' }] })).toBe(true);
      expect(s.ship.seams).toBeUndefined();
    }
  });

  it('whatever is drawn, the yard builds only a plan that passes, and a refusal changes nothing', { timeout: 60_000 }, () => {
    const s = atYard(1);
    const kinds = Object.keys(PATTERNS) as FixtureKind[];
    const ids = planOf(s).fixtures.map((f) => f.id);
    const at = { deck: fc.integer({ min: 0, max: 1 }), x: fc.integer({ min: 4, max: 20 }), y: fc.integer({ min: 1, max: 25 }) };
    const change: fc.Arbitrary<RefitChange> = fc.oneof(
      fc.record({ k: fc.constant('tile' as const), ...at, to: fc.constantFrom('wall' as const, 'floor' as const, 'door' as const) }),
      fc.record({ k: fc.constant('add' as const), kind: fc.constantFrom(...kinds), ...at, turn: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ k: fc.constant('move' as const), id: fc.constantFrom(...ids), ...at, turn: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ k: fc.constant('remove' as const), id: fc.constantFrom(...ids) }),
    );
    fc.assert(
      fc.property(fc.array(change, { minLength: 1, maxLength: 3 }), (changes) => {
        const t = copy(s);
        const before = hashValue(t);
        const drawn = drawRefit('dray', t.ship.decks, changes);
        expect(drawn.decks.decks.map((d) => d.rows.length)).toEqual(t.ship.decks.decks.map((d) => d.rows.length));
        if (!applyCommand(t, { c: 'refit', changes })) {
          expect(hashValue(t)).toBe(before);
          return;
        }
        const plan = planOf(t);
        expect(checkPlan(plan, CARRIED)).toEqual([]);
        expect([plan.w, plan.h, plan.decks]).toEqual([planOf(s).w, planOf(s).h, planOf(s).decks]);
        expect(skinOf('dray', plan)).toEqual(skinOf('dray', planOf(s)));
        for (const p of t.people) expect(plan.walkable[index(plan, p.at)] || plan.useOnly[index(plan, p.at)]).toBe(true);
        for (const p of crewOf(t)) expect(berthSpots(plan)).toContainEqual(p.crew!.berth);
        expect(statsOf(t).berths).toBeGreaterThanOrEqual(t.people.length);
        for (let i = 0; i < 50; i++) step(t);
      }),
      { numRuns: 150 },
    );
  });
});
