import type { ApproachId } from '../content/approaches';
import type { BiomeId } from '../content/biomes';
import type { ConditionId } from '../content/conditions';
import type { DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId } from '../content/enemies';
import type { BattleModeId } from '../content/modes';
import type { TrainCarId } from '../content/trainCars';
import type { MonolithSetup } from './monolith';
import { battleAlertPace, battleCondition, battleEnemy, battleLength, battleObjective, battleRecipe, battleSeed, currentBattle, salvageScale, type RunState } from './run';
import { battleTrial } from './trials';
import type { Strength } from './sectorMap';
import type { RiverSide, WorldOptions } from './world';

/**
 * What a battle is fought with in place of what the run's node gives (the practice URL params, read
 * by the battle scene). A missing field takes the node's.
 */
export interface BattleOverrides {
  /** The biome, the approach, or both (`null`: no approach). */
  recipe?: { biome?: BiomeId; approach?: ApproachId | null };
  mix?: Partial<Record<EnemyId, number>>;
  /** The threat, after the difficulty. */
  threat?: number;
  doctrine?: DoctrineId;
  battleLength?: number;
  alertPace?: number;
  mode?: BattleModeId;
  strength?: Strength;
  /** An Intercept's train, front to back. */
  train?: readonly TrainCarId[];
  /** A Pursuit's Monolith: its starting lead (world units), its pace as a share of the hull's cruise, and the seconds between its volleys and its bays' releases (0: none). */
  monolith?: MonolithSetup;
  /** `null`: a clear battle. */
  condition?: ConditionId | null;
  /** A Decapitation objective's command post forced mobile or static (SPEC §7.9); missing, the battle's own draw. */
  post?: 'mobile' | 'static';
  /** Unit kinds ever met (`save/discoveries.ts`); missing, no discovery is called. */
  discovered?: readonly EnemyId[];
  /** A city battle's railway gun for certain (where it can stand) or none (`WorldOptions.cityGun`); missing, the battle's own draw. */
  cityGun?: 'on' | 'off';
  /** The battle fought beside a river down the field (`WorldOptions.river`): an Assault only; missing, the node's (`BattleIntel.river`: on, its side the seed's) or none. */
  river?: RiverSide;
}

/**
 * The world options for the battle the run is at, on a field `fieldRows` tiles across: what the
 * battle scene builds its world from, and what a headless run (the run bench) fights, so the two
 * fight the same battle. With no overrides, the battle the run's node gives.
 */
export function battleWorldOptions(run: RunState, frameWidth: number, fieldRows: number, over: BattleOverrides = {}): WorldOptions {
  const recipe = battleRecipe(run, over.recipe);
  // A river battle on the map is fought as the practice one is, the river's side from the battle's own seed (SPEC §W2).
  const river = over.river ?? (currentBattle(run).river ? 'on' : undefined);
  const enemy = battleEnemy(run, recipe, over.doctrine);
  // A run's opening battle is fought without the units kept out of it (`EnemyDef.notFirst`: sappers,
  // SPEC §7.5), so it stays the plain fight it was. A practice mix (`over.mix`) fields what it says.
  if (run.battle === 0) enemy.mix = Object.fromEntries(Object.entries(enemy.mix).filter(([id]) => !ENEMIES[id as EnemyId].notFirst));
  return {
    seed: battleSeed(run),
    recipe,
    frameWidth,
    fieldRows,
    behemoth: run.behemoth,
    ...enemy,
    ...(over.mix ? { mix: over.mix } : {}),
    ...(over.threat !== undefined ? { threat: over.threat } : {}),
    battleLength: over.battleLength ?? battleLength(run),
    alertPace: over.alertPace ?? battleAlertPace(run),
    objective: { ...battleObjective(run, over.mode, over.doctrine, over.post), ...(over.strength ? { strength: over.strength } : {}), ...(over.train ? { train: over.train } : {}), ...(over.monolith ? { monolith: over.monolith } : {}) },
    condition: battleCondition(run, over.condition),
    sighted: run.sighted,
    ...(over.discovered ? { discovered: over.discovered } : {}),
    ...(over.cityGun ? { cityGun: over.cityGun } : {}),
    ...(river ? { river } : {}),
    salvageScale: salvageScale(run),
    trial: battleTrial(run),
  };
}
