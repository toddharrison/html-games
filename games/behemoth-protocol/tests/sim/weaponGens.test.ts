import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { ENEMIES } from '../../src/content/enemies';
import { DEPOT, WEAPON_GENS } from '../../src/content/tuning';
import type { Gen } from '../../src/content/upgrades';
import { firstGen, genNamed, gensOf, scaleDamage, weaponAt, weaponName, weaponPrice, weaponShort } from '../../src/content/weaponGens';
import { WEAPONS, type BulletSpec, type FlameSpec, type ShellSpec, type WeaponDef, type WeaponId } from '../../src/content/weapons';
import { paramValue } from '../../src/params';
import { warningWords } from '../../src/render/text/loanWarning';
import { IDLE_COMMAND, loadMass, loadShell, type PlayerCommand } from '../../src/sim/behemoth';
import { applyAction, keepPrice, openDepot, quote, type DepotState } from '../../src/sim/depot';
import { spawnEnemy } from '../../src/sim/enemies';
import { practiceBehemoth, practiceRun, practiceTrial } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type BehemothSnapshot, type RunState } from '../../src/sim/run';
import { refitted } from '../../src/sim/survivors';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** Weapon generations (SPEC §8.2a): every weapon the hull can mount, Gen 1 (or 2) to Gen 3, a step by category. */

const MOUNTABLE = Object.keys(DEPOT_WEAPONS) as WeaponId[];
const tenth = (x: number) => Math.round(x * 10) / 10;
const STEP = WEAPON_GENS.step;
const q = (s: string) => new URLSearchParams(s);

/** What a unit of a weapon's cost buys (energy: damage per power a shot; ballistic: damage over time per tonne; munitions: damage carried per tonne), its stepped figure in place of damage for point defense (its rate) and the EMP (its stun). */
function value(w: WeaponDef): number {
  const p = w.projectile;
  const harm = p.kind === 'intercept' ? 1 / w.reload : p.kind === 'pulse' ? p.stun : p.damage;
  if (w.category === 'energy') return harm / w.power!;
  if (w.category === 'ballistic') return (p.kind === 'intercept' ? harm : harm / w.reload) / w.mass!;
  return (harm * w.ammo!) / w.mass!;
}

/** A snapshot slot. */
const slot = (s: BehemothSnapshot, id: string) => s.hardpoints.find((h) => h.slot === id)!;

describe('the step, by category', () => {
  it('ballistic (the heavy cannon): every shell harder by 1.15 a step, reload x0.9, mass x1.4, price x1.5; reach, blast, and spread the same', () => {
    const base = WEAPONS.heavyCannon;
    for (const [gen, n] of [[2, 1], [3, 2]] as const) {
      const w = weaponAt('heavyCannon', gen);
      const k = STEP.ballistic.damage ** n;
      for (const shell of ['he', 'ap', 'canister', 'incendiary'] as const) {
        const a = base.shells![shell]!;
        const b = w.shells![shell]!;
        expect(b.damage, shell).toBe(tenth(a.damage * k));
        expect(b.tileDamage, shell).toBe(tenth(a.tileDamage * k));
        expect(b.spread).toBe(a.spread);
        expect(b.speed).toBe(a.speed);
        if (a.kind === 'shell' && b.kind === 'shell') expect([b.blastRadius, b.maxRange, b.minRange]).toEqual([a.blastRadius, a.maxRange, a.minRange]);
        if (a.kind === 'bullet' && b.kind === 'bullet') expect([b.range, b.pellets]).toEqual([a.range, a.pellets]);
      }
      expect((w.shells!.incendiary as ShellSpec).incendiary!.dps).toBe(tenth(6 * k));
      expect(w.shells!.he).toBe(w.projectile);
      expect(w.reload).toBe(Math.round(base.reload * 0.9 ** n * 1000) / 1000);
      expect(w.mass).toBe(Math.round(base.mass! * 1.4 ** n));
      expect(w.power).toBeUndefined();
      expect(weaponPrice('heavyCannon', gen)).toBe(Math.round(160 * 1.5 ** n));
    }
  });

  it("energy (the plasma thrower): damage and its pool's burn x1.25 a step, power a shot x1.4, mass x1.1; reload and reach the same", () => {
    const base = WEAPONS.plasmaThrower;
    const p0 = base.projectile as ShellSpec;
    for (const [gen, n] of [[2, 1], [3, 2]] as const) {
      const w = weaponAt('plasmaThrower', gen);
      const p = w.projectile as ShellSpec;
      const k = STEP.energy.damage ** n;
      expect([p.damage, p.tileDamage, p.pool!.dps, p.pool!.tileDps]).toEqual([p0.damage, p0.tileDamage, p0.pool!.dps, p0.pool!.tileDps].map((x) => tenth(x * k)));
      expect([p.pool!.radius, p.pool!.duration, p.blastRadius, p.maxRange]).toEqual([p0.pool!.radius, p0.pool!.duration, p0.blastRadius, p0.maxRange]);
      expect(w.power).toBe(Math.round(base.power! * 1.4 ** n * 100) / 100);
      expect(w.mass).toBe(Math.round(base.mass! * 1.1 ** n));
      expect(w.reload).toBe(base.reload);
      expect(weaponPrice('plasmaThrower', gen)).toBe(Math.round(150 * 1.5 ** n));
    }
  });

  it("munitions and fuel (the flamethrower, the howitzer): damage and a flame's burn x1.15, rounds x1.1, mass x1.4; reload, cone, and reach the same", () => {
    const f0 = WEAPONS.flamethrower.projectile as FlameSpec;
    for (const [gen, n] of [[2, 1], [3, 2]] as const) {
      const w = weaponAt('flamethrower', gen);
      const f = w.projectile as FlameSpec;
      const k = STEP.munitions.damage ** n;
      expect([f.damage, f.tileDamage, f.burn.dps]).toEqual([f0.damage, f0.tileDamage, f0.burn.dps].map((x) => tenth(x * k)));
      expect([f.range, f.cone, f.burn.duration]).toEqual([f0.range, f0.cone, f0.burn.duration]);
      expect(w.ammo).toBe(Math.round(250 * 1.1 ** n));
      expect(w.mass).toBe(Math.round(45 * 1.4 ** n));
      expect(w.reload).toBe(WEAPONS.flamethrower.reload);
      const h = weaponAt('siegeHowitzer', gen);
      expect(h.shells!.incendiary!.damage).toBe(tenth(24 * k));
      expect(h.ammo).toBe(Math.round(22 * 1.1 ** n));
    }
  });

  it('a salvo weapon steps each round, not the count', () => {
    const w = weaponAt('missileRack', 3);
    expect(w.salvo).toEqual(WEAPONS.missileRack.salvo);
    expect((w.projectile as { damage: number }).damage).toBe(tenth(26 * 1.15 ** 2));
  });
});

describe('weaponAt and scaleDamage', () => {
  it("at the first generation, or none, or one it doesn't come in, the table's own object; above it, the same object each time", () => {
    for (const id of MOUNTABLE) {
      expect(weaponAt(id)).toBe(WEAPONS[id]);
      expect(weaponAt(id, firstGen(id))).toBe(WEAPONS[id]);
      expect(weaponAt(id, 3)).not.toBe(WEAPONS[id]);
      expect(weaponAt(id, 3)).toBe(weaponAt(id, 3));
    }
    expect(weaponAt('railgun', 1)).toBe(WEAPONS.railgun);
    // No generations off the hull: the trailer's launchers, enemy weapons.
    for (const id of ['podMissiles', 'erectorMissile', 'bfr', 'lightTankGun', 'trainHowitzer'] as const) {
      expect(gensOf(id)).toEqual([1]);
      expect(weaponAt(id, 3)).toBe(WEAPONS[id]);
    }
  });

  it('every weapon a hull starts with is one the depot sells, so it has generations', () => {
    for (const c of Object.values(CHASSIS)) for (const id of Object.values(c.loadout)) expect(MOUNTABLE, `${c.id} ${id}`).toContain(id);
  });

  it('scaleDamage multiplies the figures of harm and touches nothing else', () => {
    const HARM = new Set(['damage', 'tileDamage', 'dps', 'tileDps']);
    const walk = (a: unknown, b: unknown, path: string, k: number) => {
      if (typeof a === 'number') {
        const key = path.split('.').pop()!;
        expect(b, path).toBe(HARM.has(key) ? tenth(a * k) : a);
      } else if (a && typeof a === 'object') {
        expect(Object.keys(b as object).sort(), path).toEqual(Object.keys(a).sort());
        for (const [key, v] of Object.entries(a)) walk(v, (b as Record<string, unknown>)[key], `${path}.${key}`, k);
      } else expect(b, path).toBe(a);
    };
    for (const id of [...MOUNTABLE, 'lightTankGun', 'bfr', 'convoyPd'] as WeaponId[]) walk(WEAPONS[id], scaleDamage(WEAPONS[id], 1.7), id, 1.7);
    // Point defense's hit on a soldier in the air is harm too.
    expect((scaleDamage(WEAPONS.pdLaser, 2).projectile as { air: { damage: number } }).air.damage).toBe(10);
  });
});

describe('diminishing returns', () => {
  it('for every weapon the hull can mount, each generation buys less a unit of its cost than the one before, and none draws less power or weighs less', () => {
    for (const id of MOUNTABLE) {
      const ws = gensOf(id).map((g) => weaponAt(id, g));
      for (let i = 1; i < ws.length; i++) {
        const [a, b] = [ws[i - 1]!, ws[i]!];
        const at = `${id} Gen ${gensOf(id)[i]}`;
        expect(value(b), at).toBeLessThan(value(a));
        expect(b.mass!, at).toBeGreaterThan(a.mass!);
        expect(b.power ?? 0, at).toBeGreaterThanOrEqual(a.power ?? 0);
        if (a.power !== undefined) expect(b.power!, at).toBeGreaterThan(a.power);
        // And it is the stronger gun: what it steps grew.
        const pa = a.projectile;
        const pb = b.projectile;
        if (pa.kind === 'intercept') expect(b.reload, at).toBeLessThan(a.reload);
        else if (pa.kind === 'pulse' && pb.kind === 'pulse') expect(pb.stun, at).toBeGreaterThan(pa.stun);
        else expect((pb as { damage: number }).damage, at).toBeGreaterThan((pa as { damage: number }).damage);
      }
    }
  });
});

describe('the three without damage', () => {
  it('point defense fires faster by the damage factor (a ballistic one x0.9 more), its odds and its hit on a soldier the same; the EMP stuns longer', () => {
    const laser = weaponAt('pdLaser', 2);
    expect(laser.reload).toBe(Math.round((0.3 / 1.25) * 1000) / 1000);
    expect(laser.power).toBe(Math.round(4.4 * 1.4 * 100) / 100);
    expect(weaponAt('pdLaser', 3).reload).toBe(Math.round((0.3 / 1.25 ** 2) * 1000) / 1000);
    const guns = weaponAt('pdGuns', 2);
    expect(guns.reload).toBe(Math.round(((0.2 * 0.9) / 1.15) * 1000) / 1000);
    expect(guns.projectile).toBe(WEAPONS.pdGuns.projectile);
    expect(laser.projectile).toBe(WEAPONS.pdLaser.projectile);
    const emp = weaponAt('empEmitter', 3);
    expect(emp.projectile.kind === 'pulse' && emp.projectile.stun).toBe(tenth(3.5 * 1.25 ** 2));
    expect(emp.projectile.kind === 'pulse' && emp.projectile.radius).toBe(130);
    expect(emp.reload).toBe(7);
  });
});

describe('the five unique types', () => {
  // Until Dec 28, 2026 their rows were Gen 2 with one step to Gen 3; the user: "should have gen 1, 2 and 3 available",
  // and "yes, today's gen 3 railgun becomes gen 2".
  it('come in Gen 1 to 3 as any weapon: Gen 1 the row, Gen 2 one step (what was their Gen 3), Gen 3 two', () => {
    for (const id of ['titanCannon', 'heavyLaser', 'railgun', 'arcProjector', 'ballisticMissile'] as const) {
      expect(gensOf(id)).toEqual([1, 2, 3]);
      expect(firstGen(id)).toBe(1);
      expect(weaponAt(id, 1)).toBe(WEAPONS[id]);
      const k = STEP[WEAPONS[id].category];
      const damage = (WEAPONS[id].projectile as { damage: number }).damage;
      expect((weaponAt(id, 2).projectile as { damage: number }).damage, id).toBe(tenth(damage * k.damage));
      expect((weaponAt(id, 3).projectile as { damage: number }).damage, id).toBe(tenth(damage * k.damage ** 2));
      expect(weaponAt(id, 2).mass, id).toBe(Math.round(WEAPONS[id].mass! * k.mass));
      expect(weaponAt(id, 3).mass, id).toBe(Math.round(WEAPONS[id].mass! * k.mass ** 2));
      expect([1, 2, 3].map((g) => weaponPrice(id, g as Gen)), id).toEqual([1, 1.5, 2.25].map((f) => Math.round(DEPOT_WEAPONS[id]!.price * f)));
      expect([1, 2, 3].map((g) => weaponName(id, g as Gen))).toEqual([WEAPONS[id].name, ...[2, 3].map((g) => genNamed(g as Gen, WEAPONS[id].name))]);
    }
    // The railgun: what was the Gen 3 railgun (112.5 damage, 138 t, 33.6 a shot, 315 salvage) is its Gen 2.
    const rail = weaponAt('railgun', 2);
    expect([(rail.projectile as { damage: number }).damage, rail.mass, rail.power, weaponPrice('railgun', 2)]).toEqual([112.5, 138, 33.6, 315]);
  });
});

describe('names', () => {
  it('plain at the first generation, "Gen N name" above it, capitals kept', () => {
    expect(weaponName('autocannon')).toBe('Autocannon');
    expect(weaponName('autocannon', 1)).toBe('Autocannon');
    expect(weaponName('autocannon', 2)).toBe('Gen 2 autocannon');
    expect(weaponName('railgun', 3)).toBe('Gen 3 railgun');
    expect(weaponName('ballisticMissile', 3)).toBe('Gen 3 ballistic missile launcher');
    expect(weaponName('empEmitter', 2)).toBe('Gen 2 EMP emitter');
    expect(weaponShort('pdGuns', 3)).toBe('Gen 3 PD guns');
    expect(weaponShort('heavyLaser', 1)).toBe('Hvy laser');
    expect(weaponShort('heavyLaser', 2)).toBe('Gen 2 hvy laser');
  });

  it("the loan's warning names a stepped held gun with its generation, a first one as it did", () => {
    expect(warningWords('railgun', 'Turret', 'heavyCannon', 10, 99, 3).lines[1]).toBe('Your Gen 3 heavy cannon goes back on the turret.');
    expect(warningWords('railgun', 'Turret', 'heavyCannon', 10, 99, 1).lines[1]).toBe('Your heavy cannon goes back on the turret.');
    expect(warningWords('railgun', 'Left sponson', 'apGuns', 10, 99, 2).lines[1]).toBe('Your Gen 2 anti-personnel guns go back on the left sponson.');
  });
});

/** A quiet battle (no spawns, autos off) on a Class II whose turret carries `weapon` at `gen`, loaded with `shell`. */
function battle(weapon: WeaponId, gen: Gen | undefined, shell: 'ap' | null = null): World {
  const run = newRun(1, 'class2', [], { turret: weapon });
  const t = slot(run.behemoth, 'turret');
  if (gen !== undefined && gen > firstGen(weapon)) t.gen = gen;
  t.shell = shell;
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: run.behemoth });
  w.encounter.off = true;
  hush(w);
  return w;
}
const steps = (w: World, n: number, cmd: Partial<PlayerCommand> = {}) => {
  for (let i = 0; i < n; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 100, aimY: w.behemoth.y, ...cmd });
};
const turret = (w: World) => w.behemoth.hardpoints.find((h) => h.slot.id === 'turret')!;

describe('in battle', () => {
  it('a hull restored with Gen 3 weapons carries the stepped guns, their rounds, and their mass', () => {
    const s = structuredClone(newRun(3).behemoth);
    for (const id of ['turret', 'spine', 'pd']) slot(s, id).gen = 3;
    slot(s, 'spine').ammo = weaponAt('missileRack', 3).ammo!;
    const b = restoreBehemoth(s, 0, 0);
    const h = (id: string) => b.hardpoints.find((hp) => hp.slot.id === id)!;
    expect(h('turret').weapon).toBe(weaponAt('heavyCannon', 3));
    expect(h('spine').weapon).toBe(weaponAt('missileRack', 3));
    expect(h('spine').ammo).toBe(weaponAt('missileRack', 3).ammo);
    expect(h('pd').weapon!.power).toBe(weaponAt('pdLaser', 3).power);
    const plain = restoreBehemoth(newRun(3).behemoth, 0, 0);
    expect(loadMass(b) - loadMass(plain)).toBe(weaponAt('heavyCannon', 3).mass! - 110 + weaponAt('missileRack', 3).mass! - 55 + weaponAt('pdLaser', 3).mass! - 16);
    // The snapshot keeps the generation, and writes none for a first.
    const again = snapshotBehemoth(b);
    expect(['turret', 'spine', 'pd', 'prow'].map((id) => slot(again, id).gen)).toEqual([3, 3, 3, undefined]);
    expect('gen' in slot(again, 'prow')).toBe(false);
    expect(snapshotBehemoth(plain).hardpoints.some((x) => 'gen' in x)).toBe(false);
  });

  it('fires the stepped round: a Gen 3 cannon\'s armor-piercing shell takes off the stepped damage', () => {
    const hit = (gen: Gen | undefined) => {
      const w = battle('heavyCannon', gen, 'ap');
      const b = w.behemoth;
      const e = spawnEnemy(w, 'heavyTank', b.x + 160, b.y);
      e.def = { ...e.def, maxSpeed: 0, accel: 0, fireRange: 0, hp: 1000 };
      e.hp = 1000;
      e.vx = 0;
      e.heading = Math.PI;
      steps(w, 1, { fireMain: true, aimX: b.x + 80, aimY: b.y });
      steps(w, 60);
      return 1000 - e.hp;
    };
    const ap = weaponAt('heavyCannon', 3).shells!.ap as BulletSpec;
    const front = ENEMIES.heavyTank.facing!.front;
    expect(hit(3)).toBeCloseTo(ap.damage * ap.vs!.heavy! * (front + (1 - front) * ap.penetration!), 5);
    expect(hit(3) / hit(undefined)).toBeCloseTo(ap.damage / (WEAPONS.heavyCannon.shells!.ap as BulletSpec).damage, 5);
  });

  it('draws the stepped power a shot', () => {
    const drop = (gen: Gen) => {
      const w = battle('heavyLaser', gen);
      const before = w.behemoth.power.stored;
      steps(w, 1, { fireMain: true });
      return before - w.behemoth.power.stored;
    };
    expect(drop(3) - drop(2)).toBeCloseTo(weaponAt('heavyLaser', 3).power! - weaponAt('heavyLaser', 2).power!, 5);
    expect(drop(2) - drop(1)).toBeCloseTo(weaponAt('heavyLaser', 2).power! - WEAPONS.heavyLaser.power!, 5);
  });

  it('a shell change keeps the step, and the default shell is the stepped gun again', () => {
    const w = battle('heavyCannon', 3);
    const h = turret(w);
    loadShell(h, 'ap');
    expect(h.weapon!.projectile).toBe(weaponAt('heavyCannon', 3).shells!.ap);
    expect(h.weapon!.reload).toBe(weaponAt('heavyCannon', 3).reload);
    expect(h.weapon).not.toBe(battle('heavyCannon', undefined, 'ap').behemoth.hardpoints.find((x) => x.slot.id === 'turret')!.weapon);
    loadShell(h, 'canister');
    loadShell(h, 'ap');
    expect(h.weapon!.projectile).toBe(weaponAt('heavyCannon', 3).shells!.ap);
    loadShell(h, null);
    expect(h.weapon).toBe(weaponAt('heavyCannon', 3));
    // Saved loaded, it comes back loaded and stepped.
    loadShell(h, 'ap');
    const s = snapshotBehemoth(w.behemoth);
    expect(slot(s, 'turret')).toMatchObject({ gen: 3, shell: 'ap' });
    expect(restoreBehemoth(s, 0, 0).hardpoints.find((x) => x.slot.id === 'turret')!.weapon!.projectile).toBe(weaponAt('heavyCannon', 3).shells!.ap);
  });
});

/** Everything a depot holds but its weapons' generations, for comparing with the depot as it was drawn before them. */
const withoutGens = (d: DepotState) => ({ ...d, stock: d.stock.map(({ weapon, sold }) => ({ weapon, sold })) });
const fnv = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

describe('the depot', () => {
  it('draws every item it drew before, in the same order, for many keys and every sector row', () => {
    // The digest of 1,000 depots (200 keys, sectors 1 to 5, a stock Class II), every item but the
    // weapons' generations, taken with the generation's roll switched off at its source. A change in it
    // means something else a depot sells has moved. The armor offer is left out: kinds of armor changed
    // what it draws, on its own stream (tests/sim/armorKindDepot.test.ts holds the armor's draw).
    const run = newRun(1);
    const all: unknown[] = [];
    for (let sector = 0; sector < 5; sector++)
      for (let key = 1; key <= 200; key++) {
        const { armorOffer: _, ...rest } = openDepot(run, run.behemoth, key, sector);
        all.push(withoutGens(rest));
      }
    expect(fnv(JSON.stringify(all))).toBe('e93910b0');
  });

  it("gives each weapon a generation by the sector's counts: never Gen 3 before sector 4, never under its first, and more Gen 3 by sector 5", () => {
    const run = newRun(1);
    const share = (sector: number) => {
      let gen3 = 0;
      let n = 0;
      for (let key = 1; key <= 600; key++) {
        for (const item of openDepot(run, run.behemoth, key, sector).stock) {
          n++;
          if (item.gen === 3) gen3++;
          expect(item.gen === undefined || (item.gen > firstGen(item.weapon) && gensOf(item.weapon).includes(item.gen))).toBe(true);
        }
      }
      return gen3 / n;
    };
    // Gen 3 from sector 4 (DEPOT.topGen, Dec 28, 2026; from sector 2 before).
    expect(share(0)).toBe(0);
    expect(share(1)).toBe(0);
    expect(share(2)).toBe(0);
    expect(share(3)).toBeGreaterThan(0);
    expect(share(4)).toBeGreaterThan(share(3));
    // Sector 2: 1 or 2 of a depot's weapons at Gen 2 (DEPOT.weaponGens, the user's counts of Dec 28, 2026; sector 1 at
    // 2 in 7 of the weapons first made as Gen 1 before that day, and none now). Their tests: tests/sim/depotGens.test.ts.
    for (let key = 1; key <= 600; key++) {
      const gen2 = openDepot(run, run.behemoth, key, 1).stock.filter((i) => i.gen === 2).length;
      expect(gen2).toBeGreaterThanOrEqual(1);
      expect(gen2).toBeLessThanOrEqual(2);
    }
  });

  /** A Class II at a depot with plenty of salvage, its stock what is given. */
  const at = (stock: DepotState['stock'], b?: BehemothSnapshot): RunState => {
    const run = newRun(11);
    return { ...run, battle: 1, next: 'depot', salvage: 5000, behemoth: b ?? run.behemoth, depot: { ...openDepot({ seed: run.seed, battle: 1 }, run.behemoth), stock, trial: undefined } };
  };

  it('installs at the stepped price less the old weapon at its own generation, whole and full at its stepped rounds', () => {
    let run = at([{ weapon: 'missileRack', gen: 3, sold: false }]);
    const q = quote(run, { kind: 'install', slot: 'spine', stock: 0 });
    // The stock missile rack sells back whole at 65% of 150.
    expect(q).toEqual({ ok: true, salvage: weaponPrice('missileRack', 3) - Math.floor(150 * DEPOT.resale), actions: 1 });
    run = applyAction(run, { kind: 'install', slot: 'spine', stock: 0 });
    expect(slot(run.behemoth, 'spine')).toMatchObject({ weapon: 'missileRack', gen: 3, ammo: weaponAt('missileRack', 3).ammo, hp: CHASSIS.class2.hardpoints.find((h) => h.id === 'spine')!.hp });
    // A Gen 1 autocannon over a Gen 3 one sells the Gen 3 back at its own price.
    const b = structuredClone(run.behemoth);
    slot(b, 'prow').gen = 3;
    const swap = at([{ weapon: 'rotaryGun', sold: false }], b);
    expect(quote(swap, { kind: 'install', slot: 'prow', stock: 0 })).toMatchObject({ salvage: 110 - Math.floor(weaponPrice('autocannon', 3) * DEPOT.resale) });
    const after = applyAction(swap, { kind: 'install', slot: 'prow', stock: 0 }).behemoth;
    expect('gen' in slot(after, 'prow')).toBe(false);
  });

  it('a higher generation of the weapon fitted replaces it; the same or a lower is refused as Fitted', () => {
    const b = structuredClone(newRun(11).behemoth);
    slot(b, 'prow').gen = 2;
    const run = at([{ weapon: 'autocannon', sold: false }, { weapon: 'autocannon', gen: 2, sold: false }, { weapon: 'autocannon', gen: 3, sold: false }], b);
    expect(quote(run, { kind: 'install', slot: 'prow', stock: 0 })).toEqual({ ok: false, reason: 'Fitted' });
    expect(quote(run, { kind: 'install', slot: 'prow', stock: 1 })).toEqual({ ok: false, reason: 'Fitted' });
    const q = quote(run, { kind: 'install', slot: 'prow', stock: 2 });
    expect(q).toEqual({ ok: true, salvage: weaponPrice('autocannon', 3) - Math.floor(weaponPrice('autocannon', 2) * DEPOT.resale), actions: 1 });
    expect(slot(applyAction(run, { kind: 'install', slot: 'prow', stock: 2 }).behemoth, 'prow').gen).toBe(3);
  });

  it('resale is 65% of the stepped price by condition; a rearm is the fee and the round price on the stepped load', () => {
    const b = structuredClone(newRun(11).behemoth);
    Object.assign(slot(b, 'spine'), { gen: 3, ammo: 3 });
    slot(b, 'prow').gen = 2;
    slot(b, 'prow').hp /= 2;
    const run = at([], b);
    expect(quote(run, { kind: 'remove', slot: 'prow' })).toEqual({ ok: true, salvage: -Math.floor(weaponPrice('autocannon', 2) * DEPOT.resale * 0.5), actions: 0 });
    const missing = weaponAt('missileRack', 3).ammo! - 3;
    expect(quote(run, { kind: 'rearm', slot: 'spine' })).toEqual({ ok: true, salvage: DEPOT.rearmBase + Math.ceil(missing * DEPOT_WEAPONS.missileRack!.roundPrice!), actions: 1 });
    expect(slot(applyAction(run, { kind: 'rearm', slot: 'spine' }).behemoth, 'spine').ammo).toBe(weaponAt('missileRack', 3).ammo);
    expect(slot(applyAction(run, { kind: 'remove', slot: 'prow' }).behemoth, 'prow')).not.toHaveProperty('gen');
  });

  it("the trial's and a loan's weapon are their first generation; the held gun keeps its generation and goes back with it, and keeping prices it so", () => {
    const base = practiceRun(5, { addons: [], bays: null, weapons: {}, gens: { turret: '3' }, shells: {}, grades: {}, mods: {} });
    const run = practiceTrial({ ...base, battle: 1, next: 'depot', salvage: 2000 }, 'railgun', 999);
    const loan = run.loan!;
    expect(loan.slot).toBe('turret');
    expect(loan.held).toMatchObject({ weapon: 'heavyCannon', gen: 3 });
    expect(slot(run.behemoth, 'turret')).not.toHaveProperty('gen');
    expect(restoreBehemoth(run.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'turret')!.weapon).toBe(WEAPONS.railgun);
    expect(keepPrice(run.behemoth, loan)).toBe(Math.ceil(210 * DEPOT.trialPrice) - Math.floor(weaponPrice('heavyCannon', 3) * DEPOT.resale));
    const depot = openDepot({ seed: 5, battle: 1 }, run.behemoth);
    const back = applyAction({ ...run, depot }, { kind: 'returnLoan' });
    expect(slot(back.behemoth, 'turret')).toMatchObject({ weapon: 'heavyCannon', gen: 3, ammo: null });
    // The trial a depot offers is its weapon's first generation (a trial item has no generation field to have).
    const open = practiceTrial(practiceRun(5, { addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }), 'railgun', null);
    const offered = openDepot(open, open.behemoth, 1, 4).trial!;
    expect(offered.weapon).toBe('railgun');
    expect(Object.keys(offered).sort()).toEqual(['taken', 'weapon']);
    const lent = applyAction({ ...open, battle: 1, next: 'depot', salvage: 100, depot: { ...openDepot(open, open.behemoth, 1, 4), trial: offered } }, { kind: 'borrow', slot: 'turret' });
    expect(slot(lent.behemoth, 'turret')).toMatchObject({ weapon: 'railgun' });
    expect(slot(lent.behemoth, 'turret')).not.toHaveProperty('gen');
  });

  it('leaves the run it was given untouched, so Undo takes an install back whole', () => {
    const run = at([{ weapon: 'missileRack', gen: 3, sold: false }]);
    const copy = structuredClone(run);
    const next = applyAction(run, { kind: 'install', slot: 'spine', stock: 0 });
    expect(next).not.toEqual(run);
    expect(run).toEqual(copy);
  });
});

describe('a survivor', () => {
  it("keeps its weapons' generations, repaired and rearmed at their stepped rounds", () => {
    const s = structuredClone(newRun(2).behemoth);
    Object.assign(slot(s, 'spine'), { gen: 2, ammo: 0 });
    slot(s, 'turret').gen = 3;
    const r = refitted(s);
    expect(slot(r, 'spine')).toMatchObject({ gen: 2, ammo: weaponAt('missileRack', 2).ammo });
    expect(slot(r, 'turret').gen).toBe(3);
  });
});

describe('by hand', () => {
  const fit = (gens: string) => practiceBehemoth({ addons: [], bays: null, weapons: { turret: 'railgun' }, gens: paramValue('gens', q(gens)), shells: {}, grades: {}, mods: {} });

  it('?gens: absent, each generation, one the weapon lacks, and junk', () => {
    expect(paramValue('gens', q(''))).toEqual({});
    expect(paramValue('gens', q('gens=turret:3,spine:2'))).toEqual({ turret: '3', spine: '2' });
    expect(slot(fit(''), 'turret')).not.toHaveProperty('gen');
    expect(slot(fit('gens=turret:3'), 'turret').gen).toBe(3);
    // The railgun comes in Gen 1 to 3 since Dec 28, 2026 (its Gen 2 was its first before).
    expect(slot(fit('gens=turret:2'), 'turret').gen).toBe(2);
    expect(slot(fit('gens=turret:1'), 'turret')).not.toHaveProperty('gen');
    expect(slot(fit('gens=spine:2'), 'spine')).toMatchObject({ gen: 2, ammo: weaponAt('missileRack', 2).ammo });
    for (const junk of ['gens=turret:4', 'gens=turret:x', 'gens=turret', 'gens=kazoo:3', 'gens=pd:2.5']) expect(fit(junk).hardpoints.some((h) => 'gen' in h), junk).toBe(false);
    // A practice run is built the same.
    const l = { addons: [], bays: null, weapons: {}, gens: { prow: '3' }, shells: {}, grades: {}, mods: {} };
    expect(practiceRun(9, l).behemoth).toEqual(practiceBehemoth(l));
  });

  it('?sector: the sector the odds are read from, 1 and up; absent, blank, or junk is none', () => {
    for (const [s, v] of [['', null], ['sector', null], ['sector=', null], ['sector=x', null], ['sector=4', 4], ['sector=0', 1], ['sector=2.7', 2], ['sector=9', 9]] as const) expect(paramValue('sector', q(s)), s).toBe(v);
    // What the practice depot reads it into: sector N's odds, so sector 1 has no Gen 3 and sector 5 does.
    const run = newRun(1);
    const gen3 = (sector: number) => Array.from({ length: 300 }, (_, k) => openDepot(run, run.behemoth, k + 1, sector - 1).stock.filter((i) => i.gen === 3).length).reduce((a, b) => a + b, 0);
    expect(gen3(paramValue('sector', q('sector=1'))!)).toBe(0);
    expect(gen3(paramValue('sector', q('sector=5'))!)).toBeGreaterThan(0);
  });
});
