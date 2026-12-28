import { APPROACHES, type ApproachId } from '../content/approaches';
import type { BiomeId } from '../content/biomes';
import type { ConditionId } from '../content/conditions';
import type { DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId } from '../content/enemies';
import type { BattleModeId } from '../content/modes';
import type { TrainCarId } from '../content/trainCars';
import { TRENCH } from '../content/tuning';
import type { Gen } from '../content/upgrades';
import type { Dig } from './endless';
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
  /** A trench has been seen before (`save/discoveries.ts`), so its banner is not made again. */
  trenchSeen?: boolean;
  /** An overpass has been seen before (`save/discoveries.ts`), so its banner is not made again. */
  overpassSeen?: boolean;
  /** The enemy's generations above Gen 1 seen before (`save/discoveries.ts`), so their banners are not made again. */
  gensSeen?: readonly Gen[];
  /** Every post that could dig a trench does, and a Breach's line has one, or nothing digs (SPEC §4.5); missing, the doctrine's chance, never in a run's opening battle. */
  dig?: Dig;
  /** A city battle's railway gun for certain (where it can stand) or none (`WorldOptions.cityGun`); missing, the battle's own draw. */
  cityGun?: 'on' | 'off';
  /** Every line across a city's field in a rail cutting, or none (`WorldOptions.cutting`); missing, the battle's own share. */
  cutting?: 'on' | 'off';
  /** An overpass on every city main road that can have one, or none (`WorldOptions.overpass`); missing, the battle's own share, and none in a run's opening battle. */
  overpass?: 'on' | 'off';
  /** The battle fought beside a river down the field (`WorldOptions.river`): an Assault only; missing, the node's (`BattleIntel.river`: on, its side the seed's) or none. */
  river?: RiverSide;
  /** The sector the enemy's generations are rolled by (SPEC §8.2a; 1 and up, `?sector`); missing, the run's node's sector. */
  sector?: number;
  /** Every unit bought from the threat at this generation where the threat can pay it (`?enemygen`; 1: nothing drawn); missing, the sector's odds. */
  enemyGen?: Gen;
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
  // Trenches (SPEC §4.5): the doctrine's posts dig at its chance, and a Breach's line digs, but not in a run's opening battle.
  const dig = over.dig === 'every' ? 1 : over.dig === 'none' || run.battle === 0 ? undefined : TRENCH.dig[over.doctrine ?? currentBattle(run).doctrine];
  // Overpasses (SPEC §4.6 "Bridges that fall in a city"): the battle's own share, but none in a run's opening battle in a city unless practice asks.
  const overpass = over.overpass ?? (run.battle === 0 && recipe.approach && APPROACHES[recipe.approach].district ? 'off' : undefined);
  // Enemy generations (SPEC §8.2a): by the odds of the node's sector, or practice's.
  const sector = over.sector ?? (run.at?.sector ?? 0) + 1;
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
    ...(over.trenchSeen ? { trenchSeen: true } : {}),
    ...(over.overpassSeen ? { overpassSeen: true } : {}),
    ...(over.gensSeen?.length ? { gensSeen: over.gensSeen } : {}),
    ...(dig !== undefined ? { dig } : {}),
    ...(over.cityGun ? { cityGun: over.cityGun } : {}),
    ...(over.cutting ? { cutting: over.cutting } : {}),
    ...(overpass ? { overpass } : {}),
    ...(river ? { river } : {}),
    ...(sector > 1 ? { sector } : {}),
    ...(over.enemyGen ? { enemyGen: over.enemyGen } : {}),
    salvageScale: salvageScale(run),
    trial: battleTrial(run),
  };
}
