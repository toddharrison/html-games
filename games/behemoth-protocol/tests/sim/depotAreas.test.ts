import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DEPOT_MODULES, DEPOT_WEAPONS } from '../../src/content/depot';
import { moduleMagazines, TRAILER_MODULES } from '../../src/content/trailer';
import { DEPOT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { applyAction, areaMissing, areaOf, driveAreas, openDepot, ownDrive, quote, setDriveHp, spentIds, type DepotAction } from '../../src/sim/depot';
import { newRun, type RunState } from '../../src/sim/run';

/** A run at the depot on a hull, with plenty of salvage unless told. */
function atDepot(chassis: ChassisId, salvage = 5000, addons: Parameters<typeof newRun>[2] = []): RunState {
  const run = newRun(7, chassis, addons);
  return { ...run, battle: 1, next: 'depot', salvage, depot: openDepot(run, run.behemoth) };
}

/** Sets each own drive set's integrity to `hp[i]` points below its full. */
function wear(run: RunState, missing: number[]): void {
  ownDrive(run.behemoth).forEach((d, i) => setDriveHp(run.behemoth, i, d.def.hp - missing[i]!));
}

const hps = (run: RunState) => ownDrive(run.behemoth).map((d) => d.hp);
const fulls = (run: RunState) => ownDrive(run.behemoth).map((d) => d.def.hp);
const repair = (component: string): DepotAction => ({ kind: 'repair', component });
const price = (missing: number) => DEPOT.repairBase + Math.ceil(missing * DEPOT.perHp.treads);

describe('the drive repairs by area (SPEC §8.2)', () => {
  it("every hull's areas hold each of its own sets exactly once", () => {
    for (const c of Object.values(CHASSIS)) {
      const run = atDepot(c.id);
      const ids = driveAreas(run.behemoth).flatMap((a) => a.sets.map((d) => d.def.id));
      expect(ids.sort(), c.id).toEqual(c.drive.sets.map((d) => d.id).sort());
    }
    expect(driveAreas(atDepot('dreadnought').behemoth).map((a) => a.name)).toEqual(['Fore treads', 'Aft treads']);
    expect(driveAreas(atDepot('strider').behemoth).map((a) => a.name)).toEqual(['Legs']);
    expect(driveAreas(atDepot('skimmer').behemoth).map((a) => a.name)).toEqual(['Skirts']);
    expect(driveAreas(atDepot('class2').behemoth).map((a) => [a.name, a.sets.length])).toEqual([['Treads', 1]]);
  });

  for (const hull of ['strider', 'skimmer'] as const) {
    it(`one action puts all four of the ${hull}'s sets right, from any set's id`, () => {
      const run = atDepot(hull);
      wear(run, [8, 4, 10, 2]);
      const before = DEPOT.actions;
      for (const d of ownDrive(run.behemoth)) expect(quote(run, repair(d.def.id))).toEqual({ ok: true, salvage: price(24), actions: 1 });
      const after = applyAction(run, repair(ownDrive(run.behemoth)[2]!.def.id));
      expect(hps(after)).toEqual(fulls(after));
      expect(after.depot!.actions).toBe(before - 1);
      expect(after.salvage).toBe(run.salvage - price(24));
      expect(quote(after, repair('treads'))).toEqual({ ok: false, reason: 'Undamaged' });
    });
  }

  it('costs the flat fee once, where the sets repaired one by one paid it four times', () => {
    const run = atDepot('strider');
    const missing = [8, 4, 10, 2];
    wear(run, missing);
    const q = quote(run, repair('treads'));
    const perSet = missing.reduce((sum, m) => sum + price(m), 0);
    expect(q).toMatchObject({ ok: true, salvage: DEPOT.repairBase + Math.ceil(24 * DEPOT.perHp.treads) });
    expect(perSet - (q.ok ? q.salvage : 0)).toBe(3 * DEPOT.repairBase);
  });

  it("the Dreadnought's fore and aft treads are two areas, each leaving the other as it was", () => {
    const run = atDepot('dreadnought');
    wear(run, [30, 20, 6, 10]);
    const [fore, aft] = ['treads', 'treadsAL'];
    expect(quote(run, repair('treadsFR'))).toEqual({ ok: true, salvage: price(50), actions: 1 });
    expect(quote(run, repair('treadsAR'))).toEqual({ ok: true, salvage: price(16), actions: 1 });
    const full = fulls(run);
    const afterFore = applyAction(run, repair(fore));
    expect(hps(afterFore)).toEqual([full[0], full[1], full[2]! - 6, full[3]! - 10]);
    const afterAft = applyAction(run, repair(aft));
    expect(hps(afterAft)).toEqual([full[0]! - 30, full[1]! - 20, full[2], full[3]]);
    const both = applyAction(afterFore, repair(aft));
    expect(hps(both)).toEqual(full);
    expect(both.depot!.actions).toBe(DEPOT.actions - 2);
  });

  it("the Dreadnought's outboard treads keep their own repair at their own price, untouched by either area's", () => {
    const run = atDepot('dreadnought', 5000, ['outerTreads']);
    wear(run, [30, 20, 6, 10]);
    const outer = run.behemoth.addons.find((a) => a.id === 'outerTreads')!;
    const max = outer.hp!;
    outer.hp = max - 40;
    const after = applyAction(applyAction(run, repair('treads')), repair('treadsAL'));
    expect(hps(after)).toEqual(fulls(after));
    expect(after.behemoth.addons.find((a) => a.id === 'outerTreads')!.hp).toBe(max - 40);
    expect(quote(after, repair('outerTreads'))).toEqual({ ok: true, salvage: price(40), actions: 1 });
    const fixed = applyAction(after, repair('outerTreads'));
    expect(fixed.behemoth.addons.find((a) => a.id === 'outerTreads')!.hp).toBe(max);
    expect(fixed.depot!.actions).toBe(DEPOT.actions - 3);
  });

  it('patches an area partway when salvage is short: whole points after one fee, the same share to every set', () => {
    // 60 points missing; 40 salvage buys (40 - 10) / 1.5 = 20 of them, a third of each set's damage.
    const run = atDepot('strider', 40);
    wear(run, [20, 10, 0, 30]);
    const q = quote(run, repair('legAR'));
    expect(q).toEqual({ ok: true, salvage: 40, actions: 1, partial: 20 });
    const after = applyAction(run, repair('legAR'));
    const full = fulls(run);
    const got = hps(after).map((hp, i) => hp - (full[i]! - [20, 10, 0, 30][i]!));
    expect(got[0]).toBeCloseTo(20 / 3);
    expect(got[1]).toBeCloseTo(10 / 3);
    expect(got[2]).toBe(0);
    expect(got[3]).toBeCloseTo(10);
    expect(after.salvage).toBe(0);
    expect(after.depot!.actions).toBe(DEPOT.actions - 1);
    // The label's N is over the whole area: "Repair legs to N%".
    const area = areaOf(after.behemoth, 'treads')!;
    const max = full.reduce((a, b) => a + b, 0);
    expect(Math.floor((1 - areaMissing(area) / max) * 100)).toBe(Math.floor(((max - 40) / max) * 100));
  });

  it('brings a set at zero back with its area, in full or partway', () => {
    const run = atDepot('strider', 5000);
    const full = fulls(run);
    wear(run, [0, full[1]!, 0, 0]);
    expect(hps(run)[1]).toBe(0);
    expect(hps(applyAction(run, repair('treads')))).toEqual(full);
    // Partway it gets its share like the rest: here the only damage, so all the points bought.
    const short = { ...run, salvage: DEPOT.repairBase + 15 };
    expect(hps(applyAction(short, repair('treads')))[1]).toBeCloseTo(10);
  });

  it("the Class II's tread repair is what it was: one set, the same price, the same partial", () => {
    const run = atDepot('class2', 55);
    run.behemoth.treads = 40;
    expect(quote(run, repair('treads'))).toEqual({ ok: true, salvage: 55, actions: 1, partial: 30 });
    expect(applyAction(run, repair('treads')).behemoth.treads).toBe(70);
    expect(quote({ ...run, salvage: 500 }, repair('treads'))).toEqual({ ok: true, salvage: price(60), actions: 1 });
    expect(applyAction(run, repair('treads')).behemoth.drive).toBeUndefined();
  });
});

describe('Rearm all beside the rearm of one thing (SPEC §8.2)', () => {
  /** A Carrier with every kind of thing that spends: a flamer and rocket artillery on the hull, a pod and the BFR on the trailer, and its three drone decks. */
  function spent(salvage = 5000): RunState {
    const run = newRun(7, 'carrier', ['trailer'], { flankL: 'flamethrower', island: 'rocketArtillery' }, ['missilePod', 'bfrCradle']);
    const s = run.behemoth;
    for (const h of s.hardpoints) if (h.ammo !== null) h.ammo = Math.floor(h.ammo / 4);
    s.hardpoints.find((h) => h.slot === 'bay1')!.ammo = 0;
    s.deck![0]!.loads = 0;
    s.deck![1]!.loads = 1;
    s.deck![2] = { ...s.deck![2]!, loads: 1, magazines: 2 };
    return { ...run, battle: 1, next: 'depot', salvage, depot: openDepot(run, run.behemoth) };
  }

  /** The sum of each spent thing's own rearm quote. */
  const separately = (run: RunState) =>
    spentIds(run.behemoth).reduce((sum, slot) => {
      const q = quote(run, { kind: 'rearm', slot });
      return sum + (q.ok ? q.salvage : NaN);
    }, 0);

  it('one action rearms every munitions weapon, pod, the BFR, the drone decks, and the hunters’ magazines', () => {
    const run = spent();
    expect(spentIds(run.behemoth)).toEqual(expect.arrayContaining(['island', 'flankL', 'bay0', 'bay1', 'deck0', 'deck1', 'deck2']));
    const after = applyAction(run, { kind: 'rearmAll' });
    expect(after.depot!.actions).toBe(DEPOT.actions - 1);
    for (const h of after.behemoth.hardpoints) if (h.ammo !== null) expect(h.ammo, h.slot).toBe(WEAPONS[h.weapon!].ammo);
    expect(after.behemoth.hardpoints.find((h) => h.slot === 'bay1')!.ammo).toBe(1);
    expect(after.behemoth.deck!.map((b) => b!.loads)).toEqual([3, 3, 3]);
    expect(after.behemoth.deck![2]!.magazines).toBe(moduleMagazines(TRAILER_MODULES.hunterBay));
    expect(spentIds(after.behemoth)).toEqual([]);
    expect(quote(after, { kind: 'rearmAll' })).toEqual({ ok: false, reason: 'Full' });
  });

  it("costs exactly the sum of each thing's own rearm, fee and all: the saving is the actions", () => {
    const run = spent();
    const sum = separately(run);
    expect(sum).toBeGreaterThan(0);
    expect(quote(run, { kind: 'rearmAll' })).toEqual({ ok: true, salvage: sum, actions: 1 });
    expect(applyAction(run, { kind: 'rearmAll' }).salvage).toBe(run.salvage - sum);
  });

  it("the rearm of one thing is still there, at its own price, and leaves the rest spent", () => {
    const run = spent();
    const flamer = WEAPONS.flamethrower.ammo!;
    const q = quote(run, { kind: 'rearm', slot: 'flankL' });
    expect(q).toEqual({ ok: true, salvage: DEPOT.rearmBase + Math.ceil((flamer - Math.floor(flamer / 4)) * DEPOT_WEAPONS.flamethrower!.roundPrice!), actions: 1 });
    const after = applyAction(run, { kind: 'rearm', slot: 'flankL' });
    expect(after.behemoth.hardpoints.find((h) => h.slot === 'flankL')!.ammo).toBe(flamer);
    expect(spentIds(after.behemoth)).toEqual(spentIds(run.behemoth).filter((id) => id !== 'flankL'));
    expect(after.depot!.actions).toBe(DEPOT.actions - 1);
  });

  it('a purse short of the sum refuses Rearm all, while a rearm it can afford goes through', () => {
    const run = spent(DEPOT.rearmBase + 50);
    expect(quote(run, { kind: 'rearmAll' })).toEqual({ ok: false, reason: 'Not enough salvage' });
    expect(quote(run, { kind: 'rearm', slot: 'bay1' })).toEqual({ ok: true, salvage: DEPOT.rearmBase + DEPOT_MODULES.bfrCradle.roundPrice!, actions: 1 });
    expect(applyAction(run, { kind: 'rearmAll' })).toBe(run);
  });

  it('nothing spent offers neither', () => {
    const fresh = atDepot('class2');
    expect(spentIds(fresh.behemoth)).toEqual([]);
    expect(quote(fresh, { kind: 'rearmAll' })).toEqual({ ok: false, reason: 'Full' });
    expect(quote(fresh, { kind: 'rearm', slot: 'spine' })).toEqual({ ok: false, reason: 'Full' });
  });
});

describe('undo', () => {
  it('an area repair, a rearm, and Rearm all leave the run they were given untouched, so going back restores it all', () => {
    const base = newRun(7, 'dreadnought', [], { battLM: 'rocketArtillery', battL1: 'flamethrower' });
    const run: RunState = { ...base, battle: 1, next: 'depot', salvage: 300, depot: openDepot(base, base.behemoth) };
    wear(run, [30, 20, 6, 10]);
    run.behemoth.hardpoints.find((h) => h.slot === 'battLM')!.ammo = 0;
    run.behemoth.hardpoints.find((h) => h.slot === 'battL1')!.ammo = 0;
    const copy = structuredClone(run);
    const after = applyAction(applyAction(applyAction(run, repair('treads')), { kind: 'rearm', slot: 'battLM' }), { kind: 'rearmAll' });
    expect(after.depot!.actions).toBe(DEPOT.actions - 3);
    expect(run).toEqual(copy);
    expect(hps(run)).toEqual(hps(copy));
    expect(run.salvage).toBe(300);
    expect(run.depot!.actions).toBe(DEPOT.actions);
  });
});
