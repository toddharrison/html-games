import { DEPOT_WEAPONS } from './depot';
import { WEAPON_GENS } from './tuning';
import type { Gen } from './upgrades';
import { WEAPONS, type WeaponDef, type WeaponId } from './weapons';

/**
 * Weapon generations (SPEC §8.2a): every weapon the hull can mount (the depot's list, which holds every
 * weapon a hull starts with) comes in Gen 1 to Gen 3. Its table row is its Gen 1, and each generation
 * above it is one step by its category (`WEAPON_GENS`). The five unique types (the titan cannon, heavy
 * laser, railgun, arc projector, ballistic missile launcher) are no different: until Dec 28, 2026 their
 * rows were Gen 2 with a single step to Gen 3; the user, that day: "titan cannon, heavy laser, railgun,
 * arc projector, ballistic missile launcher should have gen 1, 2 and 3 available", and "yes, today's gen 3
 * railgun becomes gen 2". The one source for a weapon at a generation: every reader of a fitted or
 * offered weapon's numbers (the sim's hull, the load, the depot's prices, the autopilot's) reads it here,
 * and there is no second copy of the table. The trailer's launchers, enemy weapons, and the fortress's
 * and trains' guns have no generations.
 */

/** A stepped weapon: the table's weapon at a generation above Gen 1, which it carries (so a shell change keeps it). */
type Stepped = WeaponDef & { gen: Gen };

/**
 * The generation a weapon's table row is: Gen 1 for every weapon since the unique types were given three
 * (Dec 28, 2026). Kept for the depot's screen and the loan's warning, which compare a generation with it.
 */
export function firstGen(_id: WeaponId): Gen {
  return 1;
}

/** The generations a weapon comes in: Gen 1 to 3 for one the depot sells, only Gen 1 for one with no generations. */
export function gensOf(id: WeaponId): Gen[] {
  return id in DEPOT_WEAPONS ? [1, 2, 3] : [1];
}

/** A weapon's generation: a stepped weapon's own (and a stepped gun loaded with a shell, a copy of it), else Gen 1. */
export function genOf(def: WeaponDef): Gen {
  return (def as Partial<Stepped>).gen ?? 1;
}

const stepped = new Map<string, Stepped>();

/** Dev tools only (the weapon lab, the bench): drops the stepped weapons, so a change to the table or the steps shows in them. */
export function forgetSteppedWeapons(): void {
  stepped.clear();
}

/**
 * The weapon at a generation: at Gen 1 (or none given, or one it doesn't come in) the table's own object,
 * `WEAPONS[id]` itself; above it the stepped weapon, the same object every time it is asked for.
 */
export function weaponAt(id: WeaponId, gen?: Gen): WeaponDef {
  const base = WEAPONS[id];
  if (gen === undefined || gen <= 1 || !gensOf(id).includes(gen)) return base;
  const key = `${id}:${gen}`;
  let w = stepped.get(key);
  if (!w) {
    w = step(base, gen, gen - 1);
    stepped.set(key, w);
  }
  return w;
}

/** Rounded to `places` decimals. */
const round = (x: number, places: number) => Math.round(x * 10 ** places) / 10 ** places;

/**
 * `steps` of its category's step on a table weapon. Masses and rounds stay whole; damage is held to a
 * tenth, power a shot to a hundredth, reload to a thousandth of a second, and a stun to a tenth.
 */
function step(def: WeaponDef, gen: Gen, steps: number): Stepped {
  const f = WEAPON_GENS.step[def.category];
  const k = (x: number) => x ** steps;
  const p = def.projectile;
  // Point defense and the EMP have no damage of their own: point defense fires faster, the EMP stuns longer.
  const harm = p.kind === 'intercept' || p.kind === 'pulse' ? def : scaleDamage(def, k(f.damage));
  return {
    ...harm,
    reload: round((def.reload * k(f.reload)) / (p.kind === 'intercept' ? k(f.damage) : 1), 3),
    ...(def.mass !== undefined ? { mass: Math.round(def.mass * k(f.mass)) } : {}),
    ...(def.power !== undefined ? { power: round(def.power * k(f.power), 2) } : {}),
    ...(def.ammo !== undefined ? { ammo: Math.round(def.ammo * k(f.ammo)) } : {}),
    ...(p.kind === 'pulse' ? { projectile: { ...p, stun: round(p.stun * k(f.damage), 1) } } : {}),
    gen,
  };
}

type Spec = WeaponDef['projectile'];

/**
 * A weapon with every figure of harm it deals multiplied by `k`, held to a tenth, and nothing else: its
 * round's damage and tile damage, each shell's, a burst's pool, a fireball's and a flame's burn, and
 * point defense's hit on a unit in the air. Reach, blast, spread, speed, odds, and what it does stay.
 * A shell shared by the round and the shells stays one object, so the default shell is still the round.
 */
export function scaleDamage(def: WeaponDef, k: number): WeaponDef {
  const r = (x: number) => round(x * k, 1);
  const done = new Map<Spec, Spec>();
  const scale = <T extends Spec>(p: T): T => {
    let out = done.get(p);
    if (!out) {
      out = scaleSpec(p, r);
      done.set(p, out);
    }
    return out as T;
  };
  const shells = def.shells && Object.fromEntries(Object.entries(def.shells).map(([shell, spec]) => [shell, scale(spec)]));
  return { ...def, projectile: scale(def.projectile), ...(shells ? { shells } : {}) };
}

function scaleSpec(p: Spec, r: (x: number) => number): Spec {
  switch (p.kind) {
    case 'pulse':
      return p;
    case 'intercept':
      return p.air ? { ...p, air: { ...p.air, damage: r(p.air.damage) } } : p;
    case 'shell':
      return {
        ...p,
        damage: r(p.damage),
        tileDamage: r(p.tileDamage),
        ...(p.pool ? { pool: { ...p.pool, dps: r(p.pool.dps), tileDps: r(p.pool.tileDps) } } : {}),
        ...(p.incendiary ? { incendiary: { ...p.incendiary, dps: r(p.incendiary.dps) } } : {}),
      };
    case 'flame':
      return { ...p, damage: r(p.damage), tileDamage: r(p.tileDamage), burn: { ...p.burn, dps: r(p.burn.dps) } };
    default:
      return { ...p, damage: r(p.damage), tileDamage: r(p.tileDamage) };
  }
}

/**
 * A weapon's name at a generation: plain at Gen 1, and above it in a grade's form, "Gen 2 autocannon"
 * (`gradeName`'s), but with a word in capitals kept so ("Gen 2 EMP emitter", not "emp").
 */
export function weaponName(id: WeaponId, gen?: Gen): string {
  return named(gen, WEAPONS[id].name);
}

/** Its short name the same way: plain at Gen 1, "Gen 3 hvy laser", "Gen 2 PD guns" above it. */
export function weaponShort(id: WeaponId, gen?: Gen): string {
  return named(gen, WEAPONS[id].short);
}

function named(gen: Gen | undefined, name: string): string {
  return gen === undefined || gen <= 1 ? name : genNamed(gen, name);
}

/** A name above Gen 1, "Gen 2 autocannon": lower case, a word in capitals kept. */
export function genNamed(gen: Gen, name: string): string {
  return `Gen ${gen} ${name.replace(/\S+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()))}`;
}

/** The depot's price for a weapon at a generation: half again a step, whole (0 for one no depot sells). */
export function weaponPrice(id: WeaponId, gen?: Gen): number {
  const price = DEPOT_WEAPONS[id]?.price ?? 0;
  const steps = gen === undefined ? 0 : Math.max(0, gen - 1);
  return Math.round(price * WEAPON_GENS.price ** steps);
}
