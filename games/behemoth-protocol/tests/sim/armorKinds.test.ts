import { describe, expect, it } from 'vitest';
import { ARMOR_ARCS, type ArmorArc } from '../../src/content/chassis';
import { DEFAULT_BOT_STYLE } from '../../src/content/botStyles';
import type { DoctrineId } from '../../src/content/doctrines';
import { ARMOR_KIND } from '../../src/content/tuning';
import { ARMOR_KINDS, type ArmorKind, type Gen } from '../../src/content/upgrades';
import { DAMAGE_KINDS, WEAPONS, type DamageKind, type WeaponId } from '../../src/content/weapons';
import { botCommand } from '../../src/input/demoBot';
import { applyHit, damageArmor, damageTaken, IDLE_COMMAND, type BehemothState } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { devArmorKind } from '../../src/sim/dev';
import { newRun } from '../../src/sim/run';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { armorBenchReport, runArmorBench } from '../../src/dev/bench';
import { hush } from './hush';

/**
 * Kinds of armor in a battle (SPEC §5.7, section 2): a kind takes its figure off the armor's points
 * from its own kind of damage and nothing else, never more than composite; reactive armor catches part
 * of what a rocket or a missile sends past the armor; the count by kind stays whole with a kind fitted.
 */

type Fit = ArmorKind | null;
const FITS: readonly Fit[] = [null, ...ARMOR_KINDS];
const ARC: ArmorArc = 'frontLeft';

/** A quiet world with a Class II whose armor is `kind` (null: composite) at `gen`. */
function world(kind: Fit = null, gen: Gen = 1): World {
  const run = newRun(1, 'class2', [], {}, [], { grades: {}, mods: {}, ...(gen > 1 || kind ? { armorFit: { gen, ...(kind ? { kind } : {}) } } : {}) });
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: run.behemoth });
  w.encounter.off = true;
  hush(w);
  return w;
}

/** The figure a fit takes from a kind of damage, from the tuning table. */
const takes = (fit: Fit, kind: DamageKind) => (fit && ARMOR_KIND.kinds[fit].against === kind ? ARMOR_KIND.kinds[fit].takes : 1);

const partsLost = (b: BehemothState) => DAMAGE_KINDS.reduce((s, k) => s + damageTaken(b).parts[k], 0);
const armorCount = (b: BehemothState) => DAMAGE_KINDS.reduce((s, k) => s + damageTaken(b).armor[k], 0);
const armorLost = (b: BehemothState) => ARMOR_ARCS.reduce((s, a) => s + b.armor[a].max - b.armor[a].hp, 0);
const mounts = (b: BehemothState) => b.hardpoints.reduce((s, h) => s + h.integrity.max - h.integrity.hp, 0);

/** One round of `id` as the projectiles deal it on a hit: its damage, its kind, its strike, and its mark. */
function round(w: World, id: WeaponId, arc: ArmorArc = ARC): void {
  const weapon = WEAPONS[id];
  const spec = weapon.projectile as { damage: number; strike?: Parameters<typeof applyHit>[8] };
  const b = w.behemoth;
  applyHit(b, arc, spec.damage, w.rng, w.events, b.x, b.y, weapon.damageKind, spec.strike, weapon.caughtByReactive);
}

describe("a kind's figure", () => {
  it('takes its figure off the armor from its own kind of damage, and every other kind whole, at Gen 1 and Gen 2', () => {
    for (const gen of [1, 2] as const) {
      for (const fit of FITS) {
        for (const kind of DAMAGE_KINDS) {
          const w = world(fit, gen);
          const b = w.behemoth;
          const was = b.armor[ARC].hp;
          applyHit(b, ARC, 10, w.rng, w.events, b.x, b.y, kind);
          const label = `Gen ${gen} ${fit ?? 'composite'} ${kind}`;
          expect(was - b.armor[ARC].hp, label).toBeCloseTo(10 * takes(fit, kind), 12);
          expect(partsLost(b), label).toBe(0);
          expect(damageTaken(b).armor[kind], label).toBeCloseTo(10 * takes(fit, kind), 12);
        }
      }
    }
  });

  it('the figures are the tuning table\'s: face-hardened kinetic, reactive blast, ablative heat; "other" never changed', () => {
    expect(ARMOR_KINDS.map((k) => ARMOR_KIND.kinds[k].against)).toEqual(['kinetic', 'blast', 'heat']);
    for (const fit of ARMOR_KINDS) expect(takes(fit, 'none')).toBe(1);
  });

  it('composite at Gen 1 is no fit at all: a composite fit object plays every hit exactly as none', () => {
    const plain = world();
    const fitted = world();
    fitted.behemoth.upgrades.armorFit = { gen: 1 };
    for (const w of [plain, fitted]) {
      const b = w.behemoth;
      for (const [i, kind] of DAMAGE_KINDS.entries()) applyHit(b, ARMOR_ARCS[i % ARMOR_ARCS.length]!, 60 + i * 7, w.rng, w.events, b.x, b.y, kind);
      round(w, 'launcherMissiles');
      round(w, 'infantryRockets');
    }
    expect(fitted.behemoth.armor).toEqual(plain.behemoth.armor);
    expect(damageTaken(fitted.behemoth)).toEqual(damageTaken(plain.behemoth));
    expect(fitted.rng.state).toBe(plain.rng.state);
  });
});

describe('no kind takes more than composite', () => {
  it('over every armor, every kind of damage, and a full, a nearly spent, and an empty zone: no more armor lost, no more inside', () => {
    for (const fit of ARMOR_KINDS) {
      for (const kind of DAMAGE_KINDS) {
        for (const left of [Infinity, 2, 0]) {
          for (const amount of [1, 10, 37.5, 200]) {
            const deal = (f: Fit) => {
              const b = world(f).behemoth;
              b.armor[ARC].hp = Math.min(b.armor[ARC].max, left);
              const was = b.armor[ARC].hp;
              const through = damageArmor(b, ARC, amount, kind);
              return { lost: was - b.armor[ARC].hp, through };
            };
            const plain = deal(null);
            const k = deal(fit);
            const label = `${fit} ${kind} ${amount} on ${left}`;
            expect(k.lost, label).toBeLessThanOrEqual(plain.lost);
            expect(k.through, label).toBeLessThanOrEqual(plain.through);
            expect(k.through, label).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe('what a zone could not hold', () => {
  it('a kind\'s hit that breaks a zone sends inside only what its points did not stop', () => {
    // A 10-point tank round on face-hardened armor with 4 points left: they stop 4 / 0.8 = 5, so 5 goes in (composite: 6).
    const w = world('faceHardened');
    const b = w.behemoth;
    b.armor[ARC].hp = 4;
    applyHit(b, ARC, 10, w.rng, w.events, b.x, b.y, 'kinetic');
    expect(b.armor[ARC].hp).toBe(0);
    expect(damageTaken(b).armor.kinetic).toBe(4);
    expect(damageTaken(b).parts.kinetic).toBeCloseTo(10 - 4 / ARMOR_KIND.kinds.faceHardened.takes, 12);
    expect(damageTaken(b).saved).toBeCloseTo(4 / ARMOR_KIND.kinds.faceHardened.takes - 4, 12);
    // Ablative with 3 left, 10 heat: 3 / 0.5 = 6 stopped, 4 in.
    const a = world('ablative').behemoth;
    a.armor[ARC].hp = 3;
    expect(damageArmor(a, ARC, 10, 'heat')).toBeCloseTo(10 - 3 / ARMOR_KIND.kinds.ablative.takes, 12);
  });
});

describe("reactive armor's catch", () => {
  const R = ARMOR_KIND.kinds.reactive.takes;
  const C = ARMOR_KIND.catch;

  it('an infantry rocket on the treads: half on the struck zone at the blast figure, half on the treads', () => {
    const w = world('reactive');
    const b = w.behemoth;
    round(w, 'infantryRockets');
    expect(b.armor[ARC].max - b.armor[ARC].hp).toBeCloseTo(5 * C * R, 12);
    expect(b.treads.max - b.treads.hp).toBeCloseTo(5 * (1 - C), 12);
    expect(damageTaken(b).armor.blast).toBeCloseTo(5 * C * R, 12);
    expect(damageTaken(b).caught).toBeCloseTo(5 * C, 12);
    expect(damageTaken(b).treads).toBeCloseTo(5 * (1 - C), 12);
  });

  it("a launcher missile's half on a hardpoint: a quarter of the hit caught", () => {
    const w = world('reactive');
    const b = w.behemoth;
    round(w, 'launcherMissiles');
    // 9 points: 4.5 on the armor and 4.5 past it, of which 2.25 caught.
    expect(damageTaken(b).caught).toBeCloseTo(9 * 0.5 * C, 12);
    expect(mounts(b)).toBeCloseTo(9 * 0.5 * (1 - C), 12);
    expect(armorLost(b)).toBeCloseTo((9 * 0.5 + 9 * 0.5 * C) * R, 12);
    expect(armorCount(b)).toBeCloseTo(armorLost(b), 12);
  });

  it('a fired rocket and missile are caught on their way in (the mark rides the round)', () => {
    for (const id of ['infantryRockets', 'launcherMissiles'] as const) {
      const w = world('reactive');
      const b = w.behemoth;
      const p = spawnProjectile(w, 'enemy', WEAPONS[id], b.x + 60, b.y, Math.PI, { tx: b.x, ty: b.y });
      for (let i = 0; i < 600 && p.alive; i++) {
        stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
        w.events.length = 0;
      }
      expect(damageTaken(b).caught, id).toBeGreaterThan(0);
    }
  });

  it('a zone with no armor left catches nothing: the hit goes where it goes on composite', () => {
    for (const fit of [null, 'reactive'] as const) {
      const w = world(fit);
      const b = w.behemoth;
      b.armor[ARC].hp = 0;
      round(w, 'infantryRockets');
      expect(b.treads.max - b.treads.hp, String(fit)).toBe(5);
      expect(damageTaken(b).caught).toBe(0);
    }
  });

  it('a zone that runs out part way takes what it can, and the rest goes on to the part the strike chose', () => {
    const w = world('reactive');
    const b = w.behemoth;
    b.armor[ARC].hp = 1;
    round(w, 'infantryRockets');
    expect(b.armor[ARC].hp).toBe(0);
    // The caught 2.5 is held by 1 / 0.65 of it; the rest of it, and the other 2.5, reach the treads.
    expect(b.treads.max - b.treads.hp).toBeCloseTo(5 - 1 / R, 12);
    expect(damageTaken(b).caught).toBeCloseTo(1 / R, 12);
  });

  it('face-hardened, ablative, and composite catch nothing', () => {
    for (const fit of [null, 'faceHardened', 'ablative'] as const) {
      const w = world(fit);
      const b = w.behemoth;
      round(w, 'infantryRockets');
      round(w, 'launcherMissiles');
      expect(b.treads.max - b.treads.hp, String(fit)).toBe(5);
      expect(mounts(b), String(fit)).toBe(4.5);
      expect(damageTaken(b).caught).toBe(0);
    }
  });

  it("a lobbed shell's quarter to a hardpoint is not caught", () => {
    const w = world('reactive');
    const b = w.behemoth;
    round(w, 'batteryShells');
    const spec = WEAPONS.batteryShells.projectile as { damage: number };
    expect(mounts(b)).toBeCloseTo(spec.damage * 0.25, 12);
    expect(damageTaken(b).caught).toBe(0);
  });

  it('the same part is drawn with reactive as with composite', () => {
    const [plain, reactive] = [world(), world('reactive')];
    for (const w of [plain, reactive]) for (let i = 0; i < 12; i++) round(w, i % 2 ? 'launcherMissiles' : 'trainMissiles', ARMOR_ARCS[i % ARMOR_ARCS.length]);
    expect(reactive.rng.state).toBe(plain.rng.state);
    const hurt = (b: BehemothState) => b.hardpoints.map((h) => h.integrity.hp < h.integrity.max);
    expect(hurt(reactive.behemoth)).toEqual(hurt(plain.behemoth));
  });

  it('covers exactly the rockets and missiles that send a share past the armor, each blast', () => {
    const marked = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].caughtByReactive);
    expect(marked.sort()).toEqual(['barragePod', 'bunkerRockets', 'infantryRockets', 'launcherMissiles', 'monolithRocket', 'trainMissiles', 'troopRockets']);
    for (const id of marked) {
      expect(WEAPONS[id].damageKind, id).toBe('blast');
      expect((WEAPONS[id].projectile as { strike?: { bypass: number } }).strike?.bypass, id).toBeGreaterThan(0);
    }
  });
});

describe('the count is whole with a kind fitted', () => {
  /** A run's third battle at threat 14 with `doctrine`'s forces on `kind` armor, the autopilot driving, to its end or `seconds`. */
  function battle(seed: number, doctrine: DoctrineId, kind: ArmorKind, seconds = 120): World {
    const run = { ...newRun(seed), battle: 2 };
    run.behemoth = { ...run.behemoth, armorFit: { gen: 1, kind } };
    const w = createWorld(battleWorldOptions(run, 324, 21, { doctrine, threat: 14 }));
    while (w.time < seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      stepWorld(w, botCommand(w, DEFAULT_BOT_STYLE));
      w.events.length = 0;
    }
    return w;
  }

  it('over seeded battles of four doctrines, the four figures add up to the armor the hull lost', { timeout: 240_000 }, () => {
    // Seeds where the armor's own kind reaches it (an entrenched battle's heat is a laser tower's, in some battles only).
    const cases: [number, DoctrineId, ArmorKind][] = [
      [101, 'armoredFist', 'faceHardened'],
      [106, 'entrenched', 'ablative'],
      [103, 'longGuns', 'reactive'],
      [104, 'entrenched', 'reactive'],
    ];
    let caught = 0;
    for (const [seed, doctrine, kind] of cases) {
      const b = battle(seed, doctrine, kind).behemoth;
      const lost = armorLost(b);
      const label = `${doctrine} on ${kind}`;
      expect(lost, label).toBeGreaterThan(0);
      expect(damageTaken(b).saved, label).toBeGreaterThan(0);
      // The same points summed in another order: measured off by at most 2.5e-16 of the whole (a bit or two),
      // and a few hundred hits reordered can't be off by more than about 1e-13, on a machine that plays them otherwise.
      expect(Math.abs(armorCount(b) - lost), label).toBeLessThanOrEqual(1e-12 * lost);
      if (kind === 'reactive') caught += damageTaken(b).caught;
    }
    expect(caught).toBeGreaterThan(0);
  });
});

describe('the dev lever', () => {
  it('sets the kind at the grade fitted; composite on Gen 1 leaves no fit, as a hull starts', () => {
    const w = world();
    devArmorKind(w, 'reactive');
    expect(w.behemoth.upgrades.armorFit).toEqual({ gen: 1, kind: 'reactive' });
    devArmorKind(w, null);
    expect(w.behemoth.upgrades).not.toHaveProperty('armorFit');
    const g = world('ablative', 2);
    devArmorKind(g, null);
    expect(g.behemoth.upgrades.armorFit).toStrictEqual({ gen: 2 });
  });
});

describe('the armor bench', () => {
  it('plays the same battles on an armor, a set a threat and doctrine, and reports by doctrine', { timeout: 120_000 }, () => {
    const sets = runArmorBench('reactive', { count: 1, seconds: 4 });
    expect(sets.length).toBe(10);
    expect(sets.every((s) => s.armor === 'reactive' && s.rows.length === 1)).toBe(true);
    const report = armorBenchReport(sets);
    for (const name of ['Combined arms', 'Armored fist', 'Entrenched', 'Mobile raiders', 'Long guns']) expect(report).toContain(name);
  });
});
