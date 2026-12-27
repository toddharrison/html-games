import { describe, expect, it } from 'vitest';
import { loadoutFrom } from '../../src/config';
import { CHASSIS } from '../../src/content/chassis';
import { ARMOR_KIND } from '../../src/content/tuning';
import { ARMOR_GRADES, ARMOR_KINDS, armorKindLines, armorKindWord, armorName, gradeName, NO_UPGRADES, type Gen, type Upgrades } from '../../src/content/upgrades';
import { WEAPONS } from '../../src/content/weapons';
import { paramValues } from '../../src/params';
import { createBehemoth, loadMass } from '../../src/sim/behemoth';
import { openDepot } from '../../src/sim/depot';
import { practiceBehemoth, practiceRun } from '../../src/sim/practice';
import { enterMapNode, snapshotBehemoth } from '../../src/sim/run';
import { reachable } from '../../src/sim/sectorMap';
import { fitChassis, upgradeMass } from '../../src/sim/upgrades';
import { createWorld } from '../../src/sim/world';

/** Kinds of armor as data (SPEC §5.7, section 2's first packet): the names, the depot's lines, the kind on the fit, and `?armor`. Nothing acts on a kind yet. */

const GENS: Gen[] = [1, 2, 3];

describe('the names', () => {
  it('composite is named exactly as the armor always was, at every grade', () => {
    for (const gen of GENS) expect(armorName(gen)).toBe(gradeName(gen, 'Armor'));
    expect(armorName(1)).toBe('Gen 1 armor');
    expect(armorName(2)).toBe('Gen 2 armor');
  });

  it('a kind at Gen 1 by its kind alone, above it with its grade', () => {
    expect(ARMOR_KINDS.map((k) => armorName(1, k))).toEqual(['Face-hardened armor', 'Reactive armor', 'Ablative armor']);
    expect(ARMOR_KINDS.map((k) => armorName(2, k))).toEqual(['Gen 2 face-hardened armor', 'Gen 2 reactive armor', 'Gen 2 ablative armor']);
    expect(armorName(3, 'faceHardened')).toBe('Gen 3 face-hardened armor');
    expect(ARMOR_KINDS.map(armorKindWord)).toEqual(['face-hardened', 'reactive', 'ablative']);
  });

  it('never says composite', () => {
    for (const gen of GENS) for (const kind of [undefined, ...ARMOR_KINDS]) expect(armorName(gen, kind).toLowerCase()).not.toContain('composite');
  });
});

describe("the depot's lines", () => {
  it("each kind's words, at the tuning table's figures", () => {
    expect(armorKindLines('faceHardened')).toEqual(['Takes 20% less from kinetic']);
    expect(armorKindLines('reactive')).toEqual(['Takes 35% less from blast', 'Catches half of a rocket or missile that gets past the armor']);
    expect(armorKindLines('ablative')).toEqual(['Takes 50% less from heat']);
  });

  it('the percentage follows ARMOR_KIND, and the catch line follows its share', () => {
    const k = ARMOR_KIND.kinds.ablative;
    const was = { takes: k.takes, catch: ARMOR_KIND.catch };
    try {
      k.takes = 0.7;
      expect(armorKindLines('ablative')).toEqual(['Takes 30% less from heat']);
      ARMOR_KIND.catch = 0.25;
      expect(armorKindLines('reactive')[1]).toBe('Catches 25% of a rocket or missile that gets past the armor');
    } finally {
      k.takes = was.takes;
      ARMOR_KIND.catch = was.catch;
    }
  });
});

describe('the kind on the fit', () => {
  const c = CHASSIS.class2;
  const loadout = () => Object.fromEntries(Object.entries(c.loadout).map(([slot, id]) => [slot, WEAPONS[id]]));
  const fit = (armorFit?: Upgrades['armorFit']): Upgrades => ({ grades: {}, mods: {}, ...(armorFit ? { armorFit } : {}) });

  it('Gen 1 has a grade row that multiplies, weighs, and costs nothing, at the weight of Gen 2 and 3', () => {
    expect(ARMOR_GRADES[1]).toMatchObject({ armor: 1, mass: 0, price: 0 });
    expect(ARMOR_GRADES[1].weight).toBe(ARMOR_GRADES[2].weight);
    expect(ARMOR_GRADES[1].weight).toBe(ARMOR_GRADES[3].weight);
  });

  it('a Gen 1 armor of a kind is the chassis as it is, with the same armor and no tons', () => {
    for (const kind of ARMOR_KINDS) {
      const u = fit({ gen: 1, kind });
      expect(fitChassis(c, u)).toBe(c);
      expect(upgradeMass(u)).toBe(0);
      const b = createBehemoth(c, loadout(), 0, 0, [], [], u);
      expect(b.chassis.armor).toEqual(createBehemoth(c, loadout(), 0, 0, [], [], NO_UPGRADES).chassis.armor);
      expect(loadMass(b)).toBe(loadMass(createBehemoth(c, loadout(), 0, 0, [], [], NO_UPGRADES)));
      expect(b.upgrades.armorFit?.kind).toBe(kind);
    }
  });

  it('a Gen 2 armor of a kind is a Gen 2 armor', () => {
    for (const kind of ARMOR_KINDS) {
      expect(fitChassis(c, fit({ gen: 2, kind }))).toEqual(fitChassis(c, fit({ gen: 2 })));
      expect(upgradeMass(fit({ gen: 2, kind }))).toBe(upgradeMass(fit({ gen: 2 })));
    }
  });

  it('the kind rides from the snapshot to the battle and back', () => {
    const s = snapshotBehemoth(createBehemoth(c, loadout(), 0, 0, [], [], fit({ gen: 1, kind: 'reactive' })));
    expect(s.armorFit).toEqual({ gen: 1, kind: 'reactive' });
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: s });
    expect(w.behemoth.upgrades.armorFit?.kind).toBe('reactive');
    expect(snapshotBehemoth(w.behemoth).armorFit).toEqual({ gen: 1, kind: 'reactive' });
  });

  it('a composite hull from the practice loadout has no fit at Gen 1, and no kind key at Gen 2', () => {
    const base = { addons: [], bays: null, weapons: {}, shells: {}, mods: {} };
    expect('armorFit' in practiceBehemoth({ ...base, grades: {} })).toBe(false);
    const gen2 = practiceBehemoth({ ...base, grades: { armor: '2' } }).armorFit!;
    expect(gen2).toEqual({ gen: 2 });
    expect('kind' in gen2).toBe(false);
  });
});

describe('?armor', () => {
  const at = (link: string) => loadoutFrom(paramValues(new URLSearchParams(link)));
  /** The hull's fit in a practice battle, a practice run, and a practice depot, as the boot scene makes each. */
  const fits = (link: string) => {
    const run = practiceRun(3, at(link));
    const battle = createWorld({ seed: 3, frameWidth: 480, fieldRows: 16, behemoth: enterMapNode(run, reachable(run.map, null)[0]!).behemoth });
    const depotRun = { ...run, battle: 2, next: 'depot' as const, depot: openDepot({ ...run, battle: 2 }, run.behemoth, 2, 0) };
    return { battle: battle.behemoth.upgrades.armorFit, run: run.behemoth.armorFit, depot: depotRun.behemoth.armorFit, builder: practiceBehemoth(at(link)).armorFit };
  };

  it('sets the kind on the practice hull for a battle, a run, and a depot, at the grade grades=armor:N gives', () => {
    for (const kind of ARMOR_KINDS) {
      for (const where of Object.values(fits(`armor=${kind}`))) expect(where).toEqual({ gen: 1, kind });
    }
    for (const where of Object.values(fits('armor=reactive&grades=armor:2'))) expect(where).toEqual({ gen: 2, kind: 'reactive' });
    for (const where of Object.values(fits('depot=2&armor=ablative&grades=armor:3'))) expect(where).toEqual({ gen: 3, kind: 'ablative' });
  });

  it('composite, a bad value, or none leaves the armor composite', () => {
    for (const link of ['', 'armor=composite', 'armor=kazoo', 'armor=Reactive', 'armor=face-hardened', 'armor']) {
      expect(at(link), link).not.toHaveProperty('armor');
      for (const where of Object.values(fits(link))) expect(where, link).toBeUndefined();
      for (const where of Object.values(fits(`${link}&grades=armor:2`))) expect(where, link).toEqual({ gen: 2 });
    }
  });
});
