import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { DEPOT_ADDONS, DEPOT_MODULES } from '../../src/content/depot';
import { TRAILER_MODULES, type HunterBayModule, type ModuleId } from '../../src/content/trailer';
import { DEPOT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { applyAction, bindingOf, openDepot, quote, spentIds, type DepotState } from '../../src/sim/depot';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { trailerBlast } from '../../src/sim/trailer';
import { createWorld, stepWorld } from '../../src/sim/world';

/**
 * The parts of Dec 7, 2026 between battles (SPEC §5.5 "Drone bays", §6 "BFR", §15 "Combat drones and
 * ECM (Dec 7)", "The BFR and the railgun's wake (Dec 7)"): the Sentinel bay, the Hunter bay, the BFR
 * cradle, and the ECM suite, stocked, sold, fitted, repaired, and refilled at a depot.
 */

const NEW_MODULES: ModuleId[] = ['sentinelBay', 'hunterBay', 'bfrCradle'];
const H = TRAILER_MODULES.hunterBay as HunterBayModule;

/** A run at a depot with plenty of salvage, towing `bays`; `set` fills in the stock. */
function atDepot(bays: (ModuleId | null)[] = [null, null, null, null], addons: AddonId[] = ['superTrailer'], set: Partial<DepotState> = {}): RunState {
  const run = newRun(11, 'class2', addons, {}, bays);
  return { ...run, battle: 1, next: 'depot', salvage: 3000, depot: { ...openDepot(run, run.behemoth), ...set } };
}

describe('the new parts are stocked', () => {
  it('a seeded depot offers each: the modules with a trailer in tow, the ECM suite to any hull', () => {
    const towing = newRun(3, 'class2', ['trailer']).behemoth;
    const bare = newRun(3).behemoth;
    const seen = new Set<string>();
    for (let key = 0; key < 300; key++) {
      for (const sector of [0, 2]) {
        for (const m of openDepot({ seed: 3, battle: 1 }, towing, key, sector).modules) seen.add(m.module);
        for (const a of openDepot({ seed: 3, battle: 1 }, bare, key, sector).addons) seen.add(a.addon);
      }
    }
    for (const id of [...NEW_MODULES, 'ecmSuite']) expect(seen, `${id} never stocked`).toContain(id);
  });

  it('at the spec prices, the BFR cradle Gen 2 and the rest Gen 1', () => {
    expect(DEPOT_MODULES.sentinelBay).toMatchObject({ price: 170, loadPrice: 25 });
    expect(DEPOT_MODULES.hunterBay).toMatchObject({ price: 190, loadPrice: 25 });
    expect(DEPOT_MODULES.bfrCradle).toMatchObject({ price: 260, gen: 2 });
    expect(DEPOT_ADDONS.ecmSuite).toMatchObject({ price: 130 });
    expect(DEPOT_MODULES.sentinelBay.gen ?? 1).toBe(1);
    expect(DEPOT_MODULES.hunterBay.gen ?? 1).toBe(1);
    expect(DEPOT_ADDONS.ecmSuite!.gen ?? 1).toBe(1);
  });
});

describe('the new modules at the depot', () => {
  for (const id of NEW_MODULES) {
    it(`${id}: bought, installed, removed, and resold`, () => {
      const run = atDepot(undefined, undefined, { modules: [{ module: id, sold: false }] });
      const buy = { kind: 'installModule', stock: 0, bay: 1 } as const;
      expect(quote(run, buy)).toEqual({ ok: true, salvage: DEPOT_MODULES[id].price, actions: 1 });
      const fitted = applyAction(run, buy);
      const bay = fitted.behemoth.trailer!.bays[1]!;
      expect(bay.module).toBe(id);
      const def = TRAILER_MODULES[id];
      if (def.kind === 'pod') {
        // A pod: its launcher is a hardpoint in the bay, arriving loaded.
        expect(bay.hp).toBeNull();
        expect(fitted.behemoth.hardpoints.find((h) => h.slot === 'bay1')).toMatchObject({ weapon: def.weapon, hp: def.hp, ammo: WEAPONS[def.weapon].ammo });
      } else {
        // Two loads, two drones; five hunters (Dec 29, 2026).
        expect(bay).toEqual({ module: id, hp: def.hp, loads: def.kind === 'hunters' ? 5 : 2 });
      }
      const back = Math.floor(DEPOT_MODULES[id].price * DEPOT.resale);
      expect(quote(fitted, { kind: 'removeModule', bay: 1 })).toEqual({ ok: true, salvage: -back, actions: 0 });
      const out = applyAction(fitted, { kind: 'removeModule', bay: 1 });
      expect(out.behemoth.trailer!.bays[1]).toBeNull();
      expect(out.behemoth.hardpoints.some((h) => h.slot === 'bay1')).toBe(false);
      expect(out.salvage).toBe(run.salvage - DEPOT_MODULES[id].price + back);
    });
  }

  it('lost sentinels are replaced as a rearm, priced per drone', () => {
    const run = atDepot(['sentinelBay', null, null, null]);
    run.behemoth.trailer!.bays[0]!.loads = 1;
    const rearm = { kind: 'rearm', slot: 'bay0' } as const;
    expect(quote(run, rearm)).toEqual({ ok: true, salvage: DEPOT.rearmBase + 25, actions: 1 });
    expect(applyAction(run, rearm).behemoth.trailer!.bays[0]!.loads).toBe(2);
    run.behemoth.trailer!.bays[0]!.loads = 2;
    expect(quote(run, rearm)).toEqual({ ok: false, reason: 'Full' });
  });

  it("a hunter bay's rearm is its lost drones alone, at 25 a drone, offered only when one is lost", () => {
    const run = atDepot(['hunterBay', null, null, null]);
    const bay = run.behemoth.trailer!.bays[0]!;
    expect(bay).toEqual({ module: 'hunterBay', hp: H.hp, loads: 5 });
    const rearm = { kind: 'rearm', slot: 'bay0' } as const;
    // A whole bay: nothing to rearm, and Rearm all doesn't count it.
    expect(quote(run, rearm)).toEqual({ ok: false, reason: 'Full' });
    expect(spentIds(run.behemoth)).not.toContain('bay0');
    bay.loads = 2;
    expect(spentIds(run.behemoth)).toContain('bay0');
    expect(quote(run, rearm)).toEqual({ ok: true, salvage: DEPOT.rearmBase + 3 * 25, actions: 1 });
    expect(DEPOT_MODULES.hunterBay).toEqual({ price: 190, weight: 1.5, loadPrice: 25 });
    expect(applyAction(run, rearm).behemoth.trailer!.bays[0]).toEqual({ module: 'hunterBay', hp: H.hp, loads: 5 });
  });

  it('the next BFR is 60 at the depot', () => {
    const run = atDepot(['bfrCradle', null, null, null]);
    const rearm = { kind: 'rearm', slot: 'bay0' } as const;
    expect(quote(run, rearm)).toEqual({ ok: false, reason: 'Full' });
    run.behemoth.hardpoints.find((h) => h.slot === 'bay0')!.ammo = 0;
    expect(quote(run, rearm)).toEqual({ ok: true, salvage: 60, actions: 1 });
    expect(applyAction(run, rearm).behemoth.hardpoints.find((h) => h.slot === 'bay0')!.ammo).toBe(1);
  });

  it('the BFR fires on Space by default and can be rebound, but never to Auto', () => {
    const run = atDepot(['bfrCradle', null, null, null]);
    expect(bindingOf(run.behemoth, 'bay0')).toBe('space');
    expect(quote(run, { kind: 'bind', slot: 'bay0', binding: 'auto' })).toEqual({ ok: false, reason: 'Not allowed' });
    expect(quote(run, { kind: 'bind', slot: 'bay0', binding: 'lmb' })).toMatchObject({ ok: true });
    // The missile erector beside it still can.
    const erector = atDepot(['missileErector', null, null, null]);
    expect(quote(erector, { kind: 'bind', slot: 'bay0', binding: 'auto' })).toMatchObject({ ok: true });
  });
});

describe("the trailer's cook-off with the new modules", () => {
  it('the BFR aboard adds its 320 damage at the erector radius; fired, nothing', () => {
    const loaded = restoreBehemoth(newRun(1, 'class2', ['trailer'], {}, ['bfrCradle', null]).behemoth, 0, 0);
    const frame = loaded.trailer!.def.blast;
    expect(trailerBlast(loaded, loaded.trailer!)).toEqual({ radius: frame.radius + 50, damage: frame.damage + 320 });
    loaded.hardpoints.find((h) => h.slot.id === 'bay0')!.ammo = 0;
    expect(trailerBlast(loaded, loaded.trailer!)).toEqual(frame);
  });

  it("the combat drone bays add the repair bay's share, by drones left", () => {
    const b = restoreBehemoth(newRun(1, 'class2', ['trailer'], {}, ['sentinelBay', 'hunterBay']).behemoth, 0, 0);
    const frame = b.trailer!.def.blast;
    expect(trailerBlast(b, b.trailer!)).toEqual({ radius: frame.radius + 28, damage: frame.damage + 60 });
    // One hunter of five left: a fifth of its share.
    b.trailer!.bays[1]!.loads = 1;
    const one = trailerBlast(b, b.trailer!);
    expect(one.radius).toBeCloseTo(frame.radius + 14 + 14 / 5);
    expect(one.damage).toBeCloseTo(frame.damage + 30 + 30 / 5);
  });
});

describe('the ECM suite at the depot', () => {
  it('bolts on, repairs at the blowout panels\' rate, and sells back', () => {
    const run = atDepot([], [], { addons: [{ addon: 'ecmSuite', sold: false }] });
    expect(quote(run, { kind: 'installAddon', stock: 0 })).toEqual({ ok: true, salvage: 130, actions: 1 });
    const fitted = applyAction(run, { kind: 'installAddon', stock: 0 });
    expect(fitted.behemoth.addons.find((a) => a.id === 'ecmSuite')).toEqual({ id: 'ecmSuite', hp: 30 });
    fitted.behemoth.addons.find((a) => a.id === 'ecmSuite')!.hp = 0;
    expect(quote(fitted, { kind: 'repair', component: 'ecmSuite' })).toEqual({ ok: true, salvage: DEPOT.repairBase + 30 * DEPOT.perHp.panels, actions: 1 });
    expect(applyAction(fitted, { kind: 'repair', component: 'ecmSuite' }).behemoth.addons.find((a) => a.id === 'ecmSuite')!.hp).toBe(30);
    fitted.behemoth.addons.find((a) => a.id === 'ecmSuite')!.hp = 30;
    expect(quote(fitted, { kind: 'removeAddon', addon: 'ecmSuite' })).toEqual({ ok: true, salvage: -Math.floor(130 * DEPOT.resale), actions: 0 });
  });
});

describe('in battle, for now', () => {
  it('a Behemoth with all four new parts fights 10 s with Space held and nothing breaks', { timeout: 10_000 }, () => {
    const w = createWorld({ seed: 3, frameWidth: 480, fieldRows: 16, behemoth: newRun(3, 'class2', ['ecmSuite', 'heavyTrailer'], {}, ['sentinelBay', 'hunterBay', 'bfrCradle']).behemoth });
    for (let i = 0; i < 600; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 250, aimY: w.behemoth.y, fireMissile: true });
    // The rocket is away: the cradle is empty.
    expect(w.behemoth.hardpoints.find((h) => h.slot.id === 'bay2')!.ammo).toBe(0);
  });
});
