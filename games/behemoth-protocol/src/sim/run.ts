import { MODES, type BattleModeId } from '../content/modes';
import type { AddonId } from '../content/addons';
import { APPROACHES, type ApproachId } from '../content/approaches';
import { BIOMES, type BiomeId } from '../content/biomes';
import { ARMOR_ARCS, CHASSIS, type ArmorArc, type ChassisId } from '../content/chassis';
import { CALLSIGNS } from '../content/callsigns';
import { DIFFICULTIES, type DifficultyId } from '../content/difficulties';
import { DIRECTIVES, DIRECTIVE_IDS, type DirectiveDef, type DirectiveId } from '../content/directives';
import type { ConditionId } from '../content/conditions';
import type { DoctrineId } from '../content/doctrines';
import type { EnemyId } from '../content/enemies';
import type { EventReport } from './mapEvents';
import { battleForces, type Forces } from './encounter';
import { moduleLoads, moduleMagazines, type ModuleId } from '../content/trailer';
import { DEPOT, DIRECTIVE, RUN, SECTOR_MAP } from '../content/tuning';
import { NO_UPGRADES, type ArmorFit, type Gen, type Grades, type Mods, type Upgrades } from '../content/upgrades';
import { firstGen, genOf, weaponAt } from '../content/weaponGens';
import { WEAPONS, type Binding, type DamageKind, type ShellType, type WeaponId } from '../content/weapons';
import {
  allowedBindings,
  channelCost,
  channelsUsed,
  createBehemoth,
  damageTaken,
  defaultBindingFor,
  hitched,
  loadShell,
  mapArcs,
  ringOnAuto,
  ringRest,
  speedLimits,
  type BayState,
  type BehemothState,
} from './behemoth';
import { openDepot, settleLoan, type DepotState } from './depot';
import { depotKey, generateMap, isFinalNode, nodeAt, reachable, samePos, type BattleIntel, type MapNode, type MapPos, type SectorMap } from './sectorMap';
import { Rng, hashSeed } from './rng';
import type { TerrainRecipe } from './terrain';
import { START_X, type BattleStats, type World } from './world';
import { salvageWorth } from './salvage';
import { advanceTrial, type Arsenal, type Loan } from './trials';
import { objectiveBonus, objectiveComplete, type ObjectiveSpec, type ObjectiveState } from './objective';

/**
 * Run state (SPEC §3): what carries from one node to the next. Damage, installed weapons, ammo,
 * and salvage persist; power refills and the auto toggles reset every battle (SPEC §8.1).
 * The route is the sector map (`sim/sectorMap.ts`): the player picks each next node on it.
 * Plain data, so it serializes straight into the run save.
 */

export interface HardpointSnapshot {
  slot: string;
  weapon: WeaponId | null;
  hp: number;
  /** Rounds left for munitions weapons; null = unlimited. */
  ammo: number | null;
  /** What fires it, set at the depot (SPEC §5.2); null = the weapon's default for the slot. */
  binding: Binding | null;
  /** The shell a main gun is loaded with (SPEC §6.2); null = its default (or no choice). */
  shell: ShellType | null;
  /**
   * Its weapon's generation (SPEC §8.2a; save version 18, without a version of its own): written only
   * above the weapon's first (`firstGen`); missing = its first.
   */
  gen?: Gen;
}

export interface AddonSnapshot {
  id: AddonId;
  /** Integrity of the add-on's own part; null for a mount (its hardpoint's is in `hardpoints`). */
  hp: number | null;
}

export interface BaySnapshot {
  module: ModuleId;
  /** Its integrity; null for a pod (its hardpoint's is in `hardpoints`). */
  hp: number | null;
  /** Bunkers: full loads left; drone bays: drones left; null for other modules. */
  loads: number | null;
  /** Hunter bays: magazines left in the store; missing for other modules (and in older saves). */
  magazines?: number;
}

/** The trailer's own parts (its frame integrity is its add-on's `hp`). */
export interface TrailerSnapshot {
  armor: number;
  /** One per bay, front first; null = empty. */
  bays: (BaySnapshot | null)[];
}

/** The Behemoth between battles: integrity per component and what's installed where. */
export interface BehemothSnapshot {
  chassis: ChassisId;
  /** The first drive set's integrity (`treads`). */
  treads: number;
  /**
   * The chassis' own drive sets after the first, in `drive.sets` order (save version 17). Missing on
   * a hull with one (every older save is a Class II), or for a set past its end: whole.
   */
  drive?: number[];
  sensors: number;
  fireControl: number;
  /** The ammo magazine (SPEC §5.1). */
  magazine: number;
  reactor: number;
  armor: Record<ArmorArc, number>;
  /** Includes mount slots and trailer pods. */
  hardpoints: HardpointSnapshot[];
  /** Add-ons bolted on, in order. */
  addons: AddonSnapshot[];
  /** Present exactly when a `trailer` add-on is. */
  trailer: TrailerSnapshot | null;
  /**
   * The hull's deck bays, one per `chassis.deckBays`, first first; null = empty (SPEC §5.5 "Deck
   * bays"; save version 17, without a version of its own). Written for a hull that has deck bays;
   * missing (an older save): every deck bay empty.
   */
  deck?: (BaySnapshot | null)[];
  /** Core components above Gen 1 (SPEC §5.6). */
  grades: Grades;
  /** Mod levels by part id (SPEC §5.6). */
  mods: Mods;
  /** The armor's grade and kind, over Gen 1 or of a kind (SPEC §8.2a, §5.7; save version 18, without a version of its own); missing = Gen 1 composite. */
  armorFit?: ArmorFit;
}

export interface BattleReport {
  /** 1-based battle number. */
  battle: number;
  kills: number;
  /** Salvage earned in the battle (kills, structures, objective shares), and the bonus for reaching the extraction line. */
  salvage: number;
  bonus: number;
  /** Seconds from start to extraction. */
  time: number;
  /**
   * A Breach or Chase battle's targets destroyed out of all of them (SPEC §4.4), and the salvage
   * their shares paid (already in `salvage`; missing in older saves, and for the run's last battle,
   * which pays none); absent for an Assault.
   */
  objective?: { mode: BattleModeId; destroyed: number; total: number; salvage?: number };
  /** A sector's objective battle: whether it was taken, by the Directive's rule (SPEC §3). */
  taken?: boolean;
  /**
   * A sector's objective missed: the extraction salvage the miss cost (what taking it would have paid
   * more, `DIRECTIVE.missedPay`). Absent otherwise, on the run's last battle, and in older saves.
   */
  forfeit?: number;
  /**
   * What the hull's armor lost in the battle, in armor points by kind of damage (SPEC §5.7,
   * `damageTaken`), exact; the map's report says it in a line (`armorTakenLine`). Absent when the
   * armor lost nothing, and in older saves.
   */
  armorTaken?: Record<DamageKind, number>;
}

/**
 * Where the run picks up: the sector map (choosing the next node), the battle, depot, or event at `at`, or
 * the run over without a death: won (the Directive complete: the last sector's objective taken) or
 * failed (extracted from the last objective battle without taking it).
 */
export type RunNext = 'map' | 'battle' | 'depot' | 'event' | 'won' | 'failed';
export const RUN_NEXT: readonly RunNext[] = ['map', 'battle', 'depot', 'event', 'won', 'failed'];

export interface RunState {
  seed: number;
  /** The Behemoth's callsign for this run (a name from `CALLSIGNS`), drawn from the seed. */
  callsign: string;
  /** The run's orders (SPEC §3): what every sector's objective battle asks. */
  directive: DirectiveId;
  /** The run's difficulty (SPEC §3): what salvage pays and how strong the defenders are, fixed at the start. */
  difficulty: DifficultyId;
  /** Each sector's objective so far, in order: taken or missed. */
  objectives: boolean[];
  /** Battles won so far (= the index of the next battle). */
  battle: number;
  next: RunNext;
  map: SectorMap;
  /** The node the Behemoth is at (being fought, or the depot, or the last one done); null at the start. */
  at: MapPos | null;
  /** Every node entered, in order (`at` is the last). */
  path: MapPos[];
  /** Extra actions waiting for the next depot (supply caches, SPEC §3.1). */
  cache: number;
  salvage: number;
  kills: number;
  /** Salvage earned over the run (kills and bonuses), and seconds spent in battles won, for the summary. */
  earned: number;
  time: number;
  behemoth: BehemothSnapshot;
  /** The battle just won, for the depot screen. */
  lastBattle: BattleReport | null;
  /** The event just decided (SPEC §8.3), for its result screen and the map; null until one is. */
  lastEvent: EventReport | null;
  /** The depot the run is at (stock and actions left); null between depots. */
  depot: DepotState | null;
  /**
   * Unit kinds seen so far, in the order first met (SPEC §7.4: a biome unit's callout is made once
   * a run; §9: the start of first-sight achievements). Battles won add to it.
   */
  sighted: EnemyId[];
  /**
   * What its depots may sell, and the trials begun (SPEC §9.2): from the service record as the run
   * starts (`arsenalOf`), then kept by the run. Missing (practice, a bot's run, one saved before
   * trials): everything is for sale and nothing is on trial.
   */
  arsenal?: Arsenal;
  /** The weapon a depot has lent, and what it holds meanwhile; missing or null for none. */
  loan?: Loan | null;
}

/**
 * @param addons add-ons to start with, `extra` weapons for their slots, trailer modules, and
 * upgrades (playtesting only: a real run starts with the chassis' own loadout).
 * @param deck modules in the hull's deck bays (playtesting); missing = the chassis' starting ones.
 * @param difficulty default Hard, the game as tuned (the title's picker starts on `DEFAULT_DIFFICULTY`).
 * @param sectors the run's length (the run setup offers `SECTOR_MAP.sectorChoices`).
 */
export function newRun(
  seed: number,
  chassisId: ChassisId = 'class2',
  addons: readonly AddonId[] = [],
  extra: Record<string, WeaponId> = {},
  bays: readonly (ModuleId | null)[] = [],
  upgrades: Upgrades = NO_UPGRADES,
  directive: DirectiveId = directiveFor(seed),
  difficulty: DifficultyId = 'hard',
  sectors: number = SECTOR_MAP.sectors,
  deck?: readonly (ModuleId | null)[],
): RunState {
  const chassis = CHASSIS[chassisId];
  const ids = { ...chassis.loadout, ...extra };
  const loadout = Object.fromEntries(Object.entries(ids).map(([slot, id]) => [slot, WEAPONS[id]]));
  return {
    seed: seed >>> 0,
    callsign: callsignFor(seed),
    directive,
    difficulty,
    objectives: [],
    battle: 0,
    next: 'map',
    map: generateMap(seed >>> 0, directive, sectors, DIFFICULTIES[difficulty].finalMode),
    at: null,
    path: [],
    cache: 0,
    salvage: RUN.startSalvage,
    kills: 0,
    earned: 0,
    time: 0,
    behemoth: snapshotBehemoth(createBehemoth(chassis, loadout, 0, 0, addons, bays, upgrades, deck)),
    lastBattle: null,
    lastEvent: null,
    depot: null,
    sighted: [],
  };
}

/** The run's callsign: a devil's or demon's name (SPEC §3), drawn from the run seed on a stream of its own. */
export function callsignFor(seed: number): string {
  return new Rng(hashSeed(seed >>> 0, 0xca11)).pick(CALLSIGNS).name;
}

/** A Directive drawn from the run seed (practice runs, and a run that doesn't name one). */
export function directiveFor(seed: number): DirectiveId {
  return new Rng(hashSeed(seed >>> 0, 0xd1ec)).pick(DIRECTIVE_IDS);
}

/** The Behemoth as it is now. A trailer that was jettisoned or wrecked is gone, with its pods. */
export function snapshotBehemoth(b: BehemothState): BehemothSnapshot {
  const t = hitched(b);
  return {
    chassis: b.chassis.id,
    treads: b.treads.hp,
    ...(b.drive.length > 0 ? { drive: b.drive.map((i) => i.hp) } : {}),
    sensors: b.sensors.hp,
    fireControl: b.fireControl.hp,
    magazine: b.magazine.hp,
    reactor: b.reactor.hp,
    armor: mapArcs((arc) => b.armor[arc].hp),
    hardpoints: b.hardpoints
      .filter((h) => t || h.slot.position !== 'trailer')
      .map((h) => ({
        slot: h.slot.id,
        weapon: h.weapon?.id ?? null,
        hp: h.integrity.hp,
        ammo: h.ammo,
        binding: h.weapon && h.binding !== defaultBindingFor(h.weapon, h.slot) ? h.binding : null,
        shell: h.shell,
        ...(h.weapon && genOf(h.weapon) > firstGen(h.weapon.id) ? { gen: genOf(h.weapon) } : {}),
      })),
    addons: b.addons.filter((a) => t || a.def.kind !== 'trailer').map((a) => ({ id: a.def.id, hp: a.integrity?.hp ?? null })),
    trailer: t && { armor: t.armor.hp, bays: t.bays.map(snapshotBay) },
    ...(b.deck.length > 0 ? { deck: b.deck.map(snapshotBay) } : {}),
    grades: structuredClone(b.upgrades.grades),
    mods: structuredClone(b.upgrades.mods),
    ...(b.upgrades.armorFit ? { armorFit: { ...b.upgrades.armorFit } } : {}),
  };
}

/**
 * The upgrades a snapshot is fitted with, as `fitChassis` and `createBehemoth` take them: its grades,
 * mods, and the armor's grade and kind (present only over Gen 1 or with a kind, so a hull with Gen 1
 * composite armor is built as before).
 */
export function upgradesOf(s: BehemothSnapshot): Upgrades {
  return { grades: s.grades, mods: s.mods, ...(s.armorFit ? { armorFit: s.armorFit } : {}) };
}

function snapshotBay(bay: BayState | null): BaySnapshot | null {
  return (
    bay && {
      module: bay.def.id,
      hp: bay.def.kind === 'pod' ? null : bay.integrity.hp,
      loads: moduleLoads(bay.def) === null ? null : bay.loads,
      ...(moduleMagazines(bay.def) === null ? {} : { magazines: bay.magazines }),
    }
  );
}

/** A module's damage, drones or loads, and magazines from its snapshot (a pod's integrity is its hardpoint's). */
function restoreBay(bay: BayState | null, saved: BaySnapshot | null | undefined, set: (i: { hp: number; max: number }, hp: number) => void): void {
  if (!bay || !saved) return;
  if (saved.hp !== null && bay.def.kind !== 'pod') set(bay.integrity, saved.hp);
  const full = moduleLoads(bay.def);
  if (saved.loads !== null && full !== null) bay.loads = Math.max(0, Math.min(full, saved.loads));
  const mags = moduleMagazines(bay.def);
  if (saved.magazines !== undefined && mags !== null) bay.magazines = Math.max(0, Math.min(mags, saved.magazines));
}

/** A fresh battle-ready Behemoth with the snapshot's damage, weapons, and ammo. */
export function restoreBehemoth(s: BehemothSnapshot, x: number, y: number): BehemothState {
  const chassis = CHASSIS[s.chassis];
  const loadout = Object.fromEntries(s.hardpoints.filter((h) => h.weapon).map((h) => [h.slot, weaponAt(h.weapon!, h.gen)]));
  const b = createBehemoth(
    chassis,
    loadout,
    x,
    y,
    s.addons.map((a) => a.id),
    s.trailer?.bays.map((bay) => bay?.module ?? null) ?? [],
    upgradesOf(s),
    s.deck?.map((bay) => bay?.module ?? null) ?? [],
  );
  const set = (i: { hp: number; max: number }, hp: number) => (i.hp = Math.max(0, Math.min(i.max, hp)));
  set(b.treads, s.treads);
  b.drive.forEach((i, k) => set(i, s.drive?.[k] ?? i.max));
  set(b.sensors, s.sensors);
  set(b.fireControl, s.fireControl);
  set(b.magazine, s.magazine);
  set(b.reactor, s.reactor);
  for (const arc of ARMOR_ARCS) set(b.armor[arc], s.armor[arc]);
  // A saved binding of null is the weapon's default, even where the hull comes otherwise (the
  // Dreadnought's aft turret on Auto): every weapon starts from its default, then takes its own.
  for (const h of b.hardpoints) if (h.weapon) h.binding = defaultBindingFor(h.weapon, h.slot);
  for (const h of b.hardpoints) {
    const saved = s.hardpoints.find((sh) => sh.slot === h.slot.id);
    if (!saved) continue;
    set(h.integrity, saved.hp);
    if (h.ammo !== null && saved.ammo !== null) h.ammo = Math.max(0, Math.min(h.ammo, saved.ammo));
    loadShell(h, saved.shell);
    // A binding the slot doesn't allow, or one past the fire-control channels, stays at the default.
    const binding = saved.binding;
    if (!h.weapon || binding === null || !allowedBindings(h.weapon, h.slot).includes(binding)) continue;
    if (channelsUsed(b) + channelCost(h.weapon, h.slot, binding) > b.chassis.fireControl.channels) continue;
    h.binding = binding;
  }
  // A ring on Auto comes into battle facing its own end, where it rests with nothing to shoot.
  for (const t of b.turrets) if (ringOnAuto(b, t)) t.angle = ringRest(t);
  for (const a of b.addons) {
    const saved = s.addons.find((sa) => sa.id === a.def.id);
    if (a.integrity && saved?.hp != null) set(a.integrity, saved.hp);
  }
  if (b.trailer && s.trailer) {
    set(b.trailer.armor, s.trailer.armor);
    b.trailer.bays.forEach((bay, i) => restoreBay(bay, s.trailer!.bays[i], set));
  }
  b.deck.forEach((bay, i) => restoreBay(bay, s.deck?.[i], set));
  b.vx = speedLimits(b).cruise;
  return b;
}

/** The node the run is at, or null at the start. */
export function currentNode(run: RunState): MapNode | null {
  return run.at ? (nodeAt(run.map, run.at) ?? null) : null;
}

/**
 * The battle the run is fighting: the battle node it's at, or (before any node is chosen, e.g. a
 * bare `newRun` in tests) the run's opening battle.
 */
export function currentBattle(run: RunState): BattleIntel {
  const intel = currentNode(run)?.battle;
  if (intel) return intel;
  const first = reachable(run.map, null)[0]!;
  return nodeAt(run.map, first)!.battle!;
}

/** The biome of the sector the run is in. */
export function currentBiome(run: RunState): BiomeId {
  return run.map.sectors[run.at?.sector ?? 0]!.biome;
}

/**
 * Moves the run onto a node it can reach and opens it: a battle to fight, or a depot (with any
 * supply-cache actions added). Returns the run unchanged if the node isn't reachable from here.
 */
export function enterMapNode(run: RunState, pos: MapPos): RunState {
  if (!reachable(run.map, run.at).some((p) => samePos(p, pos))) return run;
  const node = nodeAt(run.map, pos)!;
  const moved = { ...run, at: pos, path: [...run.path, pos], next: node.kind };
  if (node.kind === 'battle') return { ...moved, depot: null };
  if (node.kind === 'event') return { ...moved, depot: null, lastEvent: null };
  const depot = openDepot(run, run.behemoth, depotKey(pos), pos.sector);
  return { ...moved, cache: 0, depot: { ...depot, actions: depot.actions + run.cache, total: depot.total + run.cache } };
}

export function battleSeed(run: RunState): number {
  return currentBattle(run).seed;
}

/**
 * What the run's battle is fought over (SPEC §4.6 biome × §3.1 approach): its sector's biome and its
 * node's approach. `override` (practice URL params) fixes either one.
 */
export function battleRecipe(run: RunState, override: { biome?: BiomeId; approach?: ApproachId | null } = {}): TerrainRecipe {
  return { biome: override.biome ?? currentBiome(run), approach: override.approach !== undefined ? override.approach : currentBattle(run).approach };
}

/** A recipe as the HUD names it: the biome, then the approach (if any) on its own line. */
export function recipeName(r: TerrainRecipe): string {
  return r.approach ? `${BIOMES[r.biome].name}\n${APPROACHES[r.approach].name}` : BIOMES[r.biome].name;
}

/** The battle's condition (SPEC §4.6); `override` (a practice URL param) replaces it, null for clear. */
export function battleCondition(run: RunState, override?: ConditionId | null): ConditionId | null {
  return override !== undefined ? override : currentBattle(run).condition;
}

/**
 * The run's battle's threat (sizes its defenders, alert waves, and an armored train's guns): its
 * node's, times the difficulty's share of it.
 */
export function battleThreat(run: RunState): number {
  return currentBattle(run).threat * DIFFICULTIES[run.difficulty].threat;
}

/** The run's difficulty bonus on salvage earned (×). */
export function salvageScale(run: RunState): number {
  return DIFFICULTIES[run.difficulty].salvage;
}

/** What a salvage gain (an extraction bonus, an event's find) is worth to the run, with its difficulty bonus. */
export function salvageGain(run: RunState, amount: number): number {
  return salvageWorth(amount, salvageScale(run));
}

/**
 * What the battle's enemy fields: its threat and doctrine (SPEC §7.2), shaded by the ground it's
 * fought on. `doctrine` replaces the node's (practice).
 */
export function battleEnemy(run: RunState, recipe: TerrainRecipe = battleRecipe(run), doctrine?: DoctrineId): Forces {
  const b = currentBattle(run);
  return battleForces(battleThreat(run), doctrine ?? b.doctrine, recipe.biome, recipe.approach);
}

/**
 * The battle's mode and strength (SPEC §4.4), which set its objective; `mode` overrides it (practice).
 * A Decapitation objective's fortress holds a command post (SPEC §3), the mobile one if the battle
 * draws it (`mobileCommand`, SPEC §7.9); `post` forces it one way or the other (practice). A
 * Pursuit's post is the mobile one with no draw (the sim's own rule, `planPost`); `post` 'static'
 * stands the static one there.
 */
export function battleObjective(run: RunState, mode?: BattleModeId, doctrine?: DoctrineId, post?: 'mobile' | 'static'): ObjectiveSpec {
  const b = currentBattle(run);
  const m = mode ?? b.mode;
  const command = isObjectiveBattle(run) && m === 'breach' && DIRECTIVES[run.directive].goal.kind === 'command';
  const mobile = command && (post ? post === 'mobile' : mobileCommand(run.directive, b, m));
  const fixed = MODES[m].monolith && post === 'static';
  // An Intercept's train is armed by the defenders' doctrine (SPEC §T6); `doctrine` replaces the node's (practice).
  const train = MODES[m].train ? { doctrine: doctrine ?? b.doctrine } : {};
  return { mode: m, strength: b.strength, ...(command ? { command } : {}), ...(mobile ? { mobile } : {}), ...(fixed ? { mobile: false } : {}), ...train, ...(isFinalBattle(run) ? { unpaid: true } : {}) };
}

/**
 * Whether a battle's command post is the mobile one (SPEC §7.9): a Pursuit's always, with no draw
 * (the Monolith's post; the user, Dec 22, 2026), and a Decapitation objective fought as a Breach
 * `DIRECTIVE.mobile` of the time, drawn from the battle's own seed, which the run keeps, so the
 * map's intel and the battle always agree. `mode`: the mode it is fought in (the node's).
 */
export function mobileCommand(directive: DirectiveId, intel: BattleIntel, mode: BattleModeId = intel.mode): boolean {
  if (MODES[mode].monolith) return true;
  if (intel.strength !== 'objective' || mode !== 'breach' || DIRECTIVES[directive].goal.kind !== 'command') return false;
  // The salt keeps the static post in the battles tests/sim/directives.test.ts pins (seed 4's sector 2, seed 6's last on Easy).
  return new Rng(hashSeed(intel.seed, 0x30cc)).chance(DIRECTIVE.mobile);
}

/**
 * Whether the run's battle is its last: the last sector's objective, which decides the Directive.
 * Nothing comes after it, so it pays nothing that would only be spent later (user's call, Dec 14):
 * no salvage for extracting, none for its targets, and no supply cache. What its kills drop still
 * counts toward the run's total.
 */
export function isFinalBattle(run: RunState): boolean {
  return !!run.at && isFinalNode(run.map, run.at);
}

/** Whether the run's battle is a sector's objective (the Directive's battle, SPEC §3). */
export function isObjectiveBattle(run: RunState): boolean {
  return currentBattle(run).strength === 'objective';
}

/** The battle's length (to the extraction line): a Directive may stretch its objective battles. */
export function battleLength(run: RunState): number {
  return RUN.battleLength * (isObjectiveBattle(run) ? DIRECTIVES[run.directive].length : 1);
}

/** How fast the battle's alert clock runs: a Directive may hurry its objective battles. */
export function battleAlertPace(run: RunState): number {
  return isObjectiveBattle(run) ? DIRECTIVES[run.directive].alertPace : 1;
}

/**
 * A Breakthrough objective's par time (seconds): the battle's length at the chassis' rated cruise,
 * times the Directive's slack; null when the battle has none.
 */
export function battlePar(run: RunState, length: number = battleLength(run)): number | null {
  return isObjectiveBattle(run) ? parFor(run.directive, run.behemoth.chassis, length) : null;
}

/** A Directive's par for an objective battle of `length` (default: its own objective length); null without one. */
export function parFor(directive: DirectiveId, chassis: ChassisId, length: number = RUN.battleLength * DIRECTIVES[directive].length): number | null {
  const goal = DIRECTIVES[directive].goal;
  return goal.kind === 'par' ? Math.round((length / CHASSIS[chassis].speed.cruise) * goal.slack) : null;
}

/** Targets a share goal needs destroyed out of `total` (rounded up, at least one). */
export function requiredTargets(share: number, total: number): number {
  return Math.max(1, Math.ceil(share * total - 1e-9));
}

/**
 * Whether a sector's objective battle was taken, by the Directive's rule (SPEC §3). Called when the
 * Behemoth extracts. `time`: seconds to extraction; `par`: the battle's par (Breakthrough).
 */
export function objectiveTakenBy(def: DirectiveDef, o: ObjectiveState, time: number, par: number | null): boolean {
  const goal = def.goal;
  switch (goal.kind) {
    case 'command':
      // A fortress with no room for the post (none so far) falls back on every gun.
      return o.command ? o.command.state === 'destroyed' : objectiveComplete(o);
    case 'share':
      return o.total > 0 && o.destroyed >= requiredTargets(goal.share, o.total);
    case 'par':
      return par === null || time <= par;
  }
}

/**
 * The Directive's ask for a sector's objective battle, for the map and the banners. `mode`: the
 * mode that battle is fought in (the last sector's may be the Directive's final one).
 */
export function directiveAsk(directive: DirectiveId, chassis: ChassisId, par: number | null = parFor(directive, chassis), mode: BattleModeId = DIRECTIVES[directive].mode, mobile = false): string {
  const def = DIRECTIVES[directive];
  const goal = def.goal;
  switch (goal.kind) {
    case 'command':
      // The high command is run from behind the Monolith (SPEC §4.4): the post is ahead, the Monolith behind.
      if (MODES[mode].monolith) return "Destroy the Monolith's command post";
      return mobile ? 'Destroy the mobile command post' : 'Destroy the command post';
    case 'share': {
      const mode = MODES[def.mode];
      const total = mode.convoy?.haulers.objective ?? mode.fortress?.guns.objective ?? 0;
      return `Stop ${requiredTargets(goal.share, total)} of ${total} ${MODES[def.mode].target?.[1] ?? 'targets'}`;
    }
    case 'par':
      return par === null ? 'Break through' : `Extract within ${clock(par)}`;
  }
}

/** Seconds as m:ss. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Folds a battle won (the Behemoth reached the extraction line) into the run. */
export function completeBattle(run: RunState, w: World): RunState {
  const behemoth = snapshotBehemoth(w.behemoth);
  const intel = currentBattle(run);
  const o = w.objective;
  const time = w.extractedAt ?? w.time;
  const final = isFinalBattle(run);
  // A sector's objective battle: taken or missed, by the Directive's rule (SPEC §3).
  const length = w.exitX - START_X;
  const taken = isObjectiveBattle(run) ? objectiveTakenBy(DIRECTIVES[run.directive], o, time, battlePar(run, length)) : undefined;
  // The node's reward for extracting (the objective's shares were banked as each target fell). The last
  // battle pays neither; a sector's objective missed pays a share of the reward (SPEC §3).
  const reward = final ? 0 : salvageGain(run, intel.salvage);
  const bonus = taken === false ? salvageWorth(reward, DIRECTIVE.missedPay) : reward;
  const armor = damageTaken(w.behemoth).armor;
  const report: BattleReport = {
    battle: run.battle + 1,
    kills: w.stats.kills,
    salvage: w.stats.salvage,
    bonus,
    ...(o.total > 0 ? { objective: { mode: o.mode, destroyed: o.destroyed, total: o.total, ...(o.unpaid ? {} : { salvage: objectiveBonus(o, w.salvageScale) }) } } : {}),
    ...(taken !== undefined ? { taken } : {}),
    ...(reward > bonus ? { forfeit: reward - bonus } : {}),
    ...(Object.values(armor).some((x) => x > 0) ? { armorTaken: { ...armor } } : {}),
    time,
  };
  return {
    ...run,
    battle: run.battle + 1,
    // The last sector's objective decides the Directive; missing an earlier one only costs its reward.
    next: final ? (taken === false ? 'failed' : 'won') : 'map',
    objectives: taken !== undefined ? [...run.objectives, taken] : run.objectives,
    salvage: run.salvage + report.salvage + report.bonus,
    kills: run.kills + report.kills,
    earned: run.earned + report.salvage + report.bonus,
    time: run.time + time,
    cache: run.cache + (final ? 0 : (intel.cache ? 1 : 0) + (taken ? DIRECTIVE.sectorReward : 0)),
    behemoth,
    lastBattle: report,
    depot: null,
    ...(run.arsenal && w.trial ? { arsenal: advanceTrial(run.arsenal, w.trial.weapon, w.trial.have - w.trial.from) } : {}),
    sighted: [...run.sighted, ...w.sighted.filter((id) => !run.sighted.includes(id))],
  };
}

/**
 * Rolls out of the depot. Every action left unused is handed back for salvage on the way out
 * (`DEPOT.actionSalvage` each; user's call, Nov 2026). A lent weapon whose trial is passed goes back,
 * unless it was bought (SPEC §9.2).
 */
export function leaveDepot(run: RunState): RunState {
  return { ...settleLoan(run), next: 'map', depot: null, salvage: run.salvage + unusedActionsWorth(run) };
}

/** What the depot's unused actions pay when the run rolls out. */
export function unusedActionsWorth(run: RunState): number {
  return Math.max(0, run.depot?.actions ?? 0) * DEPOT.actionSalvage;
}

/** Where a saved run picks up, for the title screen. */
export function runWhere(run: RunState): string {
  const sector = `sector ${(run.at?.sector ?? 0) + 1}`;
  switch (run.next) {
    case 'battle':
      return `battle ${run.battle + 1}, ${sector}`;
    case 'depot':
      return `at a depot, ${sector}`;
    case 'event':
      return `at an event, ${sector}`;
    case 'won':
      return 'Directive complete';
    case 'failed':
      return 'Directive failed';
    default:
      return `on the map, ${sector}`;
  }
}

// ── The run summary (SPEC §5.1, §10) ─────────────────────────────────────────────────────────────

/** How a run ended: the Directive complete, failed (the Behemoth survived), or the reactor gone. */
export type RunOutcome = 'won' | 'failed' | 'destroyed';

export interface RunSummary {
  outcome: RunOutcome;
  seed: number;
  callsign: string;
  directive: DirectiveId;
  difficulty: DifficultyId;
  /** Sectors in the run, and how far it got (1-based). */
  sectors: number;
  reached: number;
  /** Each sector's biome, and its objective's result so far (taken, missed). */
  biomes: BiomeId[];
  objectives: boolean[];
  battles: number;
  kills: number;
  /** Salvage earned over the run; seconds in battle. */
  earned: number;
  time: number;
  /** The final blast (a destroyed run): units it took out, the biggest of them, and any last stand. */
  blast: { kills: number; best: EnemyId | null; stand: { time: number; waves: number } | null } | null;
}

/** What the reactor's last battle adds to a destroyed run's summary. */
export interface FinalBattle {
  stats: BattleStats;
  time: number;
  stand: { time: number; wave: number } | null;
}

/**
 * The run summary. A run over without a death (`won`, `failed`) is summed up from its state alone;
 * a destroyed run also counts the battle the reactor went up in (`final`).
 */
export function summarizeRun(run: RunState, final: FinalBattle | null = null): RunSummary {
  const outcome: RunOutcome = final ? 'destroyed' : run.next === 'won' ? 'won' : 'failed';
  return {
    outcome,
    seed: run.seed,
    callsign: run.callsign,
    directive: run.directive,
    difficulty: run.difficulty,
    sectors: run.map.sectors.length,
    reached: (run.at?.sector ?? 0) + 1,
    biomes: run.map.sectors.map((s) => s.biome),
    objectives: run.objectives,
    battles: run.battle,
    kills: run.kills + (final?.stats.kills ?? 0),
    earned: run.earned + (final?.stats.salvage ?? 0),
    time: run.time + (final?.time ?? 0),
    blast: final
      ? {
          kills: final.stats.blastKills,
          best: final.stats.blastBest,
          stand: final.stand ? { time: final.stand.time, waves: final.stand.wave } : null,
        }
      : null,
  };
}
