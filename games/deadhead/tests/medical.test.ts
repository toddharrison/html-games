// Medical stores (SPEC 8.7, 11.5): packs in the medicine cabinet, bought at any dock office, one used by each
// treatment, a worse chance with none; drawn in the cabinet and said on hover.

import { describe, expect, it } from 'vitest';
import { START } from '../src/content/start.ts';
import { MEDICAL } from '../src/content/upkeep.ts';
import { fittings, stocking, MEDICAL_SLOTS, type Supplies } from '../src/render/supplies.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { harm } from '../src/sim/hazards.ts';
import { getPlan, ownPlan, PLANS } from '../src/sim/plans.ts';
import { shipLook } from '../src/render/deck.ts';
import { cabinetRoom } from '../src/sim/yard.ts';
import { finishTreat, treatChance } from '../src/sim/wounds.ts';
import { hoverText } from '../src/ui/targets.ts';
import { crewed } from './helpers.ts';

const stock: Supplies = { fuel: 1, reserve: 0.1, rations: 1, spares: [], racks: 8, medical: 1, casks: 0 };

describe('medical stores', () => {
  it('she starts with a few packs, and the cabinet has room by class', () => {
    const s = crewed('med-1', 0);
    expect(s.ship.medical).toBe(START.medical);
    expect(cabinetRoom(s)).toBe(MEDICAL.room.dray - START.medical);
  });

  it('the cabinet is her hull\'s, not the class named on the form', () => {
    const s = crewed('med-hull', 0);
    // Her plan made another class's, as a trade will make it.
    Object.assign(s.ship, { plan: 'whippet', ...ownPlan('whippet') });
    expect(cabinetRoom(s)).toBe(MEDICAL.room.whippet - START.medical);
    s.ship.medical = MEDICAL.room.whippet;
    expect(cabinetRoom(s)).toBe(0);
    expect(applyCommand(s, { c: 'medical', n: 1 })).toBe(false);
    // Drawn full in her cabinet.
    expect(shipLook(s).supplies.medical).toBe(1);
  });

  it('a dock office sells them, a pack at a time, to the cabinet\'s room and the cash', () => {
    const s = crewed('med-2', 0);
    const money = s.money;
    expect(applyCommand(s, { c: 'medical', n: 2 })).toBe(true);
    expect(s.ship.medical).toBe(START.medical + 2);
    expect(s.money).toBe(money - 2 * MEDICAL.price);
    expect(applyCommand(s, { c: 'medical', n: cabinetRoom(s) + 1 })).toBe(false);
    s.money = MEDICAL.price - 1;
    expect(applyCommand(s, { c: 'medical', n: 1 })).toBe(false);
    s.money = 10_000;
    s.ship.docked = null;
    expect(applyCommand(s, { c: 'medical', n: 1 })).toBe(false);
  });

  it('a treatment uses a pack, taken or not; with none the chance is worse', () => {
    const s = crewed('med-3', 1);
    const [me, p] = s.people;
    me!.skills.medicine = 2;
    harm(s, p!, 40);
    const withStores = treatChance(s, me!, p!);
    finishTreat(s, me!, p!.id);
    expect(s.ship.medical).toBe(START.medical - 1);
    s.ship.medical = 0;
    expect(treatChance(s, me!, p!)).toBe(Math.max(5, withStores - MEDICAL.without));
    finishTreat(s, me!, p!.id);
    expect(s.ship.medical).toBe(0);
  });

  it('every ship has a medicine cabinet, drawn holding its share', () => {
    for (const id of Object.keys(PLANS)) {
      const plan = getPlan(id);
      const cab = fittings(plan).filter((x) => x.holds === 'medical');
      expect(cab.length, id).toBeGreaterThan(0);
      const items = (f: number, medical: number) => (stocking(plan, { ...stock, medical }).get(f) as { items: (string | null)[] }).items.filter((i) => i !== null).length;
      expect(items(cab[0]!.f, 1), id).toBe(MEDICAL_SLOTS);
      expect(items(cab[0]!.f, 0), id).toBe(0);
      expect(items(cab[0]!.f, 0.05), id).toBe(1);
    }
  });

  it('the cabinet says what is in it on hover', () => {
    const s = crewed('med-4', 0);
    const plan = getPlan('dray');
    const f = plan.fixtures.find((x) => x.kind === 'medCabinet')!;
    const t = { kind: 'fixture' as const, id: f.id, at: { deck: f.deck, x: f.x, y: f.y } };
    expect(hoverText(s, plan, t)).toContain(`Medical stores: ${START.medical} packs.`);
    s.ship.medical = 0;
    expect(hoverText(s, plan, t)).toContain('a dressing and a hope');
  });
});
