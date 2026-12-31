import { ADDONS, type AddonId } from '../content/addons';
import { BIOME_IDS } from '../content/biomes';
import { CHASSIS, type HardpointSize } from '../content/chassis';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { DEPOT } from '../content/tuning';
import { TRAILER_MODULES } from '../content/trailer';
import { TRACKS, trackMax, ARMOR_PARTS, type TrackId } from '../content/upgrades';
import { SHELL_TYPES, shellsOf, WEAPONS, type Binding, type WeaponId } from '../content/weapons';
import { loadoutFrom, WEAR_PARTS } from '../config';
import { allowedBindings, bayId, deckId } from '../sim/behemoth';
import { bindingOf, channelsOf, fits, loadOf, slotsOf, tracksOf, trailerDef } from '../sim/depot';
import { practiceBehemoth, type PracticeLoadout } from '../sim/practice';
import { CORE_COMPONENTS } from '../sim/upgrades';
import { BAKE, BAKE_VOICES } from '../audio/music/bake';
import { LOOKS } from '../render/looks';
import { PARAM_DEFS, PASSTHROUGH_KEYS, paramValue, paramValues, type Option, type OptionListId, type ParamInput } from '../params';

/**
 * The mission builder's model (`builder.ts` draws it): a scenario is the URL params it launches
 * with, so the URL stays the one source of truth and anything the builder sets can be typed into
 * the address bar too. Pure (no DOM), so it's tested.
 */

/**
 * The option lists the builder makes for a row that names one (`selectFrom`, params.ts), from tables
 * the params table may not import. The typecheck holds it to every `OptionListId`.
 */
const OPTION_LISTS: Record<OptionListId, () => readonly Option[]> = {
  looks: () => BIOME_IDS.flatMap((b) => LOOKS[b].map((l): Option => [l.id, `${l.name} (${b})`])),
  bakeVoices: () => [['none', 'none: every note live'], ...BAKE_VOICES.map((v): Option => [v, BAKE[v].name]), ['all', 'all of them']],
};

/** What a select row's control offers, as the builder draws it: its default (no param), then its options. */
export function selectOptions(input: Extract<ParamInput, { kind: 'select' | 'selectFrom' }>): readonly Option[] {
  return [['', '— default'], ...(input.kind === 'select' ? input.options() : OPTION_LISTS[input.list]())];
}

/** The query string for a scenario: the params with a control in the registry's order, then the passthrough ones (`dev`); flags bare (`?god`). */
export function toQuery(p: URLSearchParams): string {
  const parts: string[] = [];
  const keys = [...PARAM_DEFS.filter((d) => d.input.kind !== 'none').map((d) => d.key), ...PASSTHROUGH_KEYS];
  for (const key of keys) {
    if (!p.has(key)) continue;
    const v = p.get(key) ?? '';
    parts.push(v === '' ? encodeURIComponent(key) : `${encodeURIComponent(key)}=${encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3A/g, ':')}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

/** `a:1,b:2` from a record (empty strings dropped; drop zeros yourself where zero means none). */
export function encodePairs(rec: Readonly<Record<string, string | number>>): string {
  return Object.entries(rec)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
}

/** Sets a param, or removes it when the value is empty. */
export function put(p: URLSearchParams, key: string, value: string | null): void {
  if (value === null || value === '') p.delete(key);
  else p.set(key, value);
}

/** The Behemoth the scenario's params build (as `BootScene` builds it). */
export function loadoutOf(p: URLSearchParams): PracticeLoadout {
  return loadoutFrom(paramValues(p));
}

/** The add-ons that aren't trailers (the trailer is picked by its bays). */
export const BOLT_ONS = (Object.keys(ADDONS) as AddonId[]).filter((id) => ADDONS[id].kind !== 'trailer');

/** The add-ons (trailers too) the scenario's hull can be given: the ones it takes, less what it's built with. */
export function addonsFor(p: URLSearchParams): AddonId[] {
  const c = CHASSIS[paramValue('chassis', p) ?? 'class2'];
  return (Object.keys(ADDONS) as AddonId[]).filter((id) => c.addonMounts[id] && !c.builtIn?.includes(id));
}

/**
 * What `?wear=` can wear on the scenario's hull: the outboard treads only where it takes them, and
 * after `treads`, each of its own drive sets after the first, by id.
 */
export function wearPartsFor(p: URLSearchParams): string[] {
  const c = CHASSIS[paramValue('chassis', p) ?? 'class2'];
  const sets = c.drive.sets.slice(1).map((d) => d.id);
  return WEAR_PARTS.filter((part) => part !== 'outerTreads' || c.addonMounts.outerTreads).flatMap((part) => (part === 'treads' ? [part, ...sets] : [part]));
}

/** Trailers, smallest first, with their bay counts. */
export const TRAILERS = (Object.keys(ADDONS) as AddonId[]).flatMap((id) => {
  const a = ADDONS[id];
  return a.kind === 'trailer' ? [{ id, name: a.name, bays: a.bays.length }] : [];
});

export interface SlotRow {
  id: string;
  name: string;
  size: HardpointSize;
  /** A pod (on the trailer or in a deck bay): its weapon is built in. */
  pod: boolean;
  weapon: WeaponId | null;
  /** The weapon it has with nothing asked for (the chassis' loadout, or a practice mount's gun). */
  stock: WeaponId | null;
  /** What it can take. */
  options: WeaponId[];
  /** Shells its weapon takes (default first); empty for no choice. */
  shells: string[];
  shell: string | null;
  /** Bindings its weapon allows here; empty for an empty slot. */
  bindings: Binding[];
  /** What fires it: the binding asked for if it was kept, else what it would have anyway. */
  binding: Binding | null;
  /** What it would fire on with no binding asked (its default, or what the build gave it). */
  stockBinding: Binding | null;
  /** The binding the URL asks for, if its weapon allows it here (kept or refused for want of a channel). */
  asked: Binding | null;
}

/** Every hardpoint the scenario's Behemoth has, with what it carries and what it could. */
export function slotRows(p: URLSearchParams): SlotRow[] {
  const l = loadoutOf(p);
  const b = practiceBehemoth(l);
  const stock = practiceBehemoth({ ...l, weapons: {}, shells: {} });
  const unbound = practiceBehemoth({ ...l, bindings: {} });
  return slotsOf(b).map((slot) => {
    const h = b.hardpoints.find((x) => x.slot === slot.id);
    const weapon = h?.weapon ?? null;
    const pod = slot.position === 'trailer' || slot.position === 'deck';
    const bindings = weapon ? allowedBindings(WEAPONS[weapon], slot) : [];
    const asked = l.bindings?.[slot.id];
    return {
      id: slot.id,
      name: slot.name,
      size: slot.size,
      pod,
      weapon,
      stock: stock.hardpoints.find((x) => x.slot === slot.id)?.weapon ?? null,
      options: pod ? [] : (Object.keys(WEAPONS) as WeaponId[]).filter((id) => fits(b, slot.id, id)),
      shells: weapon ? shellsOf(WEAPONS[weapon]) : [],
      shell: h?.shell ?? null,
      bindings,
      binding: bindingOf(b, slot.id),
      stockBinding: bindingOf(unbound, slot.id),
      asked: bindings.find((x) => x === asked) ?? null,
    };
  });
}

export interface PartRow {
  /** Part id as `?mods=` names it (`part.track`). */
  id: string;
  tracks: { id: TrackId; name: string; level: number; max: number }[];
}

/** Every part of the scenario's Behemoth that takes a mod, with its tracks and levels (a drone bay, on the trailer or the deck, last). */
export function partRows(p: URLSearchParams): PartRow[] {
  const b = practiceBehemoth(loadoutOf(p));
  const bays = [...(b.trailer?.bays.map((_, i) => bayId(i)) ?? []), ...(b.deck?.map((_, k) => deckId(k)) ?? [])];
  const ids = [...CORE_COMPONENTS, ...ARMOR_PARTS, ...slotsOf(b).map((s) => s.id), ...b.addons.map((a) => a.id), ...bays];
  return [...new Set(ids)].flatMap((id) => {
    const tracks = tracksOf(b, id);
    if (tracks.length === 0) return [];
    return [{ id, tracks: tracks.map((t) => ({ id: t, name: TRACKS[t].name, level: b.mods[id]?.[t] ?? 0, max: trackMax(t, DEPOT.maxModLevel) })) }];
  });
}

/** The trailer the scenario tows (by id), and its bays (module id or null), or null. */
export function trailerOf(p: URLSearchParams): { id: AddonId; bays: (string | null)[] } | null {
  const b = practiceBehemoth(loadoutOf(p));
  const def = trailerDef(b);
  if (!def || !b.trailer) return null;
  return { id: def.id, bays: b.trailer.bays.map((bay) => bay?.module ?? null) };
}

/** The scenario hull's deck bays (module id or null each, first first); empty for a hull without any. */
export function deckOf(p: URLSearchParams): (string | null)[] {
  return practiceBehemoth(loadoutOf(p)).deck?.map((bay) => bay?.module ?? null) ?? [];
}

/**
 * Writes a loadout back: the add-ons (trailer excluded), the trailer's bays, the deck bays (when
 * given), and the weapons, shells, and bindings (none when not given) that differ from what the slot
 * would have anyway, so the URL stays short. A binding is written in the order given if the slot's
 * weapon allows it, even one the channels then refuse (the builder shows it refused).
 */
export function writeLoadout(
  p: URLSearchParams,
  next: {
    addons: readonly string[];
    trailer: { id: AddonId; bays: (string | null)[] } | null;
    deck?: readonly (string | null)[];
    weapons: Record<string, string>;
    shells: Record<string, string>;
    bindings?: Record<string, string>;
  },
): void {
  put(p, 'addons', next.addons.filter((id) => Object.hasOwn(ADDONS, id) && ADDONS[id as AddonId].kind !== 'trailer').join(','));
  put(p, 'trailer', next.trailer ? next.trailer.bays.map((m) => m ?? '-').join(',') : null);
  if (next.deck) put(p, 'deck', next.deck.map((m) => m ?? '-').join(','));
  // What each slot carries with nothing asked for, given the add-ons and trailer just written.
  const rows = slotRows(new URLSearchParams({ ...Object.fromEntries(p), weapons: '', shells: '' }));
  const weapons: Record<string, string> = {};
  const shells: Record<string, string> = {};
  for (const row of rows) {
    const w = next.weapons[row.id];
    if (w !== undefined && w !== (row.stock ?? '-') && (w === '-' || row.options.includes(w as WeaponId))) weapons[row.id] = w;
    const shell = next.shells[row.id];
    const weapon = (w && w !== '-' ? w : row.stock) as WeaponId | null;
    if (shell && weapon && Object.hasOwn(SHELL_TYPES, shell) && shellsOf(WEAPONS[weapon]).indexOf(shell as never) > 0) shells[row.id] = shell;
  }
  put(p, 'weapons', encodePairs(weapons));
  put(p, 'shells', encodePairs(shells));
  // What each slot fires on with no binding asked, given the weapons just written.
  const unbound = slotRows(new URLSearchParams({ ...Object.fromEntries(p), bindings: '' }));
  const bindings: Record<string, string> = {};
  for (const [slot, binding] of Object.entries(next.bindings ?? {})) {
    const row = unbound.find((r) => r.id === slot);
    if (row && binding !== row.stockBinding && row.bindings.includes(binding as Binding)) bindings[slot] = binding;
  }
  put(p, 'bindings', encodePairs(bindings));
}

/** Trailer modules, for the bay pickers. */
export const MODULE_IDS = Object.keys(TRAILER_MODULES);

/** Units a battle can field in its mix (objective units aren't drawn). */
export const MIX_UNITS = (Object.keys(ENEMIES) as EnemyId[]).filter((id) => ENEMIES[id].spawn !== 'objective');
/** Every unit, for spawning. */
export const ALL_UNITS = Object.keys(ENEMIES) as EnemyId[];

/** A unit as the pickers name it: its name, its biome, and [obj] for objective units. */
export function unitLabel(id: EnemyId): string {
  const d = ENEMIES[id];
  return `${d.name}${d.biome ? ` (${d.biome})` : ''}${d.spawn === 'objective' ? ' [obj]' : ''}`;
}

/**
 * The scenario Behemoth's load and Auto channels, for the builder's readout: OVERLOADED while over by
 * more than a lift carries, and what a lift carries (the Skimmer's, SPEC §5.5) while it carries any.
 */
export function loadReadout(p: URLSearchParams): string {
  const b = practiceBehemoth(loadoutOf(p));
  const load = loadOf(b);
  const ch = channelsOf(b);
  const over = load.felt > load.capacity ? '  OVERLOADED' : '';
  const lift = load.lift.carried > 0 ? `  ·  lift ${Math.round(load.lift.carried)} t on ${load.lift.draw.toFixed(1)} power/s` : '';
  return `${Math.round(load.mass)} / ${Math.round(load.capacity)} t${over}${lift}  ·  cruise ${Math.round(load.cruise)} u/s  ·  Auto ${ch.used}/${ch.max}`;
}
