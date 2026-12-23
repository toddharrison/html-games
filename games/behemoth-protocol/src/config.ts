/**
 * Display configuration. Internal resolution is still being decided (SPEC §16 Q8): 576×324 by
 * default; `?res=480` or `?res=640` in the URL to compare 480×270 or 640×360.
 * `?seed=N` fixes the battle seed. `?immobilize=N` (playtesting) wrecks the treads N seconds in,
 * to get straight to the last stand. Either one skips the title screen and plays a throwaway run
 * that never touches the run save (`PRACTICE`). `?exit=N` (playtesting) puts the extraction line N
 * meters from the start, to run the battle → depot loop quickly; it keeps the title and the save.
 * `?addons=all` or `?addons=ramPlow,outerTreads,sponsonL` (playtesting, also a practice run)
 * starts with those add-ons bolted on. `?trailer=missilePod,ammoBunker` (also a practice run) adds a
 * trailer with those modules in its bays, front first (`-` leaves a bay empty). `?deck=hunterBay,-,missilePod`
 * (also a practice run) fills the hull's deck bays in order (`-` or a bay not named: empty; without it, the hull's own).
 * `?weapons=turret:heavyLaser,prow:plasmaThrower,flankL:pulseLaser` (also a practice run) fits
 * those weapons by slot id over the starting loadout (and the practice add-on guns).
 * `?shells=turret:ap,dorsalRing:canister` (also a practice run) loads main guns with those shells.
 * `?bindings=prow:auto,turret:rmb` (also a practice run) sets what fires each weapon (`lmb`, `rmb`,
 * `space`, `auto`), where the slot allows it and fire control has the channels.
 * `?cookoff=N` (also a practice run) destroys the magazine N seconds in, so it cooks off.
 * `?grades=reactor:3,fireControl:2` (also a practice run) fits higher-grade core components, and
 * `?mods=turret.traverse:3,armor.front.plate:2,reactor.capacitor:1` buys mod levels (part id,
 * then the track after the last dot). `?depot=N` (also a practice run) opens the depot after N
 * battles won, with salvage to spend, to try the depot without playing a battle.
 * `?biome=arctic&approach=pass` (also a practice run) fights every battle over that biome and
 * approach (see `recipeFromUrl`). `?condition=night|storm|thunderstorm|none` (also a practice run) fights every
 * battle in that condition; `?event=convoy` (also a practice run) opens that event (or a random one).
 * `?doctrine=longGuns` (also a practice run) has every battle's defenders fight that doctrine;
 * `?mix=siegeTank:1,lightTank:2` (also a practice run) sets the units they field and their odds.
 * `?difficulty=easy|normal|hard|veryHard` (also a practice run) plays at that difficulty (a practice run's default
 * is the picker's, `DEFAULT_DIFFICULTY`).
 * `?sectors=N` (also a practice run) sets the run's length in sectors, 1 to the number of biomes.
 * `?endless` (also a practice run) plays an endless run (No extraction), `?endless=N` from supply line N;
 * with `?chassis`, `?biome`, `?condition`, `?seed`, and the loadout params, as any practice battle.
 * `?survivors=N` puts N sample survivors on the page's list for No extraction (not a practice run; nothing
 * stored is read or written); `?survivor=K` (also a practice run) plays an endless run as the K-th on the list.
 * `?trial=railgun` (also a practice run) puts that weapon on field trial, `&trialcount=2` with that much
 * counted: on loan in a battle, offered by a depot (`trialFromUrl`).
 * `?dev` turns on the dev console (`src/dev/console.ts`) outside the dev server; it isn't a practice run.
 * `?attract=strider` holds the title's attract mode on that hull; it isn't a practice run either.
 * `?bot=standard` (with the dev console on) puts a playtest bot of that style at the controls; not a practice run.
 * `?record=all|fresh` and `?commend=skirtChaser,-deepStrike` switch the page's service record (`scenes/record.ts`);
 * neither is a practice run, so the title, the run setup, and the record screen can be looked at with them.
 *
 * **Every param is declared in `params.ts`** (which says which make a practice run); the dev
 * console's mission builder draws a control for each. Each parser takes the params to read, the
 * page's by default, so the builder can read its own.
 */

import { parseTrain, type TrainCarId } from './content/trainCars';
import { MODES, type BattleModeId } from './content/modes';
import { ADDONS } from './content/addons';
import { APPROACHES, type ApproachId } from './content/approaches';
import { BIOMES, type BiomeId } from './content/biomes';
import type { Piece } from './audio/music/score';
import { PIECES, SCORES } from './audio/music/scores';
import { DEFAULT_LATENCY, LATENCIES, RATES, type ContextCount, type Latency, type RateAsk } from './audio/context';
import { bakeVoices, type BakeVoice } from './audio/music/bake';
import { DIFFICULTIES, type DifficultyId } from './content/difficulties';
import { DIRECTIVES, type DirectiveId } from './content/directives';
import { CONDITIONS, type ConditionId } from './content/conditions';
import { LIGHT } from './content/tuning';
import { TRIAL_IDS } from './content/trials';
import { DOCTRINES, type DoctrineId } from './content/doctrines';
import { ENEMIES, type EnemyId } from './content/enemies';
import { MAP_EVENTS, type MapEventId } from './content/mapEvents';
import { CHASSIS, type ChassisId } from './content/chassis';
import type { WeaponId } from './content/weapons';
import { COMMENDATION_IDS, type CommendationId } from './content/commendations';
import { BOT_STYLE_IDS, type BotStyleId } from './content/botStyles';
import type { ApcLoad } from './sim/apc';
import type { MonolithSetup } from './sim/monolith';
import type { Strength } from './sim/sectorMap';
import type { PracticeLoadout } from './sim/practice';
import { LAMP_KINDS, LIGHT_CAUSES, LIGHT_LOOKS, LIGHT_RATE_CHECKS, LIGHT_RATES, PRACTICE_KEYS, QUALITIES } from './params';
import type { FirstScreen } from './startup/steps';

export interface Resolution {
  width: number;
  height: number;
}

/**
 * The performance report's standard scene (`?perf`; FEATURES §1 "The performance report"): the
 * baseline's "day", an ordinary Assault on a clear day, the standard bot driving and `god` on so
 * every machine plays the same battle; a fresh record and fresh discoveries, as a new player's,
 * and neither saved.
 */
export const PERF_SCENE = 'seed=3&mode=assault&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh';

/**
 * The page's params as the game reads them: `p` itself, untouched, without `?perf`; with it, a copy
 * with the standard scene's params filled in where `p` does not give them (what it gives is kept,
 * so `?perf&seed=5&condition=night` tours another scene), and without `quality` (the tour sets each
 * quality itself).
 */
export function pageParams(p: URLSearchParams): URLSearchParams {
  if (!p.has('perf')) return p;
  const out = new URLSearchParams(p);
  out.delete('quality');
  for (const [k, v] of new URLSearchParams(PERF_SCENE)) if (!out.has(k)) out.append(k, v);
  return out;
}

// Read once at load; empty outside a browser (tests import the parsers and pass their own params).
const params = pageParams(new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search));

/**
 * `?perf`: the page plays one battle by itself at full, low, and off, and ends on a report of how
 * this machine drew it (`src/perf/`; FEATURES §1 "The performance report"). Works without `dev`
 * and turns nothing of the dev console on but its bot and its switches from the URL.
 */
export const PERF = params.has('perf');

/** The scene the performance report plays, as a query (every param but `perf`; a flag bare): what its report says it ran. */
export function perfScene(p: URLSearchParams = params): string {
  return [...p].filter(([k]) => k !== 'perf').map(([k, v]) => (v ? `${k}=${v}` : k)).join('&');
}

const RESOLUTIONS: Record<string, Resolution> = {
  '480': { width: 480, height: 270 },
  '576': { width: 576, height: 324 },
  '640': { width: 640, height: 360 },
};

export const RESOLUTION: Resolution = RESOLUTIONS[params.get('res') ?? ''] ?? RESOLUTIONS['576']!;

/** Dev tool: `?terrain` opens the terrain preview (scenes/TerrainPreviewScene.ts) instead of the game. */
export const TERRAIN_PREVIEW = params.has('terrain');

export const PRACTICE = PRACTICE_KEYS.some((k) => params.has(k));

/** The dev console is available: the dev server, or `?dev` in the URL. */
export const DEV_ENABLED = import.meta.env.DEV || params.has('dev');

/**
 * Playtest shortcut: the biome and approach every battle is fought over (`?biome=arctic`,
 * `?approach=pass`; `?approach=none` for the biome's own mix). Unknown ids are ignored.
 */
export function recipeFromUrl(p: URLSearchParams = params): { biome?: BiomeId; approach?: ApproachId | null } {
  const out: { biome?: BiomeId; approach?: ApproachId | null } = {};
  const biome = p.get('biome');
  if (biome && biome in BIOMES) out.biome = biome as BiomeId;
  const approach = p.get('approach');
  if (approach === 'none') out.approach = null;
  else if (approach && approach in APPROACHES) out.approach = approach as ApproachId;
  return out;
}

/** Playtest shortcut: the run's Directive (`?directive=decapitation`, `interdiction`, `breakthrough`); unknown ids are ignored. */
export function directiveFromUrl(p: URLSearchParams = params): DirectiveId | undefined {
  const d = p.get('directive');
  return d && d in DIRECTIVES ? (d as DirectiveId) : undefined;
}

/** Playtest shortcut: the run's difficulty (`?difficulty=easy`, `normal`, `hard`, `veryHard`); unknown ids are ignored. */
export function difficultyFromUrl(p: URLSearchParams = params): DifficultyId | undefined {
  const d = p.get('difficulty');
  return d && d in DIFFICULTIES ? (d as DifficultyId) : undefined;
}

/** Playtest shortcut: the run's length in sectors (`?sectors=5`), 1 to the number of biomes; undefined when not given. */
export function sectorsFromUrl(p: URLSearchParams = params): number | undefined {
  const n = Math.floor(Number(p.get('sectors') ?? NaN));
  return Number.isFinite(n) ? Math.min(Object.keys(BIOMES).length, Math.max(1, n)) : undefined;
}

/** Playtest shortcut: straight into sector N's objective battle (`?objective` = sector 1, `?objective=3` the last). */
export function objectiveFromUrl(p: URLSearchParams = params): number | null {
  if (!p.has('objective')) return null;
  const n = Math.floor(Number(p.get('objective') || 1));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Playtest shortcut: preview the run summary (`?summary=won`, `failed`, or `destroyed`), or an endless run's (`?summary=endless`). */
export function summaryFromUrl(p: URLSearchParams = params): 'won' | 'failed' | 'destroyed' | 'endless' | null {
  const s = p.get('summary');
  if (s === null) return null;
  return s === 'failed' || s === 'destroyed' || s === 'endless' ? s : 'won';
}

/**
 * Dev tool: sample survivors on this page's list for No extraction, in place of the stored ones
 * (`?survivors=3`; 1 to 8, `sim/survivors.ts` `sampleSurvivors`). Not a practice run: the title
 * shows. While it's on, the survivors' save is neither read nor written, and no run's end keeps
 * one. Null when not asked for.
 */
export function survivorsFromUrl(p: URLSearchParams = params): number | null {
  const n = Math.floor(Number(p.get('survivors') || NaN));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 8) : null;
}

/**
 * Playtest shortcut: an endless run as the K-th survivor on the page's list (`?survivor=2`; the
 * first is 1): the samples with `?survivors=`, else the stored ones. With `?endless=N`, `?biome`,
 * `?condition`, and `?seed` as any practice endless run. Null when not asked for.
 */
export function survivorFromUrl(p: URLSearchParams = params): number | null {
  const k = Math.floor(Number(p.get('survivor') || NaN));
  return Number.isFinite(k) && k >= 1 ? k : null;
}

/**
 * Playtest shortcut: an endless run (No extraction, SPEC §3.2): `?endless` from the start, `?endless=N`
 * from supply line N, with its threat and distance. Null when not asked for.
 */
export function endlessFromUrl(p: URLSearchParams = params): number | null {
  if (!p.has('endless')) return null;
  const n = Math.floor(Number(p.get('endless') || 0));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Playtest shortcut: a weapon's field trial (SPEC §9.2; `?trial=railgun`), every other weapon for sale.
 * A battle starts with it on loan; a depot (`?depot`) offers it. `?trialcount=N`: N counted so far
 * (its goal or more: passed), and a depot opens with it on loan. Undefined when not asked for.
 */
export function trialFromUrl(p: URLSearchParams = params): { weapon: WeaponId; have: number | null } | undefined {
  const weapon = p.get('trial') as WeaponId | null;
  if (!weapon || !TRIAL_IDS.includes(weapon)) return undefined;
  const n = Math.floor(Number(p.get('trialcount') || NaN));
  return { weapon, have: Number.isFinite(n) ? Math.max(0, n) : null };
}

/** Playtest shortcut: every battle in this condition (`?condition=night`, `storm`, `thunderstorm`; `none` for clear); undefined = the node's own. */
export function conditionFromUrl(p: URLSearchParams = params): ConditionId | null | undefined {
  const c = p.get('condition');
  if (c === 'none') return null;
  return c && c in CONDITIONS ? (c as ConditionId) : undefined;
}

/** Playtest shortcut: a storm battle opened in a squall at its height (`?squall=now`; `devSquall`). False for anything else. */
export function squallFromUrl(p: URLSearchParams = params): boolean {
  return p.get('squall') === 'now';
}

/** One of the light's looks (`LIGHT_LOOKS`, params.ts): soft is the game's; the dev console switches to the other two to compare. */
export type LightLook = (typeof LIGHT_LOOKS)[number];

/** How much light is worked (`QUALITIES`, params.ts). */
export type Quality = (typeof QUALITIES)[number];

/**
 * The light's quality the page is asked for (SPEC §11.5 "Slow machines and old browsers"):
 * `?quality=full`, `low`, or `off`; null without it, or for a value it does not know, and the
 * start's check chooses (render/lightChoice.ts: full, or off where this machine can't run the light
 * well). Asked for, it is obeyed on any machine. Not a practice param: the whole visit plays at it.
 * What the page is at now (as asked, as chosen, off without WebGL2, or as the dev console changed
 * it) is `lightQuality()` (render/lightSwitch.ts), never this.
 */
export function qualityAskedFromUrl(p: URLSearchParams = params): Quality | null {
  return QUALITIES.find((q) => q === p.get('quality')) ?? null;
}

/** The quality the address names (`qualityAskedFromUrl`), full without one: what the page's light is made at before the start's check chooses. */
export function qualityFromUrl(p: URLSearchParams = params): Quality {
  return qualityAskedFromUrl(p) ?? 'full';
}

/** Why a page starts with the light off by itself (`LIGHT_CAUSES`, params.ts). */
export type LightCause = (typeof LIGHT_CAUSES)[number];

/**
 * `?slowstart=N`: each step of the start after the game's code has arrived takes N times as long, the
 * page waiting out the rest after it (startup/screen.ts), so the start-up screen can be watched. 1 to
 * 20; 1 (as fast as it goes) for anything else or none.
 */
export function slowStartFromUrl(p: URLSearchParams = params): number {
  const n = Number(p.get('slowstart'));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 20) : 1;
}

/**
 * Where this page's start ends (the start-up screen's last step, startup/steps.ts): the title; a
 * practice link's battle; or a practice link's other first screen (the terrain preview, a run
 * summary, an event, the map, a depot), in the order BootScene goes by.
 */
export function firstScreenFromUrl(p: URLSearchParams = params): FirstScreen {
  if (p.has('terrain')) return 'screen';
  if (!PRACTICE_KEYS.some((k) => p.has(k))) return 'title';
  if (summaryFromUrl(p) !== null) return 'screen';
  if (endlessFromUrl(p) !== null || survivorFromUrl(p) !== null || objectiveFromUrl(p) !== null) return 'battle';
  return eventFromUrl(p) !== null || mapFromUrl(p) !== null || depotFromUrl(p) !== null ? 'screen' : 'battle';
}

/**
 * Playtest shortcut: the start's light check finds this cause, whatever it would have found
 * (`?lightcheck=software|slow|nowebgl2`; render/lightChoice.ts), so the start at off and the
 * title's notice can be seen on any machine. A quality in the address wins over it. Null for
 * anything else.
 */
export function lightCheckFromUrl(p: URLSearchParams = params): LightCause | null {
  return LIGHT_CAUSES.find((c) => c === p.get('lightcheck')) ?? null;
}

/** How often a battle's light is worked and shown (`LIGHT_RATES`, params.ts). */
export type LightRate = (typeof LIGHT_RATES)[number];

/**
 * `?lightrate=every|late|half` (render/light/rate.ts): the rate asked for, obeyed with nothing timed;
 * null without it, or for a value it does not know, and the page chooses between every and late by
 * itself. Kept beside `?perf`, so the report plays at it. What the page is at now (as asked, as
 * chosen, or as the dev console changed it) is `lightRate()` (render/lightSwitch.ts), never this.
 */
export function lightRateFromUrl(p: URLSearchParams = params): LightRate | null {
  return LIGHT_RATES.find((r) => r === p.get('lightrate')) ?? null;
}

/** What the timing of the light's hand-over is pretended to find (`LIGHT_RATE_CHECKS`, params.ts). */
export type LightRateCheck = (typeof LIGHT_RATE_CHECKS)[number];

/**
 * Playtest shortcut: the timing of the light's hand-over finds this, whatever it read
 * (`?lightratecheck=slow|fast`; render/light/rate.ts), so the rate chosen by itself can be watched
 * changing on any machine. A rate in the address wins over it. Null for anything else.
 */
export function lightRateCheckFromUrl(p: URLSearchParams = params): LightRateCheck | null {
  return LIGHT_RATE_CHECKS.find((c) => c === p.get('lightratecheck')) ?? null;
}

/** A kind of lamp (`LAMP_KINDS`, params.ts): the hull's spotlights, the enemy's headlights, the traffic's, the streetlights, the lit buildings. */
export type LampKind = keyof typeof LAMP_KINDS;
/** A kind of lamp's lever: as the battle has it (lit by night), on whatever the time and weather, or off. */
export type LampLever = 'battle' | 'on' | 'off';

/**
 * Playtest shortcut: kinds of lamp set on or off from the start (SPEC §11.5; render/light/lamps.ts):
 * `?lamps=traffic:on,hull:off`, by commas, each a kind and `on` or `off`; what it does not know is
 * ignored, and a kind named twice takes the last. A kind not named is as the battle has it.
 */
export function lampsFromUrl(p: URLSearchParams = params): Partial<Record<LampKind, LampLever>> {
  const out: Partial<Record<LampKind, LampLever>> = {};
  for (const part of (p.get('lamps') ?? '').split(',')) {
    const [kind, lever] = part.trim().split(':');
    if (kind && Object.hasOwn(LAMP_KINDS, kind) && (lever === 'on' || lever === 'off')) out[kind as LampKind] = lever;
  }
  return out;
}

/** A time of day the light can be set to (`LIGHT.sun`): three by day, and night. */
export type TimeOfDay = keyof typeof LIGHT.sun;

/** With the light worked (full or low), the time of day (`?sun=morning`, `noon`, `afternoon`, `night`); null for anything else: the battle's own. */
export function sunFromUrl(p: URLSearchParams = params): TimeOfDay | null {
  const s = p.get('sun');
  return s !== null && Object.hasOwn(LIGHT.sun, s) ? (s as TimeOfDay) : null;
}

/**
 * Playtest shortcut: the first-sighting popups (`?discoveries=fresh`: as if no unit had ever been met,
 * `all`: none shown); undefined for the saved list (save/discoveries.ts).
 */
export function discoveriesFromUrl(p: URLSearchParams = params): 'fresh' | 'all' | undefined {
  const d = p.get('discoveries');
  return d === 'fresh' || d === 'all' ? d : undefined;
}

/**
 * Dev tool: the service record the page plays with (`?record=all`: every kind identified and every
 * commendation earned, over the saved record; `fresh`: an empty one). Not a practice run, and it
 * needs no dev console. While it's on, nothing is written to the saved record (`scenes/record.ts`).
 */
export function recordFromUrl(p: URLSearchParams = params): 'all' | 'fresh' | undefined {
  const r = p.get('record');
  return r === 'all' || r === 'fresh' ? r : undefined;
}

/**
 * Dev tool: commendations granted, or taken back with a `-`, by id (`?commend=skirtChaser,-deepStrike`),
 * over the saved record or `?record=`. Not a practice run; unknown ids are ignored. While any is
 * named, nothing is written to the saved record.
 */
export function commendFromUrl(p: URLSearchParams = params): { grant: CommendationId[]; revoke: CommendationId[] } {
  const out: { grant: CommendationId[]; revoke: CommendationId[] } = { grant: [], revoke: [] };
  for (const part of (p.get('commend') ?? '').split(',').map((x) => x.trim())) {
    const id = part.replace(/^-/, '') as CommendationId;
    if (COMMENDATION_IDS.includes(id)) (part.startsWith('-') ? out.revoke : out.grant).push(id);
  }
  return out;
}

/**
 * Dev tool: every lock open for the page (`?locks=open`: every hull, Directive, difficulty, run
 * length, No extraction, and field-trial weapon, nothing awarded) or as the record earned
 * (`earned`), whatever this browser keeps (SPEC §9.1 "The secret phrase"). Not a practice run; while
 * it's set, the browser's own setting is neither read nor written (`scenes/record.ts`).
 */
export function locksFromUrl(p: URLSearchParams = params): boolean | undefined {
  const l = p.get('locks');
  return l === 'open' ? true : l === 'earned' ? false : undefined;
}

/**
 * Playtest shortcut: every battle's look (`?look=autumn`; render/looks.ts ids, for whichever biome
 * has it). Cosmetic, so it doesn't make a practice run; a look the biome doesn't have is ignored.
 */
export function lookFromUrl(p: URLSearchParams = params): string | undefined {
  return p.get('look') ?? undefined;
}

/** Playtest shortcut: open an event (`?event=convoy`; `?event` alone, a random one); null when not asked for. */
export function eventFromUrl(p: URLSearchParams = params): MapEventId | 'random' | null {
  if (!p.has('event')) return null;
  const e = p.get('event');
  return e && e in MAP_EVENTS ? (e as MapEventId) : 'random';
}

/** Playtest shortcut: every battle's defenders fight this doctrine (`?doctrine=longGuns`, `entrenched`, …); unknown ids are ignored. */
export function doctrineFromUrl(p: URLSearchParams = params): DoctrineId | undefined {
  const d = p.get('doctrine');
  return d && d in DOCTRINES ? (d as DoctrineId) : undefined;
}

/**
 * Playtest shortcut: every battle's enemy mix, as `unit:weight` pairs (`?mix=siegeTank:1,lightTank:2`);
 * unknown units and bad weights are dropped. Undefined when not given (or nothing valid is left).
 */
export function mixFromUrl(p: URLSearchParams = params): Partial<Record<EnemyId, number>> | undefined {
  const mix: Partial<Record<EnemyId, number>> = {};
  for (const [id, weight] of Object.entries(pairsFromUrl('mix', p))) {
    const n = Number(weight);
    if (id in ENEMIES && ENEMIES[id as EnemyId].spawn !== 'objective' && n > 0) mix[id as EnemyId] = n;
  }
  return Object.keys(mix).length > 0 ? mix : undefined;
}

/**
 * Playtest shortcut: an Intercept's train, front to back (`?mode=intercept&train=engine,railgun,gun,ammo,box,engine`),
 * by `TRAIN_CARS` id or short name (`engine railgun gun missile troop mines ammo box`); unknown cars
 * are skipped. Undefined when not given (the node's strength, threat, and doctrine set the train).
 */
export function trainFromUrl(p: URLSearchParams = params): TrainCarId[] | undefined {
  const text = p.get('train');
  const cars = text ? parseTrain(text) : [];
  return cars.length > 0 ? cars : undefined;
}

/** Playtest shortcut: every battle in this mode (`?mode=breach`, `chase`, `intercept`, `gauntlet`, `pursuit`, `assault`). */
export function modeFromUrl(p: URLSearchParams = params): BattleModeId | undefined {
  const m = p.get('mode');
  return m && m in MODES ? (m as BattleModeId) : undefined;
}

/** Playtest shortcut: add-on ids to start with ('all' = every one); unknown ids are dropped later. */
export function addonsFromUrl(p: URLSearchParams = params): string[] {
  const s = p.get('addons');
  if (!s) return [];
  return s === 'all' ? Object.keys(ADDONS) : s.split(',').map((x) => x.trim());
}

/** Playtest shortcut: trailer modules by bay (null = empty; unknown ids too), or null for no trailer. */
export function trailerFromUrl(p: URLSearchParams = params): (string | null)[] | null {
  const s = p.get('trailer');
  if (s === null) return null;
  return s.split(',').map((x) => (x.trim() === '-' || x.trim() === '' ? null : x.trim()));
}

/**
 * Playtest shortcut: the hull's deck bays' modules, first first (null = empty, `-`; unknown ids
 * too), or null for the hull's own.
 */
export function deckFromUrl(p: URLSearchParams = params): (string | null)[] | null {
  const s = p.get('deck');
  if (s === null) return null;
  return s.split(',').map((x) => (x.trim() === '-' || x.trim() === '' ? null : x.trim()));
}

/** Playtest shortcut: weapon ids by slot id (`slot:weapon` pairs); unknown ids are dropped later. */
export function weaponsFromUrl(p: URLSearchParams = params): Record<string, string> {
  return pairsFromUrl('weapons', p);
}

/** Playtest shortcut: shell types by slot id (`slot:shell` pairs); ones a gun can't take are ignored later. */
export function shellsFromUrl(p: URLSearchParams = params): Record<string, string> {
  return pairsFromUrl('shells', p);
}

/** Playtest shortcut: bindings by slot id (`slot:binding` pairs), in the URL's order; ones the slot or the channels refuse are dropped later. */
export function bindingsFromUrl(p: URLSearchParams = params): Record<string, string> {
  return pairsFromUrl('bindings', p);
}

/** Playtest shortcut: open the depot after this many battles won (at least 1), or null. */
export function depotFromUrl(p: URLSearchParams = params): number | null {
  const s = p.get('depot');
  if (s === null) return null;
  const n = Math.floor(Number(s));
  return Number.isFinite(n) ? Math.max(1, n) : 1;
}

/**
 * Playtest shortcut: open the sector map instead of a battle, on sector N (`?map=2`; `?map` alone
 * is sector 1). With `?biome`, that sector is drawn in that biome.
 */
export function mapFromUrl(p: URLSearchParams = params): number | null {
  const s = p.get('map');
  if (s === null) return null;
  const n = Math.floor(Number(s || '1'));
  return Number.isFinite(n) ? Math.max(1, n) : 1;
}

/** Playtest shortcut: core component grades (`component:gen` pairs); unknown ones are dropped later. */
export function gradesFromUrl(p: URLSearchParams = params): Record<string, string> {
  return pairsFromUrl('grades', p);
}

/** Playtest shortcut: mod levels (`part.track:level`, e.g. `turret.traverse:2`); unknown ones are dropped later. */
export function modsFromUrl(p: URLSearchParams = params): Record<string, string> {
  return pairsFromUrl('mods', p);
}

function pairsFromUrl(key: string, p: URLSearchParams = params): Record<string, string> {
  const s = p.get(key);
  if (!s) return {};
  return Object.fromEntries(s.split(',').map((pair) => pair.split(':').map((x) => x.trim()) as [string, string]).filter(([slot, id]) => slot && id));
}

export function seedFromUrl(p: URLSearchParams = params): number | null {
  const s = p.get('seed');
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n >>> 0 : null;
}

/** Playtest shortcut: battle length in world units (the HUD's meters × 10), or null for the default. */
export function battleLengthFromUrl(p: URLSearchParams = params): number | null {
  const s = p.get('exit');
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n * 10 : null;
}

/** Playtest shortcut: seconds into the battle at which the treads are destroyed, or null. */
export function immobilizeAtFromUrl(p: URLSearchParams = params): number | null {
  return secondsFromUrl('immobilize', p);
}

/** Playtest shortcut: seconds into the battle at which the magazine is destroyed, or null. */
export function cookOffAtFromUrl(p: URLSearchParams = params): number | null {
  return secondsFromUrl('cookoff', p);
}

function secondsFromUrl(key: string, p: URLSearchParams = params): number | null {
  const s = p.get(key);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Playtest shortcut: the hull built (`?chassis=lance`, any id in `CHASSIS`); unknown ids are ignored. */
export function chassisFromUrl(p: URLSearchParams = params): ChassisId | undefined {
  const c = p.get('chassis');
  return c && c in CHASSIS ? (c as ChassisId) : undefined;
}

/** Dev tool: the hull the title's attract mode holds on (`?attract=strider`), not a practice run; unknown ids are ignored. */
export function attractFromUrl(p: URLSearchParams = params): ChassisId | undefined {
  const c = p.get('attract');
  return c && c in CHASSIS ? (c as ChassisId) : undefined;
}

/**
 * Dev tool: a playtest bot of that play style at the controls of whatever is launched (`?bot=cautious`,
 * any id in `BOT_STYLE_IDS`; `input/botSwitch.ts`). Read only with the dev console on (`dev`), or
 * on the performance report's page (`?perf`, which drives with one); not a practice run, so it
 * keeps the title and the save. Unknown ids are ignored.
 */
export function botFromUrl(p: URLSearchParams = params, dev: boolean = DEV_ENABLED || PERF): BotStyleId | null {
  const s = p.get('bot');
  return dev && s && (BOT_STYLE_IDS as readonly string[]).includes(s) ? (s as BotStyleId) : null;
}

/** The practice run's Behemoth, from every param that builds it (the boot scene's, and the mission builder's preview). */
export function loadoutFromUrl(p: URLSearchParams = params): PracticeLoadout {
  return { chassis: chassisFromUrl(p), addons: addonsFromUrl(p), bays: trailerFromUrl(p), deck: deckFromUrl(p), weapons: weaponsFromUrl(p), shells: shellsFromUrl(p), bindings: bindingsFromUrl(p), grades: gradesFromUrl(p), mods: modsFromUrl(p) };
}

/** Playtest shortcut: every battle's strength (`?strength=strong`), which sets its objective's size. */
export function strengthFromUrl(p: URLSearchParams = params): Strength | undefined {
  const s = p.get('strength');
  return s === 'normal' || s === 'strong' || s === 'objective' ? s : undefined;
}

/**
 * Playtest shortcut: gun trucks on guard (SPEC §7.6) at every field battery and Breach wall
 * (`?guard=on`), or at none (`?guard=off`). Undefined otherwise (the odds, `GUARD`).
 */
export function guardFromUrl(p: URLSearchParams = params): 'on' | 'off' | undefined {
  const s = p.get('guard');
  return s === 'on' || s === 'off' ? s : undefined;
}

/**
 * Playtest shortcut: a Decapitation objective battle's command post forced mobile (SPEC §7.9,
 * `?post=mobile`) or static (`?post=static`). Undefined otherwise (the battle's own draw).
 */
export function postFromUrl(p: URLSearchParams = params): 'mobile' | 'static' | undefined {
  const s = p.get('post');
  return s === 'mobile' || s === 'static' ? s : undefined;
}

/**
 * Playtest shortcut: a city battle's railway gun (SPEC §4.6 "Rail") for certain (`?citygun=on`; it
 * still needs the urban approach and whole rail near two thirds of the way) or none
 * (`?citygun=off`). Undefined otherwise (the battle's own draw).
 */
export function cityGunFromUrl(p: URLSearchParams = params): 'on' | 'off' | undefined {
  const s = p.get('citygun');
  return s === 'on' || s === 'off' ? s : undefined;
}

/** Playtest shortcut: every battle's threat, after the difficulty (`?threat=12`). */
export function threatFromUrl(p: URLSearchParams = params): number | undefined {
  return numberFromUrl('threat', p);
}

/** Playtest shortcut: how fast every battle's alert clock runs (`?pace=2`, ×). */
export function paceFromUrl(p: URLSearchParams = params): number | undefined {
  const n = numberFromUrl('pace', p);
  return n !== undefined && n > 0 ? n : undefined;
}

/**
 * Playtest shortcut: a Pursuit's Monolith (`?mode=pursuit&lead=12&monolith=1.5&battery=0&bays=6&rocket=8`):
 * `lead`, how far behind the machine its prow starts, in the HUD's meters (0: caught at once;
 * given, it starts there with no entrance); `monolith`, its pace as a share of the cruise the hull
 * enters with; `battery`, `bays`, and `rocket`, the seconds between its volleys, its bays'
 * releases, and its heavy rockets (0: it has none). Undefined when none is given (`PURSUIT`'s own).
 */
export function monolithFromUrl(p: URLSearchParams = params): MonolithSetup | undefined {
  const lead = numberFromUrl('lead', p);
  const given = { pace: numberFromUrl('monolith', p), battery: numberFromUrl('battery', p), bays: numberFromUrl('bays', p), rocket: numberFromUrl('rocket', p) };
  const out = { ...(lead !== undefined ? { lead: lead * 10 } : {}), ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Playtest shortcut: salvage the run starts with (`?salvage=500`). */
export function salvageFromUrl(p: URLSearchParams = params): number | undefined {
  const n = numberFromUrl('salvage', p);
  return n === undefined ? undefined : Math.floor(n);
}

/**
 * What `?wear=` can wear down: the core components (`treads` is every one of the chassis' own drive
 * sets: its legs or skirt sections too), the armor (every arc), the ammo, the outboard
 * treads (if fitted), every weapon on the hull, every other add-on with integrity of its own (the
 * plow, the panels, the ECM suite), the trailer (its frame and armor), every trailer module, and
 * the bays' stores (a bunker's loads, a drone bay's drones, a hunter bay's magazines). Besides these,
 * any own drive set after a hull's first, by its id (`DRIVE_SET_IDS`), in place of `treads` for that set.
 */
export const WEAR_PARTS = ['treads', 'sensors', 'fireControl', 'magazine', 'reactor', 'armor', 'ammo', 'outerTreads', 'weapons', 'addons', 'trailer', 'modules', 'stores'] as const;

/** Every hull's own drive sets after its first (`legFR`, `treadsAL`), which `?wear=` can wear one at a time. */
export const DRIVE_SET_IDS: readonly string[] = Object.values(CHASSIS).flatMap((c) => c.drive.sets.slice(1).map((d) => d.id));

/**
 * Playtest shortcut: integrity left at the start, in percent (`?wear=treads:60,armor:50,ammo:25`,
 * `?wear=legFR:0`); unknown parts are dropped.
 */
export function wearFromUrl(p: URLSearchParams = params): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [part, pct] of Object.entries(pairsFromUrl('wear', p))) {
    const n = Number(pct);
    const known = (WEAR_PARTS as readonly string[]).includes(part) || DRIVE_SET_IDS.includes(part);
    if (known && Number.isFinite(n)) out[part] = Math.min(100, Math.max(0, n));
  }
  return out;
}

/** Playtest shortcut: units put on screen ahead at the start (`?spawn=siegeTank:2,lightTank:1`); unknown units are dropped. */
export function spawnFromUrl(p: URLSearchParams = params): Partial<Record<EnemyId, number>> {
  const out: Partial<Record<EnemyId, number>> = {};
  for (const [id, count] of Object.entries(pairsFromUrl('spawn', p))) {
    const n = Math.floor(Number(count));
    if (id in ENEMIES && n > 0) out[id as EnemyId] = Math.min(50, n);
  }
  return out;
}

/** A sapper team's state for `?sappers=` (`devSappers`), with the part it's on, if one is named. */
export interface SapperSetup {
  state: 'climb' | 'aboard' | 'set' | 'laid';
  component?: string;
}

/**
 * Playtest shortcut: a sapper team put on the hull at the start (SPEC §7.5; `devSappers`):
 * `?sappers=climb`, `aboard`, `set`, or `laid`, with a part's id after a colon for `aboard` and
 * `set` (`?sappers=aboard:turret`, `?sappers=set:reactor`). Null for anything else; a part the team
 * won't go for is the lever's to refuse.
 */
export function sappersFromUrl(p: URLSearchParams = params): SapperSetup | null {
  const [state, component] = (p.get('sappers') ?? '').split(':');
  if (state !== 'climb' && state !== 'aboard' && state !== 'set' && state !== 'laid') return null;
  return component ? { state, component } : { state };
}

/**
 * Playtest shortcut: a pair of jump troops beside the hull at the start, in one state (SPEC §7.7;
 * `devJumpTroops`): `?jumptroops=leap`, `air`, or `ground`. Null for anything else.
 */
export function jumpTroopsFromUrl(p: URLSearchParams = params): 'leap' | 'air' | 'ground' | null {
  const s = p.get('jumptroops');
  return s === 'leap' || s === 'air' || s === 'ground' ? s : null;
}

/**
 * Playtest shortcut: a mobile radar ahead at the start (SPEC §7.8; `devRadar`): `?radar=battery` or
 * `launcher` puts one beside a field battery or a missile launcher, `none` one alone. Null for anything else.
 */
export function radarFromUrl(p: URLSearchParams = params): 'battery' | 'launcher' | 'none' | null {
  const s = p.get('radar');
  return s === 'battery' || s === 'launcher' || s === 'none' ? s : null;
}

/**
 * Playtest shortcut: a heavy laser tower (SPEC §7.11): `?laser=near` puts one in view ahead at the
 * start and `far` one several screens ahead (`devLaser`); `wall` gives every Breach wall one
 * (`ObjectiveSpec.laser`). Null for anything else.
 */
export function laserFromUrl(p: URLSearchParams = params): 'near' | 'far' | 'wall' | null {
  const s = p.get('laser');
  return s === 'near' || s === 'far' || s === 'wall' ? s : null;
}

/** What `?fire=` can set burning at the start (`devFire`, `devWreck`, `devPlasma`). */
const ALIGHT = ['ahead', 'wreck', 'plasma'] as const;

/**
 * Playtest shortcut: something burning at the start, to look at fire and plasma as lights (SPEC
 * §11.5): `?fire=ahead,wreck,plasma`, any of them, by commas; what it does not know is ignored.
 */
export function fireFromUrl(p: URLSearchParams = params): (typeof ALIGHT)[number][] {
  const asked = (p.get('fire') ?? '').split(',').map((s) => s.trim());
  return ALIGHT.filter((a) => asked.includes(a));
}

/**
 * Playtest shortcut: the tank the brake brings (SPEC §7.14; `devChaserSetup`): `?chaser=off` (none),
 * `now` (the warning at the start), or `short` (the count fills in `CHASER.devShort` s). Null for anything else.
 */
export function chaserFromUrl(p: URLSearchParams = params): 'off' | 'now' | 'short' | null {
  const s = p.get('chaser');
  return s === 'off' || s === 'now' || s === 'short' ? s : null;
}

/** Playtest shortcut: a command jeep at the start (SPEC §7.13; `devJeep`): `?jeep=guns`, `regiment`, or `alone`. Null for anything else. */
export function jeepFromUrl(p: URLSearchParams = params): 'guns' | 'regiment' | 'alone' | null {
  const s = p.get('jeep');
  return s === 'guns' || s === 'regiment' || s === 'alone' ? s : null;
}

/** Playtest shortcut: an infantry regiment at the start (SPEC §7.12; `devRegiment`): `?regiment=near` or `post`. Null for anything else. */
export function regimentFromUrl(p: URLSearchParams = params): 'near' | 'post' | null {
  const s = p.get('regiment');
  return s === 'near' || s === 'post' ? s : null;
}

/**
 * Playtest shortcut: an APC at the start (SPEC §7.10; `devApc`): `?apc=run` or `drop`, carrying
 * `?apcload=` (`parseApcLoad`) or, without one, a load drawn from the battle's mix. Null for anything else.
 */
export function apcFromUrl(p: URLSearchParams = params): { how: 'run' | 'drop'; load: ApcLoad | null } | null {
  const how = p.get('apc');
  if (how !== 'run' && how !== 'drop') return null;
  return { how, load: parseApcLoad(p.get('apcload') ?? '') };
}

/**
 * An APC's load as written for `?apcload=` and the dev console: one or two teams inside, of the kinds
 * it carries there (`ApcDef.inside`), or an infantry regiment alone (it fills the hold), then after a
 * slash what rides its deck (`ApcDef.riders`, or `none`): `sappers,infantry/jumpTroops`,
 * `infantryRegiment/infantry`. Null for blank or anything it couldn't carry.
 */
export function parseApcLoad(text: string): ApcLoad | null {
  const a = ENEMIES.apc.apc!;
  const [teams = '', deck = 'none'] = text.trim().split('/');
  const inside = teams.split(',').map((t) => t.trim()).filter((t) => t.length > 0) as EnemyId[];
  const riders = deck.trim() || 'none';
  if (inside.length === 0 || inside.length > a.seats || !inside.every((id) => (a.inside[id] ?? 0) > 0)) return null;
  if (inside.length > 1 && inside.some((id) => ENEMIES[id].regiment)) return null;
  if (riders !== 'none' && !((a.riders[riders as EnemyId] ?? 0) > 0)) return null;
  return { inside, riders: riders === 'none' ? null : (riders as EnemyId) };
}

/** Playtest shortcut: the battle's music (`?music=arctic`, a biome's piece; `?music=juggernaut`, any piece by its id; `off` for none). */
export function musicFromUrl(p: URLSearchParams = params): Piece | 'off' | undefined {
  const m = p.get('music');
  if (m === 'off') return 'off';
  if (m && m in BIOMES) return PIECES[m as BiomeId];
  return SCORES.find((s) => s.piece.id === m)?.piece;
}

/** Playtest shortcut: the sound's output buffer (`?latency=interactive`; `balanced`, `playback`). Default `DEFAULT_LATENCY`. */
export function latencyFromUrl(p: URLSearchParams = params): Latency {
  const l = p.get('latency');
  return (LATENCIES as readonly string[]).includes(l ?? '') ? (l as Latency) : DEFAULT_LATENCY;
}

/** Playtest shortcut: the sound (`?rate=device`, the full sound: the device's own rate, at most 48 kHz; `32000`, the lighter). Default `auto`: the probe at start decides (audio/context.ts). */
export function rateFromUrl(p: URLSearchParams = params): RateAsk {
  const r = p.get('rate');
  return (RATES as readonly string[]).includes(r ?? '') ? (r as RateAsk) : 'auto';
}

/** Playtest shortcut: `?contexts=one` makes the battle's music on the effects' audio context, as before Dec 21. Default `two`: the music on a context of its own (audio/context.ts `makeAudioContexts`). */
export function contextsFromUrl(p: URLSearchParams = params): ContextCount {
  return p.get('contexts') === 'one' ? 'one' : 'two';
}

/**
 * The voices whose notes are rendered ahead and played from memory. Unless asked, `BAKE_DEFAULT` (the
 * col legno), or every voice `BAKE` allows on the slow-machine tier (`light`). Playtest shortcut: `?bake=` a list, comma-separated, of the voices `BAKE` allows
 * (`?bake=legno,timpani`), `all` of them, or `none` (every note live).
 */
export function bakeFromUrl(p: URLSearchParams = params, light = false): BakeVoice[] {
  return bakeVoices(p.get('bake'), light);
}

/** Playtest shortcut: the music's heat held at this (`?heat=0.6`, 0 to 1). */
export function heatFromUrl(p: URLSearchParams = params): number | undefined {
  const n = numberFromUrl('heat', p);
  return n === undefined ? undefined : Math.min(1, n);
}

/**
 * `?desk`: battles play their music with what the sound desk (`sound.html`) last saved in this browser,
 * its settings and its changed pieces (`audio/deskSession.ts`). Not a practice run.
 */
export function deskFromUrl(p: URLSearchParams = params): boolean {
  return p.has('desk');
}

/** The dev console's switches, set from the start of every battle (`?god&freeze&nospawns&debug&speed=0.5`). */
export interface DevSwitches {
  god: boolean;
  freeze: boolean;
  nospawns: boolean;
  debug: boolean;
  speed: number;
}

export function devSwitchesFromUrl(p: URLSearchParams = params): DevSwitches {
  const speed = numberFromUrl('speed', p);
  return { god: p.has('god'), freeze: p.has('freeze'), nospawns: p.has('nospawns'), debug: p.has('debug'), speed: speed && speed > 0 ? speed : 1 };
}

/** A non-negative number, or undefined when missing, blank, or bad. */
function numberFromUrl(key: string, p: URLSearchParams): number | undefined {
  const s = p.get(key);
  if (s === null || s.trim() === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * Battle screen layout: the battlefield is a centered vertical column (about 60% of the width,
 * in whole tiles) with HUD panels on either side.
 */
export interface BattleLayout {
  width: number;
  height: number;
  /** Battlefield width in tiles (the sim's lateral rows). */
  fieldTiles: number;
  fieldW: number;
  /** Screen x of the battlefield's left edge (= left panel width). */
  fieldX: number;
}

export function battleLayout(res: Resolution, tile: number): BattleLayout {
  const fieldTiles = Math.floor((res.width * 0.6) / tile);
  const fieldW = fieldTiles * tile;
  return { width: res.width, height: res.height, fieldTiles, fieldW, fieldX: Math.floor((res.width - fieldW) / 2) };
}

/**
 * How the game is drawn on screen. The art lives at the low internal resolution, but the canvas
 * is backed by physical screen pixels: `scale` is the largest whole number of physical pixels
 * per game pixel that fits the window, and cameras zoom by it. Game pixels stay square and crisp,
 * while scrolling and movement step one *screen* pixel at a time instead of one chunky game
 * pixel (which made slow scrolling choppy). Counting physical pixels (not CSS pixels) gives finer
 * steps on high-DPI screens.
 */
export interface RenderScale {
  /** Physical pixels per game pixel (integer). Cameras zoom by this. */
  scale: number;
  /** Canvas backing size in physical pixels. */
  width: number;
  height: number;
  /** CSS zoom that shows the canvas at one backing pixel per physical pixel. */
  cssZoom: number;
}

export function renderScale(res: Resolution): RenderScale {
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min((window.innerWidth * dpr) / res.width, (window.innerHeight * dpr) / res.height);
  const scale = Math.max(1, Math.floor(fit));
  return { scale, width: res.width * scale, height: res.height * scale, cssZoom: 1 / dpr };
}

