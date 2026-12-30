import { ENEMIES, type EnemyId } from './enemies';

/**
 * Recognition (SPEC §9.1): the kinds of enemy the service record lists, in the roster's order and
 * in groups. Every kind of the roster is a kind of the record, and so is the Monolith, which is
 * not a unit of the roster (`sim/monolith.ts`). Scenery, civilians, and the player's own are not
 * in `ENEMIES`, and so not here.
 */

export type RecordKind = EnemyId | 'monolith';

/** Recognition's groups: the roster's four, and the Monolith's own. */
export type RecognitionGroupId = 'field' | 'fixed' | 'biome' | 'train' | 'monolith';
type GroupId = Exclude<RecognitionGroupId, 'monolith'>;

/**
 * Where each kind of the roster is listed. A kind added to `ENEMIES` has to be given its place
 * here: the typecheck fails until it is.
 */
const PLACE: Record<EnemyId, GroupId> = {
  lightTank: 'field',
  heavyTank: 'field',
  missileLauncher: 'field',
  weaponsTeam: 'field',
  infantry: 'field',
  infantryRegiment: 'field',
  sappers: 'field',
  jumpTroops: 'field',
  apc: 'field',
  mobilePost: 'field',
  hauler: 'field',
  mineLayer: 'field',
  gunTruck: 'field',
  mobileRadar: 'field',
  scrambler: 'field',
  commandJeep: 'field',
  siegeTank: 'field',
  twinSiegeTank: 'field',
  barrageTank: 'field',
  hovercraft: 'field',
  patrolBoat: 'field',
  gunboat: 'field',
  hedgehog: 'field',
  scorcher: 'field',
  gunEmplacement: 'fixed',
  rocketBunker: 'fixed',
  weaponTower: 'fixed',
  howitzerPit: 'fixed',
  laserTower: 'fixed',
  commandPost: 'fixed',
  artillery: 'fixed',
  hedgeGun: 'biome',
  spiderWalker: 'biome',
  trapdoorTeam: 'biome',
  skiTroops: 'biome',
  bombTruck: 'biome',
  trainEngine: 'train',
  trainRailwayGun: 'train',
  trainGunCar: 'train',
  trainTwinGunCar: 'train',
  trainAutocannonCar: 'train',
  trainHowitzerCar: 'train',
  trainRocketCar: 'train',
  trainShieldCar: 'train',
  trainCaboose: 'train',
  trainMissileCar: 'train',
  trainLaserCar: 'train',
  trainTroopCar: 'train',
  trainMineCar: 'train',
  trainAmmoCar: 'train',
  trainBoxcar: 'train',
  trainAmbushCar: 'train',
};

const GROUP_NAMES: Record<GroupId, string> = { field: 'Field units', fixed: 'Fixed defenses', biome: 'Biome units', train: 'The armored train' };

const MONOLITH_NAME = 'Monolith';

export interface RecognitionGroup {
  id: RecognitionGroupId;
  name: string;
  /** Its name is kept back until one of its kinds is identified (the user, Dec 15: the record doesn't give the Monolith away). */
  secret?: boolean;
  kinds: readonly RecordKind[];
}

/** The page's groups, in order; within a group the kinds follow the roster (`ENEMIES`' order). */
export const RECOGNITION: readonly RecognitionGroup[] = [
  ...(Object.keys(GROUP_NAMES) as GroupId[]).map((id) => ({ id, name: GROUP_NAMES[id], kinds: (Object.keys(ENEMIES) as EnemyId[]).filter((kind) => PLACE[kind] === id) })),
  { id: 'monolith', name: 'The Monolith', kinds: ['monolith'], secret: true },
];

/** Every kind of the record, in the page's order. */
export const RECORD_KINDS: readonly RecordKind[] = RECOGNITION.flatMap((g) => g.kinds);

export function kindName(kind: RecordKind): string {
  return kind === 'monolith' ? MONOLITH_NAME : ENEMIES[kind].name;
}

/**
 * The line of advice a kind's first-sight banner gives (the second line of its callout); null for
 * a kind with no banner of its own (the train's cars, the Monolith).
 */
export function kindAdvice(kind: RecordKind): string | null {
  return kind === 'monolith' ? null : (ENEMIES[kind].callout?.text.split('\n')[1] ?? null);
}
