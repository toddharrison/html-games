import { ADDONS, type AddonId } from '../content/addons';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_DIFFICULTY, type DifficultyId } from '../content/difficulties';
import type { DirectiveId } from '../content/directives';
import { DEPOT_WEAPONS } from '../content/depot';
import { DEPOT } from '../content/tuning';
import { TRAILER_MODULES, type ModuleId } from '../content/trailer';
import { ARMOR_KINDS, ARMOR_PARTS, GRADES, trackMax, TRACKS, type Gen, type TrackId, type Upgrades } from '../content/upgrades';
import { firstGen, gensOf } from '../content/weaponGens';
import { BINDINGS, SHELL_TYPES, shellsOf, WEAPONS, type Binding, type ShellType, type WeaponId } from '../content/weapons';
import { allowedBindings, bayId, bayIndex, createBehemoth, deckId, deckIndex, defaultBindingFor, type BehemothState } from './behemoth';
import { channelsOf, fits, fullAmmo, lendWeapon, slotsOf, tracksOf } from './depot';
import { advanceTrial } from './trials';
import { newRun, snapshotBehemoth, type BehemothSnapshot, type RunState } from './run';
import { setRivers } from './sectorMap';
import { CORE_COMPONENTS } from './upgrades';

/**
 * A practice run's Behemoth, from the practice URL params (`config.ts`) as plain strings. The
 * battle (`BootScene`) and the dev console's mission builder both build it here, so what the
 * builder shows is what the run gets. Unknown ids are dropped (a name every object inherits, `constructor`, among them).
 */
export interface PracticeLoadout {
  chassis?: ChassisId;
  addons: readonly string[];
  /** Trailer bays, front first (null = empty); null for no `?trailer=`. */
  bays: readonly (string | null)[] | null;
  /** The hull's deck bays, first first (null = empty); null or missing for the hull's own (no `?deck=`). */
  deck?: readonly (string | null)[] | null;
  /** Weapon per slot id; `-` empties the slot. */
  weapons: Readonly<Record<string, string>>;
  /** The generation of the weapon in a slot, by slot id (SPEC §8.2a); one it doesn't come in, or none, is its first. Missing: every weapon at its first. */
  gens?: Readonly<Record<string, string>>;
  shells: Readonly<Record<string, string>>;
  /** Binding per slot id, in the URL's order; a slot not named keeps what the build gave it. */
  bindings?: Readonly<Record<string, string>>;
  grades: Readonly<Record<string, string>>;
  mods: Readonly<Record<string, string>>;
  /** The armor's kind (SPEC §5.7: `faceHardened`, `reactive`, `ablative`), at the grade `grades` gives it; missing or unknown: composite. */
  armor?: string;
}

/**
 * Practice mounts come with a gun each: an autocannon left, a rotary gun right, a heavy cannon on
 * the dorsal ring and in a twin turret's second mount, and a flak cannon on the coax.
 */
const PRACTICE_MOUNT_GUNS: Readonly<Record<string, WeaponId>> = { sponsonL: 'autocannon', sponsonR: 'rotaryGun', dorsalRing: 'heavyCannon', twinTurret: 'heavyCannon', coax: 'flakCannon' };

/** What `newRun` builds the practice Behemoth from. */
function resolve(l: PracticeLoadout) {
  let addons = l.addons.filter((id): id is AddonId => Object.hasOwn(ADDONS, id));
  const bays = l.bays?.map(module) ?? [];
  // `?trailer=` tows the smallest trailer with a bay for everything listed.
  if (l.bays) addons = [...addons.filter((id) => ADDONS[id].kind !== 'trailer'), bays.length > 3 ? 'superTrailer' : bays.length > 2 ? 'heavyTrailer' : 'trailer'];
  const picked = Object.fromEntries(Object.entries(l.weapons).filter(([, id]) => Object.hasOwn(WEAPONS, id))) as Record<string, WeaponId>;
  const chassis = l.chassis ?? 'class2';
  // `?deck=` fills the hull's deck bays in order (a bay it doesn't name is empty); without it, the hull's own.
  const deck = l.deck ? (CHASSIS[chassis].deckBays ?? []).map((_, i) => module(l.deck![i] ?? null)) : undefined;
  const upgrades = practiceUpgrades(l.grades, l.mods, l.armor);
  // The hull with no upgrades, to ask which tracks each of its parts takes.
  if (Object.keys(upgrades.mods).length > 0) dropStrayTracks(upgrades, snapshotBehemoth(createBehemoth(CHASSIS[chassis], {}, 0, 0, addons, bays, { grades: {}, mods: {} }, deck)));
  return { chassis, addons, guns: { ...PRACTICE_MOUNT_GUNS, ...picked }, bays, upgrades, deck };
}

/**
 * A track its part doesn't take on this hull (`tracksOf`, as the depot sells them: Traverse on the
 * reactor, Plate on a mount) is dropped, so it neither weighs nor is carried. A part this hull doesn't
 * have (another hull's mount, an add-on not fitted) is kept as written, as it always was; but a bay's
 * Drone rack belongs to the drone module in it, so one on a bay without one (empty, another module, or
 * a bay the hull doesn't have) is dropped, as the depot drops it with the module.
 */
function dropStrayTracks(u: Upgrades, hull: BehemothSnapshot): void {
  for (const [part, tracks] of Object.entries(u.mods)) {
    const takes = tracksOf(hull, part);
    if (takes.length === 0 && bayIndex(part) === null && deckIndex(part) === null) continue;
    const kept = Object.fromEntries(Object.entries(tracks ?? {}).filter(([track]) => takes.includes(track as TrackId)));
    if (Object.keys(kept).length > 0) u.mods[part] = kept;
    else delete u.mods[part];
  }
}

/** A module id from the URL, or null for an empty bay or an unknown id. */
function module(id: string | null): ModuleId | null {
  return id !== null && Object.hasOwn(TRAILER_MODULES, id) ? (id as ModuleId) : null;
}

/** `-` empties a slot (the chassis' own loadout fills every slot otherwise); then the generations, the shells, and the bindings. */
function finish(b: BehemothSnapshot, l: PracticeLoadout): BehemothSnapshot {
  for (const h of b.hardpoints) {
    if (l.weapons[h.slot] === '-') Object.assign(h, { weapon: null, ammo: null, shell: null, binding: null });
  }
  applyGens(b, l.gens ?? {});
  applyShells(b, l.shells);
  applyBindings(b, l.bindings ?? {});
  return b;
}

/**
 * A new practice run with this Behemoth. `rivers` (`?maprivers`): its map with a river battle on every
 * node that may have one, or on none; missing, as the map draws them.
 */
export function practiceRun(
  seed: number,
  l: PracticeLoadout,
  opts: { directive?: DirectiveId; difficulty?: DifficultyId; sectors?: number; rivers?: 'all' | 'none' } = {},
): RunState {
  const r = resolve(l);
  const run = newRun(seed, r.chassis, r.addons, r.guns, r.bays, r.upgrades, opts.directive, opts.difficulty ?? DEFAULT_DIFFICULTY, opts.sectors, r.deck);
  if (opts.rivers) setRivers(run.map, opts.rivers);
  finish(run.behemoth, l);
  return run;
}

/**
 * A practice run with one weapon's field trial still open (SPEC §9.2) and every other weapon for sale.
 * `have`: what is counted toward it so far, with the weapon already on loan, on the first slot it
 * fits (its need or more: passed, to be kept or handed back). Null: for a depot to offer.
 */
export function practiceTrial(run: RunState, weapon: WeaponId, have: number | null): RunState {
  const others = (Object.keys(DEPOT_WEAPONS) as WeaponId[]).filter((id) => id !== weapon);
  const arsenal = advanceTrial({ open: others, progress: {} }, weapon, have ?? 0);
  if (have === null) return { ...run, arsenal };
  const behemoth = structuredClone(run.behemoth);
  const slot = behemoth.hardpoints.find((h) => fits(behemoth, h.slot, weapon))?.slot;
  return slot ? { ...run, arsenal, behemoth, loan: lendWeapon(behemoth, slot, weapon) } : { ...run, arsenal };
}

/**
 * `?drift` (seconds, SPEC §5.5): the battle's hull drifts this much in place of its own, if it has a
 * drift in its data (`ChassisDef.drift`, the Skimmer); any other hull, and no param, as it is. The
 * chassis is replaced, never changed: unfitted, it is the content table's own.
 */
export function practiceDrift(b: BehemothState, drift: number | undefined): void {
  if (drift !== undefined && b.chassis.drift !== undefined) b.chassis = { ...b.chassis, drift };
}

/** The practice Behemoth alone (no run, no map): for the builder's slot lists and load readout. */
export function practiceBehemoth(l: PracticeLoadout): BehemothSnapshot {
  const r = resolve(l);
  const chassis = CHASSIS[r.chassis];
  const loadout = Object.fromEntries(Object.entries({ ...chassis.loadout, ...r.guns }).map(([slot, id]) => [slot, WEAPONS[id]]));
  return finish(snapshotBehemoth(createBehemoth(chassis, loadout, 0, 0, r.addons, r.bays, r.upgrades, r.deck)), l);
}

/**
 * Weapons at the generations asked for (SPEC §8.2a), each with its generation's full load (`fullAmmo`); a generation
 * the slot's weapon doesn't come in (or its first) leaves it at its first. Pods' launchers have none.
 */
function applyGens(b: BehemothSnapshot, gens: Readonly<Record<string, string>>): void {
  for (const [slot, text] of Object.entries(gens)) {
    const h = b.hardpoints.find((hp) => hp.slot === slot);
    const gen = Number(text) as Gen;
    if (!h?.weapon || gen <= firstGen(h.weapon) || !gensOf(h.weapon).includes(gen)) continue;
    h.gen = gen;
    h.ammo = fullAmmo(b, slot);
  }
}

/** Main guns loaded with the shells asked for; ones a gun can't take are ignored. */
function applyShells(b: BehemothSnapshot, shells: Readonly<Record<string, string>>): void {
  for (const [slot, shell] of Object.entries(shells)) {
    const h = b.hardpoints.find((hp) => hp.slot === slot);
    if (h?.weapon && Object.hasOwn(SHELL_TYPES, shell) && shellsOf(WEAPONS[h.weapon]).includes(shell as ShellType)) h.shell = shell as ShellType;
  }
}

/**
 * Weapons bound as asked, as the depot binds them (SPEC §5.2): only to a binding the slot allows,
 * only while fire control's channels hold, and stored as null when it's the default. Everything not
 * asking for Auto goes first, so taking a weapon off Auto makes room; then the Auto ones in the order
 * asked, each kept only if it fits. Unknown slots and bindings, and empty slots, are dropped. A fire
 * key is kept whether or not the fitted fire control offers it: one it doesn't offer fires on the
 * weapon's default trigger in battle (`firingBinding`), as a survivor's would.
 */
export function applyBindings(b: BehemothSnapshot, bindings: Readonly<Record<string, string>>): void {
  const asked = Object.entries(bindings).filter((e): e is [string, Binding] => (BINDINGS as readonly string[]).includes(e[1]));
  for (const [slot, binding] of [...asked.filter(([, x]) => x !== 'auto'), ...asked.filter(([, x]) => x === 'auto')]) {
    const h = b.hardpoints.find((hp) => hp.slot === slot);
    const def = slotsOf(b).find((d) => d.id === slot);
    if (!h?.weapon || !def) continue;
    const w = WEAPONS[h.weapon];
    if (!allowedBindings(w, def).includes(binding)) continue;
    const was = h.binding;
    h.binding = binding === defaultBindingFor(w, def) ? null : binding;
    const ch = channelsOf(b);
    if (ch.used > ch.max) h.binding = was;
  }
}

/**
 * Every part a mod goes on, on some hull (SPEC §5.6; `partKind`, sim/depot.ts): the core components, the
 * armor's parts, every hull's own mounts and those its add-ons bring, the add-ons that are tread sets
 * or plows, and every trailer bay and deck bay (a drone module in one takes the Drone rack). A trailer's
 * or a deck bay's pod takes none.
 */
const MOD_PARTS: ReadonlySet<string> = new Set([
  ...CORE_COMPONENTS,
  ...ARMOR_PARTS,
  ...Object.values(CHASSIS).flatMap((c) =>
    [...c.hardpoints, ...Object.values(c.addonMounts).flatMap((m) => m?.hardpoint ?? [])].filter((h) => h.position !== 'trailer' && h.position !== 'deck').map((h) => h.id),
  ),
  ...(Object.keys(ADDONS) as AddonId[]).filter((id) => ADDONS[id].kind === 'treads' || ADDONS[id].kind === 'plow'),
  ...Object.values(ADDONS).flatMap((a) => (a.kind === 'trailer' ? a.bays.map((_, i) => bayId(i)) : [])),
  ...Object.values(CHASSIS).flatMap((c) => (c.deckBays ?? []).map((_, k) => deckId(k))),
]);

/**
 * Grades (`armor` the armor's, SPEC §8.2a), mods, and the armor's kind (§5.7) from the practice URL;
 * unknown components, mods' parts (`MOD_PARTS`; a name every object inherits among them), tracks, levels, and kinds are dropped (a track its part doesn't take on the hull built: `dropStrayTracks`). The armor has a fit only over Gen 1 or
 * with a kind, and a `kind` key only with a kind, so a composite hull is built as it always was.
 */
function practiceUpgrades(grades: Readonly<Record<string, string>>, mods: Readonly<Record<string, string>>, armor?: string): Upgrades {
  const u: Upgrades = { grades: {}, mods: {} };
  for (const [component, gen] of Object.entries(grades)) {
    if (gen !== '2' && gen !== '3') continue;
    if (component === 'armor') u.armorFit = { gen: Number(gen) as 2 | 3 };
    else if (Object.hasOwn(GRADES, component)) u.grades[component as keyof typeof GRADES] = Number(gen) as 2 | 3;
  }
  const kind = ARMOR_KINDS.find((k) => k === armor);
  if (kind) u.armorFit = { gen: u.armorFit?.gen ?? 1, kind };
  for (const [key, level] of Object.entries(mods)) {
    const dot = key.lastIndexOf('.');
    const part = key.slice(0, dot);
    const track = key.slice(dot + 1);
    if (dot <= 0 || !MOD_PARTS.has(part) || !Object.hasOwn(TRACKS, track)) continue;
    const n = Math.min(trackMax(track as TrackId, DEPOT.maxModLevel), Math.floor(Number(level)));
    if (n > 0) u.mods[part] = { ...u.mods[part], [track]: n };
  }
  return u;
}

/**
 * Wears the Behemoth down to these shares of what it has (0–100 each); `treads` is every one of the
 * chassis' own drive sets (legs, skirt sections) but those named by their own id (`legFR`), `armor`
 * every arc, `ammo` every munitions weapon, `weapons` every weapon on the hull, `addons` every add-on
 * with integrity of its own but the tread sets and the trailer, `trailer` the trailer's frame and
 * armor, `modules` every module, on the trailer or in a deck bay (a pod's hardpoint), and `stores`
 * what the bays hold (a bunker's loads, a drone bay's drones; whole ones).
 */
export function applyWear(b: BehemothSnapshot, wear: Partial<Record<string, number>>): void {
  const k = (part: string) => (wear[part] ?? 100) / 100;
  b.treads *= k('treads');
  const sets = CHASSIS[b.chassis].drive.sets;
  if (b.drive) b.drive = b.drive.map((hp, i) => hp * k(sets[i + 1]!.id in wear ? sets[i + 1]!.id : 'treads'));
  b.sensors *= k('sensors');
  b.fireControl *= k('fireControl');
  b.magazine *= k('magazine');
  b.reactor *= k('reactor');
  for (const arc of ARMOR_ARCS) b.armor[arc] *= k('armor');
  for (const h of b.hardpoints) if (h.ammo !== null) h.ammo = Math.floor(h.ammo * k('ammo'));
  for (const a of b.addons) if (a.id === 'outerTreads' && a.hp !== null) a.hp *= k('outerTreads');
  for (const h of b.hardpoints) if (h.weapon) h.hp *= k(bayIndex(h.slot) === null && deckIndex(h.slot) === null ? 'weapons' : 'modules');
  for (const a of b.addons) {
    const kind = ADDONS[a.id].kind;
    if (a.hp !== null) a.hp *= kind === 'trailer' ? k('trailer') : kind === 'treads' ? 1 : k('addons');
  }
  if (b.trailer) {
    b.trailer.armor *= k('trailer');
    for (const bay of b.trailer.bays) if (bay?.hp != null) bay.hp *= k('modules');
  }
  for (const bay of b.deck ?? []) if (bay?.hp != null) bay.hp *= k('modules');
  for (const bay of [...(b.trailer?.bays ?? []), ...(b.deck ?? [])]) if (bay?.loads != null) bay.loads = Math.floor(bay.loads * k('stores'));
}
