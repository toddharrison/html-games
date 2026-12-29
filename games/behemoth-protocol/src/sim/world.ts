import { DOCTRINES } from '../content/doctrines';
import { MODES } from '../content/modes';
import type { EnemyId } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import { BOATS, CAMERA, ENCOUNTER, PURSUIT, RUN, SPAWNER, TERRAIN_GEN, TRAIN } from '../content/tuning';
import {
  hitched,
  mobile,
  stepMovement,
  stepSelfDestruct,
  stepTurrets,
  type BehemothState,
  type PlayerCommand,
} from './behemoth';
import { resolveBehemothCollisions, resolveTrailerCollisions } from './collision';
import { createChaser, stepChaser, type ChaserState } from './chaser';
import { stepCivilians, type Civilian } from './civilians';
import { stepConcealment } from './concealment';
import { createCondition, stepCondition, type ConditionState } from './conditions';
import type { ConditionId } from '../content/conditions';
import { stepDrones } from './drones';
import { groundMix, leash, waveMix } from './boat';
import { farBankMost } from './banks';
import { createEncounter, holdLine, homeMix, REGIMENT_SALT, stepEncounter, type EncounterState } from './encounter';
import { createEndless, endlessLineX, stepSupplyLine, type EndlessOptions, type EndlessState } from './endless';
import { stepReactor } from './detonation';
import { endVolleys, stepEnemies } from './enemies';
import { stepLastStand, type LastStandState } from './lastStand';
import { createMonolith, stepMonolith, type MonolithState } from './monolith';
import { createObjective, planFortress, startObjective, stepObjective, type ObjectiveSpec, type ObjectiveState } from './objective';
import type { Barrage, Drone, Enemy, GroundCharge, HullCharge, LaserLane, Mine, OilSpill, Pool, Projectile, TileFire } from './entities';
import type { RoundSpec, WeaponId } from '../content/weapons';
import type { SimEvent } from './events';
import { centerFrame, createFrame, frameRight, stepFrame, type FrameState } from './frame';
import { SIM_DT } from './loop';
import { stepPools } from './pools';
import { carryBoarders, hideWaiting, stepCharges } from './sappers';
import { concealRiders, dischargeWrecks } from './apc';
import { stepSpills } from './spills';
import { stepFire } from './fire';
import { stepLightning } from './lightning';
import { stepProjectiles } from './projectiles';
import { Rng, hashSeed } from './rng';
import { newRun, restoreBehemoth, type BehemothSnapshot } from './run';
import { stepHazards } from './hazards';
import { DEFAULT_RECIPE, Terrain, type RailLineSpec, type TerrainBlast, type TerrainRecipe, type WaterwaySpec } from './terrain';
import { stepMines, stepTrailer } from './trailer';
import { stepEnemyPointDefense, stepWeapons } from './weapons';
import { stepEcm } from './ecm';
import { stepShields } from './shield';
import { planCityGun, stepSidings, type CityGun } from './sidings';
import { stepTrain, type TrainState } from './train';
import { startTrial, type TrialState } from './trials';
import { paySalvage } from './salvage';
import { stepRadars } from './radar';
import { drivenCommand, stepScramblers, withoutScrambler } from './scrambler';
import { stepLeftLanes } from './laser';
import { stepTrenchCall } from './trenches';
import { enemyGens, type EnemyGens } from './spawner';

/** The whole battle state plus the fixed-step update that advances it. */

export interface WorldOptions {
  seed: number;
  /** Visible frame width in world units. */
  frameWidth: number;
  /** Battlefield height in tiles. */
  fieldRows: number;
  /** What the terrain is built from (SPEC §4.6 biome × §3.1 approach); default temperate, no approach. */
  recipe?: TerrainRecipe;
  /** The Behemoth as the run left it (damage, weapons, ammo); default: a fresh Class II. */
  behemoth?: BehemothSnapshot;
  /** The battle's threat, which sizes its defenders and waves (default `ENCOUNTER.baseThreat`). */
  threat?: number;
  /** Relative odds of each unit the battle fields (`encounterMix`; default combined arms). */
  mix?: Partial<Record<EnemyId, number>>;
  /** The doctrine's split between posts and waves (multipliers, default 1; `battleForces`). */
  postScale?: number;
  waveScale?: number;
  /**
   * Trenches (SPEC §4.5 "Where they are"): the chance a post with troops on foot that start in one digs
   * it (`Forces.dig`), and a Breach's line has one (`holdLine`), whatever the chance. Missing: nothing digs
   * (a run's opening battle, `?dig=none`, the attract mode, the tests).
   */
  dig?: number;
  /** Distance from the start to the extraction line (default `RUN.battleLength`). */
  battleLength?: number;
  /** The battle's mode and strength (SPEC §4.4); default a plain Assault. */
  objective?: ObjectiveSpec;
  /** How fast the alert clock runs (×, default 1; a Directive's objective battle, SPEC §3). */
  alertPace?: number;
  /** The battle's condition (SPEC §4.6); default none. */
  condition?: ConditionId | null;
  /** Unit kinds already seen this run (`RunState.sighted`), so a once-a-run callout isn't made again. */
  sighted?: readonly EnemyId[];
  /**
   * Unit kinds ever met (`save/discoveries.ts`), so a discovery's callout is made once ever. Missing:
   * no discoveries are called (tests, the attract mode).
   */
  discovered?: readonly EnemyId[];
  /** A trench has been seen before (`save/discoveries.ts`), so its banner, a first sighting, is not made again. Read only with `discovered`. */
  trenchSeen?: boolean;
  /** An overpass has been seen before (`save/discoveries.ts`), so its banner, a first sighting, is not made again. Read only with `discovered`. */
  overpassSeen?: boolean;
  /** The enemy's generations above Gen 1 seen before (`save/discoveries.ts`), so each one's banner, a first sighting, is not made again (SPEC §8.2a). Read only with `discovered`. */
  gensSeen?: readonly Gen[];
  /** The run's difficulty bonus on salvage earned (×, default 1; `DIFFICULTIES`). */
  salvageScale?: number;
  /**
   * An endless world (SPEC §3.2 No extraction; `sim/endless.ts`): no extraction line, a supply line
   * every `ENDLESS.lineSpacing`, the threat rising at each. Set only by `endlessWorldOptions`, which
   * gives the first stretch's threat, mix, and split with it.
   */
  endless?: EndlessOptions;
  /** The weapon on trial and its count so far (SPEC §9.2); default none. */
  trial?: { weapon: WeaponId; have: number } | null;
  /** Practice (`?citygun`): a city battle's railway gun for certain (still only where it can stand), or none; missing, the battle's own draw (`planCityGun`). */
  cityGun?: 'on' | 'off';
  /** Practice (`?cutting`): every line across a city's field in a rail cutting, or none (`TerrainRecipe.cutting`); missing, the battle's own share of them. */
  cutting?: 'on' | 'off';
  /** Practice (`?overpass`): an overpass on every city main road that can have one, or none (`TerrainRecipe.overpass`); missing, the battle's own share of them. */
  overpass?: 'on' | 'off';
  /**
   * Practice (`?river`): the battle is fought beside a river down the length of the field (SPEC §W3),
   * its side the seed's (`on`) or the side of the screen it starts on (`left`: the low rows, `right`:
   * the high). An Assault only: a battle of any other mode, and an endless world, has none.
   */
  river?: RiverSide;
  /**
   * Practice (`?farbank`): how many field batteries a river battle's posts dig in on the far bank (SPEC
   * §W4, `placeFarBank`), in place of what its threat buys (`farBankMost`). No effect on a battle with no river.
   */
  farBank?: number;
  /**
   * Practice (`?boats=none`): a river battle's defenders field no boat (SPEC §W4), whatever its mix
   * says, as a battle with no river fields none (`groundMix`). A boat put by `?spawn` or the dev lever is
   * still put. No effect on a battle with no river.
   */
  boats?: 'none';
  /**
   * The sector the enemy's generations are rolled by (SPEC §8.2a; 1 and up): a run's battle's node's,
   * or practice's (`?sector`). Missing or 1: every unit Gen 1, and nothing drawn. An endless world reads
   * its supply lines instead (`EndlessOptions`).
   */
  sector?: number;
  /** Practice (`?enemygen`): every unit bought from the threat at this generation, where the threat can pay it; 1: nothing drawn. Missing: the sector's odds. */
  enemyGen?: Gen;
}

/** A river battle's river as asked for: on, its side the seed's, or starting down the left or the right of the screen. */
export type RiverSide = 'on' | 'left' | 'right';

export interface World {
  seed: number;
  tick: number;
  time: number;
  /** Where the player is aiming this step (the cursor), for units that notice being aimed at (`DodgeDef.jink`). */
  aim: { x: number; y: number };
  /** Combat randomness (spread, AI choices, spawns). Terrain uses its own derived streams. */
  rng: Rng;
  terrain: Terrain;
  frame: FrameState;
  behemoth: BehemothState;
  enemies: Enemy[];
  projectiles: Projectile[];
  /** Jettisoned trailers lying in the track (SPEC §5.5). */
  mines: Mine[];
  /** Sapper teams' charges (SPEC §7.5, `sim/sappers.ts`): laid on the ground, and set against the hull's components with their fuses running. */
  charges: GroundCharge[];
  hullCharges: HullCharge[];
  /** Civilian cars under way (sim/civilians.ts), and the tiles of cars that have already had their turn. */
  civilians: Civilian[];
  civilianSpent: Set<number>;
  /** The last chunk whose standing train cars are on the field (sim/sidings.ts). */
  sidingsTo: number;
  /** A railway gun standing in the city (SPEC §4.6 "Rail", sim/sidings.ts); null in most battles. */
  cityGun: CityGun | null;
  /** Drones out of their bays (repair drones, sentinels, hunters). */
  drones: Drone[];
  /** The combat drones' own stream (a sentinel's odds, a hunter's aim), so a battle without them draws as it always did. */
  droneRng: Rng;
  /** The ECM suite's own stream (which missiles it fools, where they go), for the same reason. */
  ecmRng: Rng;
  /** Plasma burning on the ground (SPEC §6). */
  pools: Pool[];
  /** Oil slicks leaked by wrecks (`sim/spills.ts`). */
  spills: OilSpill[];
  /** Burning tiles (SPEC §6 "Fire"), keyed by `fireKey`; and seconds to the next burn tick. */
  fires: Map<number, TileFire>;
  fireTick: number;
  /** Smoke hanging over tiles (SPEC §6 "Fire"), keyed by `fireKey`: seconds until it clears. */
  smoke: Map<number, number>;
  /** Fire's own stream (what catches, what spreads), so a fire never shifts the battle's combat draws. */
  fireRng: Rng;
  /** The rare units' own stream (`drawUnit`: jump troops, SPEC §7.7), so a battle that buys none draws as it did without them. */
  rareRng: Rng;
  /** The infantry regiment's own stream in waves (`drawUnit`'s `own`, SPEC §7.12), for the same reason. */
  regimentRng: Rng;
  /** Explosive terrain set off and waiting out its fuse (SPEC §4.6). */
  blasts: TerrainBlast[];
  /** Artillery target zones with a volley on the way (SPEC §7). */
  barrages: Barrage[];
  /** Heavy laser towers' lanes, their targeting laser up or their beam burning (SPEC §7.11, `sim/laser.ts`). */
  lanes: LaserLane[];
  /** A mobile radar has held a track on the hull this battle (SPEC §7.8: the first gets a radio call). */
  radarTracked?: true;
  /** A scrambler has begun taking a lock on the hull this battle (SPEC §7.15: the first gets a radio call). */
  scramblerLocked?: true;
  /** Whether a scrambler holds a lock, so the hull's driving inputs are switched (`stepScramblers`; read it by `controlsSwitched`). Absent in a battle where no scrambler has held one. */
  switched?: boolean;
  /** A sapper team has laid a charge in the hull's path this battle (SPEC §7.5: only the first is called). */
  chargeCalled?: true;
  /**
   * A trench dug this battle (`sim/trenches.ts`): the world x of the nearest not yet in view, which the
   * banner waits on (`stepTrenchCall`), or `'called'` once it has gone up, or from the start when one has
   * been seen before (`WorldOptions.trenchSeen`: once ever). Absent in a battle with no trench.
   */
  trenchCall?: number | 'called';
  /**
   * The first overpass ever to come into view has put up its banner (`stepOverpassCall`), this battle or
   * before (`WorldOptions.overpassSeen`: once ever). Absent until then, and with discoveries off.
   */
  overpassCall?: 'called';
  /**
   * The enemy's generations above Gen 1 whose banner is not to be made (SPEC §8.2a): those seen before
   * (`WorldOptions.gensSeen`, once ever) and those called this battle (`sight`, sim/enemies.ts). Put on
   * the world at its start only where a unit above Gen 1 can be bought (`gens`, or an endless run that
   * can come to them), and otherwise by the first such unit in view; absent while there is none.
   */
  genCall?: Gen[];
  /** The drones' once-a-battle revive: drone-seconds of work done while it's under way. */
  revive: { work: number } | null;
  /** The revive has been used this battle (it worked). */
  revived: boolean;
  /** Appended by the sim, drained by the renderer. */
  events: SimEvent[];
  nextId: number;
  /** The battle's threat (SPEC §7): the node's strength, which sizes its defenders and waves. */
  threat: number;
  /** Relative odds of each unit the battle fields (`encounterMix`). */
  mix: Partial<Record<EnemyId, number>>;
  /** Defenders still ahead and the alert clock (SPEC §4.2). */
  encounter: EncounterState;
  /** The battle mode's targets (SPEC §4.4: fortress guns, a convoy); none in an Assault. */
  objective: ObjectiveState;
  /** An Intercept's armored train (SPEC §7.3); null in every other mode. */
  train: TrainState | null;
  /** A Pursuit's Monolith, coming on behind the hull (SPEC §4.4, `sim/monolith.ts`); null in every other mode. */
  monolith: MonolithState | null;
  /** World x of the extraction line: the Behemoth's center crossing it wins the battle (SPEC §4.4). `Infinity` in an endless world: there is none. */
  exitX: number;
  /** Sim time the Behemoth reached the extraction line; null until then. */
  extractedAt: number | null;
  /** Set once the Behemoth is Immobilized (SPEC §5.1). */
  lastStand: LastStandState | null;
  /** An endless world's supply lines (SPEC §3.2, `sim/endless.ts`); null in every other world. `threat`, `mix`, and the encounter's wave split are then the current stretch's. */
  endless: EndlessState | null;
  /** The battle's condition (SPEC §4.6: night, a storm); null for none. */
  condition: ConditionState | null;
  /** Unit kinds seen so far this run, this battle's included (SPEC §7.4 callouts, §9 first sight). */
  sighted: EnemyId[];
  /** What the enemy's generations are rolled by as units are bought (SPEC §8.2a, `rollGen`); absent where every unit is Gen 1 (sector 1, or forced to 1). */
  gens?: EnemyGens;
  /** Unit kinds ever met, this battle's included; null when discoveries aren't called (SPEC §9). */
  discovered: EnemyId[] | null;
  stats: BattleStats;
  /** The weapon on trial (SPEC §9.2, `sim/trials.ts`); null with none lent, or its trial passed before this battle. */
  trial: TrialState | null;
  /**
   * Dev tools only (the weapon lab, `src/dev/weaponLab.ts`): told of every hit on a unit, with the
   * round that made it and the hit points it took. Never set in play.
   */
  probe?: (e: Enemy, spec: RoundSpec, dealt: number) => void;
  /** The difficulty bonus on salvage earned (×), and the fraction of a salvage not yet paid (`paySalvage`). */
  salvageScale: number;
  salvageCarry: number;
  /** The brake's count and the tank it brings (SPEC §7.14, `sim/chaser.ts`). */
  chaser: ChaserState;
  /** Dev console switches (`sim/dev.ts`); all off in a normal battle. */
  dev: DevFlags;
}

export interface DevFlags {
  /** Enemies hold still and hold fire: `stepEnemies` is skipped. A Pursuit's Monolith holds still too. */
  frozen: boolean;
}

export interface BattleStats {
  kills: number;
  blastKills: number;
  salvage: number;
  /** The biggest unit the final blast took out (by threat), for the run summary (SPEC §5.1); null for none. */
  blastBest: EnemyId | null;
}

/** Where the Behemoth starts (world x). */
export const START_X = 70;

/** Enemies this far behind the frame's left edge are dropped. */
const DESPAWN_BEHIND = 200;

/** A battle's rail line (SPEC §4.4): it always crosses a river or two, `TRAIN.rivers` of the way to the extraction line, and changes sides of the field at `TRAIN.crossovers`. */
export function railLine(exitX: number = START_X + RUN.battleLength * (MODES.intercept.length ?? 1)): RailLineSpec {
  const chunk = TERRAIN_GEN.tileSize * TERRAIN_GEN.chunkCols;
  const at = (share: number) => START_X + (exitX - START_X) * share;
  return {
    rivers: TRAIN.rivers.map((share) => Math.floor(at(share) / chunk)),
    crossovers: TRAIN.crossovers.map((share) => Math.round(at(share) / TERRAIN_GEN.tileSize)),
  };
}

/**
 * A river battle's river (SPEC §W3): it crosses the field at `TERRAIN_GEN.waterway.crossovers` of the
 * way to the extraction line. Screen x is the sim's row, so the screen's left is the low rows.
 */
export function battleRiver(side: RiverSide = 'on', exitX: number = START_X + RUN.battleLength * (MODES.assault.length ?? 1)): WaterwaySpec {
  const col = (x: number) => Math.round(x / TERRAIN_GEN.tileSize);
  return {
    ...(side === 'on' ? {} : { side: side === 'left' ? -1 : 1 }),
    crossovers: TERRAIN_GEN.waterway.crossovers.map((share) => col(START_X + (exitX - START_X) * share)),
    end: col(exitX),
  };
}

export function createWorld(opts: WorldOptions): World {
  const threat = opts.threat ?? ENCOUNTER.baseThreat;
  const spec = opts.objective ?? null;
  const mode = MODES[spec?.mode ?? 'assault'];
  const endless = opts.endless ?? null;
  // An endless world has no extraction line, and may start at a later supply line.
  const startX = endless ? endlessLineX(endless.startLine) : START_X;
  const exitX = endless ? Infinity : START_X + (opts.battleLength ?? RUN.battleLength) * (mode.length ?? 1);
  const terrainSeed = hashSeed(opts.seed, 0x7e44);
  let recipe = opts.recipe ?? DEFAULT_RECIPE;
  // Practice: a city's rail cuttings, all or none (SPEC §4.6 "Bridges that fall in a city"); the terrain reads it.
  if (opts.cutting) recipe = { ...recipe, cutting: opts.cutting };
  // And its overpasses (SPEC §4.6 "Bridges that fall in a city", part 3).
  if (opts.overpass) recipe = { ...recipe, overpass: opts.overpass };
  // An Intercept's rail line runs the whole battle (SPEC §4.4).
  if (mode.train) recipe = { ...recipe, line: railLine(exitX) };
  // A river battle (practice, or a run's map node marked as one): an Assault's whole length runs beside a river (SPEC §W3).
  if (opts.river && mode.id === 'assault' && !endless) recipe = { ...recipe, river: battleRiver(opts.river, exitX) };
  if (spec?.mode === 'breach') {
    recipe = { ...recipe, fortress: planFortress(opts.seed, terrainSeed, opts.fieldRows, recipe, START_X, exitX, spec.strength, spec.command ?? false) };
  }
  const terrain = new Terrain(terrainSeed, opts.fieldRows, recipe);
  // A river battle's defenders have boats (SPEC §W4), unless practice takes them away; no other battle has one, whatever its mix says.
  const river = terrain.waterway() !== null;
  const mix = groundMix(opts.mix ?? homeMix(DOCTRINES.combined.mix, (opts.recipe ?? DEFAULT_RECIPE).biome), river && opts.boats !== 'none');
  // And its defenders dig guns in on the far bank (SPEC §W4): as many as its threat buys, or as practice says.
  const farBank = river ? (opts.farBank ?? farBankMost(opts.seed, threat)) : 0;
  // Beside a rail line it starts in the lane, on the line's wide side; beside a river, in the lane on the land side.
  const behemoth = restoreBehemoth(opts.behemoth ?? newRun(opts.seed).behemoth, startX, terrain.hasLine || recipe.river ? terrain.laneY(START_X) : terrain.height / 2);
  const frame = createFrame({ ...CAMERA, width: opts.frameWidth }, frameFocus(behemoth), behemoth.chassis.speed.cruise);
  const gens = enemyGens(opts.seed, opts.sector, opts.enemyGen);
  const world: World = {
    seed: opts.seed,
    tick: 0,
    aim: { x: 0, y: 0 },
    time: 0,
    rng: new Rng(hashSeed(opts.seed, 0xc0b4)),
    terrain,
    frame,
    behemoth,
    enemies: [],
    projectiles: [],
    mines: [],
    charges: [],
    hullCharges: [],
    civilians: [],
    civilianSpent: new Set(),
    sidingsTo: 0,
    cityGun: null,
    drones: [],
    droneRng: new Rng(hashSeed(opts.seed, 0xd20e)),
    ecmRng: new Rng(hashSeed(opts.seed, 0xec4)),
    pools: [],
    spills: [],
    fires: new Map(),
    fireTick: 0,
    smoke: new Map(),
    fireRng: new Rng(hashSeed(opts.seed, 0xf12e)),
    rareRng: new Rng(hashSeed(opts.seed, 0x1a78)),
    regimentRng: new Rng(hashSeed(opts.seed, REGIMENT_SALT.waves)),
    blasts: [],
    barrages: [],
    lanes: [],
    revive: null,
    revived: false,
    events: [],
    nextId: 1,
    threat,
    // Only what can keep up with a running fight reinforces a train (the posts keep the doctrine's mix).
    // Nor does a boat that holds a stretch reinforce a river battle: it is the posts' (`waveMix`, sim/boat.ts).
    // Nor does a scrambler come in a wave: its weight is a post's chance, for the posts' plan alone (`withoutScrambler`).
    mix: mode.train ? mode.train.waves : withoutScrambler(waveMix(mix)),
    encounter: createEncounter(
      opts.seed,
      { threat, mix, postScale: (opts.postScale ?? 1) * mode.posts, waveScale: opts.waveScale ?? 1, alertPace: opts.alertPace ?? 1, ...(farBank > 0 ? { farBank } : {}), ...(opts.dig !== undefined ? { dig: opts.dig } : {}), ...(gens ? { gens } : {}) },
      startX,
      // An endless world's posts are laid a stretch at a time (`createEndless`): none here.
      endless ? startX : exitX,
    ),
    objective: createObjective(spec, terrain, behemoth),
    train: null,
    monolith: null,
    exitX,
    extractedAt: null,
    lastStand: null,
    endless: null,
    condition: createCondition(opts.condition ?? null, opts.seed),
    ...(gens ? { gens } : {}),
    sighted: [...(opts.sighted ?? [])],
    discovered: opts.discovered ? [...opts.discovered] : null,
    // A trench seen before calls nothing (`trenchDug`); otherwise the field is there only once one is dug.
    ...(opts.discovered && opts.trenchSeen ? { trenchCall: 'called' as const } : {}),
    ...(opts.discovered && opts.overpassSeen ? { overpassCall: 'called' as const } : {}),
    // The generations seen before, only where one can be bought (a dev spawn above Gen 1 elsewhere calls its banner again, once a battle).
    ...(opts.discovered && opts.gensSeen?.length && (gens || (opts.endless && opts.endless.enemyGen !== 1)) ? { genCall: [...opts.gensSeen] } : {}),
    trial: startTrial(opts.trial),
    stats: { kills: 0, blastKills: 0, salvage: 0, blastBest: null },
    salvageScale: opts.salvageScale ?? 1,
    salvageCarry: 0,
    chaser: createChaser(opts.seed),
    dev: { frozen: false },
  };
  // Before the ground is laid: a Pursuit's frame opens further back, on the prow.
  if (mode.monolith) openOnMonolith(world, (world.monolith = createMonolith(world, spec?.monolith)));
  ensureTerrain(world);
  world.cityGun = planCityGun(world, startX, opts.cityGun);
  // A Breach line's trench, held by the troops of the post nearest it (SPEC §4.5), in a battle that digs.
  if (opts.dig !== undefined && world.objective.fortress) holdLine(world.encounter.posts, world.objective.fortress.x);
  if (endless) world.endless = createEndless(world, endless);
  if (spec) startObjective(world, spec);
  return world;
}

/**
 * A Pursuit opens on its Monolith (SPEC §4.4). Where the prow starts close enough to show with the
 * hull at the frame's rear anchor, the frame begins at that anchor and far enough back that the
 * prow is `PURSUIT.frame.open` inside its foot: never further back than the rear anchor would
 * settle it, nor further forward than it would begin anyway. A prow that starts further off (a
 * practice battle's long lead) leaves the frame where any battle's begins, and so does one that
 * makes its entrance from under the frame's foot (`MonolithState.enter`): the frame makes room as
 * it comes.
 */
function openOnMonolith(w: World, m: MonolithState): void {
  if (m.enter) return;
  const f = w.frame;
  const back = frameFocus(w.behemoth) - f.config.width * f.config.rearAnchor;
  if (m.x < back - PURSUIT.frame.near) return;
  m.near = true;
  f.anchorNow = f.config.rearAnchor;
  f.left = Math.max(back, Math.min(f.left, m.x - PURSUIT.frame.open));
}

function ensureTerrain(w: World): void {
  const ts = TERRAIN_GEN.tileSize;
  w.terrain.ensure(w.frame.left - 2 * ts, frameRight(w.frame) + TERRAIN_GEN.chunkCols * ts);
  // A river battle keeps its ground as far back as a boat is kept (`leash`, sim/boat.ts).
  w.terrain.prune(w.frame.left - 4 * ts - DESPAWN_BEHIND - (w.terrain.waterway() ? BOATS.leash : 0));
}

/**
 * The first overpass ever to come into view (the frame's leading edge reaching its first column, or one
 * in view as the battle starts) puts up its banner, once (SPEC §4.6 "Bridges that fall in a city"): a
 * first sighting, so nothing with the first sightings off (`World.discovered` null), nor once one has
 * been seen (`WorldOptions.overpassSeen`).
 */
function stepOverpassCall(w: World): void {
  if (w.discovered === null || w.overpassCall) return;
  const ts = TERRAIN_GEN.tileSize;
  const right = frameRight(w.frame);
  for (let ci = Math.floor(w.frame.left / ts / TERRAIN_GEN.chunkCols); ci * TERRAIN_GEN.chunkCols * ts <= right; ci++) {
    const ov = w.terrain.overpass(ci);
    if (!ov || ov.c0 * ts > right || (ov.c1 + 1) * ts <= w.frame.left) continue;
    w.overpassCall = 'called';
    w.events.push({ type: 'overpassSighted' });
    return;
  }
}

/**
 * The point the camera frame follows: the hull's center, or a little behind it while a trailer is
 * in tow, so the trailer stays in view (its center sits about where the hull's rear would).
 */
export function frameFocus(b: BehemothState): number {
  const t = hitched(b);
  return t ? b.x - (t.def.towBar + t.def.length / 2) : b.x;
}

/**
 * Something behind the Behemoth the frame should make room for: any live enemy there, on screen or
 * closing in from below the frame, or a Pursuit's Monolith with its prow in or at the frame
 * (`MonolithState.near`).
 */
export function threatBehind(w: World): boolean {
  if (w.monolith?.near) return true;
  const b = w.behemoth;
  const rear = b.x - b.chassis.length / 2;
  const reach = w.frame.left - SPAWNER.spawnDistance - 20;
  // A train's unarmed vehicles falling behind aren't a threat (the fight is alongside and ahead).
  return w.enemies.some((e) => e.alive && e.x < rear && e.x > reach && !(e.train && !e.weapon && e.guns.length === 0));
}

/** Advance the battle by one fixed 60 Hz step. */
export function stepWorld(w: World, cmd: PlayerCommand): void {
  const dt = SIM_DT;
  const b = w.behemoth;
  w.tick++;
  w.time += dt;
  stepCondition(w);
  // The scramblers' locks, from where everything stood as the last step ended; then the command as the hull
  // takes it (switched while one holds a lock, SPEC §7.15), which everything below reads in place of the one given.
  stepScramblers(w);
  cmd = drivenCommand(w, cmd);

  if (!b.destroyed) {
    stepMovement(b, cmd, dt, w.terrain.height);
    resolveBehemothCollisions(w, dt, cmd.steer);
    carryBoarders(w);
    stepTrailer(w, cmd, dt);
    resolveTrailerCollisions(w, dt);
    checkExtraction(w);
    stepSupplyLine(w);
    // After the hull and its trailer have moved: it closes, grinds, and shoves (frozen with the enemy).
    if (!w.dev.frozen) stepMonolith(w, dt);
    stepTurrets(b, cmd.aimX, cmd.aimY, dt);
    w.aim.x = cmd.aimX;
    w.aim.y = cmd.aimY;
    stepWeapons(w, cmd, dt);
    stepEcm(w, dt);
    // The battle is won once extracted: no blowing up on the way out.
    stepSelfDestruct(b, cmd.selfDestruct && w.extractedAt === null, dt, w.events);
    stepReactor(w, dt);
  }
  // After the weapons, so point defense gets first call on the power.
  stepDrones(w, dt);

  stepLastStand(w, dt);
  // The camera stops for the last stand: it holds where the treads gave out.
  if (!w.lastStand) stepFrame(w.frame, frameFocus(b), b.chassis.speed.cruise, dt, threatBehind(w));
  else centerFrame(w.frame, frameFocus(b), dt);
  ensureTerrain(w);
  stepTrenchCall(w);
  stepOverpassCall(w);

  if (!w.dev.frozen) stepTrain(w, dt);
  if (!w.dev.frozen) stepShields(w, dt);
  if (!b.destroyed && !w.lastStand && w.extractedAt === null) stepEncounter(w, dt);
  if (!w.dev.frozen) stepSidings(w);
  if (!b.destroyed && w.extractedAt === null) stepObjective(w, dt);
  // Before the guns fire: what a radar sees this step is what it gives them.
  stepRadars(w);
  if (!w.dev.frozen) stepEnemies(w, dt);
  // Lanes laid by towers since cleared off the field are fired out where their towers' steps were (SPEC §7.11).
  if (!w.dev.frozen) stepLeftLanes(w, dt);
  if (!w.dev.frozen) stepEnemyPointDefense(w, dt);
  stepProjectiles(w, dt);
  stepPools(w, dt);
  stepFire(w, dt);
  stepSpills(w, dt);
  stepLightning(w);
  if (!w.dev.frozen) stepCharges(w, dt);
  stepHazards(w, dt);
  stepMines(w, dt);
  if (!w.dev.frozen) stepCivilians(w, dt);
  stepConcealment(w, dt);
  hideWaiting(w);
  dischargeWrecks(w);
  concealRiders(w);
  // Buildings knocked down this step pay out (SPEC §8.1).
  for (const d of w.terrain.takeSalvageDrops()) paySalvage(w, d.x, d.y, d.amount, 'tile');
  // After everything has moved and fired, before the dead are cleared: the brake's count, and its tank killed or left behind.
  stepChaser(w, cmd, dt);

  const despawnX = w.frame.left - DESPAWN_BEHIND;
  const gone = (e: Enemy) => !e.alive || (!e.train && e.x <= despawnX - leash(e));
  endVolleys(w, gone);
  // A tower the frame leaves behind with its lane laid still fires it (SPEC §7.11); one destroyed or stunned doesn't.
  for (const l of w.lanes) {
    const tower = l.left ? null : w.enemies.find((e) => e.id === l.id);
    if (tower?.alive && !tower.stunned && gone(tower)) l.left = tower;
  }
  w.enemies = w.enemies.filter((e) => !gone(e));
  w.projectiles = w.projectiles.filter((p) => p.alive);
  if (w.charges.length > 0) w.charges = w.charges.filter((c) => c.alive && c.x > despawnX);
  w.barrages = w.barrages.filter((z) => z.until > w.time);
  // A lane goes when it has fired out, with the hull, and with its tower destroyed or stunned; a tower cleared off the field leaves it to fire.
  if (w.lanes.length > 0) w.lanes = w.lanes.filter((l) => !l.done && !b.destroyed && (l.left !== undefined || w.enemies.some((e) => e.id === l.id && !e.stunned)));
}

/**
 * Reaching the extraction line wins the battle (Assault, SPEC §4.4). The enemy breaks off: no new
 * units, nobody opens fire, and rounds already in the air fall short.
 */
function checkExtraction(w: World): void {
  const b = w.behemoth;
  if (w.extractedAt !== null || !mobile(b) || b.x < w.exitX) return;
  w.extractedAt = w.time;
  for (const p of w.projectiles) if (p.owner === 'enemy') p.alive = false;
  w.barrages = [];
  w.events.push({ type: 'extracted' });
}
