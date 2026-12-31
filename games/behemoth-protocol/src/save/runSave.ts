import { MODES } from '../content/modes';
import { ADDONS } from '../content/addons';
import { APPROACHES } from '../content/approaches';
import { BIOMES } from '../content/biomes';
import { ARMOR_ARCS, CHASSIS } from '../content/chassis';
import { DIFFICULTIES } from '../content/difficulties';
import { DIRECTIVES, type DirectiveId } from '../content/directives';
import { CONDITIONS } from '../content/conditions';
import { DOCTRINES } from '../content/doctrines';
import { ENEMIES } from '../content/enemies';
import { MAP_EVENTS, type MapEventId } from '../content/mapEvents';
import { DEPOT, EVENTS } from '../content/tuning';
import { ARMOR_KINDS, GRADES, trackLimit, TRACKS, type TrackId } from '../content/upgrades';
import { moduleLoads, TRAILER_MODULES } from '../content/trailer';
import { TRIALS } from '../content/trials';
import { gensOf } from '../content/weaponGens';
import { BINDINGS, DAMAGE_KINDS, SHELL_TYPES, WEAPONS, type WeaponId } from '../content/weapons';
import { callsignFor, RUN_NEXT, upgradesOf, type BehemothSnapshot, type HardpointSnapshot, type RunState } from '../sim/run';
import { generateMap, INTEL_FIELDS, nodeAt, objectiveNode, setObjectiveModes, type MapPos, type SectorMap } from '../sim/sectorMap';
import { fitChassis } from '../sim/upgrades';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * The run save (SPEC §2, §12): versioned JSON in localStorage, written only at node boundaries
 * (after a battle is won, and on leaving a depot) and deleted when the reactor goes. Resuming
 * mid-battle restarts that battle from its start. The unlocks are in the
 * service record (`save/record.ts`); a profile save with NG+ comes in M5.
 */

export type { StorageLike };

const RUN_KEY = 'run';
/** The whole key, as it is in the browser's storage (for what reads it from outside: the playtest script, tests). */
export const RUN_SAVE_KEY = `${SLUG}/${RUN_KEY}`;
/**
 * 2: add-ons (on the Behemoth and in the depot's stock). 3: the trailer and its modules.
 * 4: hardpoint bindings and the fire-control component. 5: the front armor split into two halves,
 * and the armored prow became the ram plow. 6: main-gun shell types. 7: the ammo magazine.
 * 8: component grades and mods (and grades for sale). 9: the sector map (the route, where the run
 * is, supply caches) and the depot's opening action count. 10: the Behemoth's callsign. 11: the
 * Directive, each sector's objective result, and the run's totals (salvage earned, time in battle).
 * 12: conditions on battle nodes, event nodes (and `next: 'event'`), and the last event's result.
 * 13: one Plate mod for both front armor halves (`armor.front`), and the treads' Load mod (no
 * migration needed for that: an older save has none). 14: the unit kinds seen so far in the run.
 * 15: the run's difficulty. 16: the events' options renumbered (the last event decided is dropped
 * from an older save), and a mod level past the depot's cap allowed. 17: hulls (SPEC §5.5): the
 * chassis' own drive sets after the first (`BehemothSnapshot.drive`). 18: the playtest notes of
 * Dec 10, 2026: the Strider's and Skimmer's cupola, and a hunter bay's store four times the size.
 * 19: a hunter bay flies five drones (six in a hangar) and has no store of magazines (Dec 29, 2026).
 * 20: a hunter bay flies two again (three in a hangar), and a drone bay takes the Drone rack (Dec 30,
 * 2026; the rack's levels are a track in `mods`, which an older save simply lacks).
 * Older saves are migrated on load.
 * Fields added since without a new version are optional, so an older save loads without them: a
 * hunter bay's `magazines` (Dec 7, 2026, until version 19; missing = a full store), and the hull's deck bays
 * (`BehemothSnapshot.deck`, Dec 2026; missing = every deck bay empty); field trials (`RunState.arsenal`
 * and `loan`, the depot's `trial`, Dec 16, 2026; missing = every weapon for sale, nothing on trial);
 * the depot's actions bought (`DepotState.bought`, Dec 22, 2026; missing = none bought there); a
 * river battle on the map (`BattleIntel.river`, Dec 25, 2026; missing = no river, and only `true` is allowed);
 * the figure a Skimmer's skirt sections were saved against (`SaveFile.skirts`, Dec 26, 2026; missing = 25,
 * the figure before then: the sections' points are scaled to the share of the whole they had, `skirtsScaled`);
 * the armor's grade and a depot's armor for sale (`BehemothSnapshot.armorFit` and `DepotState.armorOffer`, Dec 27,
 * 2026; missing = Gen 1 armor, and no armor for sale); a weapon's generation, fitted, held for a loan, and in a depot's
 * stock (`HardpointSnapshot.gen` and `DepotStockItem.gen`, Dec 27, 2026; missing = the weapon's first generation, and
 * only a generation the weapon comes in is allowed); what the armor took in the last battle, by kind of damage
 * (`BattleReport.armorTaken`, Dec 27, 2026; missing = no line on the map); the armor's kind, fitted and for sale
 * (`BehemothSnapshot.armorFit.kind` and `DepotState.armorOffer.kind`, Dec 27, 2026; missing = composite, and only a
 * known kind is allowed, a Gen 1 fit or offer only with one).
 * A survivor's fit (`save/survivors.ts`) is brought forward by these same migrations, as a run that
 * holds nothing but its `behemoth` (`readBehemoth`): a new one must cope with such a run.
 */
export const RUN_SAVE_VERSION = 20;

interface SaveFile {
  version: number;
  run: RunState;
  /** The integrity a Skimmer's skirt section has as it comes (`CHASSIS.skimmer`), as the run was saved. */
  skirts?: number;
}

/** A skirt section's integrity as the Skimmer comes now. */
const SKIRTS = CHASSIS.skimmer.drive.sets[0]!.hp;
/** A save without `skirts` is from before Dec 26, 2026, when a skirt section had 25. */
const SKIRTS_BEFORE = 25;

export function serializeRun(run: RunState): string {
  const file: SaveFile = { version: RUN_SAVE_VERSION, run, skirts: SKIRTS };
  return JSON.stringify(file);
}

/** The saved run, or null when the text isn't a save this version can load. */
export function parseRun(text: string): RunState | null {
  try {
    return readRun(JSON.parse(text));
  } catch {
    return null;
  }
}

/** A run written at save version `v`, brought forward to this one; undefined for a version this build can't load. */
function migrated(v: unknown, run: unknown): unknown {
  const migrations = [fromV1, fromV2, fromV3, fromV4, fromV5, fromV6, fromV7, fromV8, fromV9, fromV10, fromV11, fromV12, fromV13, fromV14, fromV15, fromV16, fromV17, fromV18, fromV19];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > RUN_SAVE_VERSION) return undefined;
  return migrations.slice(v - 1).reduce((r, migrate) => migrate(r), run);
}

/** The run in a save file as parsed (`{ version, run }`), migrated; null when it isn't one this version can load. */
function readRun(file: unknown): RunState | null {
  if (!isObject(file)) return null;
  const run = migrated(file['version'], file['run']);
  return isRun(run) ? skirtsScaled(run, isNum(file['skirts']) ? file['skirts'] : SKIRTS_BEFORE) : null;
}

/**
 * A Skimmer's skirt sections, saved against a section of `saved` integrity, at the share of the whole
 * each had (SPEC §15 "The Skimmer's skirts 50% tougher (Dec 26)"): its grade and Harden on them carried
 * through, as `fitChassis` makes the figure. Any other run, or one saved against today's figure, as written.
 */
function skirtsScaled(run: RunState, saved: number): RunState {
  const b = run.behemoth;
  if (b.chassis !== 'skimmer' || saved === SKIRTS) return run;
  const u = upgradesOf(b);
  const fitted = (hp: number) => fitChassis({ ...CHASSIS.skimmer, drive: { ...CHASSIS.skimmer.drive, sets: CHASSIS.skimmer.drive.sets.map((d) => ({ ...d, hp })) } }, u).drive.sets[0]!.hp;
  const now = fitted(SKIRTS);
  const was = fitted(saved);
  const scale = (hp: number) => (hp * now) / was;
  return { ...run, behemoth: { ...b, treads: scale(b.treads), ...(b.drive ? { drive: b.drive.map(scale) } : {}) } };
}

/**
 * A Behemoth kept apart from a run (a survivor's fit, `save/survivors.ts`), as it was written at run
 * save version `version`: brought forward by the run's own migrations, as a run holding nothing but
 * its Behemoth, and checked as a run's is. Null when it isn't one this version can load.
 */
export function readBehemoth(version: unknown, behemoth: unknown): BehemothSnapshot | null {
  const run = migrated(version, { behemoth });
  const b = isObject(run) ? run['behemoth'] : null;
  return isBehemoth(b) ? b : null;
}

/** Version 1 predates add-ons: none on the Behemoth, none for sale. */
function fromV1(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const depot = run['depot'];
  return { ...run, behemoth: { ...run['behemoth'], addons: [] }, depot: isObject(depot) ? { ...depot, addons: [] } : depot };
}

/** Version 2 predates the trailer: none on the Behemoth, no modules for sale. */
function fromV2(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const depot = run['depot'];
  return { ...run, behemoth: { ...run['behemoth'], trailer: null }, depot: isObject(depot) ? { ...depot, modules: [] } : depot };
}

/** Version 3 predates bindings and fire control: every weapon on its default, fire control intact. */
function fromV3(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const chassis = typeof b['chassis'] === 'string' ? CHASSIS[b['chassis'] as keyof typeof CHASSIS] : undefined;
  const hps = Array.isArray(b['hardpoints']) ? b['hardpoints'].map((h) => (isObject(h) ? { ...h, binding: null } : h)) : b['hardpoints'];
  return { ...run, behemoth: { ...b, fireControl: chassis?.fireControl.hp ?? 0, hardpoints: hps } };
}

/** The single front zone's size in version 4, per chassis. */
const V4_FRONT: Record<string, number> = { class2: 120 };

/**
 * Version 4 had one front armor zone: each half gets the same share of integrity it had left.
 * Its armored prow (`armoredProw`) is the ram plow now, on the Behemoth and in the depot's stock.
 */
function fromV4(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const armor = b['armor'];
  const id = typeof b['chassis'] === 'string' ? b['chassis'] : '';
  const chassis = CHASSIS[id as keyof typeof CHASSIS];
  const old = V4_FRONT[id];
  if (!isObject(armor) || !isNum(armor['front']) || !chassis || !old) return run;
  const { front, ...rest } = armor;
  const share = Math.min(1, Math.max(0, (front as number) / old));
  const plow = (key: string) => (item: unknown) => (isObject(item) && item[key] === 'armoredProw' ? { ...item, [key]: 'ramPlow' } : item);
  const addons = Array.isArray(b['addons']) ? b['addons'].map(plow('id')) : b['addons'];
  const depot = run['depot'];
  const stock = isObject(depot) && Array.isArray(depot['addons']) ? { ...depot, addons: depot['addons'].map(plow('addon')) } : depot;
  return {
    ...run,
    behemoth: { ...b, addons, armor: { ...rest, frontLeft: chassis.armor.frontLeft * share, frontRight: chassis.armor.frontRight * share } },
    depot: stock,
  };
}

/** Version 5 predates shell types: every gun loaded with its default. */
function fromV5(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const hps = Array.isArray(b['hardpoints']) ? b['hardpoints'].map((h) => (isObject(h) ? { ...h, shell: null } : h)) : b['hardpoints'];
  return { ...run, behemoth: { ...b, hardpoints: hps } };
}

/** Version 6 predates the magazine: it starts intact. */
function fromV6(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const chassis = typeof b['chassis'] === 'string' ? CHASSIS[b['chassis'] as keyof typeof CHASSIS] : undefined;
  return { ...run, behemoth: { ...b, magazine: chassis?.magazine.hp ?? 0 } };
}

/** Version 7 predates upgrades: every part Gen 1, no mods, no grades for sale. */
function fromV7(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const depot = run['depot'];
  return { ...run, behemoth: { ...run['behemoth'], grades: {}, mods: {} }, depot: isObject(depot) ? { ...depot, grades: [] } : depot };
}

/**
 * Version 8 predates the sector map: the run gets its map (from its seed) and starts at its foot,
 * keeping the Behemoth, salvage, and battles won. A run between battles goes to the map; one at a
 * depot keeps it (with the standard action count).
 */
function fromV8(run: unknown): unknown {
  if (!isObject(run) || !isNum(run['seed'])) return run;
  const depot = run['depot'];
  const next = run['next'] === 'depot' && isObject(depot) ? 'depot' : 'map';
  return {
    ...run,
    next,
    map: generateMap(run['seed'] >>> 0),
    at: null,
    path: [],
    cache: 0,
    // A version 8 depot opened with the 3 actions depots had then (before `DEPOT.actions` went to 5).
    depot: next === 'depot' && isObject(depot) ? { ...depot, total: 3 } : null,
  };
}

/** Version 9 predates callsigns: the one its seed would have drawn. */
function fromV9(run: unknown): unknown {
  if (!isObject(run) || !isNum(run['seed']) || typeof run['callsign'] === 'string') return run;
  return { ...run, callsign: callsignFor(run['seed']) };
}

/**
 * Version 10 predates Directives: the one matching the last sector's objective mode (so the run's
 * goal is what its map already showed), every objective set to that mode, the sectors already
 * behind it counted as taken, and the totals started from what's known (salvage in hand, no time).
 */
function fromV10(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['map']) || !Array.isArray(run['map']['sectors'])) return run;
  const map = run['map'] as unknown as SectorMap;
  const last = objectiveNode(map, map.sectors.length - 1)?.battle?.mode;
  const named = run['directive'];
  const has = typeof named === 'string' && named in DIRECTIVES;
  const directive: DirectiveId = has ? (named as DirectiveId) : last === 'chase' ? 'interdiction' : last === 'assault' ? 'breakthrough' : 'decapitation';
  // A run that names its Directive gets that Directive's map. One from before Directives keeps the last
  // objective its map showed: its Decapitation ends on a Breach, as it was promised, not on the Monolith.
  setObjectiveModes(map, directive, has);
  // Objectives behind the Behemoth: every sector before its own, and its own once it's at (or past) the objective.
  const at = run['at'];
  const sector = isObject(at) && isNum(at['sector']) ? at['sector'] : 0;
  const atObjective = isObject(at) && isNum(at['node']) && objectiveNode(map, sector)?.id === at['node'] && run['next'] !== 'battle';
  const done = Math.min(map.sectors.length, sector + (atObjective ? 1 : 0));
  return {
    ...run,
    directive,
    objectives: Array<boolean>(Math.max(0, done)).fill(true),
    earned: isNum(run['salvage']) ? run['salvage'] : 0,
    time: 0,
  };
}

/**
 * Version 11 predates conditions and events: every battle is fought clear, no node is an event
 * (the map stays as it was drawn), and no event has been decided.
 */
function fromV11(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['map']) || !Array.isArray(run['map']['sectors'])) return run;
  const sectors = run['map']['sectors'].map((sec) =>
    isObject(sec) && Array.isArray(sec['nodes'])
      ? {
          ...sec,
          nodes: sec['nodes'].map((n) =>
            isObject(n)
              ? { ...n, event: n['event'] ?? null, battle: isObject(n['battle']) ? { ...n['battle'], condition: n['battle']['condition'] ?? null } : n['battle'] }
              : n,
          ),
        }
      : sec,
  );
  return { ...run, map: { ...run['map'], sectors }, lastEvent: run['lastEvent'] ?? null };
}

/**
 * Version 12 filed Plate mods on each front half (`armor.frontLeft`, `armor.frontRight`). They're one
 * part now, `armor.front`, at the higher of the two levels (nothing is refunded: the depot already
 * charged for what was bought).
 */
export function fromV12(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth']) || !isObject(run['behemoth']['mods'])) return run;
  const { 'armor.frontLeft': left, 'armor.frontRight': right, ...mods } = run['behemoth']['mods'];
  if (left === undefined && right === undefined) return run;
  const level = (t: unknown) => (isObject(t) && typeof t['plate'] === 'number' ? t['plate'] : 0);
  const plate = Math.max(level(left), level(right));
  return { ...run, behemoth: { ...run['behemoth'], mods: plate > 0 ? { ...mods, 'armor.front': { plate } } : mods } };
}

/** Version 13 predates the sighted list: nothing seen yet (so the next biome unit met is called out). */
export function fromV13(run: unknown): unknown {
  if (!isObject(run) || Array.isArray(run['sighted'])) return run;
  return { ...run, sighted: [] };
}

/** Version 14 predates difficulties: the run was being played at what is now Hard. */
export function fromV14(run: unknown): unknown {
  if (!isObject(run) || typeof run['difficulty'] === 'string') return run;
  return { ...run, difficulty: 'hard' };
}

/**
 * Version 15 predates the events' rework (Nov 2026): their options were renumbered, so the last
 * event decided is forgotten (it only fed the map's panel). The map, and any event the run is
 * standing at, stay as they were drawn.
 */
export function fromV15(run: unknown): unknown {
  if (!isObject(run)) return run;
  return { ...run, lastEvent: null };
}

/** Version 16 predates hulls: every run in it is a Class II, which has one drive set and no `drive` to add. */
export function fromV16(run: unknown): unknown {
  return run;
}

/** A hunter bay's store before version 18; it is `STORE_GROWTH` times that since. */
const STORE_GROWTH = 4;

/**
 * Version 17 predates the playtest notes of Dec 10, 2026. A hull's own mount the save doesn't list
 * is added where the hull has it, empty and whole (the Strider's and the Skimmer's cupola). A hunter
 * bay's store is four times the size, so what was left in it counts fourfold: the same share. A
 * Lance keeps the small guns on its shoulders, M mounts now, until they are taken off.
 */
export function fromV17(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const chassis = typeof b['chassis'] === 'string' ? CHASSIS[b['chassis'] as keyof typeof CHASSIS] : undefined;
  let hps = b['hardpoints'];
  if (chassis && Array.isArray(hps)) {
    const saved = hps.filter(isObject);
    const added = chassis.hardpoints
      .filter((slot) => !saved.some((h) => h['slot'] === slot.id))
      .map((slot) => ({ slot: slot.id, weapon: null, hp: slot.hp, ammo: null, binding: null, shell: null }));
    // In the hull's order, then whatever else the save lists (add-on mounts, pods).
    const own = chassis.hardpoints.flatMap((slot) => [...saved, ...added].filter((h) => h['slot'] === slot.id));
    if (added.length > 0) hps = [...own, ...hps.filter((h) => !own.includes(h))];
  }
  const grown = (bay: unknown) => (isObject(bay) && bay['module'] === 'hunterBay' && typeof bay['magazines'] === 'number' ? { ...bay, magazines: bay['magazines'] * STORE_GROWTH } : bay);
  const trailer = isObject(b['trailer']) && Array.isArray(b['trailer']['bays']) ? { ...b['trailer'], bays: b['trailer']['bays'].map(grown) } : b['trailer'];
  const deck = Array.isArray(b['deck']) ? { deck: b['deck'].map(grown) } : {};
  return { ...run, behemoth: { ...b, hardpoints: hps, trailer, ...deck } };
}

/**
 * Version 18 predates the hunters' rework of Dec 29, 2026: a hunter bay has no store. Its store is read
 * and dropped, and its drones arrive as saved: version 18 is the public build's save, and a hunter bay
 * flies two again (three in a hangar) as it did then, so 1 of 2 stays 1 of 2. (This step brought a bay
 * up to its share of five until Dec 30, 2026, when version 19's five went back to two; a version 19
 * save comes down to the count in `fromV19`.)
 */
export function fromV18(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const unstored = (bay: unknown) => {
    if (!isObject(bay) || bay['module'] !== 'hunterBay') return bay;
    const { magazines: _, ...rest } = bay;
    return rest;
  };
  const trailer = isObject(b['trailer']) && Array.isArray(b['trailer']['bays']) ? { ...b['trailer'], bays: b['trailer']['bays'].map(unstored) } : b['trailer'];
  const deck = Array.isArray(b['deck']) ? { deck: b['deck'].map(unstored) } : {};
  return { ...run, behemoth: { ...b, trailer, ...deck } };
}

/**
 * Version 19 predates the hunters' return to two of Dec 30, 2026: a saved hunter bay holding more drones
 * than it flies now (two, a hangar's one more) comes down to that count. No save before this one has a
 * Drone rack, so the count is the module's own.
 */
export function fromV19(run: unknown): unknown {
  if (!isObject(run) || !isObject(run['behemoth'])) return run;
  const b = run['behemoth'];
  const chassis = typeof b['chassis'] === 'string' ? CHASSIS[b['chassis'] as keyof typeof CHASSIS] : undefined;
  const drones = moduleLoads(TRAILER_MODULES.hunterBay)!;
  const cap = (bay: unknown, hangar: number) => (isObject(bay) && bay['module'] === 'hunterBay' && isNum(bay['loads']) && bay['loads'] > drones + hangar ? { ...bay, loads: drones + hangar } : bay);
  const trailer = isObject(b['trailer']) && Array.isArray(b['trailer']['bays']) ? { ...b['trailer'], bays: b['trailer']['bays'].map((bay) => cap(bay, 0)) } : b['trailer'];
  const deck = Array.isArray(b['deck']) ? { deck: b['deck'].map((bay, k) => cap(bay, chassis?.deckBays?.[k]?.hangar?.extra ?? 0)) } : {};
  return { ...run, behemoth: { ...b, trailer, ...deck } };
}

/** The saved run; `storage` is a test's stand-in for the page's (null: a browser with none). */
export function loadRun(storage?: StorageLike | null): RunState | null {
  return readRun(gameStore(storage).get<unknown>(RUN_KEY, null));
}

/** Returns whether the save was written (storage can be full, blocked, or missing). */
export function saveRun(run: RunState, storage?: StorageLike | null): boolean {
  const file: SaveFile = { version: RUN_SAVE_VERSION, run, skirts: SKIRTS };
  return gameStore(storage).set(RUN_KEY, file);
}

export function clearRun(storage?: StorageLike | null): void {
  gameStore(storage).remove(RUN_KEY);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Structural check, so a hand-edited or stale save can't crash the game on load. */
function isRun(v: unknown): v is RunState {
  if (!isObject(v)) return false;
  if (typeof v['callsign'] !== 'string') return false;
  if (typeof v['directive'] !== 'string' || !(v['directive'] in DIRECTIVES)) return false;
  if (typeof v['difficulty'] !== 'string' || !(v['difficulty'] in DIFFICULTIES)) return false;
  if (!Array.isArray(v['objectives']) || !v['objectives'].every((t) => typeof t === 'boolean')) return false;
  if (!isNum(v['earned']) || !isNum(v['time'])) return false;
  if (!isNum(v['seed']) || !isNum(v['battle']) || !isNum(v['salvage']) || !isNum(v['kills']) || !isNum(v['cache'])) return false;
  if (!(RUN_NEXT as readonly unknown[]).includes(v['next'])) return false;
  if (!isMap(v['map'])) return false;
  const map = v['map'] as RunState['map'];
  const at = v['at'];
  const path = v['path'];
  if (!(at === null || isPos(map, at)) || !Array.isArray(path) || !path.every((p) => isPos(map, p))) return false;
  // A battle or depot to resume needs a node to be at (a practice depot can open before any).
  if (v['next'] === 'battle' && at === null) return false;
  const depot = v['depot'];
  if (
    depot !== null &&
    !(
      isObject(depot) &&
      isNum(depot['actions']) &&
      isNum(depot['total']) &&
      Array.isArray(depot['stock']) &&
      depot['stock'].every((i) => isObject(i) && isWeapon(i['weapon']) && isWeaponGen(i['weapon'], i['gen']) && typeof i['sold'] === 'boolean') &&
      Array.isArray(depot['addons']) &&
      depot['addons'].every((i) => isObject(i) && typeof i['addon'] === 'string' && i['addon'] in ADDONS && typeof i['sold'] === 'boolean') &&
      Array.isArray(depot['modules']) &&
      depot['modules'].every((i) => isObject(i) && typeof i['module'] === 'string' && i['module'] in TRAILER_MODULES && typeof i['sold'] === 'boolean') &&
      Array.isArray(depot['grades']) &&
      depot['grades'].every((i) => isObject(i) && isCore(i['component']) && isGen(i['gen']) && typeof i['sold'] === 'boolean') &&
      (depot['armorOffer'] === undefined || (isArmor(depot['armorOffer']) && typeof depot['armorOffer']['sold'] === 'boolean')) &&
      (depot['trial'] === undefined || (isObject(depot['trial']) && isTrialWeapon(depot['trial']['weapon']) && typeof depot['trial']['taken'] === 'boolean')) &&
      (depot['bought'] === undefined || (isNum(depot['bought']) && depot['bought'] >= 0))
    )
  )
    return false;
  const report = v['lastBattle'];
  if (report !== null && !(isObject(report) && ['battle', 'kills', 'salvage', 'bonus', 'time'].every((k) => isNum(report[k])))) return false;
  // What the armor took, by kind: four numbers, none below 0, when there.
  const taken = report?.['armorTaken'];
  if (taken !== undefined && !(isObject(taken) && DAMAGE_KINDS.every((k) => isNum(taken[k]) && taken[k] >= 0))) return false;
  if (!isEventReport(v['lastEvent'])) return false;
  if (!Array.isArray(v['sighted']) || !v['sighted'].every((id) => typeof id === 'string' && id in ENEMIES)) return false;
  // An event to decide needs an event node to be at.
  if (v['next'] === 'event' && !(at !== null && nodeAt(map, at as MapPos)?.kind === 'event')) return false;
  const b = v['behemoth'];
  return isBehemoth(b) && isArsenal(v['arsenal']) && isLoan(v['loan'], b.hardpoints);
}

/** The Behemoth's part of the check: a known hull, every part a number, and only known weapons, add-ons, and modules. */
function isBehemoth(b: unknown): b is BehemothSnapshot {
  if (!isObject(b) || typeof b['chassis'] !== 'string' || !(b['chassis'] in CHASSIS)) return false;
  if (!isNum(b['treads']) || !isNum(b['sensors']) || !isNum(b['reactor']) || !isNum(b['fireControl']) || !isNum(b['magazine'])) return false;
  if (b['drive'] !== undefined && !(Array.isArray(b['drive']) && b['drive'].every(isNum))) return false;
  const armor = b['armor'];
  if (!isObject(armor) || !ARMOR_ARCS.every((a) => isNum(armor[a]))) return false;
  if (!isUpgrades(b['grades'], b['mods'])) return false;
  if (b['armorFit'] !== undefined && !isArmor(b['armorFit'])) return false;
  const addons = b['addons'];
  if (!Array.isArray(addons)) return false;
  if (!addons.every((a) => isObject(a) && typeof a['id'] === 'string' && a['id'] in ADDONS && (a['hp'] === null || isNum(a['hp'])))) return false;
  // A trailer exactly when its add-on is fitted.
  const trailer = b['trailer'];
  const trailers = addons.filter((a) => isObject(a) && ADDONS[a['id'] as keyof typeof ADDONS].kind === 'trailer').length;
  if (trailers > 1) return false;
  const hasTrailer = trailers === 1;
  if (trailer === null ? hasTrailer : !(hasTrailer && isTrailer(trailer))) return false;
  const deck = b['deck'];
  if (deck !== undefined && !(Array.isArray(deck) && deck.every(isBay))) return false;
  const hps = b['hardpoints'];
  return Array.isArray(hps) && hps.every(isHardpoint);
}

function isHardpoint(h: unknown): h is HardpointSnapshot {
  return (
    isObject(h) &&
    typeof h['slot'] === 'string' &&
    isNum(h['hp']) &&
    (h['weapon'] === null || isWeapon(h['weapon'])) &&
    (h['ammo'] === null || isNum(h['ammo'])) &&
    (h['binding'] === null || (typeof h['binding'] === 'string' && (BINDINGS as readonly string[]).includes(h['binding']))) &&
    (h['shell'] === null || (typeof h['shell'] === 'string' && h['shell'] in SHELL_TYPES)) &&
    (h['gen'] === undefined || (h['weapon'] !== null && isWeaponGen(h['weapon'] as WeaponId, h['gen'])))
  );
}

const isWeapon = (v: unknown): v is WeaponId => typeof v === 'string' && v in WEAPONS;
/** A weapon's generation as saved: missing (its first), or one it comes in (`gensOf`). */
const isWeaponGen = (weapon: WeaponId, gen: unknown): boolean => gen === undefined || gensOf(weapon).includes(gen as never);
const isTrialWeapon = (v: unknown): boolean => isWeapon(v) && v in TRIALS;

function isArsenal(a: unknown): boolean {
  if (a === undefined) return true;
  if (!isObject(a) || !Array.isArray(a['open']) || !a['open'].every(isWeapon) || !isObject(a['progress'])) return false;
  return Object.entries(a['progress']).every(([id, n]) => isTrialWeapon(id) && isNum(n));
}

/** A loan is on a slot the Behemoth has, carrying what was lent, with what was there held for the same slot. */
function isLoan(l: unknown, hps: readonly HardpointSnapshot[]): boolean {
  if (l === undefined || l === null) return true;
  if (!isObject(l) || !isTrialWeapon(l['weapon']) || !isHardpoint(l['held']) || l['held'].slot !== l['slot']) return false;
  return hps.some((h) => h.slot === l['slot'] && h.weapon === l['weapon']);
}

const isNumOrNull = (v: unknown) => v === null || isNum(v);

function isPos(map: RunState['map'], p: unknown): p is MapPos {
  return isObject(p) && isNum(p['sector']) && isNum(p['node']) && nodeAt(map, p as unknown as MapPos) !== undefined;
}

/** Every sector a known biome; every node well formed, leading only to nodes in its sector. */
function isMap(m: unknown): boolean {
  if (!isObject(m) || !Array.isArray(m['sectors']) || m['sectors'].length === 0) return false;
  return m['sectors'].every((sec) => {
    if (!isObject(sec) || typeof sec['biome'] !== 'string' || !(sec['biome'] in BIOMES) || !isNum(sec['layers']) || !Array.isArray(sec['nodes'])) return false;
    const count = sec['nodes'].length;
    return sec['nodes'].every(
      (n, i) =>
        isObject(n) &&
        n['id'] === i &&
        isNum(n['layer']) &&
        isNum(n['col']) &&
        Array.isArray(n['next']) &&
        n['next'].every((id) => Number.isInteger(id) && (id as number) >= 0 && (id as number) < count) &&
        ((n['kind'] === 'depot' && n['battle'] === null && n['event'] === null) ||
          (n['kind'] === 'battle' && isIntel(n['battle']) && n['event'] === null) ||
          (n['kind'] === 'event' && n['battle'] === null && isEventIntel(n['event']))),
    );
  });
}

function isIntel(b: unknown): boolean {
  const fields = (f: unknown) => Array.isArray(f) && f.every((x) => (INTEL_FIELDS as readonly unknown[]).includes(x));
  return (
    isObject(b) &&
    ['seed', 'threat', 'salvage'].every((k) => isNum(b[k])) &&
    (b['approach'] === null || (typeof b['approach'] === 'string' && b['approach'] in APPROACHES)) &&
    typeof b['doctrine'] === 'string' &&
    b['doctrine'] in DOCTRINES &&
    typeof b['mode'] === 'string' &&
    b['mode'] in MODES &&
    ['normal', 'strong', 'objective'].includes(b['strength'] as string) &&
    typeof b['cache'] === 'boolean' &&
    fields(b['fog']) &&
    fields(b['deep']) &&
    (b['condition'] === null || (typeof b['condition'] === 'string' && b['condition'] in CONDITIONS)) &&
    (b['shift'] === undefined || isNum(b['shift'])) &&
    (b['river'] === undefined || b['river'] === true)
  );
}

function isEventIntel(e: unknown): boolean {
  return isObject(e) && typeof e['id'] === 'string' && e['id'] in MAP_EVENTS && isNum(e['seed']) && typeof e['fog'] === 'boolean';
}

/** The last event decided: a known event, one of its options, one of that option's outcomes. */
function isEventReport(r: unknown): boolean {
  if (r === null) return true;
  if (!isObject(r) || typeof r['id'] !== 'string' || !(r['id'] in MAP_EVENTS) || !isNum(r['option']) || !isNum(r['outcome'])) return false;
  const option = MAP_EVENTS[r['id'] as MapEventId].options[r['option']];
  return !!option && !!option.outcomes[r['outcome']];
}

const isCore = (v: unknown) => typeof v === 'string' && v in GRADES;
const isGen = (v: unknown) => v === 2 || v === 3;

/** An armor fitted or for sale: composite (no `kind`) over Gen 1, or a known kind at any grade (SPEC §5.7). */
function isArmor(a: unknown): a is Record<string, unknown> {
  return isObject(a) && (a['kind'] === undefined ? isGen(a['gen']) : (ARMOR_KINDS as readonly unknown[]).includes(a['kind']) && (a['gen'] === 1 || isGen(a['gen'])));
}

/** Grades are Gen 2 or 3 per core component; mods are whole levels within the cap, per known track. */
function isUpgrades(grades: unknown, mods: unknown): boolean {
  if (!isObject(grades) || !Object.entries(grades).every(([k, v]) => isCore(k) && isGen(v))) return false;
  if (!isObject(mods)) return false;
  return Object.values(mods).every(
    (tracks) =>
      isObject(tracks) &&
      Object.entries(tracks).every(
        ([t, level]) => t in TRACKS && Number.isInteger(level) && (level as number) >= 0 && (level as number) <= trackLimit(t as TrackId, DEPOT.maxModLevel, EVENTS.overLimit),
      ),
  );
}

function isTrailer(t: unknown): boolean {
  return isObject(t) && isNum(t['armor']) && Array.isArray(t['bays']) && t['bays'].every(isBay);
}

/** A bay's contents (the trailer's or a deck bay's): empty, or a known module. */
function isBay(bay: unknown): boolean {
  return (
    bay === null ||
    (isObject(bay) &&
      typeof bay['module'] === 'string' &&
      bay['module'] in TRAILER_MODULES &&
      isNumOrNull(bay['hp']) &&
      isNumOrNull(bay['loads']))
  );
}
