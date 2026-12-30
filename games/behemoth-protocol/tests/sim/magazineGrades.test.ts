import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { DEPOT } from '../../src/content/tuning';
import { GRADES, NO_UPGRADES, type Upgrades } from '../../src/content/upgrades';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { loadoutOf } from '../../src/dev/scenario';
import { createBehemoth, fullLoad, IDLE_COMMAND, magazineRounds, type BehemothState } from '../../src/sim/behemoth';
import { applyAction, fullAmmo, openDepot, quote } from '../../src/sim/depot';
import { munitionsShare, rearmAll } from '../../src/sim/mapEvents';
import { applyWear, practiceBehemoth } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld } from '../../src/sim/world';

/**
 * A better magazine holds more (SPEC §5.1, §5.6; the user, Dec 29, 2026): every weapon the hull's
 * magazine feeds carries ×1.25 its rounds under a Gen 2 magazine and ×1.5 under a Gen 3, to the
 * nearest round; a pod keeps its own.
 */

const c = CHASSIS.class2;
const graded = (gen: 1 | 2 | 3): Upgrades => (gen === 1 ? NO_UPGRADES : { grades: { magazine: gen }, mods: {} });
/** A Class II with these weapons on its slots (the rest stock), these add-ons, trailer bays, and magazine grade. */
const make = (gen: 1 | 2 | 3, guns: Record<string, WeaponId> = {}, addons: AddonId[] = [], bays: ('missilePod' | 'ammoBunker' | null)[] = []): BehemothState =>
  createBehemoth(c, Object.fromEntries(Object.entries({ ...c.loadout, ...guns }).map(([slot, id]) => [slot, WEAPONS[id]])), 0, 0, addons, bays, graded(gen));
const at = (b: BehemothState, slot: string) => b.hardpoints.find((h) => h.slot.id === slot)!;
/** A run at a depot with lots of salvage, its hull as `run` has it. */
const atDepot = (run: RunState): RunState => ({ ...run, battle: 1, next: 'depot', salvage: 5000, depot: openDepot({ seed: run.seed, battle: 1 }, run.behemoth) });

describe('a better magazine holds more rounds for every weapon it feeds', () => {
  it('the grades say so, in the content: ×1.25 at Gen 2, ×1.5 at Gen 3; the cook-off, mass, and integrity as they were', () => {
    expect(GRADES.magazine[2]).toMatchObject({ ammo: 1.25, cookOff: 0.7, mass: 8, hp: 1.5 });
    expect(GRADES.magazine[3]).toMatchObject({ ammo: 1.5, cookOff: 0.45, mass: 16, hp: 2 });
  });

  it('a hull mount: the missile rack 24, 30, 36; the siege howitzer 22, 28 (27.5 rounds up), 33; the ballistic missile 9, 11, 14', () => {
    const counts = (slot: string, gun: WeaponId) => ([1, 2, 3] as const).map((gen) => at(make(gen, { [slot]: gun }), slot).ammo);
    expect(counts('spine', 'missileRack')).toEqual([24, 30, 36]);
    expect(counts('turret', 'siegeHowitzer')).toEqual([22, 28, 33]);
    expect(counts('turret', 'ballisticMissile')).toEqual([9, 11, 14]);
  });

  it("a mount an add-on adds (a sponson) counts as the hull's; a pod on the trailer keeps its own", () => {
    const [g1, g3] = ([1, 3] as const).map((gen) => make(gen, { sponsonL: 'mortar' }, ['sponsonL', 'trailer'], ['missilePod']));
    expect([at(g1!, 'sponsonL').ammo, at(g3!, 'sponsonL').ammo]).toEqual([40, 60]);
    expect(magazineRounds(g3!).map((h) => h.slot.id)).toContain('sponsonL');
    expect([at(g1!, 'bay0').ammo, at(g3!, 'bay0').ammo]).toEqual([WEAPONS.podMissiles.ammo, WEAPONS.podMissiles.ammo]);
    expect(magazineRounds(g3!).map((h) => h.slot.id)).not.toContain('bay0');
  });

  it("never fewer than the weapon's own, and a Gen 1 magazine is every weapon's own count", () => {
    for (const w of Object.values(WEAPONS)) {
      if (w.ammo === undefined) continue;
      expect(fullLoad(c, c.hardpoints[0]!, w), w.id).toBe(w.ammo);
      for (const gen of [2, 3] as const) expect(fullLoad({ ...c, magazine: { ...c.magazine, ammo: GRADES.magazine[gen].ammo } }, c.hardpoints[0]!, w)!).toBeGreaterThanOrEqual(w.ammo);
    }
  });
});

describe('everything that reads a full load follows the grade', () => {
  const run3 = () => newRun(11, 'class2', ['trailer'], {}, ['ammoBunker', null], graded(3));

  it('a new run, and a new battle from it, start with the fuller count; a saved count over the room is cut to it', () => {
    const run = run3();
    expect(run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(36);
    expect(at(restoreBehemoth(run.behemoth, 0, 0), 'spine').ammo).toBe(36);
    run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo = 50;
    expect(at(restoreBehemoth(run.behemoth, 0, 0), 'spine').ammo).toBe(36);
    const plain = newRun(11);
    plain.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo = 36;
    expect(at(restoreBehemoth(plain.behemoth, 0, 0), 'spine').ammo).toBe(24);
  });

  it("the depot's rearm is per round of the fuller count, and Rearm all and an event's rearm fill to it", () => {
    for (const gen of [1, 2, 3] as const) {
      const run = atDepot(newRun(11, 'class2', [], {}, [], graded(gen)));
      run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo = 0;
      const full = [24, 30, 36][gen - 1]!;
      expect(fullAmmo(run.behemoth, 'spine')).toBe(full);
      expect(quote(run, { kind: 'rearm', slot: 'spine' })).toEqual({ ok: true, salvage: DEPOT.rearmBase + Math.ceil(full * DEPOT_WEAPONS.missileRack!.roundPrice!), actions: 1 });
      expect(applyAction(run, { kind: 'rearm', slot: 'spine' }).behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(full);
      expect(applyAction(run, { kind: 'rearmAll' }).behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(full);
      const s = structuredClone(run.behemoth);
      expect(munitionsShare(s)).toBe(0);
      rearmAll(s);
      expect(s.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(full);
      expect(munitionsShare(s)).toBe(1);
    }
  });

  it('a weapon bought and fitted arrives with the fuller count', () => {
    const run = atDepot(run3());
    run.depot = { ...run.depot!, stock: [{ weapon: 'mortar', sold: false }] };
    run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.weapon = null;
    const after = applyAction(run, { kind: 'install', slot: 'spine', stock: 0 });
    expect(after.behemoth.hardpoints.find((h) => h.slot === 'spine')).toMatchObject({ weapon: 'mortar', ammo: 60 });
  });

  it('a bunker refills a dry weapon with a full load of the fuller count', () => {
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 21, behemoth: run3().behemoth });
    w.encounter.off = true;
    w.enemies.length = 0;
    at(w.behemoth, 'spine').ammo = 0;
    for (let i = 0; i < 60 * 10 && at(w.behemoth, 'spine').ammo === 0; i++) stepWorld(w, IDLE_COMMAND);
    expect(at(w.behemoth, 'spine').ammo).toBe(36);
  });

  it('`?wear=ammo:50` is half of the fuller count', () => {
    const b = practiceBehemoth(loadoutOf(new URLSearchParams({ grades: 'magazine:3' })));
    expect(b.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(36);
    applyWear(b, { ammo: 50 });
    expect(b.hardpoints.find((h) => h.slot === 'spine')!.ammo).toBe(18);
  });
});

describe('buying the grade', () => {
  /** A Class II at a depot with this magazine grade for sale, its rack holding `rounds`. */
  const selling = (from: 1 | 2, to: 2 | 3, rounds: number): RunState => {
    const run = atDepot(newRun(11, 'class2', [], {}, [], graded(from)));
    run.depot = { ...run.depot!, grades: [{ component: 'magazine', gen: to, sold: false }] };
    run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo = rounds;
    return run;
  };
  const rack = (run: RunState) => run.behemoth.hardpoints.find((h) => h.slot === 'spine')!.ammo;

  it('keeps the rounds held and fills the new room: 10 of 24 to Gen 2 is 16 of 30; full at Gen 2 to Gen 3 is 36; empty to Gen 3 is the 12 of new room', () => {
    expect(rack(applyAction(selling(1, 2, 10), { kind: 'installGrade', stock: 0 }))).toBe(16);
    expect(rack(applyAction(selling(2, 3, 30), { kind: 'installGrade', stock: 0 }))).toBe(36);
    expect(rack(applyAction(selling(1, 3, 0), { kind: 'installGrade', stock: 0 }))).toBe(12);
  });

  it('a fit with more rounds than room is cut to the room', () => {
    expect(rack(applyAction(selling(1, 2, 40), { kind: 'installGrade', stock: 0 }))).toBe(30);
  });

  it('a pod in a bay keeps its own count', () => {
    const run = atDepot(newRun(11, 'class2', ['trailer'], {}, ['missilePod', null]));
    run.depot = { ...run.depot!, grades: [{ component: 'magazine', gen: 3, sold: false }] };
    const after = applyAction(run, { kind: 'installGrade', stock: 0 });
    expect(after.behemoth.hardpoints.find((h) => h.slot === 'bay0')!.ammo).toBe(WEAPONS.podMissiles.ammo);
    expect(snapshotBehemoth(restoreBehemoth(after.behemoth, 0, 0)).hardpoints.find((h) => h.slot === 'bay0')!.ammo).toBe(WEAPONS.podMissiles.ammo);
  });
});
