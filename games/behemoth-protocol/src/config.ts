/**
 * The page's configuration: the internal resolution (`RESOLUTION`, `?res=480` or `?res=640` beside
 * the default 576×324, SPEC §16 Q8), the battle's layout and the screen's scale, the performance
 * report's standard scene (`PERF_SCENE`, `pageParams`), and the page's setup.
 *
 * **Every param is declared and parsed in `params.ts`** (`PARAM_DEFS`: each row's key, its builder
 * control, whether it makes a practice run, and how its text becomes its value; what each one means
 * is its row's help and FEATURES §1 "Practice URL parameters"). **The page's address is read once,
 * as the page starts, into its setup** (`PageSetup`, made by `pageSetup` from the table's record;
 * main.ts makes the page's one and `scenes/page.ts` holds it), with what several rows give together
 * worked out by functions of the record (`recipeFrom`, `loadoutFrom`, …). Anything with params of its
 * own (the mission builder, the tests) reads the table itself: one param with `paramValue('key', p)`,
 * what several give with their function on `paramValues(p)`.
 */

import type { ApproachId } from './content/approaches';
import type { BiomeId } from './content/biomes';
import type { LIGHT } from './content/tuning';
import type { WeaponId } from './content/weapons';
import type { BotStyleId } from './content/botStyles';
import type { ApcLoad } from './sim/apc';
import type { MonolithSetup } from './sim/monolith';
import type { PracticeLoadout } from './sim/practice';
import { paramValue, paramValues, PRACTICE_KEYS, type ParamValues, type LAMP_KINDS, type LIGHT_CAUSES, type LIGHT_LOOKS, type LIGHT_RATE_CHECKS, type LIGHT_RATES, type QUALITIES } from './params';

export { parseApcLoad, WEAR_PARTS } from './params';

export interface Resolution {
  width: number;
  height: number;
}

/** The standard scene's seed: the start's light check works its frame under this battle's sun (render/light/pilot.ts `probeFrame`). */
export const PERF_SEED = 3;

/**
 * The performance report's standard scene (`?perf`; FEATURES §1 "The performance report"): the
 * baseline's "day", an ordinary Assault on a clear day, the standard bot driving and `god` on so
 * every machine plays the same battle; a fresh record and fresh discoveries, as a new player's,
 * and neither saved.
 */
export const PERF_SCENE = `seed=${PERF_SEED}&mode=assault&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh`;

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

/**
 * The scene the performance report plays, as a query (every param but `perf`; a flag bare): what its report says it ran.
 * (`?perf`: the page plays one battle by itself at full, low, and off, and ends on a report of how this machine drew
 * it, `src/perf/`; FEATURES §1 "The performance report". It works without `dev` and turns nothing of the dev console
 * on but its bot and its switches from the URL.)
 */
export function perfScene(p: URLSearchParams): string {
  return [...p].filter(([k]) => k !== 'perf').map(([k, v]) => (v ? `${k}=${v}` : k)).join('&');
}

/**
 * The internal resolution (`?res=`): the one value of the page's address read when this file loads,
 * a constant every layer lays itself out by (the default outside a browser).
 */
export const RESOLUTION: Resolution = paramValue('res', new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search));

/** One of the light's looks (`LIGHT_LOOKS`, params.ts): soft is the game's; the dev console switches to the other two to compare. */
export type LightLook = (typeof LIGHT_LOOKS)[number];

/** How much light is worked (`QUALITIES`, params.ts). */
export type Quality = (typeof QUALITIES)[number];

/** Why a page starts with the light off by itself (`LIGHT_CAUSES`, params.ts). */
export type LightCause = (typeof LIGHT_CAUSES)[number];

/** How often a battle's light is worked and shown (`LIGHT_RATES`, params.ts). */
export type LightRate = (typeof LIGHT_RATES)[number];

/** What the timing of the light's hand-over is pretended to find (`LIGHT_RATE_CHECKS`, params.ts). */
export type LightRateCheck = (typeof LIGHT_RATE_CHECKS)[number];

/** A kind of lamp (`LAMP_KINDS`, params.ts): the hull's spotlights, the enemy's headlights, the traffic's, the streetlights, the lit buildings. */
export type LampKind = keyof typeof LAMP_KINDS;
/** A kind of lamp's lever: as the battle has it (lit by night), on whatever the time and weather, or off. */
export type LampLever = 'battle' | 'on' | 'off';

/** A time of day the light can be set to (`LIGHT.sun`): three by day, and night. */
export type TimeOfDay = keyof typeof LIGHT.sun;

/** A sapper team's state for `?sappers=` (`devSappers`), with the part it's on, if one is named. */
export interface SapperSetup {
  state: 'climb' | 'aboard' | 'set' | 'laid';
  component?: string;
}

/** The dev console's switches, set from the start of every battle (`?god&freeze&nospawns&debug&speed=0.5`). */
export interface DevSwitches {
  god: boolean;
  freeze: boolean;
  nospawns: boolean;
  debug: boolean;
  speed: number;
}

// ── The page's setup ───────────────────────────────────────────────────────────────────────────

/** A practice run: a param that makes one (`PRACTICE_KEYS`) is in these params, whatever its value. Its presence, so it can't be read off the record. */
export function isPractice(p: URLSearchParams): boolean {
  return PRACTICE_KEYS.some((k) => p.has(k));
}

// What several rows give together, each a function of the table's record (`paramValues(p)`, params.ts):
// the page's setup below is made with them, and the mission builder and the tests call them on params of their own.

/** The biome and approach every battle is fought over (`?biome=arctic`, `?approach=pass`; `?approach=none`, null: the biome's own mix). A key not given, or an unknown id, is left out. */
export function recipeFrom(v: ParamValues): { biome?: BiomeId; approach?: ApproachId | null } {
  return { ...(v.biome !== undefined ? { biome: v.biome } : {}), ...(v.approach !== undefined ? { approach: v.approach } : {}) };
}

/** A weapon's field trial (`?trial=railgun`), with how much is counted so far (`?trialcount=N`, null without it). Undefined when not asked for. */
export function trialFrom(v: ParamValues): { weapon: WeaponId; have: number | null } | undefined {
  return v.trial === undefined ? undefined : { weapon: v.trial, have: v.trialcount };
}

/** The quality the address names (`?quality=`), full without one: what the page's light is made at before the start's check chooses. */
export function qualityFrom(v: ParamValues): Quality {
  return v.quality ?? 'full';
}

/**
 * Where the start ends: the title, a practice link's battle, or a practice link's other screen (the
 * map, a depot, an event, a summary, the terrain preview). The start-up screen's last step (startup/steps.ts).
 */
export type FirstScreen = 'title' | 'battle' | 'screen';

/**
 * Where a page's start ends (the start-up screen's last step, startup/steps.ts): the title; a
 * practice link's battle; or a practice link's other first screen (the terrain preview, a run
 * summary, an event, the map, a depot), in the order BootScene goes by. `practice`: `isPractice` of
 * the same params.
 */
export function firstScreenFrom(v: ParamValues, practice: boolean): FirstScreen {
  if (v.terrain) return 'screen';
  if (!practice) return 'title';
  if (v.summary !== null) return 'screen';
  if (v.endless !== null || v.survivor !== null || v.objective !== null) return 'battle';
  return v.event !== null || v.map !== null || v.depot !== null ? 'screen' : 'battle';
}

/** The playtest bot at the controls (`?bot=cautious`), read only where `dev` says: with the dev console on, or on the performance report's page. Null otherwise. */
export function botFrom(v: ParamValues, dev: boolean): BotStyleId | null {
  return dev ? v.bot : null;
}

/** The practice run's Behemoth, from every param that builds it (the boot scene's, and the mission builder's preview); the armor's kind only when one is asked for. */
export function loadoutFrom(v: ParamValues): PracticeLoadout {
  return { chassis: v.chassis, addons: v.addons, bays: v.trailer, deck: v.deck, weapons: v.weapons, gens: v.gens, shells: v.shells, bindings: v.bindings, grades: v.grades, mods: v.mods, ...(v.armor ? { armor: v.armor } : {}) };
}

/** A Pursuit's Monolith (`?lead`, `?monolith`, `?battery`, `?bays`, `?rocket`): only what is given. Undefined when none is (`PURSUIT`'s own). */
export function monolithFrom(v: ParamValues): MonolithSetup | undefined {
  const given = { pace: v.monolith, battery: v.battery, bays: v.bays, rocket: v.rocket };
  const out = { ...(v.lead !== undefined ? { lead: v.lead } : {}), ...Object.fromEntries(Object.entries(given).filter(([, x]) => x !== undefined)) };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** An APC at the start (`?apc=run|drop`), carrying `?apcload=` (null: a load drawn from the battle's mix). Null when not asked for. */
export function apcFrom(v: ParamValues): { how: 'run' | 'drop'; load: ApcLoad | null } | null {
  return v.apc === null ? null : { how: v.apc, load: v.apcload };
}

/** The dev console's switches from the start of every battle (`?god&freeze&nospawns&debug&speed=0.5`). */
export function devSwitchesFrom(v: ParamValues): DevSwitches {
  return { god: v.god, freeze: v.freeze, nospawns: v.nospawns, debug: v.debug, speed: v.speed };
}

/**
 * What the page's address asks for, read once as the page starts (`pageSetup`; main.ts makes the
 * page's one) and handed down: main.ts to the scenes (`scenes/page.ts`) and the dev console, and
 * from them what each needs to the battle's sound, the light, and the bot switch, which read no
 * address themselves. Frozen all the way down (but the resolution, a table's own object): what is
 * handed on to something that changes it is copied there.
 */
export interface PageSetup {
  /** Every param's value, read by its row (the table's record, `paramValues`) from the page's params as the game reads them (`pageParams`). */
  readonly values: ParamValues;
  /** A practice run (`isPractice`): the title is skipped and nothing is saved. */
  readonly practice: boolean;
  /** The dev console is available: the dev server, or `?dev` in the address. */
  readonly dev: boolean;
  /** The scene the performance report plays (`perfScene`): what its report says it ran. */
  readonly perfScene: string;
  readonly firstScreen: FirstScreen;
  readonly quality: Quality;
  readonly recipe: { biome?: BiomeId; approach?: ApproachId | null };
  readonly trial: { weapon: WeaponId; have: number | null } | undefined;
  /** The bot at the controls from the start: read with the dev console on, or on the performance report's page. */
  readonly bot: BotStyleId | null;
  readonly loadout: PracticeLoadout;
  readonly monolith: MonolithSetup | undefined;
  readonly apc: { how: 'run' | 'drop'; load: ApcLoad | null } | null;
  readonly switches: DevSwitches;
}

/**
 * The setup a page at these params gets: `p` as the address gives it (`pageParams` is applied here,
 * so `?perf` alone is the performance report's standard scene).
 */
export function pageSetup(p: URLSearchParams): PageSetup {
  const asked = pageParams(p);
  const values = paramValues(asked);
  const practice = isPractice(asked);
  const dev = import.meta.env.DEV || values.dev;
  const setup: PageSetup = {
    values,
    practice,
    dev,
    perfScene: perfScene(asked),
    firstScreen: firstScreenFrom(values, practice),
    quality: qualityFrom(values),
    recipe: recipeFrom(values),
    trial: trialFrom(values),
    bot: botFrom(values, dev || values.perf),
    loadout: loadoutFrom(values),
    monolith: monolithFrom(values),
    apc: apcFrom(values),
    switches: devSwitchesFrom(values),
  };
  // Not the resolution, a table's own object and no row's making (with a name every object inherits, not even
  // that: TODO "Known bugs and gaps").
  for (const [key, value] of Object.entries(values)) if (key !== 'res') freeze(value);
  for (const part of Object.values(setup)) if (part !== values) freeze(part);
  Object.freeze(values);
  return Object.freeze(setup);
}

/** A plain object or an array frozen all the way down; anything else is left as it is. */
function freeze(x: unknown): void {
  if (typeof x !== 'object' || x === null || Object.isFrozen(x)) return;
  if (!Array.isArray(x) && Object.getPrototypeOf(x) !== Object.prototype) return;
  Object.freeze(x);
  Object.values(x).forEach(freeze);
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

