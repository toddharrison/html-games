import { describe, expect, it, vi } from 'vitest';
import { BOT_POLICY } from '../../src/content/botPolicy';
import { BOT_STYLE_IDS } from '../../src/content/botStyles';
import { ARMOR_ARCS, CHASSIS, type ArmorArc } from '../../src/content/chassis';
import { DEPOT_TRACKS } from '../../src/content/depot';
import { DEPOT, EVENTS } from '../../src/content/tuning';
import { ARMOR_GRADES, ARMOR_PARTS, armorPart, GRADES, NO_UPGRADES, TRACKS, type Upgrades } from '../../src/content/upgrades';
import { WEAPONS } from '../../src/content/weapons';
import { botDepotStep } from '../../src/input/botRun';
import { paramValue } from '../../src/params';
import { createBehemoth, loadMass, type BehemothState } from '../../src/sim/behemoth';
import { applyAction, armorMissing, damageOf, fittedChassis, openDepot, quote, tracksOf, type DepotState } from '../../src/sim/depot';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type BehemothSnapshot, type RunState } from '../../src/sim/run';
import { CORE_COMPONENTS, fitChassis, upgradeMass } from '../../src/sim/upgrades';
import { createWorld } from '../../src/sim/world';
import { DepotScene } from '../../src/scenes/DepotScene';

// The depot's screen is stood up without Phaser, for what its armor panel says (fix (a) of section 2).
vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
vi.mock('../../src/scenes/flow', () => ({ checkpoint: vi.fn(), enterNode: vi.fn() }));

/** The armor's grade (SPEC §8.2a): one grade for every zone, Gen 1 to 3, bought whole at a depot, its Plate gone with the old armor. */

const c = CHASSIS.class2;
const loadout = () => Object.fromEntries(Object.entries(c.loadout).map(([slot, id]) => [slot, WEAPONS[id]]));
const make = (u: Upgrades = NO_UPGRADES): BehemothState => createBehemoth(c, loadout(), 0, 0, [], [], u);
const graded = (gen: 2 | 3, mods: Upgrades['mods'] = {}): Upgrades => ({ grades: {}, mods, armorFit: { gen } });
/** A zone's armor at full with the armor's grade `k` and `plate` Plate levels on it. */
const zone = (arc: ArmorArc, k: number, plate = 0) => Math.round(c.armor[arc] * k * (1 + plate * TRACKS.plate.per));

/** A run at a depot with plenty of salvage (a trailer in tow: its armor is not a zone), offering `gen` armor. */
function offering(gen: 2 | 3, salvage = 3000): RunState {
  const run = newRun(11, 'class2', ['trailer']);
  return { ...run, battle: 1, next: 'depot', salvage, depot: { ...openDepot({ seed: run.seed, battle: 1 }, run.behemoth), armorOffer: { gen, sold: false } } };
}
const BUY = { kind: 'installGrade', armor: true } as const;

/** Every item of a depot but its armor offer. */
const rest = (d: DepotState) => {
  const { armorOffer: _, ...others } = d;
  return others;
};

describe('the fitted armor', () => {
  it('Gen 1 is the chassis as it was: the same object, with or without the field written', () => {
    expect(fitChassis(c, NO_UPGRADES)).toBe(c);
    expect(fitChassis(c, { grades: {}, mods: {} })).toBe(c);
    expect(make().chassis).toBe(c);
  });

  it('Gen 2 and Gen 3 multiply every zone, both front halves included, by 1.25 and 1.5', () => {
    expect(ARMOR_GRADES[2].armor).toBe(1.25);
    expect(ARMOR_GRADES[3].armor).toBe(1.5);
    for (const gen of [2, 3] as const) {
      const b = make(graded(gen));
      for (const arc of ARMOR_ARCS) {
        expect(b.chassis.armor[arc]).toBe(zone(arc, ARMOR_GRADES[gen].armor));
        expect(b.armor[arc]).toEqual({ hp: b.chassis.armor[arc], max: b.chassis.armor[arc] });
      }
    }
    // Nothing else on the hull changes, and the chassis table is untouched.
    expect(make(graded(3)).chassis.reactor).toEqual(c.reactor);
    expect(CHASSIS.class2.armor.frontLeft).toBe(c.armor.frontLeft);
  });

  it('Plate on a zone multiplies the graded figure', () => {
    const b = make(graded(2, { 'armor.front': { plate: 2 }, 'armor.rear': { plate: 1 } }));
    expect(b.chassis.armor.frontLeft).toBe(zone('frontLeft', 1.25, 2));
    expect(b.chassis.armor.frontRight).toBe(zone('frontRight', 1.25, 2));
    expect(b.chassis.armor.rear).toBe(zone('rear', 1.25, 1));
    expect(b.chassis.armor.left).toBe(zone('left', 1.25));
  });

  it('weighs 12 t at Gen 2 and 24 t at Gen 3', () => {
    expect(upgradeMass(graded(2))).toBe(12);
    expect(upgradeMass(graded(3))).toBe(24);
    expect(loadMass(make(graded(2))) - loadMass(make())).toBeCloseTo(12);
    expect(loadMass(make(graded(3))) - loadMass(make())).toBeCloseTo(24);
  });
});

describe('the armor in battle and at the depot', () => {
  it('a hull restored from a snapshot with Gen 2 armor has the thicker zones in the sim, and its snapshot keeps the grade', () => {
    const s = snapshotBehemoth(make(graded(2)));
    expect(s.armorFit).toEqual({ gen: 2 });
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: s });
    for (const arc of ARMOR_ARCS) expect(w.behemoth.armor[arc].max).toBe(zone(arc, 1.25));
    expect(snapshotBehemoth(w.behemoth).armorFit).toEqual({ gen: 2 });
    // A hull with Gen 1 armor writes no field at all.
    expect('armorFit' in snapshotBehemoth(make())).toBe(false);
    expect('armorFit' in snapshotBehemoth(restoreBehemoth(newRun(3).behemoth, 0, 0))).toBe(false);
  });

  it("the depot's maxima and its re-plating price read the graded zones", () => {
    const run = offering(2);
    run.behemoth.armorFit = { gen: 2 };
    for (const arc of ARMOR_ARCS) {
      expect(fittedChassis(run.behemoth).armor[arc]).toBe(zone(arc, 1.25));
      run.behemoth.armor[arc] = 0;
    }
    // The trailer's armor is whole: only the zones are missing, at their graded figures.
    const missing = ARMOR_ARCS.reduce((sum, arc) => sum + zone(arc, 1.25), 0);
    expect(armorMissing(run.behemoth)).toBe(missing);
    expect(quote(run, { kind: 'repairArmor' })).toEqual({ ok: true, salvage: DEPOT.repairBase + Math.ceil(missing * DEPOT.perHp.armor), actions: 1 });
    const after = applyAction(run, { kind: 'repairArmor' });
    for (const arc of ARMOR_ARCS) expect(after.behemoth.armor[arc]).toBe(zone(arc, 1.25));
  });
});

describe("a depot's armor offer", () => {
  // A plain armor's offer: an armor of a kind can also come at the grade fitted (tests/sim/armorKindDepot.test.ts).
  it('offers a plain armor only at grades above the one fitted, up to the sector\'s top (DEPOT.topGen), seeded per depot', () => {
    const seen = { 2: 0, 3: 0, sector1Gen3: 0 };
    const stock = newRun(5).behemoth;
    const gen2 = { ...stock, armorFit: { gen: 2 as const } };
    const gen3 = { ...stock, armorFit: { gen: 3 as const } };
    const plain = (o: DepotState['armorOffer']) => (o && !o.kind ? o : undefined);
    for (let key = 0; key < 300; key++) {
      for (let sector = 0; sector < DEPOT.genOdds.length; sector++) {
        const d = openDepot({ seed: 5, battle: 1 }, stock, key, sector);
        expect(openDepot({ seed: 5, battle: 1 }, stock, key, sector)).toEqual(d);
        if (d.armorOffer) expect(d.armorOffer.sold).toBe(false);
        const offer = plain(d.armorOffer);
        // Sector 1 offers Gen 1 only and sectors 2 and 3 up to Gen 2 (Dec 28, 2026; up to Gen 2, then Gen 3, before).
        if (offer) {
          seen[offer.gen as 2 | 3]++;
          expect(offer.gen).toBeLessThanOrEqual(DEPOT.topGen[Math.min(sector, DEPOT.topGen.length - 1)]!);
        }
        if (sector === 0) expect(offer).toBeUndefined();
        const over2 = plain(openDepot({ seed: 5, battle: 1 }, gen2, key, sector).armorOffer);
        if (over2) expect(over2.gen).toBe(3);
        if (sector < 3) expect(over2).toBeUndefined();
        expect(plain(openDepot({ seed: 5, battle: 1 }, gen3, key, sector).armorOffer)).toBeUndefined();
      }
    }
    expect(seen[2]).toBeGreaterThan(0);
    expect(seen[3]).toBeGreaterThan(0);
  });

  it('every other item of a depot is the same with and without the armor drawn: weapons, add-ons, modules, core grades, the trial', () => {
    const was = DEPOT.armorStock;
    const stock = newRun(9).behemoth;
    const trailer = newRun(9, 'class2', ['trailer']).behemoth;
    const run = { seed: 9, battle: 1, arsenal: { open: [], progress: {} } };
    try {
      for (const s of [stock, trailer])
        for (let key = 0; key < 200; key++)
          for (let sector = 0; sector < DEPOT.genOdds.length; sector++) {
            const mutable = DEPOT as { armorStock: number };
            mutable.armorStock = 0;
            const none = openDepot(run, s, key, sector);
            mutable.armorStock = 1;
            const all = openDepot(run, s, key, sector);
            expect(none.armorOffer).toBeUndefined();
            expect(all.armorOffer).toBeDefined();
            expect(rest(all)).toEqual(rest(none));
          }
    } finally {
      (DEPOT as { armorStock: number }).armorStock = was;
    }
  });
});

describe('buying the armor', () => {
  it('Gen 1 with Plate: one action, the price less the Plate sold back at its condition; every zone whole; the Plate gone; the trailer as it was', () => {
    let run = offering(2);
    const s = run.behemoth;
    s.mods = { 'armor.front': { plate: 2 }, 'armor.rear': { plate: 1 }, reactor: { harden: 1 } };
    const max = fittedChassis(s).armor;
    s.armor.frontLeft = max.frontLeft / 2;
    s.armor.rear = 0;
    s.trailer!.armor = 17;
    const left = ARMOR_ARCS.reduce((sum, arc) => sum + s.armor[arc], 0);
    const whole = ARMOR_ARCS.reduce((sum, arc) => sum + max[arc], 0);
    const plate = DEPOT_TRACKS.plate[0]! + DEPOT_TRACKS.plate[1]! + DEPOT_TRACKS.plate[0]!;
    const credit = Math.floor(plate * DEPOT.resale * (left / whole));
    expect(credit).toBeGreaterThan(0);
    expect(quote(run, BUY)).toEqual({ ok: true, salvage: ARMOR_GRADES[2].price - credit, actions: 1 });
    const salvage = run.salvage;
    run = applyAction(run, BUY);
    expect(run.salvage).toBe(salvage - (ARMOR_GRADES[2].price - credit));
    expect(run.depot!.actions).toBe(DEPOT.actions - 1);
    expect(run.depot!.armorOffer).toEqual({ gen: 2, sold: true });
    expect(run.behemoth.armorFit).toEqual({ gen: 2 });
    for (const arc of ARMOR_ARCS) expect(run.behemoth.armor[arc]).toBe(zone(arc, 1.25));
    for (const part of ARMOR_PARTS) expect(run.behemoth.mods[part]).toBeUndefined();
    expect(run.behemoth.mods.reactor).toEqual({ harden: 1 });
    expect(run.behemoth.trailer!.armor).toBe(17);
    expect(quote(run, BUY)).toEqual({ ok: false, reason: 'Sold' });
  });

  it('Gen 2 with Plate resells for the Gen 2 price and the Plate', () => {
    const run = offering(3);
    run.behemoth.armorFit = { gen: 2 };
    run.behemoth.mods = { 'armor.left': { plate: 1 } };
    for (const arc of ARMOR_ARCS) run.behemoth.armor[arc] = fittedChassis(run.behemoth).armor[arc];
    const credit = Math.floor((ARMOR_GRADES[2].price + DEPOT_TRACKS.plate[0]!) * DEPOT.resale);
    expect(quote(run, BUY)).toEqual({ ok: true, salvage: ARMOR_GRADES[3].price - credit, actions: 1 });
    const after = applyAction(run, BUY);
    expect(after.behemoth.armorFit).toEqual({ gen: 3 });
    expect(after.behemoth.mods['armor.left']).toBeUndefined();
    for (const arc of ARMOR_ARCS) expect(after.behemoth.armor[arc]).toBe(zone(arc, 1.5));
  });

  it("an event's Plate level past the cap goes too", () => {
    const run = offering(2);
    const over = DEPOT.maxModLevel + EVENTS.overLimit;
    run.behemoth.mods = { 'armor.right': { plate: over } };
    const after = applyAction(run, BUY);
    expect(after.behemoth.mods['armor.right']).toBeUndefined();
    expect(after.behemoth.armor.right).toBe(zone('right', 1.25));
  });

  it('Plate bought after goes on the new armor and multiplies its grade', () => {
    let run = applyAction(offering(2), BUY);
    run = applyAction(run, { kind: 'mod', part: armorPart('left'), track: 'plate' });
    expect(fittedChassis(run.behemoth).armor.left).toBe(zone('left', 1.25, 1));
    expect(run.behemoth.armor.left).toBe(zone('left', 1.25, 1));
  });

  it('a grade at or below the one fitted is refused as a core part is', () => {
    const run = offering(2);
    run.behemoth.armorFit = { gen: 2 };
    expect(quote(run, BUY)).toEqual({ ok: false, reason: 'Gen 2 fitted' });
    run.behemoth.armorFit = { gen: 3 };
    expect(quote(run, BUY)).toEqual({ ok: false, reason: 'Gen 3 fitted' });
    expect(quote({ ...run, depot: { ...run.depot!, armorOffer: undefined } }, BUY)).toEqual({ ok: false, reason: 'Sold' });
  });

  it('leaves the run it was given untouched, so Undo takes it back whole, Plate and all', () => {
    const run = offering(2);
    run.behemoth.mods = { 'armor.front': { plate: 3 } };
    const before = structuredClone(run);
    const after = applyAction(run, BUY);
    expect(after).not.toBe(run);
    expect(run).toEqual(before);
  });
});

describe('the armor is not a core component', () => {
  it('is in no list of core parts: not graded as one, not walked by the autopilot', () => {
    expect(CORE_COMPONENTS).not.toContain('armor');
    expect('armor' in GRADES).toBe(false);
    for (const style of BOT_STYLE_IDS) expect(BOT_POLICY[style].depot.grades as readonly string[]).not.toContain('armor');
  });

  it('takes Plate and no Harden, is not repaired as a core part, and keeps its own re-plating', () => {
    const run = offering(2);
    run.behemoth.armorFit = { gen: 2 };
    for (const part of ARMOR_PARTS) expect(tracksOf(run.behemoth, part)).toEqual(['plate']);
    expect(tracksOf(run.behemoth, 'armor')).toEqual([]);
    expect(damageOf(run.behemoth, 'armor')).toBeNull();
    expect(quote(run, { kind: 'repair', component: 'armor' })).toEqual({ ok: false, reason: 'No such part' });
    // Partway, as before: a little salvage re-plates every zone a little.
    run.behemoth.armor.left = 0;
    const q = quote({ ...run, salvage: DEPOT.repairBase + 10 }, { kind: 'repairArmor' });
    expect(q.ok && q.partial).toBeGreaterThan(0);
  });

  it('the autopilot never buys it, and still leaves every depot that offers it', () => {
    for (const style of BOT_STYLE_IDS) {
      let run = offering(2, 2000);
      for (let i = 0; ; i++) {
        const step = botDepotStep(run, style);
        if (!step) break;
        expect('armor' in step.action).toBe(false);
        const next = applyAction(run, step.action);
        expect(next).not.toBe(run);
        run = next;
        expect(i).toBeLessThan(60);
      }
      expect(run.depot!.armorOffer!.sold).toBe(false);
    }
  });
});

describe('the armor by hand', () => {
  const hull = (grades: string): BehemothSnapshot =>
    practiceBehemoth({ addons: [], bays: null, weapons: {}, shells: {}, grades: paramValue('grades', new URLSearchParams(`grades=${grades}`)), mods: {} });

  it('?grades=armor:2 and armor:3 give the grade in a practice hull, beside the core parts', () => {
    expect(hull('armor:2').armorFit).toEqual({ gen: 2 });
    expect(hull('armor:3').armorFit).toEqual({ gen: 3 });
    const both = hull('armor:3,reactor:2');
    expect(both.armorFit).toEqual({ gen: 3 });
    expect(both.grades).toEqual({ reactor: 2 });
    expect(both.armor.rear).toBe(zone('rear', 1.5));
  });

  it("other values are ignored as a core part's are", () => {
    for (const bad of ['armor:1', 'armor:4', 'armor:x', 'armor:', 'armour:2']) {
      const s = hull(bad);
      expect('armorFit' in s).toBe(false);
      expect(s.grades).toEqual({});
    }
  });
});

describe("the armor panel's Replace with", () => {
  /** What the depot's armor panel says, in order: its text, and each button as [label|price]. */
  function armorPanel(run: RunState): string[] {
    const d = new DepotScene() as unknown as Record<string, unknown> & { init: (c: unknown) => void; drawPanel: () => void };
    d.init({ run, persist: false });
    const said: string[] = [];
    d.text = (_x: number, y: number, t: string) => (said.push(t), { text: t, y, lineSpacing: 0, scaleY: 1, width: t.length * 6 });
    d.button = (_x: number, y: number, _w: number, label: string, right: string) => (said.push(`[${label}|${right}]`), y + 13);
    d.selection = { kind: 'part', id: 'armor' };
    d.drawPanel();
    return said;
  }
  const WARN = 'Its Plate goes with it and must be bought again.';

  it('with Plate on the armor, says before the choice that the Plate goes, as the grade panel does', () => {
    const run = offering(2);
    run.behemoth.mods = { 'armor.left': { plate: 2 } };
    const said = armorPanel(run);
    const choice = said.findIndex((t) => t.startsWith('[Gen 2 armor'));
    expect(choice, said.join(' / ')).toBeGreaterThan(0);
    expect(said.indexOf(WARN)).toBeGreaterThan(-1);
    expect(said.indexOf(WARN)).toBeLessThan(choice);
  });

  it('with no Plate, or nothing to replace it with, says nothing of it', () => {
    expect(armorPanel(offering(3))).not.toContain(WARN);
    const sold = offering(2);
    sold.behemoth.mods = { 'armor.left': { plate: 2 } };
    sold.depot = { ...sold.depot!, armorOffer: { gen: 2, sold: true } };
    expect(armorPanel(sold)).not.toContain(WARN);
  });
});
