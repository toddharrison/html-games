import { ADDONS, hasIntegrity, trailerOf, type AddonDef, type AddonId, type TrailerAddon } from '../content/addons';
import { ARMOR_ARCS, CHASSIS, HARDPOINT_SIZES, type ChassisDef, type CoreComponent, type DriveSetDef, type HardpointSlotDef } from '../content/chassis';
import { DEPOT_ADDONS, DEPOT_GRADES, DEPOT_MODULES, DEPOT_TRACKS, DEPOT_WEAPONS } from '../content/depot';
import { isDroneBay, moduleLoads, TRAILER_MODULES, type ModuleDef, type ModuleId } from '../content/trailer';
import { ARMOR_KIND, DEPOT } from '../content/tuning';
import { ARMOR_GRADES, ARMOR_KINDS, ARMOR_PARTS, armorArcsOf, trackLimit, trackMax, TRACKS, type ArmorFit, type ArmorKind, type Gen, type PartKind, type TrackId, type UpgradeGen } from '../content/upgrades';
import { weaponAt, weaponPrice } from '../content/weaponGens';
import { isFireKey, shellsOf, WEAPONS, type Binding, type ShellType, type WeaponId } from '../content/weapons';
import {
  allowedBindings,
  bayId,
  channelCost,
  bayIndex,
  deckId,
  deckIndex,
  defaultBindingFor,
  feltLoad,
  fireKeysOf,
  fitModule,
  fullLoad,
  hardpointSlots,
  liftOf,
  loadMass,
  turretRings,
  massCapacity,
  speedLimits,
  type Lift,
} from './behemoth';
import { hashSeed, Rng } from './rng';
import {
  restoreBehemoth,
  upgradesOf,
  type AddonSnapshot,
  type BaySnapshot,
  type BehemothSnapshot,
  type HardpointSnapshot,
  type RunState,
} from './run';
import { isOpen, loanPassed, trialPool, type Loan } from './trials';
import { CORE_COMPONENTS, fitAddon, fitChassis } from './upgrades';

/**
 * The depot (SPEC §8.2): a limited number of actions, each costing salvage. Works on the run's
 * Behemoth snapshot, so it's pure data in, data out. The stock is seeded per depot, so reloading
 * a save shows the same goods.
 */

export interface DepotStockItem {
  weapon: WeaponId;
  /** Its generation (SPEC §8.2a): written only above Gen 1; missing = Gen 1. */
  gen?: Gen;
  sold: boolean;
}

export interface DepotAddonItem {
  addon: AddonId;
  sold: boolean;
}

export interface DepotModuleItem {
  module: ModuleId;
  sold: boolean;
}

/** A higher-grade core component for sale (SPEC §5.6). */
export interface DepotGradeItem {
  component: CoreComponent;
  gen: UpgradeGen;
  sold: boolean;
}

/** An armor for sale (SPEC §8.2a, §5.7): at most one a depot, of a kind or plain (no `kind`). */
export interface DepotArmorItem {
  gen: Gen;
  kind?: ArmorKind;
  sold: boolean;
}

export interface DepotState {
  /** Actions left. */
  actions: number;
  /** Actions the depot opened with (more than `DEPOT.actions` with supply caches). */
  total: number;
  stock: DepotStockItem[];
  addons: DepotAddonItem[];
  /** Trailer modules: offered when the Behemoth has a trailer or a deck bay, or a trailer is for sale here. */
  modules: DepotModuleItem[];
  /** Core components above the grade fitted. */
  grades: DepotGradeItem[];
  /** The armor for sale, if this depot has one (SPEC §8.2a, §5.7); missing for none. */
  armorOffer?: DepotArmorItem;
  /** The weapon it offers on trial (SPEC §9.2), and whether it has been taken; missing for none. */
  trial?: { weapon: WeaponId; taken: boolean };
  /** Actions bought here (Buy action), which set the next one's price (`actionPrice`); missing for none. Not in `total`. */
  bought?: number;
}

export type DepotAction =
  /**
   * Restore one core component or hardpoint (by slot id) to full integrity. One of the hull's own
   * drive sets (`treads` included) repairs its whole area (`driveAreas`); the drive and the outboard
   * treads go partway, if that's all the salvage covers.
   */
  | { kind: 'repair'; component: CoreComponent | string }
  /** Re-plate all four armor zones (partway, if that's all the salvage covers). */
  | { kind: 'repairArmor' }
  /** Refill a munitions weapon's ammo (or, by its bay id, a bunker's loads, a drone bay's drones). */
  | { kind: 'rearm'; slot: string }
  /** Every rearm there is to do (`spentIds`), in one action, for the sum of their prices. */
  | { kind: 'rearmAll' }
  /** Install a weapon from the stock (replacing whatever is in the slot). */
  | { kind: 'install'; slot: string; stock: number }
  /** Take a weapon off, leaving the slot empty. Takes no action; pays back its resale value. */
  | { kind: 'remove'; slot: string }
  /** Bolt on an add-on from the stock. */
  | { kind: 'installAddon'; stock: number }
  /** Take an add-on off (a mount's weapon goes with it; the trailer's modules with it); a built-in one can't be. Takes no action; pays back their resale value. */
  | { kind: 'removeAddon'; addon: AddonId }
  /**
   * Put a trailer module from the stock in a bay (replacing whatever is there): a trailer bay by its
   * index, or any bay by its component id (`bay0`, `deck0`).
   */
  | { kind: 'installModule'; stock: number; bay: number | string }
  /** Take a module out of its bay (as `installModule` names it). Takes no action; pays back its resale value. */
  | { kind: 'removeModule'; bay: number | string }
  /** Set what fires a hardpoint (SPEC §5.2). Free, and takes no action. */
  | { kind: 'bind'; slot: string; binding: Binding }
  /** Load a main gun with a shell it takes (SPEC §6.2). Free, and takes no action. */
  | { kind: 'shell'; slot: string; shell: ShellType }
  /** Replace a core component with a higher grade from the stock; the old one sells back (SPEC §5.6). */
  | { kind: 'installGrade'; stock: number }
  /** Replace the armor with the depot's armor grade: every zone whole, the old armor and its Plate sell back, the Plate goes (SPEC §8.2a). */
  | { kind: 'installGrade'; armor: true }
  /** Buy the next level of a mod track on a part (a core component, hardpoint slot, or `armorPart(arc)`). */
  | { kind: 'mod'; part: string; track: TrackId }
  /** Take the weapon on trial, on this slot: the depot holds what was there (SPEC §9.2). Free, and takes no action. */
  | { kind: 'borrow'; slot: string }
  /** Hand the lent weapon back: what the depot held goes back on, as it was. Free, and takes no action. */
  | { kind: 'returnLoan' }
  /** Keep the lent weapon, its trial passed: `DEPOT.trialPrice` of its price, less what the held one sells for. Takes no action. */
  | { kind: 'keepLoan' }
  /** Hand an action back for salvage (`DEPOT.actionSalvage`); leaving does it for every action left. */
  | { kind: 'trade' }
  /** Buy one more action for salvage (`actionPrice`). Quoted as taking none: it gives one. */
  | { kind: 'buyAction' };

/**
 * `salvage` is the net cost: negative when the action pays out (taking parts off). `partial` is
 * set when a drive or armor repair can't be paid for in full: the integrity points the salvage
 * left does buy (SPEC §8.2).
 */
export type Quote = { ok: true; salvage: number; actions: number; partial?: number } | { ok: false; reason: string };

/** Draws up to `count` distinct ids from a weighted pool. */
function draw<T>(rng: Rng, pool: T[], count: number, weight: (id: T) => number): T[] {
  const left = pool.slice();
  const out: T[] = [];
  for (let i = 0; i < count && left.length > 0; i++) {
    const pick = rng.weighted(left, weight)!;
    left.splice(left.indexOf(pick), 1);
    out.push(pick);
  }
  return out;
}

/** A sector's row of a depot's table by sector (0 = the first; the last row serves every later one). */
function sectorRow<T>(rows: readonly T[], sector: number): T {
  return rows[Math.max(0, Math.min(rows.length - 1, Math.floor(sector)))]!;
}

/** The multiplier a sector's depots put on the stock weight of goods of a generation (`DEPOT.genOdds`). */
export function genOdds(sector: number, gen: Gen = 1): number {
  return sectorRow(DEPOT.genOdds, sector)[gen - 1]!;
}

/** The highest generation a sector's depots offer the armor's grade at, and a weapon at (`DEPOT.topGen`). */
export function topGen(sector: number): Gen {
  return sectorRow(DEPOT.topGen, sector);
}

/**
 * A depot in sector `sector` (0 = the first), with its stock seeded by `key` (a map node's
 * `depotKey`; by default the battle count).
 * - **Weapons:** always at least one of each hardpoint size (user's call, Nov 2026: a depot with no
 *   L gun for sale was a wasted stop), and for that one, a weapon the Behemoth `s` doesn't already
 *   carry when there is one. Listed biggest first.
 * - **Generations:** what's on offer gets better as the run goes on: every item's stock weight is
 *   multiplied by the sector's odds for its generation (`genOdds`), core components' grades included.
 *   The armor's grade is held to the sector's `topGen`; a weapon's generation is the count's below.
 * - Add-ons the Behemoth already has, or can't take, aren't offered, nor is a trailer no bigger than
 *   the one in tow. Modules are offered only when there's a bay to put them in: a trailer in tow or
 *   for sale here, or a deck bay. Add-ons, modules, and grades are each drawn on a stream of their
 *   own, so the weapons on sale don't depend on them.
 * - **The armor** (SPEC §8.2a, §5.7): with `DEPOT.armorStock`'s chance, one armor, drawn evenly from
 *   plain and the three kinds, then its grade among those it may be offered at (`armorRefusal`: plain
 *   above the grade fitted, a kind above it or at it when it isn't the kind fitted), weighted by the
 *   sector's odds, up to its `topGen`. Only the armors with a grade that may be offered are drawn from,
 *   so a depot has one at the chance wherever any may be; none if none may. Its own stream too, so
 *   every other item is as it was.
 * - **Trials** (SPEC §9.2): only weapons the run has open are sold, and with any still closed that fits
 *   the hull, one is offered on trial (`trialPool`) unless one on loan is still being tried. Its own stream too.
 * - **A weapon's generation** (SPEC §8.2a): once the weapons are drawn as above, on a stream of its own so
 *   every item is the one it was, the sector's counts (`DEPOT.weaponGens`) are rolled, Gen 3 first: that
 *   many of the weapons, drawn evenly, are offered at Gen 3, then that many of those left at Gen 2 (fewer
 *   where too few are left); the rest at Gen 1. A weapon the hull carries at
 *   that generation takes the step only when no other can. The trial's weapon is Gen 1.
 */
export function openDepot(run: Pick<RunState, 'seed' | 'battle' | 'arsenal' | 'loan'>, s?: BehemothSnapshot, key: number = run.battle, sector = 0): DepotState {
  const odds = (gen?: Gen) => genOdds(sector, gen);
  const top = topGen(sector);
  const rng = new Rng(hashSeed(run.seed, 0xde90, key));
  const weaponWeight = (id: WeaponId) => DEPOT_WEAPONS[id]!.weight * odds(DEPOT_WEAPONS[id]!.stockGen);
  const sold = (Object.keys(DEPOT_WEAPONS) as WeaponId[]).filter((id) => weaponWeight(id) > 0 && isOpen(run.arsenal, id));
  const count = rng.int(DEPOT.stock[0], DEPOT.stock[1]);
  const weapons: WeaponId[] = [];
  for (const size of HARDPOINT_SIZES) {
    const sized = sold.filter((id) => WEAPONS[id].size === size);
    const fresh = sized.filter((id) => !s || !onBoard(s, id));
    const pick = rng.weighted(fresh.length > 0 ? fresh : sized, weaponWeight);
    if (pick) weapons.push(pick);
  }
  weapons.push(...draw(rng, sold.filter((id) => !weapons.includes(id)), count - weapons.length, weaponWeight));
  const sizeOrder = (id: WeaponId) => HARDPOINT_SIZES.indexOf(WEAPONS[id].size!);
  weapons.sort((a, b) => sizeOrder(a) - sizeOrder(b));
  // Each weapon's generation, on a stream of its own: the sector's counts, Gen 3 first.
  const genRng = new Rng(hashSeed(run.seed, 0x6e17, key));
  const counts = sectorRow(DEPOT.weaponGens, sector);
  const stepped = new Map<WeaponId, Gen>();
  const step = (gen: Gen, [lo, hi]: readonly [number, number]) => {
    const n = genRng.int(lo, hi);
    const carried = (id: WeaponId) => !!s?.hardpoints.some((h) => h.weapon === id && (h.gen ?? 1) === gen);
    const open = weapons.filter((id) => !stepped.has(id));
    const picked = draw(genRng, open.filter((id) => !carried(id)), n, () => 1);
    picked.push(...draw(genRng, open.filter(carried), n - picked.length, () => 1));
    for (const id of picked) stepped.set(id, gen);
  };
  step(3, counts.gen3);
  step(2, counts.gen2);
  const stock = weapons.map((weapon): DepotStockItem => {
    const gen = stepped.get(weapon);
    return { weapon, ...(gen ? { gen } : {}), sold: false };
  });

  const arng = new Rng(hashSeed(run.seed, 0xadd0, key));
  const chassis = s ? CHASSIS[s.chassis] : null;
  const towed = s ? trailerDef(s) : null;
  const addonWeight = (id: AddonId) => DEPOT_ADDONS[id]!.weight * odds(DEPOT_ADDONS[id]!.gen);
  const offered = (Object.keys(DEPOT_ADDONS) as AddonId[]).filter((id) => {
    if (addonWeight(id) <= 0) return false;
    if (!s) return true;
    const def = ADDONS[id];
    if (def.kind === 'trailer' && towed && def.bays.length <= towed.bays.length) return false;
    return chassis!.addonMounts[id] !== undefined && !s.addons.some((a) => a.id === id);
  });
  const addons = draw(arng, offered, arng.int(DEPOT.addonStock[0], DEPOT.addonStock[1]), addonWeight);
  // Modules only make sense with a bay to put them in; they're on a stream of their own too.
  const mrng = new Rng(hashSeed(run.seed, 0x70d5, key));
  const trailer = !s || towed !== null || trailerOf(addons) !== null || (chassis!.deckBays?.length ?? 0) > 0;
  const moduleWeight = (id: ModuleId) => DEPOT_MODULES[id].weight * odds(DEPOT_MODULES[id].gen);
  const modules = trailer
    ? draw(mrng, (Object.keys(DEPOT_MODULES) as ModuleId[]).filter((id) => moduleWeight(id) > 0), mrng.int(DEPOT.moduleStock[0], DEPOT.moduleStock[1]), moduleWeight)
    : [];
  // Core components above the grade fitted; their own stream too.
  const grng = new Rng(hashSeed(run.seed, 0x9e4d, key));
  const gens: UpgradeGen[] = [2, 3];
  const pool = CORE_COMPONENTS.flatMap((component) =>
    gens.filter((gen) => gen > (s?.grades[component] ?? 1) && odds(gen) > 0).map((gen) => ({ component, gen })),
  );
  const closed = s && run.arsenal && (!run.loan || loanPassed(run)) ? trialPool(run.arsenal, (id) => s.hardpoints.some((h) => fits(s, h.slot, id))) : [];
  const trial = closed.length > 0 ? new Rng(hashSeed(run.seed, 0x7e1a, key)).pick(closed) : null;
  const grades = draw(grng, pool, grng.int(DEPOT.gradeStock[0], DEPOT.gradeStock[1]), (g) => DEPOT_GRADES[g.component][g.gen].weight * odds(g.gen));
  // The armor: at most one, on a stream of its own, so nothing else moves. Whether there is one, then
  // which of the four that may be offered here, then its grade among those it may be offered at.
  const armorRng = new Rng(hashSeed(run.seed, 0xa4e0, key));
  const armorGens = (kind?: ArmorKind) => ARMOR_GENS.filter((g) => g <= top && armorRefusal(s?.armorFit, g, kind) === null);
  const armors = ARMORS.filter((kind) => armorGens(kind).length > 0);
  let armorOffer: DepotArmorItem | null = null;
  if (armorRng.chance(DEPOT.armorStock) && armors.length > 0) {
    const kind = armorRng.pick(armors);
    // A grade at odds 0 weighs nothing, so it is never drawn.
    const gen = armorRng.weighted(armorGens(kind), (g) => ARMOR_GRADES[g].weight * odds(g));
    if (gen) armorOffer = { gen, ...(kind ? { kind } : {}), sold: false };
  }
  return {
    actions: DEPOT.actions,
    total: DEPOT.actions,
    stock,
    addons: addons.map((addon) => ({ addon, sold: false })),
    modules: modules.map((module) => ({ module, sold: false })),
    grades: grades.map((g) => ({ ...g, sold: false })),
    ...(armorOffer ? { armorOffer } : {}),
    ...(trial ? { trial: { weapon: trial, taken: false } } : {}),
  };
}

/** The armors a depot draws from, evenly: plain (no kind) and each kind (SPEC §5.7). */
const ARMORS: readonly (ArmorKind | undefined)[] = [undefined, ...ARMOR_KINDS];
const ARMOR_GENS: readonly Gen[] = [1, 2, 3];

/**
 * Why an armor of grade `gen` and `kind` (none: plain) can't go over the armor fitted, or null if it
 * can (SPEC §5.7): plain only above the grade fitted; a kind above it, or at it when it isn't the kind
 * fitted. The depot offers only what this allows, and `quote` refuses by it.
 */
function armorRefusal(fit: ArmorFit | undefined, gen: Gen, kind?: ArmorKind): string | null {
  const fitted = fit?.gen ?? 1;
  if (gen < fitted || (gen === fitted && !kind)) return `Gen ${fitted} fitted`;
  if (gen === fitted && kind === fit?.kind) return 'Fitted';
  return null;
}

/** What an armor costs before the old one sells back: its grade's price, and `ARMOR_KIND.price` more for an armor of a kind. */
export function armorPrice(gen: Gen, kind?: ArmorKind): number {
  return ARMOR_GRADES[gen].price + (kind ? ARMOR_KIND.price : 0);
}

/** The snapshot's chassis with its upgrades applied: integrity maxima and ratings come from here. */
export function fittedChassis(s: BehemothSnapshot): ChassisDef {
  return fitChassis(CHASSIS[s.chassis], upgradesOf(s));
}

/**
 * The chassis' own drive sets on a snapshot, `treads` first: each as fitted (the treads' grade and
 * mods), with the integrity it has left (a set the snapshot doesn't list is whole).
 */
export function ownDrive(s: BehemothSnapshot): { def: DriveSetDef; hp: number }[] {
  return fittedChassis(s).drive.sets.map((def, i) => ({ def, hp: i === 0 ? s.treads : (s.drive?.[i - 1] ?? def.hp) }));
}

/** Sets the integrity of own drive set `i` (0 = `treads`) on a snapshot, in place. */
export function setDriveHp(s: BehemothSnapshot, i: number, hp: number): void {
  if (i === 0) {
    s.treads = hp;
    return;
  }
  const drive = ownDrive(s).slice(1).map((d) => d.hp);
  drive[i - 1] = hp;
  s.drive = drive;
}

/** One of the depot's areas of the hull's own drive: its name for the screens, and its sets as `ownDrive` has them, with their index there. */
export interface DriveArea {
  name: string;
  sets: { def: DriveSetDef; hp: number; index: number }[];
}

/** The areas the depot repairs the hull's own drive by (`DriveDef.areas`; one of every set when the hull names none). */
export function driveAreas(s: BehemothSnapshot): DriveArea[] {
  const drive = CHASSIS[s.chassis].drive;
  const sets = ownDrive(s).map((d, index) => ({ ...d, index }));
  return (drive.areas ?? [{ name: drive.noun, sets: drive.sets.map((d) => d.id) }]).map((a) => ({ name: a.name, sets: sets.filter((d) => a.sets.includes(d.def.id)) }));
}

/** The area an own drive set (by id) belongs to; null for anything else. */
export function areaOf(s: BehemothSnapshot, id: string): DriveArea | null {
  return driveAreas(s).find((a) => a.sets.some((d) => d.def.id === id)) ?? null;
}

/** Integrity points an area of the drive is missing, over its sets. */
export function areaMissing(area: DriveArea): number {
  return area.sets.reduce((sum, d) => sum + Math.max(0, d.def.hp - d.hp), 0);
}

/** The index in `ownDrive` of one of the chassis' own drive sets after the first, by id; null for anything else. */
function extraSet(s: BehemothSnapshot, id: string): number | null {
  const i = CHASSIS[s.chassis].drive.sets.findIndex((d) => d.id === id);
  return i > 0 ? i : null;
}

/** An add-on the chassis is built with: it can't be taken off or sold. */
export function builtIn(s: BehemothSnapshot, id: AddonId): boolean {
  return CHASSIS[s.chassis].builtIn?.includes(id) ?? false;
}

/** A core component's integrity at full, on a fitted chassis. */
export function coreMax(c: ChassisDef, component: CoreComponent): number {
  switch (component) {
    case 'treads':
      return c.treadHp;
    case 'sensors':
      return c.sensorsHp;
    case 'reactor':
      return c.reactor.hp;
    case 'fireControl':
      return c.fireControl.hp;
    case 'magazine':
      return c.magazine.hp;
  }
}

function isCore(id: string): id is CoreComponent {
  return (CORE_COMPONENTS as string[]).includes(id);
}

/** What kind of part an id is, for mods (SPEC §5.6); null when nothing can be modded there. */
export function partKind(s: BehemothSnapshot, id: string): PartKind | null {
  if (isCore(id)) return id === 'reactor' || id === 'treads' || id === 'fireControl' ? id : 'core';
  if (armorArcsOf(id).length > 0) return 'armor';
  // An add-on tread set takes what the chassis' own treads take.
  const addon = addonPart(s, id);
  if (addon && ADDONS[addon.id].kind === 'treads') return 'treads';
  if (addon && ADDONS[addon.id].kind === 'plow') return 'plow';
  // A bay takes a mod only while a drone module is in it (the Drone rack).
  const bay = bayPart(s, id);
  if (bay) return isDroneBay(TRAILER_MODULES[bay.module]) ? 'droneBay' : null;
  const slot = slotDef(s, id);
  if (!slot || slot.position === 'trailer' || slot.position === 'deck') return null;
  if (!slot.ring) return 'mount';
  const rings = turretRings(CHASSIS[s.chassis], s.addons.map((a) => a.id));
  return rings.some((t) => t.slot === id) ? 'ring' : 'coax';
}

/** The mod tracks a part can take, in the order the depot lists them. */
export function tracksOf(s: BehemothSnapshot, id: string): TrackId[] {
  const kind = partKind(s, id);
  return kind ? (Object.keys(TRACKS) as TrackId[]).filter((t) => TRACKS[t].on.includes(kind)) : [];
}

/** Salvage spent on a part's mods so far. */
function modsSpent(s: BehemothSnapshot, id: string): number {
  const tracks = s.mods[id] ?? {};
  return (Object.keys(tracks) as TrackId[]).reduce((sum, t) => sum + DEPOT_TRACKS[t].slice(0, tracks[t] ?? 0).reduce((a, b) => a + b, 0), 0);
}

/** Resale value of a core component (its grade's price and its mods; Gen 1 isn't sold anywhere). */
function coreResale(s: BehemothSnapshot, component: CoreComponent): number {
  const gen = s.grades[component];
  return resale(s, component, (gen ? DEPOT_GRADES[component][gen].price : 0) + modsSpent(s, component));
}

/**
 * Resale value of the hull's armor (SPEC §8.2a, §5.7): what it cost (its grade's price, and the kind's
 * step for an armor of a kind; a Gen 1 composite armor nothing) and the Plate on every zone, scaled by
 * the integrity the zones have left over their maxima.
 */
function armorResale(s: BehemothSnapshot): number {
  const fit = s.armorFit;
  const price = (fit ? armorPrice(fit.gen, fit.kind) : 0) + ARMOR_PARTS.reduce((sum, part) => sum + modsSpent(s, part), 0);
  const max = fittedChassis(s).armor;
  const left = ARMOR_ARCS.reduce((sum, arc) => sum + Math.min(max[arc], Math.max(0, s.armor[arc])), 0);
  const whole = ARMOR_ARCS.reduce((sum, arc) => sum + max[arc], 0);
  return Math.floor(price * DEPOT.resale * (left / whole));
}

/** Every hardpoint slot the Behemoth has, mounts', deck pods, and trailer pods included. */
export function slotsOf(s: BehemothSnapshot): HardpointSlotDef[] {
  return hardpointSlots(
    fittedChassis(s),
    s.addons.map((a) => a.id),
    s.trailer?.bays.map((b) => b?.module ?? null) ?? [],
    s.deck?.map((b) => b?.module ?? null) ?? [],
  );
}

/** The module in a trailer bay or a deck bay (by component id), if any. */
export function bayPart(s: BehemothSnapshot, id: string): BaySnapshot | null {
  const i = bayIndex(id);
  if (i !== null) return s.trailer?.bays[i] ?? null;
  const k = deckIndex(id);
  return k === null ? null : (s.deck?.[k] ?? null);
}

/** Whether the Behemoth has a bay by this component id (a trailer's in tow, or one of the hull's deck bays), full or empty. */
export function hasBay(s: BehemothSnapshot, id: string): boolean {
  const i = bayIndex(id);
  if (i !== null) return i < (trailerDef(s)?.bays.length ?? 0);
  const k = deckIndex(id);
  return k !== null && k < (CHASSIS[s.chassis].deckBays?.length ?? 0);
}

/** The module in a bay as fitted there (a drone module in a hangar flies the hangar's count, and its Drone rack's), if any. */
export function bayModule(s: BehemothSnapshot, id: string): ModuleDef | null {
  const bay = bayPart(s, id);
  return bay ? fitModule(CHASSIS[s.chassis], s.mods, id, bay.module) : null;
}

/** A bay's component id, from an action's `bay`: a trailer bay's index, or the id itself. */
function bayKey(bay: number | string): string {
  return typeof bay === 'number' ? bayId(bay) : bay;
}

/** The trailer in tow (its frame's add-on), if there is one. */
export function trailerDef(s: BehemothSnapshot): TrailerAddon | null {
  return s.trailer ? trailerOf(s.addons.map((a) => a.id)) : null;
}

/** An add-on as fitted to this Behemoth: a tread set's integrity and capacity include its upgrades, and so do the plow's integrity and its Breaker. */
export function addonDef(s: BehemothSnapshot, id: AddonId): AddonDef {
  return fitAddon(ADDONS[id], upgradesOf(s));
}

function slotDef(s: BehemothSnapshot, id: string): HardpointSlotDef | undefined {
  return slotsOf(s).find((h) => h.id === id);
}

function addonPart(s: BehemothSnapshot, id: string): AddonSnapshot | undefined {
  return s.addons.find((a) => a.id === id);
}

function hardpoint(s: BehemothSnapshot, id: string): HardpointSnapshot | undefined {
  return s.hardpoints.find((h) => h.slot === id);
}

/** Integrity points missing from a core component or hardpoint, and its maximum. */
export function damageOf(s: BehemothSnapshot, component: string): { missing: number; max: number } | null {
  if (isCore(component)) {
    const max = coreMax(fittedChassis(s), component);
    return { missing: Math.max(0, max - s[component]), max };
  }
  const set = extraSet(s, component);
  if (set !== null) {
    const d = ownDrive(s)[set]!;
    return { missing: Math.max(0, d.def.hp - d.hp), max: d.def.hp };
  }
  const addon = addonPart(s, component);
  const def = addon && addonDef(s, addon.id);
  if (addon && def && hasIntegrity(def) && addon.hp !== null) return { missing: Math.max(0, def.hp - addon.hp), max: def.hp };
  const bay = bayPart(s, component);
  if (bay && bay.hp !== null) {
    const max = TRAILER_MODULES[bay.module].hp;
    return { missing: Math.max(0, max - bay.hp), max };
  }
  const slot = slotDef(s, component);
  const h = hardpoint(s, component);
  if (!slot || !h) return null;
  return { missing: Math.max(0, slot.hp - h.hp), max: slot.hp };
}

/** Armor points missing over every zone and the trailer's armor (they re-plate together). */
export function armorMissing(s: BehemothSnapshot): number {
  const max = fittedChassis(s).armor;
  const t = trailerDef(s);
  const trailer = t && s.trailer ? Math.max(0, t.armor - s.trailer.armor) : 0;
  return ARMOR_ARCS.reduce((sum, arc) => sum + Math.max(0, max[arc] - s.armor[arc]), trailer);
}

/**
 * A weapon's full load on a slot of the saved hull (`fullLoad`: its generation's rounds, more where
 * the magazine's grade feeds it); null for an empty slot or a weapon with no ammo.
 */
export function fullAmmo(s: BehemothSnapshot, slot: string): number | null {
  const h = hardpoint(s, slot);
  const def = slotDef(s, slot);
  return h?.weapon && def ? fullLoad(fittedChassis(s), def, weaponAt(h.weapon, h.gen)) : null;
}

/**
 * Rounds a munitions weapon is short of a full load (`fullAmmo`) (or, by its bay id, loads a bunker
 * is short or drones a drone bay has lost); null for weapons and modules without ammo.
 */
export function ammoMissing(s: BehemothSnapshot, slot: string): number | null {
  const bay = bayPart(s, slot);
  const stock = bay && moduleLoads(bayModule(s, slot)!);
  if (bay && stock != null) return Math.max(0, stock - (bay.loads ?? 0));
  const h = hardpoint(s, slot);
  const full = fullAmmo(s, slot);
  if (!h || full === null || h.ammo === null) return null;
  return Math.max(0, full - h.ammo);
}

/**
 * Whether a weapon fits a slot: hardpoint sizes must match exactly (SPEC §5.2). A pod's weapon is
 * built in, so nothing else goes there. A turret slot can't aim on its own, so it takes only
 * weapons that can go on a trigger (no point defense).
 */
export function fits(s: BehemothSnapshot, slot: string, weapon: WeaponId): boolean {
  const def = slotDef(s, slot);
  const w = WEAPONS[weapon];
  return def !== undefined && def.position !== 'trailer' && def.position !== 'deck' && w.size === def.size && allowedBindings(w, def).length > 0;
}

/** Whether the Behemoth already carries this weapon on some hardpoint, at any generation (a depot's sure pick of a size avoids it). */
export function onBoard(s: BehemothSnapshot, weapon: WeaponId): boolean {
  return s.hardpoints.some((h) => h.weapon === weapon);
}

/** Whether a hardpoint already has this weapon at this generation or a better one: nothing an install there would buy (the depot shows such an offer dimmed). */
export function hasAsGood(h: HardpointSnapshot | undefined, weapon: WeaponId, gen?: Gen): boolean {
  return h?.weapon === weapon && (gen ?? 1) <= (h.gen ?? 1);
}

/** The shell a main gun is loaded with: its choice, or its default. Null for an empty slot or a gun with no choice. */
export function shellOf(s: BehemothSnapshot, slot: string): ShellType | null {
  const h = hardpoint(s, slot);
  if (!h?.weapon) return null;
  return h.shell ?? shellsOf(WEAPONS[h.weapon])[0] ?? null;
}

/** What fires a hardpoint: its binding, or its weapon's default for the slot. Null for an empty slot. */
export function bindingOf(s: BehemothSnapshot, slot: string): Binding | null {
  const h = hardpoint(s, slot);
  const def = slotDef(s, slot);
  if (!h?.weapon || !def) return null;
  return h.binding ?? defaultBindingFor(WEAPONS[h.weapon], def);
}

/** Fire-control channels in use (weapons the player put on Auto; a turret on Auto takes two) and how many there are. */
export function channelsOf(s: BehemothSnapshot): { used: number; max: number } {
  let used = 0;
  for (const def of slotsOf(s)) {
    const h = hardpoint(s, def.id);
    const binding = bindingOf(s, def.id);
    if (h?.weapon && binding) used += channelCost(WEAPONS[h.weapon], def, binding);
  }
  return { used, max: fittedChassis(s).fireControl.channels };
}

/**
 * Whether the gun in a slot fires with its turret on Auto (SPEC §5.5 "The Dreadnought"): it shares
 * a ring whose main gun is bound to Auto, whatever its own binding (which applies again once the
 * turret is back on a trigger).
 */
export function firesWithTurret(s: BehemothSnapshot, slot: string): boolean {
  const def = slotDef(s, slot);
  const h = hardpoint(s, slot);
  if (!def?.ring || !h?.weapon || WEAPONS[h.weapon].triggerOnly) return false;
  const ring = turretRings(CHASSIS[s.chassis], s.addons.map((a) => a.id)).find((t) => t.id === def.ring);
  return ring !== undefined && ring.slot !== slot && bindingOf(s, ring.slot) === 'auto';
}

/** Everything with something to rearm, by slot or bay id (each a `rearm` of its own; `rearmAll` does them all). */
export function spentIds(s: BehemothSnapshot): string[] {
  const bays = [...(s.trailer?.bays.map((_, i) => bayId(i)) ?? []), ...(s.deck?.map((_, k) => deckId(k)) ?? [])];
  return [...new Set([...s.hardpoints.map((h) => h.slot), ...bays])].filter((id) => (ammoMissing(s, id) ?? 0) > 0);
}

/** What rearming one thing costs (`slot` must have something missing: `ammoMissing` > 0). */
function rearmPrice(s: BehemothSnapshot, slot: string): number {
  const missing = ammoMissing(s, slot)!;
  const bay = bayPart(s, slot);
  // A bunker's loads or a drone bay's drones.
  if (bay && !hardpoint(s, slot)) return DEPOT.rearmBase + Math.ceil(missing * (DEPOT_MODULES[bay.module].loadPrice ?? 0));
  return DEPOT.rearmBase + Math.ceil(missing * roundPrice(hardpoint(s, slot)!.weapon!));
}

/** Refills one thing (by slot or bay id) on `s`, in place. */
function rearm(s: BehemothSnapshot, slot: string): void {
  const bay = bayPart(s, slot);
  const full = bay && moduleLoads(bayModule(s, slot)!);
  if (bay && full != null) {
    bay.loads = full;
    return;
  }
  hardpoint(s, slot)!.ammo = fullAmmo(s, slot);
}

/** Salvage per round when rearming a weapon (a pod's comes from its module). */
function roundPrice(weapon: WeaponId): number {
  const sold = DEPOT_WEAPONS[weapon]?.roundPrice;
  if (sold !== undefined) return sold;
  const pod = Object.values(TRAILER_MODULES).find((m) => m.kind === 'pod' && m.weapon === weapon);
  return pod ? (DEPOT_MODULES[pod.id].roundPrice ?? 0) : 0;
}

/**
 * Salvage paid back for a part bought at `price` (SPEC §8.2): `DEPOT.resale` of it when whole,
 * scaled by the integrity the part (by component id) has left, so a wreck is worth nothing.
 */
function resale(s: BehemothSnapshot, id: string, price: number | undefined): number {
  const d = damageOf(s, id);
  const condition = d && d.max > 0 ? 1 - d.missing / d.max : 1;
  return Math.floor((price ?? 0) * DEPOT.resale * condition);
}

/** Resale value of the weapon in a slot, at its generation (0 for an empty slot or one depots don't sell, like a pod's launcher). */
function weaponResale(s: BehemothSnapshot, slot: string): number {
  const h = hardpoint(s, slot);
  return h?.weapon ? resale(s, slot, weaponPrice(h.weapon, h.gen)) : 0;
}

/**
 * Resale value of the module in a bay, by component id, and of its Drone rack, which goes with it (a pod's
 * launcher comes with it; a pod's condition is its hardpoint's).
 */
function moduleResale(s: BehemothSnapshot, id: string): number {
  const module = bayPart(s, id)?.module;
  return module ? resale(s, id, DEPOT_MODULES[module].price + modsSpent(s, id)) : 0;
}

/**
 * Resale value of an add-on and everything that comes off with it (a mount's weapon, the trailer's
 * modules). A mount has no integrity of its own: its condition is its hardpoint's.
 */
function addonResale(s: BehemothSnapshot, addon: AddonId): number {
  if (!addonPart(s, addon)) return 0;
  const slot = CHASSIS[s.chassis].addonMounts[addon]?.hardpoint;
  // A mount's mods go with it (they're filed under its slot, which has the add-on's id), and so do a tread set's.
  const weapon = slot ? weaponResale(s, slot.id) : 0;
  const modules = ADDONS[addon].kind === 'trailer' ? (s.trailer?.bays.reduce((sum, _, i) => sum + moduleResale(s, bayId(i)), 0) ?? 0) : 0;
  return resale(s, addon, (DEPOT_ADDONS[addon]?.price ?? 0) + modsSpent(s, addon)) + weapon + modules;
}

export interface Load {
  /** Tons installed, and what the treads are rated for (SPEC §5.3). */
  mass: number;
  capacity: number;
  /** What the drive feels: the mass less what a lift carries (the mass, on a hull without one). */
  felt: number;
  /** The lift's work at the reactor's current integrity (nothing, on a hull without one). */
  lift: Lift;
  /** Cruise speed with this load and the current tread integrity. */
  cruise: number;
}

/**
 * The Behemoth's load and the cruise speed it gives, worked out exactly as in battle. To preview
 * an action, pass the snapshot `applyAction` returns.
 */
export function loadOf(s: BehemothSnapshot): Load {
  const b = restoreBehemoth(s, 0, 0);
  return { mass: loadMass(b), capacity: massCapacity(b), felt: feltLoad(b), lift: liftOf(b), cruise: speedLimits(b).cruise };
}

/**
 * What the next action bought at this depot costs: `DEPOT.actionPrice`, and `DEPOT.actionPriceStep`
 * more for each already bought here (SPEC §8.2). It counts purchases, not actions held, so a
 * trade-in never makes it cheaper.
 */
export function actionPrice(depot: DepotState): number {
  return DEPOT.actionPrice + DEPOT.actionPriceStep * (depot.bought ?? 0);
}

/** What an action would cost, or why it can't be done. */
export function quote(run: RunState, action: DepotAction): Quote {
  const depot = run.depot;
  if (!depot) return { ok: false, reason: 'No depot' };
  const s = run.behemoth;
  const no = (reason: string): Quote => ({ ok: false, reason });
  // Taking parts off pays out and takes no action, even with none left.
  const payout = (back: number): Quote => ({ ok: true, salvage: back > 0 ? -back : 0, actions: 0 });
  let salvage: number;
  /** Salvage per point, for the repairs that can be done partway. */
  let partialRate: number | null = null;

  switch (action.kind) {
    case 'trade':
      return depot.actions < 1 ? no('No actions left') : { ok: true, salvage: -DEPOT.actionSalvage, actions: 1 };
    case 'buyAction': {
      const price = actionPrice(depot);
      return run.salvage < price ? no('Not enough salvage') : { ok: true, salvage: price, actions: 0 };
    }
    case 'borrow': {
      const offer = depot.trial;
      if (!offer || offer.taken) return no('Not offered');
      if (run.loan) return no('One on loan');
      if (!fits(s, action.slot, offer.weapon)) return no('Wrong size');
      return { ok: true, salvage: 0, actions: 0 };
    }
    case 'returnLoan':
      return run.loan ? { ok: true, salvage: 0, actions: 0 } : no('Nothing on loan');
    case 'keepLoan': {
      if (!run.loan) return no('Nothing on loan');
      if (!loanPassed(run)) return no('Trial not passed');
      const price = keepPrice(s, run.loan);
      return run.salvage < price ? no('Not enough salvage') : { ok: true, salvage: price, actions: 0 };
    }
    case 'bind': {
      const h = hardpoint(s, action.slot);
      const def = slotDef(s, action.slot);
      if (!h?.weapon || !def) return no('Empty');
      const w = WEAPONS[h.weapon];
      if (!allowedBindings(w, def).includes(action.binding)) return no('Not allowed');
      // Only the keys the fitted fire control offers (SPEC §5.6).
      if (isFireKey(action.binding) && !fireKeysOf(fittedChassis(s)).includes(action.binding)) return no('No fire key');
      if (bindingOf(s, action.slot) === action.binding) return no('Set');
      const ch = channelsOf(s);
      if (ch.used + channelCost(w, def, action.binding) > ch.max) return no('No channel');
      return { ok: true, salvage: 0, actions: 0 };
    }
    case 'shell': {
      const h = hardpoint(s, action.slot);
      if (!h?.weapon) return no('Empty');
      if (!shellsOf(WEAPONS[h.weapon]).includes(action.shell)) return no('Not allowed');
      if (shellOf(s, action.slot) === action.shell) return no('Set');
      return { ok: true, salvage: 0, actions: 0 };
    }
    case 'remove': {
      const h = hardpoint(s, action.slot);
      if (!h?.weapon) return no('Empty');
      if (run.loan?.slot === action.slot) return no('On loan');
      const position = slotDef(s, action.slot)?.position;
      if (position === 'trailer' || position === 'deck') return no('Built in');
      return payout(weaponResale(s, action.slot));
    }
    case 'removeModule': {
      if (!bayPart(s, bayKey(action.bay))) return no('Empty');
      return payout(moduleResale(s, bayKey(action.bay)));
    }
    case 'installModule': {
      const item = depot.modules[action.stock];
      if (!item || item.sold) return no('Sold');
      const id = bayKey(action.bay);
      if (bayIndex(id) !== null && !trailerDef(s)) return no('No trailer');
      if (!hasBay(s, id)) return no('No such bay');
      salvage = DEPOT_MODULES[item.module].price - moduleResale(s, id);
      break;
    }
    case 'removeAddon': {
      if (!addonPart(s, action.addon)) return no('Not fitted');
      if (builtIn(s, action.addon)) return no('Built in');
      if (run.loan && CHASSIS[s.chassis].addonMounts[action.addon]?.hardpoint?.id === run.loan.slot) return no('On loan');
      return payout(addonResale(s, action.addon));
    }
    case 'installAddon': {
      const item = depot.addons[action.stock];
      if (!item || item.sold) return no('Sold');
      if (!CHASSIS[s.chassis].addonMounts[item.addon]) return no("Doesn't fit");
      if (addonPart(s, item.addon)) return no('Fitted');
      salvage = DEPOT_ADDONS[item.addon]?.price ?? 0;
      // A bigger trailer takes over from the one in tow: its modules move across, and the old
      // frame's resale comes off the price.
      const def = ADDONS[item.addon];
      const towed = trailerDef(s);
      if (def.kind === 'trailer' && towed) {
        if (def.bays.length <= towed.bays.length) return no('No bigger');
        salvage -= resale(s, towed.id, DEPOT_ADDONS[towed.id]?.price);
      }
      break;
    }
    case 'repair': {
      // One of the hull's own drive sets: its whole area, the flat fee once and the treads' rate over every set.
      const area = areaOf(s, action.component);
      if (area) {
        const missing = areaMissing(area);
        if (missing <= 0) return no('Undamaged');
        salvage = DEPOT.repairBase + Math.ceil(missing * DEPOT.perHp.treads);
        partialRate = DEPOT.perHp.treads;
        break;
      }
      const d = damageOf(s, action.component);
      if (!d) return no('No such part');
      const h = hardpoint(s, action.component);
      if (h && !h.weapon) return no('Empty');
      if (d.missing <= 0) return no('Undamaged');
      const addon = addonPart(s, action.component);
      const kind = addon && ADDONS[addon.id].kind;
      const rate =
        h || bayPart(s, action.component)
          ? DEPOT.perHp.hardpoint
          : addon
            ? DEPOT.perHp[kind === 'treads' ? 'treads' : kind === 'trailer' ? 'frame' : kind === 'panels' || kind === 'ecm' ? kind : 'plow']
            : DEPOT.perHp[action.component as CoreComponent];
      const destroyed = h !== undefined && h.hp <= 0;
      salvage = DEPOT.repairBase + Math.ceil(d.missing * rate) + (destroyed ? DEPOT.reactivate : 0);
      // The outboard treads go partway, as the drive does.
      if (kind === 'treads') partialRate = rate;
      break;
    }
    case 'repairArmor': {
      const missing = armorMissing(s);
      if (missing <= 0) return no('Undamaged');
      salvage = DEPOT.repairBase + Math.ceil(missing * DEPOT.perHp.armor);
      partialRate = DEPOT.perHp.armor;
      break;
    }
    case 'rearm': {
      const missing = ammoMissing(s, action.slot);
      if (missing === null) return no('No ammo');
      if (missing <= 0) return no('Full');
      salvage = rearmPrice(s, action.slot);
      break;
    }
    case 'rearmAll': {
      // Each thing at its own price, fee and all: one action instead of one each.
      const ids = spentIds(s);
      if (ids.length === 0) return no('Full');
      salvage = ids.reduce((sum, id) => sum + rearmPrice(s, id), 0);
      break;
    }
    case 'installGrade': {
      if ('armor' in action) {
        const item = depot.armorOffer;
        if (!item || item.sold) return no('Sold');
        const refused = armorRefusal(s.armorFit, item.gen, item.kind);
        if (refused) return no(refused);
        salvage = armorPrice(item.gen, item.kind) - armorResale(s);
        break;
      }
      const item = depot.grades[action.stock];
      if (!item || item.sold) return no('Sold');
      const fitted = s.grades[item.component] ?? 1;
      if (item.gen <= fitted) return no(`Gen ${fitted} fitted`);
      salvage = DEPOT_GRADES[item.component][item.gen].price - coreResale(s, item.component);
      break;
    }
    case 'mod': {
      if (!tracksOf(s, action.part).includes(action.track)) return no("Doesn't apply");
      const level = s.mods[action.part]?.[action.track] ?? 0;
      if (level >= trackMax(action.track, DEPOT.maxModLevel)) return no('Maxed');
      // A mount's own traverse: nothing to speed up while it carries a weapon that doesn't turn, unless
      // the hull has no turret ring (the Lance's): there the mount lays even that gun, at a rate the mod speeds.
      const h = hardpoint(s, action.part);
      const lays = CHASSIS[s.chassis].turrets.length === 0;
      if (action.track === 'traverse' && partKind(s, action.part) === 'mount' && h?.weapon && WEAPONS[h.weapon].traverseDegPerSec <= 0 && !lays) return no('Fixed weapon');
      salvage = DEPOT_TRACKS[action.track][level]!;
      break;
    }
    case 'install': {
      const item = depot.stock[action.stock];
      if (!item || item.sold) return no('Sold');
      if (!slotDef(s, action.slot)) return no('No such slot');
      if (run.loan?.slot === action.slot) return no('On loan');
      if (!fits(s, action.slot, item.weapon)) return no('Wrong size');
      // Swapping a weapon for its twin (or for an older make of it) buys nothing a repair and rearm don't, for far more.
      if (hasAsGood(hardpoint(s, action.slot), item.weapon, item.gen)) return no('Fitted');
      salvage = weaponPrice(item.weapon, item.gen) - weaponResale(s, action.slot);
      break;
    }
  }
  if (depot.actions < 1) return no('No actions left');
  if (run.salvage < salvage) {
    // The drive, the outboard treads, and armor can be patched partway with whatever salvage is left.
    const points = partialRate === null ? 0 : Math.floor((run.salvage - DEPOT.repairBase) / partialRate);
    if (points < 1) return no('Not enough salvage');
    return { ok: true, salvage: DEPOT.repairBase + Math.ceil(points * partialRate!), actions: 1, partial: points };
  }
  return { ok: true, salvage, actions: 1 };
}

/** Carries out an action; returns the run unchanged if it can't be done. */
export function applyAction(run: RunState, action: DepotAction): RunState {
  const q = quote(run, action);
  if (!q.ok || !run.depot) return run;
  const s: BehemothSnapshot = structuredClone(run.behemoth);
  const depot: DepotState = structuredClone(run.depot);
  let loan = run.loan;
  depot.actions -= q.actions;
  const c = fittedChassis(s);

  switch (action.kind) {
    case 'trade':
      break;
    case 'buyAction':
      depot.actions += 1;
      depot.bought = (depot.bought ?? 0) + 1;
      break;
    case 'bind': {
      const h = hardpoint(s, action.slot)!;
      h.binding = action.binding === defaultBindingFor(WEAPONS[h.weapon!], slotDef(s, action.slot)!) ? null : action.binding;
      break;
    }
    case 'shell': {
      const h = hardpoint(s, action.slot)!;
      h.shell = action.shell === shellsOf(WEAPONS[h.weapon!])[0] ? null : action.shell;
      break;
    }
    case 'remove': {
      const h = hardpoint(s, action.slot)!;
      h.weapon = null;
      h.ammo = null;
      h.binding = null;
      h.shell = null;
      delete h.gen;
      break;
    }
    case 'repair': {
      const area = areaOf(s, action.component);
      if (area) {
        // Every set in the area; partway, each gets back the same share of what it's missing.
        const missing = areaMissing(area);
        for (const d of area.sets) {
          const hp = q.partial === undefined ? d.def.hp : d.hp + (Math.max(0, d.def.hp - d.hp) * q.partial) / missing;
          setDriveHp(s, d.index, Math.min(d.def.hp, hp));
        }
      } else if (q.partial !== undefined) {
        // Only the outboard treads repair partway besides the drive.
        const part = addonPart(s, action.component)!;
        const def = addonDef(s, part.id);
        if (hasIntegrity(def)) part.hp = Math.min(def.hp, (part.hp ?? 0) + q.partial);
      } else if (action.component === 'sensors') s.sensors = c.sensorsHp;
      else if (action.component === 'fireControl') s.fireControl = c.fireControl.hp;
      else if (action.component === 'magazine') s.magazine = c.magazine.hp;
      else if (action.component === 'reactor') s.reactor = c.reactor.hp;
      else if (hardpoint(s, action.component)) hardpoint(s, action.component)!.hp = slotDef(s, action.component)!.hp;
      else if (bayPart(s, action.component)) {
        const bay = bayPart(s, action.component)!;
        bay.hp = TRAILER_MODULES[bay.module].hp;
      } else {
        const part = addonPart(s, action.component)!;
        const def = addonDef(s, part.id);
        part.hp = hasIntegrity(def) ? def.hp : null;
      }
      break;
    }
    case 'installAddon': {
      const item = depot.addons[action.stock]!;
      item.sold = true;
      const def = addonDef(s, item.addon);
      const towed = def.kind === 'trailer' ? trailerDef(s) : null;
      if (def.kind === 'trailer' && towed) {
        // The new frame arrives whole and takes the old one's place; its modules move across, bay for bay.
        const at = s.addons.findIndex((a) => a.id === towed.id);
        s.addons[at] = { id: def.id, hp: def.hp };
        s.trailer = { armor: def.armor, bays: def.bays.map((_, i) => s.trailer?.bays[i] ?? null) };
        break;
      }
      s.addons.push({ id: def.id, hp: hasIntegrity(def) ? def.hp : null });
      const slot = c.addonMounts[def.id]?.hardpoint;
      if (slot) s.hardpoints.push({ slot: slot.id, weapon: null, hp: slot.hp, ammo: null, binding: null, shell: null });
      if (def.kind === 'trailer') s.trailer = { armor: def.armor, bays: def.bays.map(() => null) };
      break;
    }
    case 'removeAddon': {
      s.addons = s.addons.filter((a) => a.id !== action.addon);
      const slot = c.addonMounts[action.addon]?.hardpoint;
      if (slot) s.hardpoints = s.hardpoints.filter((h) => h.slot !== slot.id);
      // Its mods go with it: a mount's are under its slot (the same id), a tread set's under its own.
      delete s.mods[action.addon];
      if (ADDONS[action.addon].kind === 'trailer') {
        s.trailer?.bays.forEach((_, i) => clearBay(s, bayId(i)));
        s.trailer = null;
      }
      break;
    }
    case 'installModule': {
      const item = depot.modules[action.stock]!;
      item.sold = true;
      const id = bayKey(action.bay);
      // The old module goes first, and its Drone rack with it.
      clearBay(s, id);
      const def = fitModule(c, s.mods, id, item.module);
      setBay(s, id, { module: def.id, hp: def.kind === 'pod' ? null : def.hp, loads: moduleLoads(def) });
      // A pod arrives with its launcher loaded.
      if (def.kind === 'pod') s.hardpoints.push({ slot: id, weapon: def.weapon, hp: def.hp, ammo: WEAPONS[def.weapon].ammo ?? null, binding: null, shell: null });
      break;
    }
    case 'removeModule':
      clearBay(s, bayKey(action.bay));
      break;
    case 'repairArmor': {
      // Partway, every zone (and the trailer) gets back the same share of what it's missing.
      const share = q.partial === undefined ? 1 : q.partial / armorMissing(s);
      const plate = (hp: number, max: number) => (share >= 1 ? max : hp + Math.max(0, max - hp) * share);
      for (const arc of ARMOR_ARCS) s.armor[arc] = plate(s.armor[arc], c.armor[arc]);
      const t = trailerDef(s);
      if (t && s.trailer) s.trailer.armor = plate(s.trailer.armor, t.armor);
      break;
    }
    case 'rearm':
      rearm(s, action.slot);
      break;
    case 'rearmAll':
      for (const id of spentIds(s)) rearm(s, id);
      break;
    case 'install': {
      const item = depot.stock[action.stock]!;
      item.sold = true;
      fitWeapon(s, action.slot, item.weapon, item.gen);
      break;
    }
    case 'borrow':
      depot.trial!.taken = true;
      loan = lendWeapon(s, action.slot, depot.trial!.weapon);
      break;
    case 'returnLoan':
      // Back on offer, if this is the depot that lent it.
      if (depot.trial?.weapon === loan!.weapon) depot.trial.taken = false;
      refitHeld(s, loan!);
      loan = null;
      break;
    case 'keepLoan':
      loan = null;
      break;
    case 'installGrade': {
      if ('armor' in action) {
        const item = depot.armorOffer!;
        item.sold = true;
        // The new armor arrives whole, of its own kind (plain gives a kind up); every zone's Plate went with
        // the old one (the trailer's armor is not a zone).
        s.armorFit = { gen: item.gen, ...(item.kind ? { kind: item.kind } : {}) };
        for (const part of ARMOR_PARTS) delete s.mods[part];
        const max = fittedChassis(s).armor;
        for (const arc of ARMOR_ARCS) s.armor[arc] = max[arc];
        break;
      }
      const item = depot.grades[action.stock]!;
      item.sold = true;
      // The new part arrives whole; the old one's mods went with it. Add-on tread sets run the
      // treads' grade too: each keeps the share of integrity it had. A magazine's new room arrives
      // full: every weapon it feeds keeps its rounds and takes on the difference.
      const sets = s.addons.filter((a) => ADDONS[a.id].kind === 'treads' && a.hp !== null).map((a) => ({ a, before: addonDef(s, a.id) }));
      const room = s.hardpoints.map((h) => fullAmmo(s, h.slot));
      s.grades[item.component] = item.gen;
      delete s.mods[item.component];
      s[item.component] = coreMax(fittedChassis(s), item.component);
      // The chassis' other drive sets are the same running gear: they arrive whole too.
      if (item.component === 'treads' && s.drive) s.drive = ownDrive(s).slice(1).map((d) => d.def.hp);
      for (const { a, before } of sets) {
        const after = addonDef(s, a.id);
        if (before.kind === 'treads' && after.kind === 'treads' && before.hp > 0) a.hp = (a.hp! * after.hp) / before.hp;
      }
      s.hardpoints.forEach((h, i) => {
        const now = fullAmmo(s, h.slot);
        if (h.ammo !== null && now !== null) h.ammo = Math.min(now, h.ammo + now - (room[i] ?? now));
      });
      break;
    }
    case 'mod':
      raiseMod(s, action.part, action.track);
      break;
  }
  return { ...run, salvage: run.salvage - q.salvage, behemoth: s, depot, ...(loan === run.loan ? {} : { loan }) };
}

/** Fits a weapon (at a generation; missing = Gen 1) on a slot of `s`, in place, over whatever is there. */
function fitWeapon(s: BehemothSnapshot, slot: string, weapon: WeaponId, gen?: Gen): void {
  const h = hardpoint(s, slot)!;
  const def = slotDef(s, slot)!;
  // A turret that may go on Auto keeps it across a swap, if the new gun and the channels allow (SPEC §5.5).
  const keep = def.autoChannels !== undefined && h.weapon !== null && h.binding === 'auto';
  // A new weapon arrives in working order with a full load (its generation's), on its default trigger.
  const w = weaponAt(weapon, gen);
  h.weapon = weapon;
  if (gen !== undefined && gen > 1) h.gen = gen;
  else delete h.gen;
  h.hp = def.hp;
  h.ammo = fullAmmo(s, slot);
  h.binding = null;
  h.shell = null;
  if (keep && allowedBindings(w, def).includes('auto')) {
    const ch = channelsOf(s);
    if (ch.used + channelCost(w, def, 'auto') <= ch.max) h.binding = 'auto';
  }
}

/** Lends a weapon, at Gen 1, on a slot of `s`, in place: what was there is held, its generation with it. */
export function lendWeapon(s: BehemothSnapshot, slot: string, weapon: WeaponId): Loan {
  const held = { ...hardpoint(s, slot)! };
  fitWeapon(s, slot, weapon);
  return { weapon, slot, held };
}

/** What the depot held goes back on its slot of `s`, in place, as it was. */
function refitHeld(s: BehemothSnapshot, loan: Loan): void {
  const h = hardpoint(s, loan.slot);
  if (!h) return;
  delete h.gen;
  Object.assign(h, loan.held);
}

/** What keeping a lent weapon costs: its share of the price, less what the one held for it sells for (it can pay out). The depot's warning before it goes back says it too. */
export function keepPrice(s: BehemothSnapshot, loan: Loan): number {
  const { weapon, hp, gen } = loan.held;
  const max = slotDef(s, loan.slot)?.hp ?? hp;
  const back = weapon ? Math.floor(weaponPrice(weapon, gen) * DEPOT.resale * Math.min(1, hp / max)) : 0;
  return Math.ceil(weaponPrice(loan.weapon) * DEPOT.trialPrice) - back;
}

/** The run rolling out: a lent weapon whose trial is passed goes back; one still on trial stays. */
export function settleLoan(run: RunState): RunState {
  if (!run.loan || !loanPassed(run)) return run;
  const behemoth = structuredClone(run.behemoth);
  refitHeld(behemoth, run.loan);
  return { ...run, behemoth, loan: null };
}

/**
 * One more level of a mod track on a part of `s` (in place), whatever its cap: the depot checks
 * the cap before it sells one (`quote`), and an event may go a level past it (`modRoom`). The part
 * keeps the share of integrity it had: a wreck stays a wreck. A Drone rack's level comes with its drone.
 */
export function raiseMod(s: BehemothSnapshot, part: string, track: TrackId): void {
  const before = partMax(s, fittedChassis(s), part);
  // The treads' mods go on every one of the chassis' own drive sets.
  const sets = part === 'treads' && s.drive ? ownDrive(s) : [];
  s.mods[part] = { ...s.mods[part], [track]: (s.mods[part]?.[track] ?? 0) + 1 };
  // A Drone rack's level brings its drone: a bay short of drones is still short by as many.
  const bay = track === 'rack' ? bayPart(s, part) : null;
  if (bay) bay.loads = (bay.loads ?? 0) + TRACKS.rack.per;
  const after = partMax(s, fittedChassis(s), part);
  if (before && after && after !== before) scaleHp(s, part, after / before);
  if (sets.length > 0) s.drive = ownDrive(s).slice(1).map((d, i) => (sets[i + 1]!.def.hp > 0 ? (sets[i + 1]!.hp * d.def.hp) / sets[i + 1]!.def.hp : d.hp));
}

/**
 * Levels a mod track on a part can still take, counting `over` levels past the depot's cap (an
 * event's find, `EVENTS.overLimit`); 0 when the track doesn't go on the part at all.
 */
export function modRoom(s: BehemothSnapshot, part: string, track: TrackId, over = 0): number {
  if (!tracksOf(s, part).includes(track)) return 0;
  return Math.max(0, trackLimit(track, DEPOT.maxModLevel, over) - (s.mods[part]?.[track] ?? 0));
}

/**
 * A part's integrity (or armor) at full on a fitted chassis: core components, hardpoint slots,
 * armor zones, and add-ons with integrity of their own (as `s` has them upgraded).
 */
function partMax(s: BehemothSnapshot, c: ChassisDef, id: string): number | null {
  if (isCore(id)) return coreMax(c, id);
  const addon = addonPart(s, id);
  const def = addon && addonDef(s, addon.id);
  if (def && hasIntegrity(def)) return def.hp;
  // A shared front plate: both halves are the same size, so either gives the ratio.
  const arc = armorArcsOf(id)[0];
  if (arc) return c.armor[arc];
  const slot = c.hardpoints.find((h) => h.id === id) ?? Object.values(c.addonMounts).find((m) => m?.hardpoint?.id === id)?.hardpoint;
  return slot?.hp ?? null;
}

function scaleHp(s: BehemothSnapshot, id: string, k: number): void {
  if (isCore(id)) s[id] *= k;
  for (const arc of armorArcsOf(id)) s.armor[arc] *= k;
  const h = hardpoint(s, id);
  if (h) h.hp *= k;
  const addon = addonPart(s, id);
  if (addon && addon.hp !== null) addon.hp *= k;
}

/** Puts a module in a bay (a trailer's or a deck bay, by component id), in place. */
function setBay(s: BehemothSnapshot, id: string, bay: BaySnapshot | null): void {
  const i = bayIndex(id);
  if (i !== null) {
    if (s.trailer) s.trailer.bays[i] = bay;
    return;
  }
  const k = deckIndex(id);
  if (k === null) return;
  // A snapshot without its deck bays (an older save) has them all empty.
  const deck = s.deck ?? (CHASSIS[s.chassis].deckBays ?? []).map(() => null);
  deck[k] = bay;
  s.deck = deck;
}

/** Empties a bay, by component id (a pod's hardpoint goes with it, and a drone bay's Drone rack). */
function clearBay(s: BehemothSnapshot, id: string): void {
  setBay(s, id, null);
  s.hardpoints = s.hardpoints.filter((h) => h.slot !== id);
  delete s.mods[id];
}
