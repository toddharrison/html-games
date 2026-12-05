// Livestock in the hold (SPEC 8.2): fed and watered once a day at the tie-downs, or a day thinner, and past two
// such days some die; thin beasts are docked on delivery and fetch less at market; the fair rota feeds them.

import { describe, expect, it } from 'vitest';
import { DAY, HOUR } from '../src/content/tuning.ts';
import { BEASTS } from '../src/content/upkeep.ts';
import { beastStep, sinceFed, thinPercent } from '../src/sim/beasts.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { settle } from '../src/sim/jobs.ts';
import { market, worthSelling, GOOD_INDEX } from '../src/sim/market.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { fillWatchBill, hourly } from '../src/sim/planner.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { quietShip } from './helpers.ts';

function underWay(seed: string, tons = 10): GameState {
  const s = quietShip(newGame(seed));
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  s.clock = { pace: 'action', speed: 0, paused: false };
  s.ship.cargo = [{ good: 'livestock', tons, job: -1, cost: 100 }];
  return s;
}

/** Time passed in hour steps, the beasts' clock run on each. */
function hours(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) {
    s.time += HOUR;
    beastStep(s, HOUR);
  }
}

describe('livestock in the hold', () => {
  it('want feed after a while; a day without leaves them thinner, and past two such days some die', () => {
    const s = underWay('beasts-1');
    beastStep(s, 1);
    expect(s.ship.fed).toBe(s.time);
    hours(s, BEASTS.dueHours);
    expect(s.log.filter((l) => l.key === 'log.beastsDue')).toHaveLength(1);
    hours(s, 24 - BEASTS.dueHours);
    expect(s.ship.cargo[0]!.thin).toBe(1);
    expect(s.log.some((l) => l.key === 'log.beastsHungry')).toBe(true);
    hours(s, 48);
    expect(s.ship.cargo[0]!.thin).toBe(3);
    expect(s.ship.cargo[0]!.tons).toBeLessThan(10);
    expect(s.log.some((l) => l.key === 'log.beastsDied')).toBe(true);
  });

  it('are fed and watered at the tie-downs, which starts their day again; in port the stockyard sees to them', () => {
    const s = underWay('beasts-2');
    beastStep(s, 1);
    hours(s, 20);
    expect(applyCommand(s, { c: 'tend', who: CAPTAIN })).toBe(true);
    const me = s.people.find((p) => p.id === CAPTAIN)!;
    expect(me.task?.kind).toBe('tend');
    for (let i = 0; i < 60000 && me.task?.kind === 'tend'; i++) step(s);
    expect(me.task).toBeNull();
    expect(sinceFed(s)).toBeLessThan(HOUR);
    expect(s.log.some((l) => l.key === 'log.tended')).toBe(true);
    // Docked: nothing to do, the yard does it.
    s.ship.docked = s.flight!.from;
    s.flight = null;
    expect(applyCommand(s, { c: 'tend', who: CAPTAIN })).toBe(false);
    s.time += 2 * DAY;
    beastStep(s, 1);
    expect(sinceFed(s)).toBe(0);
    // None aboard: nothing to feed.
    const t = underWay('beasts-3');
    t.ship.cargo = [];
    expect(applyCommand(t, { c: 'tend', who: CAPTAIN })).toBe(false);
  });

  it('gone thin are docked on delivery and fetch less at market', () => {
    const s = newGame('beasts-4');
    const j = { ...s.contracts.find((x) => x.kind === 'haul')!, good: 'livestock' as const, to: s.ship.docked!, pay: 1000, deadline: s.time + DAY };
    s.contracts = [j];
    s.ship.cargo = [{ good: 'livestock', tons: 5, job: j.id, cost: 0, thin: 2 }];
    const cash = s.money;
    settle(s, j);
    expect(s.money - cash).toBeLessThanOrEqual(1000 - (1000 * 2 * BEASTS.payPercent) / 100);
    expect(s.log.some((l) => l.key === 'log.beastsDocked')).toBe(true);
    expect(thinPercent([{ good: 'livestock', tons: 1, job: -1, cost: 0, thin: 99 }])).toBe(BEASTS.payMost);

    const m = market(s, s.ship.docked!)!;
    const i = GOOD_INDEX.livestock;
    s.ship.cargo = [{ good: 'livestock', tons: 5, job: -1, cost: 0 }];
    const fat = worthSelling(s, m, i, 5);
    s.ship.cargo[0]!.thin = 3;
    expect(worthSelling(s, m, i, 5)).toBe(Math.floor((fat * (100 - 3 * BEASTS.payPercent)) / 100));
  });

  it('the fair rota feeds them once a day, and only with beasts aboard', () => {
    for (const crew of [false, true]) {
      const s = underWay('beasts-5');
      if (!crew) s.people = s.people.filter((p) => p.id === CAPTAIN);
      const tends = (x: GameState) => fillWatchBill(x, 72).flatMap((r) => hourly(r.blocks)).filter((b) => b.act === 'tend').length;
      expect(tends(s)).toBe(3);
      s.ship.cargo = [];
      expect(tends(s)).toBe(0);
    }
  });
});
