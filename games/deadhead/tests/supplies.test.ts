// The supplies drawn where they are kept (SPEC 8.7, 18.1): the tanks' level, food on the galley's fittings and a
// stores room's racks, spares by grade on the other racks; in steps, so the still layer redraws only when they show.

import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/content/ships/classes.ts';
import { RACKS } from '../src/content/upkeep.ts';
import { FUEL_UNIT, RATION_UNIT } from '../src/content/economy.ts';
import { deckKey, shipLook } from '../src/render/deck.ts';
import { layoutDecks } from '../src/render/layout.ts';
import { fittings, stocking, type Stock, type Supplies } from '../src/render/supplies.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan, ownPlan, PLANS, planOf } from '../src/sim/plans.ts';
import { rackRoom } from '../src/sim/yard.ts';
import { hoverText } from '../src/ui/targets.ts';

const full: Supplies = { fuel: 1, reserve: 0.1, rations: 1, spares: [], racks: 8, medical: 1, casks: 0 };
const items = (m: Map<number, Stock>, f: number) => (m.get(f) as { items: (string | null)[] }).items;
const count = (m: Map<number, Stock>, holds: 'rations' | 'spares', plan = getPlan('dray')) =>
  fittings(plan)
    .filter((x) => x.holds === holds)
    .flatMap((x) => items(m, x.f))
    .filter((i) => i !== null).length;

describe('the supplies, where they are kept', () => {
  it('every ship has her rations and her spares somewhere, with room for a full rack', () => {
    for (const id of Object.keys(PLANS) as (keyof typeof RACKS)[]) {
      const plan = getPlan(id);
      const all = fittings(plan);
      expect(all.some((x) => x.holds === 'rations'), id).toBe(true);
      expect(all.some((x) => x.holds === 'spares'), id).toBe(true);
      const spares = Array.from({ length: RACKS[id] }, () => 'new' as const);
      expect(count(stocking(plan, { ...full, spares, racks: RACKS[id] }), 'spares', plan), id).toBe(RACKS[id]);
    }
  });

  it('fills the larder with the stores: full, empty, and a crumb still showing', () => {
    const plan = getPlan('dray');
    const slots = fittings(plan)
      .filter((x) => x.holds === 'rations')
      .reduce((n, x) => n + items(stocking(plan, full), x.f).length, 0);
    expect(count(stocking(plan, full), 'rations')).toBe(slots);
    expect(count(stocking(plan, { ...full, rations: 0 }), 'rations')).toBe(0);
    expect(count(stocking(plan, { ...full, rations: 0.001 }), 'rations')).toBe(1);
  });

  it('empties the stores racks before the galley', () => {
    const plan = getPlan('bullock');
    const m = stocking(plan, { ...full, rations: 0.2 });
    const food = fittings(plan).filter((x) => x.holds === 'rations');
    const galley = food.filter((x) => plan.fixtures[x.f]!.kind !== 'racks');
    const racks = food.filter((x) => plan.fixtures[x.f]!.kind === 'racks');
    expect(galley.every((x) => items(m, x.f).every((i) => i !== null))).toBe(true);
    expect(racks.some((x) => items(m, x.f).some((i) => i === null))).toBe(true);
  });

  it('racks the spares best first, and fills each tank to the same level', () => {
    const plan = getPlan('dray');
    const m = stocking(plan, { ...full, spares: ['new', 'used', 'salvaged'] });
    const drawn = fittings(plan)
      .filter((x) => x.holds === 'spares')
      .flatMap((x) => items(m, x.f))
      .filter((i) => i !== null);
    expect(drawn).toEqual(['new', 'used', 'salvaged']);
    const tanks = plan.fixtures.flatMap((f, i) => (f.kind === 'fuelTank' ? [m.get(i)] : []));
    expect(tanks.length).toBe(2);
    const whippet = getPlan('whippet');
    const ends = whippet.fixtures.flatMap((f, i) => (f.kind === 'fuelTank' ? [(stocking(whippet, full).get(i) as { from: string }).from] : []));
    expect(ends.sort()).toEqual(['end', 'start']);
    for (const t of tanks) expect(t).toMatchObject({ fill: 1, mark: 0.1, from: 'end' });
  });

  it("reads the ship's supplies in steps, and redraws only when a step shows", () => {
    const s = newGame('supplies');
    const c = CLASSES[s.setup.applicant.shipClass];
    s.ship.fuel = c.tank * FUEL_UNIT;
    s.ship.rations = 0;
    s.ship.spares = { new: 1, used: 2, salvaged: 0 };
    const u = shipLook(s).supplies;
    expect(u).toMatchObject({ fuel: 1, rations: 0, spares: ['new', 'used', 'used'], reserve: c.fuelPerDay / c.tank });
    const layout = layoutDecks(planOf(s), 800, 600);
    const key = deckKey(s, layout);
    s.ship.fuel -= 1;
    expect(deckKey(s, layout)).toBe(key);
    s.ship.fuel = (c.tank * FUEL_UNIT) / 2;
    expect(deckKey(s, layout)).not.toBe(key);
    s.ship.rations = RATION_UNIT;
    expect(shipLook(s).supplies.rations).toBeGreaterThan(0);
  });

  it('the racks are her hull\'s, not the class named on the form', () => {
    const s = newGame('supplies-hull');
    expect(s.setup.applicant.shipClass).toBe('dray');
    expect(rackRoom(s)).toBe(RACKS.dray - (s.ship.spares.new + s.ship.spares.used + s.ship.spares.salvaged));
    // Her plan made another class's, as a trade will make it.
    Object.assign(s.ship, { plan: 'bullock', ...ownPlan('bullock') });
    s.ship.spares = { new: 1, used: 2, salvaged: 0 };
    expect(rackRoom(s)).toBe(RACKS.bullock - 3);
    expect(shipLook(s).supplies.racks).toBe(RACKS.bullock);
  });

  it('a fitting that holds them says what is aboard on hover', () => {
    const s = newGame('supplies-hover');
    const plan = getPlan('dray');
    const at = (holds: 'rations' | 'spares') => {
      const f = plan.fixtures[fittings(plan).find((x) => x.holds === holds)!.f]!;
      return { kind: 'fixture' as const, id: f.id, at: { deck: f.deck, x: f.x, y: f.y } };
    };
    s.ship.rations = 29 * RATION_UNIT;
    s.ship.spares = { new: 1, used: 2, salvaged: 0 };
    expect(hoverText(s, plan, at('rations'))).toContain('Rations aboard: 29 days');
    expect(hoverText(s, plan, at('spares'))).toContain('Spares aboard: 1 new, 2 used, 0 salvaged');
  });
});
