// Her own plan (SPEC 8.12): a hull carries her deck plan in the save, and her hold, berths, tank, and stores
// come from it in proportion to her class's as drawn. A hull as drawn has her class's numbers exactly.

import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/content/ships/classes.ts';
import type { DeckPlanData } from '../src/content/ships/format.ts';
import { shipClass } from '../src/sim/course.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan, measure, planKey, planOf, PLANS, setPlan, statsOf } from '../src/sim/plans.ts';
import { presetSetup } from '../src/sim/setup.ts';
import type { GameState } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function inA(cls: 'dray' | 'whippet' | 'bullock'): GameState {
  const setup = presetSetup(PINS.bothClasses);
  setup.applicant.shipClass = cls;
  return newGame(setup);
}

describe('her own plan (SPEC 8.12)', () => {
  it('a new hull carries her class\'s plan as her own, and her numbers are the class\'s exactly', { timeout: 30_000 }, () => {
    for (const cls of ['dray', 'whippet', 'bullock'] as const) {
      const s = inA(cls);
      expect(s.ship.plan).toBe(cls);
      expect(s.ship.decks).toEqual({ ...PLANS[cls] });
      expect(s.ship.decks).not.toBe(PLANS[cls]);
      expect(s.ship.decksKey).toBe(planKey(cls, s.ship.decks));
      expect(statsOf(s)).toEqual(CLASSES[cls]);
      expect(shipClass(s)).toEqual(CLASSES[cls]);
      // The same ship to walk as the class's drawing.
      const hers = planOf(s);
      const drawn = getPlan(cls);
      expect(hers.tiles).toEqual(drawn.tiles);
      expect(hers.fixtures.map((f) => f.id)).toEqual(drawn.fixtures.map((f) => f.id));
      expect(measure(hers)).toEqual(measure(drawn));
      expect(measure(hers).berths).toBe(CLASSES[cls].berths);
    }
  });

  it('a save loaded reads the same plan', () => {
    const s = inA('dray');
    const loaded = copy(s);
    expect(planOf(loaded)).toBe(planOf(s));
    expect(statsOf(loaded)).toEqual(statsOf(s));
  });

  it('a plan changed changes her numbers in proportion, and no other hull\'s', () => {
    const s = inA('dray');
    const other = inA('dray');
    const decks: DeckPlanData = copy(s.ship.decks);
    // A bunk out of the quarters: two berths fewer.
    decks.fixtures = decks.fixtures.filter((f) => f.id !== 'bunkStar');
    // A locker stood on the cargo floor: a bay fewer.
    const plan = planOf(s);
    const i = plan.bay.findIndex(Boolean);
    const x = i % plan.w;
    const y = Math.floor(i / plan.w) % plan.h;
    const deck = Math.floor(i / (plan.w * plan.h));
    decks.fixtures.push({ id: 'holdLocker', kind: 'locker', deck, x, y, shape: ['X'], use: [] });
    const before = measure(plan);
    setPlan(s, decks);
    expect(s.ship.decksKey).not.toBe(other.ship.decksKey);
    const after = measure(planOf(s));
    expect(after.berths).toBe(before.berths - 2);
    expect(after.bays).toBeLessThan(before.bays);
    expect(statsOf(s).berths).toBe(4);
    expect(statsOf(s).hold).toBe(Math.round((CLASSES.dray.hold * after.bays) / before.bays));
    expect(statsOf(s).hold).toBeLessThan(CLASSES.dray.hold);
    expect(statsOf(s).tank).toBe(CLASSES.dray.tank);
    expect(statsOf(other)).toEqual(CLASSES.dray);
    // Saved and loaded, she is still the ship that was changed.
    expect(statsOf(copy(s))).toEqual(statsOf(s));
  });

  it('a plan that fails its checks is refused, and she keeps the one she had', () => {
    const s = inA('dray');
    const was = s.ship.decksKey;
    const decks: DeckPlanData = copy(s.ship.decks);
    decks.fixtures = decks.fixtures.filter((f) => f.kind !== 'helm');
    expect(() => setPlan(s, decks)).toThrow(/fails its checks/);
    expect(s.ship.decksKey).toBe(was);
    expect(statsOf(s)).toEqual(CLASSES.dray);
  });

  it('her numbers follow the class\'s when its table is retuned', () => {
    const s = inA('dray');
    const was = CLASSES.dray.tank;
    expect(statsOf(s).tank).toBe(was);
    CLASSES.dray.tank = was + 40;
    try {
      expect(statsOf(s).tank).toBe(was + 40);
    } finally {
      CLASSES.dray.tank = was;
    }
    expect(statsOf(s).tank).toBe(was);
  });
});
