// The playtest of 2026-12-05, the night's notes: inspectors walk the cargo (SPEC 13.4), nobody ends a walk on a
// tile somebody else has (SPEC 9.1), and the watch stands down in port (SPEC 10.3).

import { describe, expect, it } from 'vitest';
import { INSPECTORS } from '../src/content/law.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { crewOf } from '../src/sim/crew.ts';
import { canStand, index, tileAt } from '../src/sim/deck.ts';
import { inspectAtBerth } from '../src/sim/inspection.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { findPath } from '../src/sim/path.ts';
import { getPlan } from '../src/sim/plans.ts';
import { arrive } from '../src/sim/port.ts';
import { endOf, freeNear, taken } from '../src/sim/standing.ts';
import type { GameState, Node } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { holdStands, panelStand } from '../src/sim/stowage.ts';
import { stationSpot } from '../src/sim/tasks.ts';
import { crewed, goAshore } from './helpers.ts';

const same = (a: Node, b: Node) => a.deck === b.deck && a.x === b.x && a.y === b.y;
const key = (n: Node) => `${n.deck}:${n.x},${n.y}`;
const captain = (s: GameState) => s.people.find((p) => p.id === CAPTAIN)!;
const settle = (s: GameState, n = 4000) => {
  for (let k = 0; k < n && s.people.some((p) => p.path.length > 0); k++) step(s);
};

/** A run ashore at its start with two goods in the hold and nothing else waiting. */
function loaded(seed: string): GameState {
  const s = newGame(seed);
  goAshore(s);
  s.ship.cargo = [
    { good: 'grain', tons: 12, job: -1, cost: 10 },
    { good: 'machinery', tons: 10, job: -1, cost: 10 },
  ];
  s.ship.mail = [];
  return s;
}

describe('where the cargo stands (SPEC 13.4)', () => {
  it('each thing in the open hold has a place in the lane to look at it from, deepest first', () => {
    const s = loaded('stand-1');
    const plan = getPlan(s.ship.plan);
    const stands = holdStands(s, plan);
    expect(stands).toHaveLength(2);
    for (const n of stands) expect(canStand(plan, n)).toBe(true);
    expect(same(stands[0]!, stands[1]!)).toBe(false);
    // Hidden cargo has no stack in the open hold; an empty hold has none at all.
    s.ship.cargo[1]!.hidden = 0;
    expect(holdStands(s, plan)).toHaveLength(1);
    s.ship.cargo = [];
    expect(holdStands(s, plan)).toEqual([]);
  });

  it('a compartment is looked for along the hold\'s sides, a different panel for each', () => {
    const s = loaded('stand-1');
    const plan = getPlan(s.ship.plan);
    const a = panelStand(plan, 0)!;
    const b = panelStand(plan, 1)!;
    expect(canStand(plan, a) && canStand(plan, b)).toBe(true);
    expect(same(a, b)).toBe(false);
  });
});

describe('the inspectors walk the cargo (SPEC 13.4)', () => {
  it('they come to each stack from the doors in, one at each, and the look is at the deepest', () => {
    const s = loaded('stand-2');
    const plan = getPlan(s.ship.plan);
    const stands = holdStands(s, plan);
    inspectAtBerth(s, true);
    expect(applyCommand(s, { c: 'declare', goods: ['grain', 'machinery'], answer: 'comply' })).toBe(true);
    const i = s.law.inspection!;
    // A glance at the stack by the doors, then the look at the deepest: no compartments aboard.
    expect(i.stops).toEqual([-3, -1]);
    expect(key(endOf(i.party[0]!))).toBe(key(stands[1]!));
    expect(key(endOf(i.party[1]!))).toBe(key(stands[0]!));
    const stood: string[] = [];
    let ticks = 0;
    for (; ticks < 30000 && s.law.inspection; ticks++) {
      step(s);
      const lead = s.law.inspection?.party[0];
      if (lead && lead.path.length === 0 && stood[stood.length - 1] !== key(lead.at)) stood.push(key(lead.at));
    }
    expect(s.law.inspection).toBeNull();
    // The one who looks stood at the stack by the doors, then beside the other at the deepest.
    expect(stood[0]).toBe(key(stands[1]!));
    const [d, x, y] = stood[1]!.split(/[:,]/).map(Number) as [number, number, number];
    expect(d).toBe(stands[0]!.deck);
    expect(Math.max(Math.abs(x - stands[0]!.x), Math.abs(y - stands[0]!.y))).toBe(1);
    expect(INSPECTORS.glance).toBeLessThan(INSPECTORS.look);
  });

  it('an empty hold is still looked into, and the two never stop on one tile', () => {
    const s = loaded('stand-3');
    s.ship.cargo = [];
    inspectAtBerth(s, true);
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    expect(s.law.inspection!.stops).toEqual([-1]);
    for (let n = 0; n < 30000 && s.law.inspection; n++) {
      step(s);
      const party = s.law.inspection?.party;
      if (party && party.every((w) => w.path.length === 0) && s.law.inspection!.stage === 'search') expect(same(party[0]!.at, party[1]!.at)).toBe(false);
    }
    expect(s.law.inspection).toBeNull();
  });
});

describe('standing room (SPEC 9.1)', () => {
  it('someone walked onto a tile somebody has stops beside it; the way past them is still open', () => {
    const s = crewed('room-1', 1);
    const plan = getPlan(s.ship.plan);
    settle(s);
    const hand = crewOf(s)[0]!;
    const me = captain(s);
    const there = { ...hand.at };
    expect(taken(s, there, me)).toBe(true);
    expect(applyCommand(s, { c: 'walk', who: CAPTAIN, to: there })).toBe(true);
    expect(same(endOf(me), there)).toBe(false);
    settle(s);
    expect(same(me.at, hand.at)).toBe(false);
    expect(Math.abs(me.at.x - there.x) + Math.abs(me.at.y - there.y) + Math.abs(me.at.deck - there.deck) * 9).toBeLessThanOrEqual(3);
    const tile = tileAt(plan, me.at);
    expect(tile === 'door' || tile === 'ladder' || tile === 'lift').toBe(false);
    // Pathfinding knows nothing of people: a tile with someone on it is walked through.
    expect(findPath(plan, me.at, there)).not.toBeNull();
    expect(freeNear(s, plan, me.at, me)).toEqual(me.at);
  });

  it('two at rest on one tile are parted: the one with nothing to do steps aside', () => {
    const s = crewed('room-2', 2);
    const plan = getPlan(s.ship.plan);
    settle(s);
    const [a, b] = crewOf(s) as [(typeof s.people)[number], (typeof s.people)[number]];
    const me = captain(s);
    // The captain put down on a hand's post: the hand keeps the post, she steps off it.
    me.task = null;
    me.path = [];
    me.at = { ...a.at };
    step(s);
    settle(s);
    expect(same(me.at, a.at)).toBe(false);
    expect(a.task?.kind).toBe('man');
    // Two with nothing to do: the later in the list moves.
    a.task = null;
    b.task = null;
    b.path = [];
    const was = { ...a.at };
    b.at = { ...a.at };
    s.clock.pace = 'lapse';
    s.plan = { start: s.time, rows: [], broken: false };
    step(s);
    expect(same(a.at, was)).toBe(true);
    expect(same(endOf(b), was)).toBe(false);
    void index(plan, was);
  });

  it('a hand whose post the captain is working stands by beside it, and takes it when she goes', () => {
    const s = crewed('room-3', 1);
    const plan = getPlan(s.ship.plan);
    const hand = crewOf(s)[0]!;
    const post = stationSpot(plan, hand.crew!.post)!;
    const me = captain(s);
    hand.task = null;
    hand.path = [];
    hand.at = { ...plan.start };
    me.path = [];
    me.at = { ...post };
    me.task = { kind: 'man', station: hand.crew!.post, doing: true };
    for (let n = 0; n < 2000; n++) step(s);
    expect(hand.path).toEqual([]);
    expect(same(hand.at, post)).toBe(false);
    expect(hand.task).toBeNull();
    expect(Math.max(Math.abs(hand.at.x - post.x), Math.abs(hand.at.y - post.y))).toBeLessThanOrEqual(2);
    me.task = null;
    expect(applyCommand(s, { c: 'walk', who: CAPTAIN, to: plan.start })).toBe(true);
    for (let n = 0; n < 2000; n++) step(s);
    expect(same(hand.at, post)).toBe(true);
    expect(hand.task).toMatchObject({ kind: 'man' });
  });
});

describe('the watch stands down in port (SPEC 10.3)', () => {
  it('coming in, a hand leaves the station or the bunk the bill had them at and goes back to their post', () => {
    const s = crewed('down-1', 2);
    const plan = getPlan(s.ship.plan);
    const [a, b] = crewOf(s) as [(typeof s.people)[number], (typeof s.people)[number]];
    // One asleep in their bunk by the bill, one at a station that isn't their post.
    a.task = { kind: 'man', station: a.crew!.berth.station, spot: a.crew!.berth.spot, doing: true };
    a.at = stationSpot(plan, a.crew!.berth.station, a.crew!.berth.spot)!;
    a.path = [];
    const other = plan.fixtures.find((f) => (f.kind === 'console' || f.kind === 'board' || f.kind === 'helm') && f.id !== b.crew!.post && stationSpot(plan, f.id))!;
    b.task = { kind: 'man', station: other.id, doing: true };
    b.at = stationSpot(plan, other.id)!;
    b.path = [];
    arrive(s, s.ship.docked!);
    expect(a.task).toBeNull();
    expect(b.task).toBeNull();
    expect(s.log.map((l) => l.key)).toContain('log.stoodDown');
    for (let n = 0; n < 60 && (s.event || s.law.inspection); n++) {
      if (s.event) for (let c = 0; c < 6 && s.event; c++) applyCommand(s, { c: 'choose', choice: c });
      else break;
    }
    for (let n = 0; n < 3000; n++) step(s);
    for (const p of [a, b]) {
      expect(p.task).toMatchObject({ kind: 'man', station: p.crew!.post });
      expect(same(p.at, stationSpot(plan, p.crew!.post)!) || taken(s, stationSpot(plan, p.crew!.post)!, p)).toBe(true);
    }
  });

  it('an order holds, and so does work on a fault', () => {
    const s = crewed('down-2', 1);
    const plan = getPlan(s.ship.plan);
    const hand = crewOf(s)[0]!;
    const other = plan.fixtures.find((f) => (f.kind === 'console' || f.kind === 'board' || f.kind === 'helm') && f.id !== hand.crew!.post && stationSpot(plan, f.id))!;
    hand.task = { kind: 'man', station: other.id, doing: true, ordered: true };
    arrive(s, s.ship.docked!);
    expect(hand.task).toMatchObject({ kind: 'man', station: other.id });
    expect(s.log.map((l) => l.key)).not.toContain('log.stoodDown');
  });
});
