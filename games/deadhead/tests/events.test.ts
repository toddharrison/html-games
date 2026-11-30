// The event engine (SPEC 14.1): every event's text keys exist and its slots are filled by its cast, every
// condition and effect is of a known kind, every chain target exists, each is reachable in some state, and
// choosing works: checks show their chance (SPEC 11.2), effects apply, chains wait for their place.

import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/content/events/index.ts';
import type { Cond, Effect } from '../src/content/events/types.ts';
import { FUEL_UNIT, RATION_UNIT } from '../src/content/economy.ts';
import { CONDITION_POINT } from '../src/content/tuning.ts';
import { TEXT } from '../src/content/text/text.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { checkChance, eligible, eventById, fire, holds } from '../src/sim/events.ts';
import { newGame } from '../src/sim/newGame.ts';
import { part } from '../src/sim/ship.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';

const CONDS: Cond['k'][] = ['money', 'cargoTons', 'carrying', 'fuelBelow', 'fuelAbove', 'rationsBelow', 'conditionBelow', 'spares', 'flag', 'noFlag', 'missed', 'portSize', 'fares', 'deadhead', 'trips'];
const EFFECTS: Effect['k'][] = ['money', 'cargo', 'fuel', 'rations', 'spares', 'condition', 'hours', 'flag', 'unflag', 'log', 'chain', 'fault'];

/** Make a state meet a condition, as a witness that the event can come. */
function meet(s: GameState, c: Cond): void {
  switch (c.k) {
    case 'money': s.money = c.min ?? 0; return;
    case 'cargoTons': s.ship.cargo = c.min ? [{ good: 'ore', tons: c.min, job: -1, cost: 0 }] : []; return;
    case 'carrying': s.ship.cargo.push({ good: c.good, tons: 1, job: -1, cost: 0 }); return;
    case 'fuelBelow': s.ship.fuel = 0; return;
    case 'fuelAbove': s.ship.fuel = c.units * FUEL_UNIT; return;
    case 'rationsBelow': s.ship.rations = 0; return;
    case 'conditionBelow': part(s, c.part).condition = 0; return;
    case 'spares': s.ship.spares = c.min; return;
    case 'flag': s.flags.push(c.flag); return;
    case 'noFlag': s.flags = s.flags.filter((f) => f !== c.flag); return;
    case 'missed': s.debt.missed = c.min; return;
    case 'portSize': s.ship.docked = s.sector.ports.find((p) => p.size >= c.min)!.place; return;
    case 'fares': for (let i = 0; i < c.min; i++) s.contracts.push({ ...s.board[0]!, kind: 'fare', id: 900 + i, who: 'fare.clerk' }); return;
    case 'deadhead': if (s.flight) s.flight.deadhead = true; return;
    case 'trips': s.tally.trips = c.min; return;
  }
}

const slotNames = (key: string) => [...(TEXT[key] ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);

describe('every event', () => {
  it('has a unique id, known kinds, text that exists, slots its cast fills, and chains that exist', () => {
    const ids = EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EVENTS) {
      const slots = ['place', 'good', ...e.cast.map((c) => c.role)];
      for (const key of [e.text, ...e.choices.map((c) => c.label)]) {
        expect(TEXT[key], key).toBeDefined();
        for (const n of slotNames(key)) expect(slots, `${key} {${n}}`).toContain(n);
      }
      for (const c of [...e.when, ...e.choices.flatMap((ch) => ch.needs ?? [])]) expect(CONDS, e.id).toContain(c.k);
      expect(e.choices.length, e.id).toBeGreaterThanOrEqual(2);
      for (const ch of e.choices) {
        for (const fx of [...ch.pass, ...(ch.fail ?? [])]) {
          expect(EFFECTS, e.id).toContain(fx.k);
          if (fx.k === 'log') expect(TEXT[fx.key], fx.key).toBeDefined();
          if (fx.k === 'chain') expect(eventById(fx.id), fx.id).toBeDefined();
        }
        if (ch.check) expect(ch.check.difficulty).toBeLessThanOrEqual(5);
      }
    }
  });

  it('can come in some state', () => {
    for (const e of EVENTS) {
      const s = newGame('reach');
      for (const c of e.when) meet(s, c);
      expect(e.when.every((c) => holds(s, c)), e.id).toBe(true);
      expect(eligible(s, e), e.id).toBe(true);
    }
  });

  it('every choice works: its check rolled, its effects applied, the game going on', () => {
    for (const e of EVENTS) {
      e.choices.forEach((_, i) => {
        const s = newGame('choose');
        for (const c of e.when) meet(s, c);
        s.money = 10000;
        s.ship.fuel = 100 * FUEL_UNIT;
        s.ship.rations = 50 * RATION_UNIT;
        fire(s, e);
        expect(s.clock.paused).toBe(true);
        expect(applyCommand(s, { c: 'walk', who: 1, to: { deck: 0, x: 6, y: 7 } })).toBe(false);
        expect(applyCommand(s, { c: 'choose', choice: i }), `${e.id} ${i}`).toBe(true);
        expect(s.event === null || s.event.id !== e.id).toBe(true);
      });
    }
  });
});

describe('checks', () => {
  it('are 50% + 20% x (skill - difficulty), kept within 5-95%', () => {
    const s = newGame('check');
    s.people[0]!.skills.talking = 2;
    expect(checkChance(s, { skill: 'talking', difficulty: 2, who: 'captain' })).toBe(50);
    expect(checkChance(s, { skill: 'talking', difficulty: 0, who: 'captain' })).toBe(90);
    expect(checkChance(s, { skill: 'talking', difficulty: 5, who: 'captain' })).toBe(5);
    s.people[0]!.skills.talking = 5;
    expect(checkChance(s, { skill: 'talking', difficulty: 0, who: 'best' })).toBe(95);
  });

  it('a chain waits for its place: the salvaged can\'s owner turns up on arrival', () => {
    const s = newGame('chain');
    s.queued.push({ id: 'canOwner', where: 'arrival' });
    s.flags.push('salvagedCan');
    s.flights = 3;
    s.tally.trips = 3;
    s.ship.cargo.push({ good: 'machinery', tons: 4, job: -1, cost: 0 });
    // Docking rolls arrival events: the waiting chain comes first.
    s.flight = { from: s.ship.docked!, to: s.ship.docked!, done: 1, need: 1, faultAt: -1, burn: 'cruise', stage: 'dock', stageLeft: 1, left: 0, deadhead: false };
    s.ship.docked = null;
    s.clock.pace = 'action';
    step(s);
    expect(s.event?.id).toBe('canOwner');
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.flags).not.toContain('salvagedCan');
    expect(s.ship.cargo.filter((l) => l.good === 'machinery')).toEqual([]);
  });

  it('effects keep condition within the ceiling', () => {
    const s = newGame('ceiling');
    const c = part(s, 'drive');
    c.condition = c.ceiling - CONDITION_POINT;
    fire(s, eventById('hotReading')!);
    s.people[0]!.skills.mechanics = 5;
    applyCommand(s, { c: 'choose', choice: 0 });
    expect(c.condition).toBeLessThanOrEqual(c.ceiling);
  });
});
