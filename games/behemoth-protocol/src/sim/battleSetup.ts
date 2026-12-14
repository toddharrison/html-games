import type { ApproachId } from '../content/approaches';
import type { BiomeId } from '../content/biomes';
import type { ConditionId } from '../content/conditions';
import type { DoctrineId } from '../content/doctrines';
import type { EnemyId } from '../content/enemies';
import type { BattleModeId } from '../content/modes';
import type { TrainCarId } from '../content/trainCars';
import { battleAlertPace, battleCondition, battleEnemy, battleLength, battleObjective, battleRecipe, battleSeed, salvageScale, type RunState } from './run';
import type { Strength } from './sectorMap';
import type { WorldOptions } from './world';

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
  monolith?: { lead?: number; pace?: number; battery?: number; bays?: number };
  /** `null`: a clear battle. */
  condition?: ConditionId | null;
  /** Unit kinds ever met (`save/discoveries.ts`); missing, no discovery is called. */
  discovered?: readonly EnemyId[];
}

/**
 * The world options for the battle the run is at, on a field `fieldRows` tiles across: what the
 * battle scene builds its world from, and what a headless run (the run bench) fights, so the two
 * fight the same battle. With no overrides, the battle the run's node gives.
 */
export function battleWorldOptions(run: RunState, frameWidth: number, fieldRows: number, over: BattleOverrides = {}): WorldOptions {
  const recipe = battleRecipe(run, over.recipe);
  return {
    seed: battleSeed(run),
    recipe,
    frameWidth,
    fieldRows,
    behemoth: run.behemoth,
    ...battleEnemy(run, recipe, over.doctrine),
    ...(over.mix ? { mix: over.mix } : {}),
    ...(over.threat !== undefined ? { threat: over.threat } : {}),
    battleLength: over.battleLength ?? battleLength(run),
    alertPace: over.alertPace ?? battleAlertPace(run),
    objective: { ...battleObjective(run, over.mode, over.doctrine), ...(over.strength ? { strength: over.strength } : {}), ...(over.train ? { train: over.train } : {}), ...(over.monolith ? { monolith: over.monolith } : {}) },
    condition: battleCondition(run, over.condition),
    sighted: run.sighted,
    ...(over.discovered ? { discovered: over.discovered } : {}),
    salvageScale: salvageScale(run),
  };
}
