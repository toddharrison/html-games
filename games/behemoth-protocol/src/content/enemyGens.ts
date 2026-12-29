import { ENEMIES, type EnemyDef, type EnemyId } from './enemies';
import { ENEMY_GENS } from './tuning';
import type { Gen } from './upgrades';
import { genNamed, scaleDamage } from './weaponGens';
import type { WeaponDef } from './weapons';

/**
 * Enemy generations (SPEC §8.2a): every unit a battle buys from its threat comes in Gen 1 to Gen 3, rolled
 * as it is bought (`rollGen`, sim/spawner.ts). The one source for a unit at a generation: its table row is
 * Gen 1, and above it a copy of the row with its hit points, threat, and salvage stepped (`ENEMY_GENS`) and
 * `gen` on it. A unit made at a generation has that copy as its `def` and its weapons stepped
 * (`enemyWeaponAt`), so everything that reads `e.def` reads the stepped figures without knowing about
 * generations. There is no second copy of the roster.
 */

const stepped = new Map<string, EnemyDef>();

/**
 * Drops the stepped units and their stepped weapons (the dev console, after a tweak: `TweakStore`), so a
 * change to a unit's row or a weapon shows in the copies made after it. A unit already made keeps its own.
 */
export function forgetSteppedEnemies(): void {
  stepped.clear();
  armed = new WeakMap();
}

/**
 * A unit at a generation: at Gen 1 (or none given) the table's own object, `ENEMIES[id]` itself; above it
 * the stepped copy, the same object every time it is asked for. Hit points are held to a whole (never
 * under 1), threat rounded up to the roster's quarter, salvage rounded as a kill's pay is.
 */
export function enemyAt(id: EnemyId, gen?: Gen): EnemyDef {
  const base = ENEMIES[id];
  if (gen === undefined || gen <= 1) return base;
  const key = `${id}:${gen}`;
  let def = stepped.get(key);
  if (!def) {
    const i = gen - 1;
    def = {
      ...base,
      hp: Math.max(1, Math.round(base.hp * ENEMY_GENS.hp[i]!)),
      // Up to the quarter; the small allowance keeps a product that lands on a quarter (2.5 × 1.6 under the first figures) from rounding past it.
      threat: Math.ceil(base.threat * ENEMY_GENS.threat[i]! * 4 - 1e-9) / 4,
      salvage: Math.round(base.salvage * ENEMY_GENS.salvage[i]!),
      gen,
    };
    stepped.set(key, def);
  }
  return def;
}

/** A unit's generation: its def's (1 for the table's own object). */
export function enemyGenOf(def: EnemyDef): Gen {
  return def.gen ?? 1;
}

/**
 * A unit's name at a generation (SPEC §8.2a): the kind's name at Gen 1 (or none given), "Gen 2 heavy
 * tank" above it, a word in capitals kept (as `gradeName` and `weaponName` name a part and a weapon).
 */
export function enemyName(id: EnemyId, gen?: Gen): string {
  const name = ENEMIES[id].name;
  return gen === undefined || gen <= 1 ? name : genNamed(gen, name);
}

let armed = new WeakMap<WeaponDef, WeaponDef[]>();

/**
 * The weapon a unit of `gen` fires: at Gen 1 the weapon itself; above it every figure of its harm stepped
 * (`scaleDamage`), the same object every time. Point defence has no harm of its own and fires faster in
 * its place, as the hull's does (`weaponAt`): its reload divided by the generation's `pdRate`, held to a
 * thousandth of a second.
 */
export function enemyWeaponAt(weapon: WeaponDef, gen: Gen): WeaponDef {
  if (gen <= 1) return weapon;
  let byGen = armed.get(weapon);
  if (!byGen) armed.set(weapon, (byGen = []));
  return (byGen[gen] ??=
    weapon.projectile.kind === 'intercept'
      ? { ...weapon, reload: Math.round((weapon.reload / ENEMY_GENS.pdRate[gen - 1]!) * 1000) / 1000 }
      : scaleDamage(weapon, ENEMY_GENS.damage[gen - 1]!));
}

/** The weight a sector's odds put on a generation (`ENEMY_GENS.odds`; sector 1 and up, the last row for every sector past it). */
export function enemyGenOdds(sector: number, gen: Gen): number {
  const rows = ENEMY_GENS.odds;
  return rows[Math.max(0, Math.min(rows.length - 1, Math.floor(sector) - 1))]![gen - 1]!;
}
