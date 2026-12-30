import type { WeaponDef, WeaponId } from '../../src/content/weapons';
import { addonOf, baySites, firingBinding, type BayState, type BehemothState, type HardpointState, type Integrity } from '../../src/sim/behemoth';
import type { World } from '../../src/sim/world';

/**
 * The hull held quiet, so a test sees the units under test alone: what the auto groups' keys did for
 * the tests until they went (Dec 29, 2026), done with the hull's own state and nothing the sim keeps
 * for tests. The hull's mass, its power, and the world's random draws are as they would be.
 *
 * - Every weapon firing on Auto (`firingBinding`: a gun on a ring that's on Auto too) is swapped for
 *   the same weapon (its id, mass, ammo, power, and damage) with no reach, so it never finds a target:
 *   it doesn't turn, mark a unit as tracked, fire, or draw a number, as a switched-off group didn't.
 * - A sentinel or hunter bay keeps its drones aboard: it has none to send out until `wake`.
 * - The ECM is out: its radome counts as wrecked, so it draws no power and rolls nothing.
 *
 * `keep` leaves some of it working: weapons by id or by slot, the drones, the ECM. `wake` puts
 * everything back.
 */
export interface Keep {
  weapons?: readonly WeaponId[];
  slots?: readonly string[];
  drones?: boolean;
  ecm?: boolean;
}

interface Taken {
  /** A mount, its weapon, and what stands in for it while quiet. */
  weapons: [HardpointState, WeaponDef, WeaponDef][];
  bays: [BayState, number][];
  ecm: [Integrity, number] | null;
}

const taken = new WeakMap<BehemothState, Taken>();

export function hush(w: World, keep: Keep = {}): void {
  const b = w.behemoth;
  wake(w);
  const was: Taken = { weapons: [], bays: [], ecm: null };
  for (const h of b.hardpoints) {
    if (!h.weapon || firingBinding(b, h) !== 'auto' || keep.weapons?.includes(h.weapon.id) || keep.slots?.includes(h.slot.id)) continue;
    const stand = outOfReach(h.weapon);
    was.weapons.push([h, h.weapon, stand]);
    h.weapon = stand;
  }
  if (!keep.drones) {
    for (const { bay } of baySites(b)) {
      if (bay?.def.kind !== 'sentinels' && bay?.def.kind !== 'hunters') continue;
      was.bays.push([bay, bay.loads]);
      bay.loads = 0;
    }
  }
  const ecm = b.addons.find((a) => a.def.kind === 'ecm');
  const radome = ecm && addonOf(b, ecm.def.id)?.integrity;
  if (!keep.ecm && radome) {
    was.ecm = [radome, radome.hp];
    radome.hp = 0;
  }
  taken.set(b, was);
}

/** Everything `hush` took put back, where the test hasn't changed it since (a mount emptied stays empty). */
export function wake(w: World): void {
  const was = taken.get(w.behemoth);
  if (!was) return;
  for (const [h, weapon, stand] of was.weapons) if (h.weapon === stand) h.weapon = weapon;
  for (const [bay, loads] of was.bays) if (bay.loads === 0) bay.loads = loads;
  if (was.ecm && was.ecm[0].hp === 0) was.ecm[0].hp = was.ecm[1];
  taken.delete(w.behemoth);
}

/** The same weapon reaching nothing: no target is ever in reach of it. */
function outOfReach(weapon: WeaponDef): WeaponDef {
  const spec = weapon.projectile;
  switch (spec.kind) {
    case 'intercept': {
      const { air: _, ...ground } = spec;
      return { ...weapon, projectile: { ...ground, range: -Infinity } };
    }
    case 'pulse':
      return { ...weapon, projectile: { ...spec, radius: -Infinity } };
    case 'shell':
      return { ...weapon, projectile: { ...spec, maxRange: -Infinity } };
    default:
      return { ...weapon, projectile: { ...spec, range: -Infinity } };
  }
}
