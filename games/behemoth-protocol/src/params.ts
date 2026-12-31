import { ADDONS } from './content/addons';
import { APPROACHES } from './content/approaches';
import { BIOME_IDS, BIOMES, type BiomeId } from './content/biomes';
import { BOT_STYLE_IDS, BOT_STYLES } from './content/botStyles';
import { CHASSIS } from './content/chassis';
import { COMMENDATION_IDS, type CommendationId } from './content/commendations';
import { CONDITIONS } from './content/conditions';
import { DIFFICULTIES } from './content/difficulties';
import { DIRECTIVES } from './content/directives';
import { DOCTRINES } from './content/doctrines';
import { ENEMIES, type EnemyId } from './content/enemies';
import { MAP_EVENTS } from './content/mapEvents';
import { MODES } from './content/modes';
import { BIOME_PIECES, DEFAULT_LATENCY, LATENCIES, MONOLITH_PIECE, PIECE_IDS, RATES, type PieceId } from './content/sound';
import { parseTrain, type TrainCarId } from './content/trainCars';
import { TRIAL_IDS } from './content/trials';
import { LIGHT, SCALE, TRENCH } from './content/tuning';
import { ARMOR_KINDS, type Gen } from './content/upgrades';
import { WEAPONS } from './content/weapons';
import type { ApcLoad } from './sim/apc';
import { flag, list, number, oneOf, pairs, readUrlParam, readUrlParams, someOf, type UrlParam, type UrlValues } from './urlParams';

/**
 * Every URL parameter the game reads, declared once (FEATURES §1 "Practice URL parameters", "Mission
 * builder"): a row gives the dev console's mission builder its control (`dev/builder.ts` draws one
 * for each) and says how the address's text for its key becomes its value (`parse`, on the machinery
 * of `urlParams.ts`), and that value's type. The game reads a param through the table
 * (`paramValue('seed', p)`, typed by its row; the whole record, `paramValues(p)`), so a
 * parameter added to this table is in both. **A new feature that can be set up for a test gets a
 * row here**: a plain value (`select`, `number`, `text`, `flag`) gets its control for free; a
 * compound one names a `widget`, and the builder's `WIDGETS` table must draw it (the typecheck fails
 * until it does). A row reads its own key and nothing else; what is made from several keys or the
 * page's state is put together where it is read.
 *
 * Option lists come from the content tables, so a new biome, mode, doctrine, piece, or look shows
 * up without touching this file (`tests/dev/params.test.ts` checks). The table imports only `content/`,
 * `sim/`, and `urlParams.ts`: a list made from a table elsewhere (the looks, the baked voices) is named
 * by its row (`selectFrom`) and made by the builder, and a row whose value is one of `audio/`'s things
 * gives its id (the music's piece), which `audio/` looks up where it acts on it.
 */

/** The builder's sections, in the order it shows them. */
export const PARAM_GROUPS = {
  start: 'Start',
  run: 'Run',
  battle: 'Battle',
  ground: 'Ground and weather',
  enemy: 'Enemy',
  behemoth: 'Behemoth',
  state: 'Condition at the start',
  audio: 'Music',
  dev: 'Dev switches',
} as const;
export type ParamGroup = keyof typeof PARAM_GROUPS;

/** Compound controls the builder draws itself; each claims the params that name it. */
export type WidgetId = 'start' | 'loadout' | 'mix' | 'spawn' | 'train' | 'wear';

/**
 * Option lists the builder makes itself, from tables this file may not import (`render/`'s looks,
 * `audio/`'s baked voices): a row names one, and the builder's `OPTION_LISTS` (dev/scenario.ts) must
 * make it (the typecheck fails until it does).
 */
export type OptionListId = 'looks' | 'bakeVoices';

export type Option = readonly [value: string, label: string];

export type ParamInput =
  | { kind: 'select'; options: () => readonly Option[] }
  /** A select whose options the builder makes from the list named. */
  | { kind: 'selectFrom'; list: OptionListId }
  | { kind: 'number'; min?: number; max?: number; step?: number; placeholder?: string }
  | { kind: 'text'; placeholder?: string }
  /** Present or not (`?god`); no value. */
  | { kind: 'flag' }
  | { kind: 'widget'; widget: WidgetId }
  /** No control: a param of the page's own (`?dev`, `?terrain`), which the builder never sets and carries over from the page as it is (`PASSTHROUGH_KEYS`). */
  | { kind: 'none' };

export interface ParamDef extends UrlParam {
  group: ParamGroup;
  label: string;
  /** One line for the builder (its tooltip and hint). */
  help: string;
  /** Makes a practice run: skips the title, never saves (`isPractice` and the page's setup's `practice`, config.ts). */
  practice: boolean;
  input: ParamInput;
}

const ids = (table: object): Option[] => Object.keys(table).map((id) => [id, id]);
const named = (table: Record<string, { name: string }>): Option[] => Object.entries(table).map(([id, d]) => [id, d.name]);

/**
 * The light's looks (SPEC §11.5 "The look"), all worked from the same heights. `soft` is the game's:
 * smooth light a game pixel at a time, as chunky as the art. The other two are kept to compare it
 * with: `stepped` (a game pixel at a time, in steps, hard shadows) and `smooth` (three times finer
 * than the art, blended).
 */
export const LIGHT_LOOKS = ['soft', 'stepped', 'smooth'] as const;

/**
 * How much light is worked (SPEC §11.5 "Slow machines and old browsers"): `full`, everything;
 * `low`, the same look and the same lights, fewer of them throwing shadows (`LIGHT.lowCasters`);
 * `off`, none worked. Off is what a page with none asked for starts at by itself where the start's
 * check finds the light can't run well (`LIGHT_CAUSES`); else it starts at full.
 */
export const QUALITIES = ['full', 'low', 'off'] as const;

/**
 * Why a page with no quality asked for starts with the light off by itself (render/light/lightChoice.ts):
 * the browser drawing in software, by either graphics context's renderer name; the light alone too
 * slow at the start's check (`LIGHT.tooSlow`); or no WebGL2. `?lightcheck=` pretends each.
 */
export const LIGHT_CAUSES = ['software', 'slow', 'nowebgl2'] as const;

/**
 * How often a battle's light is worked and shown (render/light/rate.ts; FEATURES §12 "The light a
 * frame late, or every other frame"): `every`, every frame, as it always was (the default); `late`,
 * every frame, the picture handed over a frame after it was worked; `half`, every other frame.
 * With none asked for, the page chooses between every and late by itself, by timing the hand-over
 * of the light's picture over a battle's first frames (`LIGHT.slowHandOver`); half only when asked.
 */
export const LIGHT_RATES = ['every', 'late', 'half'] as const;

/** What the timing of the light's hand-over is pretended to find (`?lightratecheck=`): slow (so late is chosen) or fast (every). */
export const LIGHT_RATE_CHECKS = ['slow', 'fast'] as const;

/**
 * The kinds of lamp (SPEC §11.5 "The lights"; render/light/lamps.ts), each with its lever's name in
 * the dev console: what the one question "are this kind's lamps on?" is asked of, what `?lamps=`
 * sets, and the console's rows. A kind of lamp added later is a name here, its lights, and
 * nothing more (the searchlights, the sixth, were).
 */
export const LAMP_KINDS = { hull: "Hull's spotlights", enemy: "Enemy's headlights", traffic: "Traffic's headlights", street: 'Streetlights', building: 'Lit buildings', search: 'Searchlights' } as const;

/**
 * What `?wear=` can wear down: the core components (`treads` is every one of the chassis' own drive
 * sets: its legs or skirt sections too), the armor (every arc), the ammo, the outboard
 * treads (if fitted), every weapon on the hull, every other add-on with integrity of its own (the
 * plow, the panels, the ECM suite), the trailer (its frame and armor), every trailer module, and
 * the bays' stores (a bunker's loads, a drone bay's drones). Besides these,
 * any own drive set after a hull's first, by its id (`DRIVE_SET_IDS`), in place of `treads` for that set.
 */
export const WEAR_PARTS = ['treads', 'sensors', 'fireControl', 'magazine', 'reactor', 'armor', 'ammo', 'outerTreads', 'weapons', 'addons', 'trailer', 'modules', 'stores'] as const;

/** Every hull's own drive sets after its first (`legFR`, `treadsAL`), which `?wear=` can wear one at a time. */
export const DRIVE_SET_IDS: readonly string[] = Object.values(CHASSIS).flatMap((c) => c.drive.sets.slice(1).map((d) => d.id));

/** What `?fire=` can set burning at the start (`devFire`, `devWreck`, `devPlasma`). */
const ALIGHT = ['ahead', 'wreck', 'plasma'] as const;

/** `?res=`: the internal resolutions to compare (SPEC §16 Q8); 576×324 without one. */
const RESOLUTIONS: Record<string, { width: number; height: number }> = {
  '480': { width: 480, height: 270 },
  '576': { width: 576, height: 324 },
  '640': { width: 640, height: 360 },
};

// ── How the rows read their text (urlParams.ts has the common kinds) ───────────────────────────

/**
 * A key of a content table, one of the table's own: empty text is none, and so is a name the table
 * lacks, a name every object inherits (`constructor`, `toString`, `__proto__`) among them.
 */
const inTable =
  <T extends object>(table: T) =>
  (text: string | null): (keyof T & string) | undefined =>
    text && Object.hasOwn(table, text) ? (text as keyof T & string) : undefined;

/**
 * The furthest supply line a practice endless run starts from (`?endless=N`; over it, this): a start lays
 * its posts at once, 35 ms at line 1,000 and seconds, then minutes, past it (the user's limit, Dec 29, 2026).
 */
export const ENDLESS_START_MAX = 1000;

/** Where a start param opens (`?objective=N`, `?map=N`, `?depot=N`): N, at least 1; given with no number or a bad one, 1. */
const startAt = number({ absent: null, bad: 1, blank: 'zero', whole: true, min: 1, below: 'clamp' });

/** A size, a pace, or a time not below 0 (`?threat`, the Monolith's): undefined for none, blank, or bad. */
const size = number({ blank: 'bad', min: 0 });

/** Seconds into the battle (`?immobilize`, `?cookoff`): not below 0; null for none, blank, or a bad one. */
const seconds = number({ absent: null, min: 0 });

/** A trailer's or the deck's bays, first first: each id, or null for an empty one (`-` or nothing); null for no list. */
function bays(text: string | null): (string | null)[] | null {
  if (text === null) return null;
  return text.split(',').map((x) => (x.trim() === '-' || x.trim() === '' ? null : x.trim()));
}

/** `?train=`: an Intercept's cars, front to back, by id or short name; unknown cars skipped, undefined for none. */
function train(text: string | null): TrainCarId[] | undefined {
  const cars = text ? parseTrain(text) : [];
  return cars.length > 0 ? cars : undefined;
}

/**
 * `?mix=`: `unit:weight` pairs; unknown units, objectives, and weights not above 0 dropped, and a weight
 * that is no finite number (`Infinity`) too, as `?wear` drops one: weights are odds against each other,
 * with no most to hold one to; undefined when nothing is left.
 */
function mix(text: string | null): Partial<Record<EnemyId, number>> | undefined {
  const out: Partial<Record<EnemyId, number>> = {};
  for (const [id, weight] of Object.entries(pairs(text))) {
    const n = Number(weight);
    if (Object.hasOwn(ENEMIES, id) && ENEMIES[id as EnemyId].spawn !== 'objective' && Number.isFinite(n) && n > 0) out[id as EnemyId] = n;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** `?spawn=`: `unit:count` pairs, each count rounded down and at most 50; unknown units and counts below 1 dropped. */
function spawn(text: string | null): Partial<Record<EnemyId, number>> {
  const out: Partial<Record<EnemyId, number>> = {};
  for (const [id, count] of Object.entries(pairs(text))) {
    const n = Math.floor(Number(count));
    if (Object.hasOwn(ENEMIES, id) && n > 0) out[id as EnemyId] = Math.min(50, n);
  }
  return out;
}

/** `?wear=`: `part:percent` pairs, each held to 0 to 100; parts not in `WEAR_PARTS` or `DRIVE_SET_IDS`, and bad numbers, dropped. */
function wear(text: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [part, pct] of Object.entries(pairs(text))) {
    const n = Number(pct);
    const known = (WEAR_PARTS as readonly string[]).includes(part) || DRIVE_SET_IDS.includes(part);
    if (known && Number.isFinite(n)) out[part] = Math.min(100, Math.max(0, n));
  }
  return out;
}

/** `?sappers=`: a state, and after a colon the part it's on; null for a state it doesn't know. */
function sappers(text: string | null): { state: 'climb' | 'aboard' | 'set' | 'laid'; component?: string } | null {
  const [state, component] = (text ?? '').split(':');
  if (state !== 'climb' && state !== 'aboard' && state !== 'set' && state !== 'laid') return null;
  return component ? { state, component } : { state };
}

/** `?lamps=`: `kind:on` or `kind:off` by commas, each side of a colon trimmed; what it does not know is ignored, a kind named twice takes the last it knows. */
function lamps(text: string | null): Partial<Record<keyof typeof LAMP_KINDS, 'on' | 'off'>> {
  const out: Partial<Record<keyof typeof LAMP_KINDS, 'on' | 'off'>> = {};
  for (const part of (text ?? '').split(',')) {
    const [kind, lever] = part.split(':').map((x) => x.trim());
    if (kind && Object.hasOwn(LAMP_KINDS, kind) && (lever === 'on' || lever === 'off')) out[kind as keyof typeof LAMP_KINDS] = lever;
  }
  return out;
}

/** `?commend=`: ids granted, or taken back with a `-`; unknown ids ignored. */
function commend(text: string | null): { grant: CommendationId[]; revoke: CommendationId[] } {
  const out: { grant: CommendationId[]; revoke: CommendationId[] } = { grant: [], revoke: [] };
  for (const part of (text ?? '').split(',').map((x) => x.trim())) {
    const id = part.replace(/^-/, '') as CommendationId;
    if (COMMENDATION_IDS.includes(id)) (part.startsWith('-') ? out.revoke : out.grant).push(id);
  }
  return out;
}

/** `?music=`: `off`, a biome's piece's id by the biome, or any piece's id; undefined for anything else (a name every object inherits too). */
function music(text: string | null): PieceId | 'off' | undefined {
  if (text === 'off') return 'off';
  if (text !== null && Object.hasOwn(BIOME_PIECES, text)) return BIOME_PIECES[text as BiomeId];
  return PIECE_IDS.find((id) => id === text);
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

/** In the builder's order within each group. */
export const PARAM_DEFS = [
  // Start: where the practice run opens (one of these, or the opening battle).
  { key: 'objective', group: 'start', label: 'Objective battle', help: "Straight into sector N's objective battle (the Directive's).", practice: true, input: { kind: 'widget', widget: 'start' }, parse: startAt },
  { key: 'map', group: 'start', label: 'Sector map', help: 'Opens the sector map at the start of sector N instead of a battle.', practice: true, input: { kind: 'widget', widget: 'start' }, parse: startAt },
  { key: 'depot', group: 'start', label: 'Depot', help: 'Opens the depot after N battles won (stock for sector ⌈N/2⌉), with salvage to spend.', practice: true, input: { kind: 'widget', widget: 'start' }, parse: startAt },
  { key: 'event', group: 'start', label: 'Event', help: 'Opens that event (blank: one drawn from the seed) with a worn Behemoth.', practice: true, input: { kind: 'widget', widget: 'start' }, parse: (t) => (t === null ? null : (inTable(MAP_EVENTS)(t) ?? 'random')) },
  { key: 'summary', group: 'start', label: 'Run summary', help: "Previews the run summary screen (endless: an endless run's).", practice: true, input: { kind: 'widget', widget: 'start' }, parse: (t) => (t === null ? null : oneOf(['failed', 'destroyed', 'endless'], 'won')(t)) },
  { key: 'endless', group: 'start', label: 'No extraction', help: 'An endless run (No extraction) on the hull, ground, weather, and seed asked for, from supply line N with its threat and distance (blank: the start; 1,000 at most). Ignores the lock; never counts for the endless best or the record.', practice: true, input: { kind: 'widget', widget: 'start' }, parse: number({ absent: null, bad: 0, blank: 'zero', whole: true, min: 0, below: 'clamp', max: ENDLESS_START_MAX }) },
  { key: 'survivor', group: 'start', label: 'As survivor', help: "An endless run (No extraction) as the K-th survivor on this page's list (the first is 1): the samples with survivors=N under Dev switches, else the ones saved in this browser. Repaired and rearmed, under its own callsign; with the supply line, ground, weather, and seed asked for. Ignores the lock; never counts for the endless best or the record.", practice: true, input: { kind: 'number', min: 1, max: 8, step: 1 }, parse: number({ absent: null, whole: true, min: 1 }) },

  { key: 'seed', group: 'run', label: 'Seed', help: 'The run seed; its opening battle uses it. Blank: random.', practice: true, input: { kind: 'number', min: 0, step: 1, placeholder: 'random' }, parse: (t) => { const n = number({ absent: null })(t); return n === null ? null : n >>> 0; } },
  { key: 'difficulty', group: 'run', label: 'Difficulty', help: 'The run\'s difficulty (a practice run without it is Normal).', practice: true, input: { kind: 'select', options: () => named(DIFFICULTIES) }, parse: inTable(DIFFICULTIES) },
  { key: 'sectors', group: 'run', label: 'Sectors', help: "The run's length in sectors.", practice: true, input: { kind: 'number', min: 1, max: BIOME_IDS.length, step: 1 }, parse: number({ whole: true, min: 1, below: 'clamp', max: BIOME_IDS.length }) },
  { key: 'sector', group: 'run', label: 'Odds from sector', help: "The sector the odds are read from (1 and up, as the depot's header counts them): what generations a practice depot offers (with ?depot=N; default sector ⌈N/2⌉), and the generations of the enemy units every battle buys (default the battle's own sector: 1 for a practice battle, N for ?objective=N). Not in an endless run, whose supply lines count as sectors.", practice: true, input: { kind: 'number', min: 1, step: 1, placeholder: 'its own' }, parse: number({ absent: null, blank: 'bad', whole: true, min: 1, below: 'clamp' }) },
  { key: 'directive', group: 'run', label: 'Directive', help: "The run's Directive (sets what its objective battles ask).", practice: true, input: { kind: 'select', options: () => named(DIRECTIVES) }, parse: inTable(DIRECTIVES) },
  { key: 'maprivers', group: 'run', label: 'Map rivers', help: "River battles on the run's map (SPEC §W2): all puts one on every node that may have one (an Assault that is not the opening battle or a sector's objective), with no limit a sector; none on no node. Default: as the map draws them, one such battle in four, at most two a sector. With ?map=N to see them on the map; the opening battle never has one. Not ?river, which puts a practice battle by a river.", practice: true, input: { kind: 'select', options: () => (['all', 'none'] as const).map((s): Option => [s, s]) }, parse: oneOf(['all', 'none']) },
  { key: 'salvage', group: 'run', label: 'Salvage', help: 'Salvage the run starts with (the depot and events default to their own).', practice: true, input: { kind: 'number', min: 0, step: 50 }, parse: number({ blank: 'bad', whole: true, min: 0 }) },

  { key: 'mode', group: 'battle', label: 'Mode', help: 'Every battle in that mode.', practice: true, input: { kind: 'select', options: () => named(MODES) }, parse: inTable(MODES) },
  { key: 'strength', group: 'battle', label: 'Strength', help: "The battle's strength (sets the objective's target count and a fortress's size).", practice: true, input: { kind: 'select', options: () => [['normal', 'normal'], ['strong', 'strong'], ['objective', 'objective']] }, parse: oneOf(['normal', 'strong', 'objective']) },
  { key: 'threat', group: 'battle', label: 'Threat', help: "The battle's threat, after the difficulty (sizes posts, waves, and a train's guns). Default: the node's.", practice: true, input: { kind: 'number', min: 0, step: 0.5 }, parse: size },
  { key: 'guard', group: 'battle', label: 'Gun truck guards', help: 'A gun truck on guard at every field battery and Breach wall (on), or at none (off). Default: the odds (`GUARD`: a battery in three, a wall in two, an objective\'s wall always).', practice: true, input: { kind: 'select', options: () => [['on', 'on'], ['off', 'off']] }, parse: oneOf(['on', 'off']) },
  { key: 'post', group: 'battle', label: 'Command post', help: "A command post: mobile (on treads, waiting to run when the hull comes) or static (standing still). A Decapitation objective Breach's (with ?objective=N and ?directive=decapitation): default the battle's own draw, half and half (`DIRECTIVE.mobile`). A Pursuit's (?mode=pursuit, or Decapitation's last objective): default mobile, always.", practice: true, input: { kind: 'select', options: () => [['mobile', 'mobile'], ['static', 'static']] }, parse: oneOf(['mobile', 'static']) },
  { key: 'pace', group: 'battle', label: 'Alert pace', help: 'How fast the alert clock runs (×). Default: 1, or the Directive\'s for an objective battle.', practice: true, input: { kind: 'number', min: 0.05, step: 0.25 }, parse: number({ blank: 'bad', over: 0 }) },
  { key: 'exit', group: 'battle', label: 'Exit (m)', help: `Extraction line this many meters out, as the HUD counts them (${SCALE.unitsPerMetre} world units a meter). Alone, keeps the title and the save.`, practice: false, input: { kind: 'number', min: 1, step: 50 }, parse: (t) => { const n = number({ absent: null, over: 0 })(t); return n === null ? null : n * SCALE.unitsPerMetre; } },
  { key: 'lead', group: 'battle', label: 'Lead (m)', help: `A Pursuit's Monolith starts with its prow this many meters behind the machine, as the HUD's lead counts them (mode Pursuit); 0: caught at once. Given, it starts there with no entrance. Default: it runs up from under the frame to \`PURSUIT.lead\`, a short one.`, practice: false, input: { kind: 'number', min: 0, step: 5 }, parse: (t) => { const n = size(t); return n === undefined ? undefined : n * SCALE.unitsPerMetre; } },
  { key: 'monolith', group: 'battle', label: 'Monolith pace', help: "A Pursuit's Monolith runs at this share of the cruise the hull enters the battle with (×; mode Pursuit). Default: `PURSUIT.pace`.", practice: false, input: { kind: 'number', min: 0, step: 0.05 }, parse: size },
  { key: 'battery', group: 'battle', label: 'Monolith volleys (s)', help: "Seconds between the volleys of a Pursuit's Monolith's batteries (mode Pursuit); 0: it has none. Default: `PURSUIT.battery.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 }, parse: size },
  { key: 'bays', group: 'battle', label: 'Monolith bays (s)', help: "Seconds between the releases from a Pursuit's Monolith's bays (mode Pursuit); 0: it has none. Default: `PURSUIT.bays.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 }, parse: size },
  { key: 'rocket', group: 'battle', label: 'Monolith rockets (s)', help: "Seconds between the heavy rockets of a Pursuit's Monolith (mode Pursuit); 0: it has none. Default: `PURSUIT.rocket.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 }, parse: size },
  { key: 'train', group: 'battle', label: 'Train', help: "An Intercept's train, front to back (mode Intercept). Blank: built from strength, threat, and doctrine.", practice: false, input: { kind: 'widget', widget: 'train' }, parse: train },

  { key: 'biome', group: 'ground', label: 'Biome', help: 'Every battle in that biome.', practice: true, input: { kind: 'select', options: () => named(BIOMES) }, parse: inTable(BIOMES) },
  { key: 'citygun', group: 'ground', label: 'City railway gun', help: "A railway gun standing on a city's line about two thirds of the way through (SPEC §4.6 \"Rail\"; not the hull's railgun, ?trial=railgun): on for certain, off for none. On still needs a city (?approach=urban) and whole rail within a tenth of the battle's length of two thirds, else none; never beside a train (Intercept, Gauntlet) or in an endless run. Default: the battle's own draw, one city battle in four.", practice: true, input: { kind: 'select', options: () => (['on', 'off'] as const).map((s): Option => [s, s]) }, parse: oneOf(['on', 'off']) },
  { key: 'cutting', group: 'ground', label: 'Rail cuttings', help: "A city's lines across the field run in a rail cutting (SPEC §4.6 \"Bridges that fall in a city\"): a walled trench from edge to edge, the boulevard over it on a girder bridge as wide as it is (400 t), the streets along the field on light bridges (300 t), and one level crossing kept. on: every line across the field is one, where the lane can hold its row across it (not within a district of a crossing river, nor too near another cutting); off: none, the city as it was. Needs a city (?approach=urban); never on a river battle (?river) or beside a train (Intercept, Gauntlet). The terrain preview shows it too (?terrain&cutting=on). Default: the battle's own, half of the lines.", practice: true, input: { kind: 'select', options: () => (['on', 'off'] as const).map((s): Option => [s, s]) }, parse: oneOf(['on', 'off']) },
  { key: 'overpass', group: 'ground', label: 'Overpasses', help: "A city's main cross road crosses the boulevard on an overpass (SPEC §4.6 \"Bridges that fall in a city\"): a ramp either side and a deck from curb to curb that the hull cannot pass under. It brings the whole span down on its prow (a wall's cost), or one tile shot out drops it; it stops direct fire both ways; the enemy passes under it, out of sight. on: every main road past the outskirts that can have one (not near a crossing river or a rail cutting, nor over a line); off: none, the city as it was. Needs a city (?approach=urban); never on a river battle (?river) or beside a train (Intercept, Gauntlet). A run's opening battle (every practice battle) has none unless this asks. The terrain preview shows it too (?terrain&overpass=on). Default: the battle's own, some of the main roads.", practice: true, input: { kind: 'select', options: () => (['on', 'off'] as const).map((s): Option => [s, s]) }, parse: oneOf(['on', 'off']) },
  { key: 'river', group: 'ground', label: 'River', help: "Every Assault beside a river down the whole length of the field (SPEC §W3), the hull on one bank: it crosses the field twice, at a road bridge with a ford at each bend, and has a shoal in each reach. on (or the bare key): the side it starts on is the seed's; left or right: the side of the screen it starts on. Assault only: every other mode (Breach, Chase, Intercept, Gauntlet, Pursuit) and an endless run ignore it. The terrain preview shows it too (?terrain&river). Not ?approach=river, which has more rivers crossing the field.", practice: true, input: { kind: 'select', options: () => (['on', 'left', 'right'] as const).map((s): Option => [s, s]) }, parse: (t) => (t === '' ? 'on' : oneOf(['on', 'left', 'right'])(t)) },
  { key: 'approach', group: 'ground', label: 'Approach', help: "Every battle on that approach (none: the biome's own mix). river: the old approach, more rivers crossing the field; not ?river, the battle beside a river down the field's length.", practice: true, input: { kind: 'select', options: () => [['none', 'none (biome mix)'], ...named(APPROACHES)] }, parse: (t) => (t === 'none' ? null : inTable(APPROACHES)(t)) },
  { key: 'look', group: 'ground', label: 'Look', help: "Every battle's look (season); one the biome lacks is ignored. Cosmetic.", practice: false, input: { kind: 'selectFrom', list: 'looks' }, parse: (t) => t ?? undefined },
  { key: 'condition', group: 'ground', label: 'Weather', help: 'Every battle in that condition.', practice: true, input: { kind: 'select', options: () => [['none', 'clear'], ...ids(CONDITIONS)] }, parse: (t) => (t === 'none' ? null : inTable(CONDITIONS)(t)) },
  { key: 'sun', group: 'ground', label: 'Time of day', help: "With the light worked (quality full or low): where the sun stands. Default: a clear battle's is drawn from its seed among morning, noon, and afternoon; a night battle's is night (moonlight).", practice: true, input: { kind: 'select', options: () => ids(LIGHT.sun) }, parse: (t) => (t !== null && Object.hasOwn(LIGHT.sun, t) ? (t as keyof typeof LIGHT.sun) : null) },
  { key: 'fire', group: 'ground', label: 'Alight', help: "Something burning at the start, for looking at fire and plasma as lights (any of them, by commas): ahead (a fire 150 ahead of the hull: what burns round the nearest house, wood, or hedge catches, and other ground burns a few seconds), wreck (a light tank brewed up on open ground ahead, burning 7 s), plasma (the plasma thrower's pool on the hull's line 80 ahead, burning 3 s). The dev console's Light section sets each again.", practice: true, input: { kind: 'text', placeholder: 'ahead,plasma' }, parse: someOf(ALIGHT) },
  { key: 'squall', group: 'ground', label: 'Squall', help: "In a storm or a thunderstorm (with ?condition=storm or thunderstorm, or the node's own): now opens the battle in a squall at its height, so a link need not wait for the first one (12 to 22 s in). It dies away and the squalls come on their own schedule after it. The dev console's Weather row blows one in and stops it.", practice: true, input: { kind: 'select', options: () => [['now', 'now']] }, parse: (t) => t === 'now' },
  { key: 'lamps', group: 'ground', label: 'Lamps', help: "Each kind of lamp on or off from the start, whatever the time of day or weather (any of them, by commas, each kind:on or kind:off): hull (the hull's three spotlights), enemy (the enemy's vehicles' headlights, the train's engine among them), traffic (the civilian cars' headlights), street (the lamp posts' streetlights; in the wasteland only its few still alight), building (the lit buildings' windows and doors, yard lamps, and roof lights: about two in five of a town's or a city's buildings, every works', the wasteland's one in thirty; the same ones lit by day with on), search (the searchlights: the Monolith's three in a Pursuit, and a Breach wall's on its positions, each hunting the hull within its reach; on lights them by day too). A kind not named is as the battle has it: lit by night only. On shows nothing the sim hides. The dev console's Light section sets each again.", practice: true, input: { kind: 'text', placeholder: 'traffic:on,hull:off' }, parse: lamps },
  { key: 'quality', group: 'ground', label: 'Light quality', help: "How much light is worked: full (the battle under the light, every light it has), low (the same look and the same lights, fewer of them throwing shadows), or off (no light worked: the same pictures lit once by a fixed light, the night's veil, a storm's haze). Default: chosen as the page starts: full, or off by itself where the browser is drawing in software, the light alone is too slow on this machine, or the browser has no WebGL2, the title saying why. Asked for, it is obeyed on any machine, with no check and no notice. The whole visit plays at it; the dev console's Light section changes it.", practice: false, input: { kind: 'select', options: () => QUALITIES.map((q): Option => [q, q]) }, parse: oneOf(QUALITIES, null) },
  { key: 'lightcheck', group: 'ground', label: 'Light check (pretend)', help: "With no quality asked for: the start's light check finds this, as a machine that has it would, and the page starts with the light off and its first title says why: software (the browser drawing without the graphics card), slow (the light alone too slow on this machine), or nowebgl2 (a browser that can't run the light). A quality in the address still wins over it. The dev console's Light section brings the light back. Default: what the check really finds.", practice: false, input: { kind: 'select', options: () => LIGHT_CAUSES.map((c): Option => [c, c]) }, parse: oneOf(LIGHT_CAUSES, null) },
  { key: 'lightrate', group: 'ground', label: 'Light rate', help: "With the light worked (quality full or low): every (the light worked and shown every frame), late (worked every frame, but the picture shown is the one worked the frame before, laid on the ground it was worked for: in Firefox the hand-over then no longer waits for the graphics card), or half (worked and shown every other frame, the picture held where it lies between). Asked for, it is obeyed on any machine, with nothing timed. Default: chosen by itself in the visit's first battle: late where handing the light's picture to the game's takes over LIGHT.slowHandOver (Firefox), else every. The dev console's Light section changes it live.", practice: false, input: { kind: 'select', options: () => LIGHT_RATES.map((r): Option => [r, r]) }, parse: oneOf(LIGHT_RATES, null) },
  { key: 'lightratecheck', group: 'ground', label: 'Light rate check (pretend)', help: "With no light rate asked for: the timing of the light's hand-over finds this, and the rate is chosen by it as the battle's first frames are timed: slow (late is chosen, as in Firefox) or fast (every, as in Chromium). The dev console's Light section says what was chosen and why. Default: what the timing really finds.", practice: false, input: { kind: 'select', options: () => LIGHT_RATE_CHECKS.map((c): Option => [c, c]) }, parse: oneOf(LIGHT_RATE_CHECKS, null) },

  { key: 'doctrine', group: 'enemy', label: 'Doctrine', help: "The defenders' doctrine (their mix, and how they split posts and waves).", practice: true, input: { kind: 'select', options: () => named(DOCTRINES) }, parse: inTable(DOCTRINES) },
  { key: 'enemygen', group: 'enemy', label: 'Enemy generation', help: "Every unit a battle buys from its threat at this generation (1, 2, or 3), and priced at it: where the threat left can't pay it, the highest below it that it can. 1: none above Gen 1 and nothing drawn, the battle as it was before generations. The convoy, a train, the Monolith, a fortress's guns, and a command post have none. Default: the sector's odds (?sector).", practice: true, input: { kind: 'select', options: () => (['1', '2', '3'] as const).map((g): Option => [g, `Gen ${g}`]) }, parse: (t) => { const g = oneOf(['1', '2', '3'])(t); return g === undefined ? undefined : (Number(g) as Gen); } },
  { key: 'mix', group: 'enemy', label: 'Mix', help: "Every battle's enemy mix (relative odds), replacing the doctrine's.", practice: true, input: { kind: 'widget', widget: 'mix' }, parse: mix },
  { key: 'farbank', group: 'enemy', label: 'Far-bank guns', help: "On a river battle: this many field batteries dug in on the far bank at the defenders' posts, out of view ahead (0: none). Without it, as many as the battle's threat buys. No effect on a battle without a river.", practice: true, input: { kind: 'number', min: 0, max: 8, step: 1 }, parse: number({ blank: 'zero', whole: true, min: 0, below: 'clamp', max: 8 }) },
  { key: 'boats', group: 'enemy', label: 'Boats', help: "On a river battle: none takes its boats away (the patrol boats and the gunboats), whatever the mix, so nothing comes by water. Without it, the boats the battle buys. ?spawn=patrolBoat:1 and the dev console's spawn lever still put one on the water. No effect on a battle without a river.", practice: true, input: { kind: 'select', options: () => [['none', 'none']] }, parse: oneOf(['none']) },
  { key: 'sappers', group: 'enemy', label: 'Sappers', help: "A sapper team put on the hull at the start, in one state: climb (at its right side; add freeze to hold it there, or it falls off a hull above the boarding speed), aboard (on deck, crossing to a part), set (the charge set on a part, its fuse running), or laid (a charge on the hull's line ahead). aboard and set take a part's id after a colon (aboard:turret, set:reactor); without one, aboard is the team's own pick and set is the main gun.", practice: true, input: { kind: 'text', placeholder: 'aboard:turret' }, parse: sappers },
  { key: 'jumptroops', group: 'enemy', label: 'Jump troops', help: "A pair of jump troops beside the hull at the start (added when none is alive), in one state: leap (leapfrogging as in play), air (one held at the top of a leap, riding beside the hull, the other on the ground), or ground (both held on the ground, still firing). A state holds until the dev console sets another.", practice: true, input: { kind: 'select', options: () => (['leap', 'air', 'ground'] as const).map((s): Option => [s, s]) }, parse: oneOf(['leap', 'air', 'ground'], null) },
  { key: 'radar', group: 'enemy', label: 'Mobile radar', help: "A mobile radar ahead at the start, tracking the hull where it can: beside a field battery, beside a missile launcher (both put down 100 off the hull's line), or alone (130 off it). Each use adds one.", practice: true, input: { kind: 'select', options: () => (['battery', 'launcher', 'none'] as const).map((s): Option => [s, s]) }, parse: oneOf(['battery', 'launcher', 'none'], null) },
  { key: 'scrambler', group: 'enemy', label: 'Scrambler', help: "This many scramblers ahead at the start (1 to 4; the key alone, 1), each 130 off the hull's line in view where it has ground and a line to the hull, taking its lock at once if it can: 1.5 s later the hull's surge and brake, left and right, are switched while any holds its lock. ?spawn=scrambler:1 puts one ahead like any unit.", practice: true, input: { kind: 'number', min: 1, max: 4, step: 1 }, parse: number({ blank: 'zero', whole: true, min: 1, below: 'clamp', max: 4 }) },
  { key: 'laser', group: 'enemy', label: 'Laser tower', help: "A heavy laser tower at the start, reloaded and laying its lane at once: near (in view ahead, 170 on and 70 off the hull's line), or far (800 ahead, past the frame: its lane on screen, its edge arrow); or wall (every Breach wall has one, in place of one of its guns).", practice: true, input: { kind: 'select', options: () => (['near', 'far', 'wall'] as const).map((s): Option => [s, s]) }, parse: oneOf(['near', 'far', 'wall'], null) },
  { key: 'apc', group: 'enemy', label: 'APC', help: "An APC at the start: run (in view near the frame's leading edge, making for its drop point ahead of the hull and off its line as in play) or drop (at its drop point, stopping to unload at once). It carries ?apcload, or a load drawn from the battle's mix.", practice: true, input: { kind: 'select', options: () => (['run', 'drop'] as const).map((s): Option => [s, s]) }, parse: oneOf(['run', 'drop'], null) },
  { key: 'apcload', group: 'enemy', label: 'APC load', help: "What ?apc carries: one or two teams inside (infantry, weaponsTeam, sappers), or an infantry regiment alone (infantryRegiment: it fills the hold), then after a slash what rides its deck (infantry, jumpTroops, or none): sappers,infantry/jumpTroops. Blank: drawn from the battle's mix.", practice: true, input: { kind: 'text', placeholder: 'sappers,infantry/jumpTroops' }, parse: (t) => parseApcLoad(t ?? '') },
  { key: 'regiment', group: 'enemy', label: 'Regiment', help: "An infantry regiment at the start, its sixteen riflemen packed in one tile, then fanning out into their line as in play: near (in view, 150 ahead of the hull, coming into reach) or post (just past the frame's leading edge, where a post's units come on). ?spawn=infantryRegiment:1 gives a whole regiment too.", practice: true, input: { kind: 'select', options: () => (['near', 'post'] as const).map((s): Option => [s, s]) }, parse: oneOf(['near', 'post'], null) },
  { key: 'trench', group: 'enemy', label: 'Trench', help: `A trench dug across the field at the start, just past the frame's leading edge, with this many infantry squads in it (0 or blank: an empty trench; at most ${TRENCH.squads.max}), spread along it from the lane out. Troops on foot in a trench are hidden as in a wood, take a quarter of direct fire, half of a blast, and all of a shell from above or fire, and can't be crushed. Its banner, a first sighting, goes up as it comes into view only if no trench has been seen before (once ever, kept with the first sightings), and never with ?discoveries=all.`, practice: true, input: { kind: 'number', min: 0, max: TRENCH.squads.max, step: 1 }, parse: number({ blank: 'zero', whole: true, min: 0, below: 'clamp', max: TRENCH.squads.max }) },
  { key: 'dig', group: 'enemy', label: 'Posts dig', help: `Trenches at the posts: every post with squads, heavy weapons teams, or a regiment digs one across the lane on your side of it, with them in it, and a Breach line has one behind its wall held by the nearest post's troops (every), or nothing digs (none). Default: the doctrine's chance a post (entrenched ${TRENCH.dig.entrenched}, combined arms ${TRENCH.dig.combined}, long guns ${TRENCH.dig.longGuns}, never the armored fist or raiders) and every Breach line, but never in a run's opening battle, so never in a plain practice battle.`, practice: true, input: { kind: 'select', options: () => [['every', 'every'], ['none', 'none']] }, parse: oneOf(['every', 'none']) },
  { key: 'jeep', group: 'enemy', label: 'Command jeep', help: "A command jeep at the start, in view ahead of the hull, behind units for it to command: guns (a gun emplacement, a light tank, and an infantry squad off the hull's line), regiment (an infantry regiment's line), or alone. The units in its reach carry a chevron and reload a quarter faster.", practice: true, input: { kind: 'select', options: () => (['guns', 'regiment', 'alone'] as const).map((s): Option => [s, s]) }, parse: oneOf(['guns', 'regiment', 'alone'], null) },
  { key: 'chaser', group: 'enemy', label: 'Brake chaser', help: "The siege tank that catches a braking hull (SPEC §7.14): now (the brake's count full at the start: the warning at once, the tank 5 s later), short (the count fills in 2 s on the brake, CHASER.devShort), or off (none this battle). Default: on, filling in 10 s on the brake.", practice: true, input: { kind: 'select', options: () => (['now', 'short', 'off'] as const).map((s): Option => [s, s]) }, parse: oneOf(['off', 'now', 'short'], null) },
  { key: 'spawn', group: 'enemy', label: 'Spawn at start', help: 'Units put on screen ahead when the battle starts, on top of its own.', practice: true, input: { kind: 'widget', widget: 'spawn' }, parse: spawn },

  { key: 'chassis', group: 'behemoth', label: 'Chassis', help: 'The hull built.', practice: true, input: { kind: 'select', options: () => Object.values(CHASSIS).map((c): Option => [c.id, c.name]) }, parse: inTable(CHASSIS) },
  { key: 'drift', group: 'behemoth', label: 'Drift (s)', help: `The Skimmer's drift: the seconds its course takes to follow its nose as it steers (0 to 2; 0: none, it drives as every other hull). Larger slides wider through a turn and further on after letting go. No effect on a hull without drift. Default: its own, ${CHASSIS.skimmer.drift}.`, practice: true, input: { kind: 'number', min: 0, max: 2, step: 0.05 }, parse: number({ blank: 'bad', min: 0, below: 'clamp', max: 2 }) },
  { key: 'addons', group: 'behemoth', label: 'Add-ons', help: 'Add-ons bolted on (mounts come with a gun).', practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: (t) => (t === 'all' ? Object.keys(ADDONS) : list(t)) },
  { key: 'trailer', group: 'behemoth', label: 'Trailer', help: "The trailer's modules, front bay first.", practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: bays },
  { key: 'deck', group: 'behemoth', label: 'Deck bays', help: "What the hull's deck bays hold, first first (- empties one). Default: the hull's own.", practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: bays },
  { key: 'weapons', group: 'behemoth', label: 'Weapons', help: 'A weapon per slot (- empties it).', practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },
  { key: 'gens', group: 'behemoth', label: 'Weapon generations', help: "The generation of the weapon in a slot (turret:3); one the weapon doesn't come in, or none, is its first.", practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },
  { key: 'trial', group: 'behemoth', label: 'Field trial', help: 'A weapon on field trial, every other one for sale: on loan in a battle (the first slot it fits), offered by a depot.', practice: true, input: { kind: 'select', options: () => TRIAL_IDS.map((id): Option => [id, WEAPONS[id].name]) }, parse: oneOf(TRIAL_IDS) },
  { key: 'trialcount', group: 'behemoth', label: 'Trial count', help: "How much is counted toward that trial so far (its goal or more: passed, to keep or hand back). A depot then opens with the weapon on loan.", practice: true, input: { kind: 'number', min: 0, step: 1 }, parse: (t) => (t === '' ? null : number({ absent: null, blank: 'zero', whole: true, min: 0, below: 'clamp' })(t)) },
  { key: 'shells', group: 'behemoth', label: 'Shells', help: 'Main guns loaded with that shell.', practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },
  { key: 'bindings', group: 'behemoth', label: 'Bindings', help: "What fires a weapon, by slot: lmb, rmb, space, key1, key2, key3, or auto, as the depot allows it (Auto only while fire control has a channel; a key the fire control doesn't offer fires on the weapon's default).", practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },
  { key: 'grades', group: 'behemoth', label: 'Grades', help: 'Core components above Gen 1, and the armor (armor:2 or armor:3).', practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },
  { key: 'armor', group: 'behemoth', label: 'Armor kind', help: "The armor's kind, every zone's: composite (the plain armor every hull is built with), faceHardened, reactive, or ablative, at the grade `grades=armor:N` gives (Gen 1 without it). Default: composite.", practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: oneOf(ARMOR_KINDS) },
  { key: 'mods', group: 'behemoth', label: 'Mods', help: 'Mod levels by part and track (a drone bay by its id: bay0.rack:2 on the trailer, deck2.rack:3 on the deck).', practice: true, input: { kind: 'widget', widget: 'loadout' }, parse: pairs },

  { key: 'wear', group: 'state', label: 'Wear', help: "Integrity left at the start, in percent (ammo, weapons, add-ons, trailer, modules, and the bays' stores too); a drive set by its id wears that set alone.", practice: true, input: { kind: 'widget', widget: 'wear' }, parse: wear },
  { key: 'immobilize', group: 'state', label: 'Immobilize at (s)', help: 'Treads destroyed this many seconds in: the last stand.', practice: true, input: { kind: 'number', min: 0, step: 1 }, parse: seconds },
  { key: 'cookoff', group: 'state', label: 'Cook-off at (s)', help: 'Magazine destroyed this many seconds in.', practice: true, input: { kind: 'number', min: 0, step: 1 }, parse: seconds },

  { key: 'music', group: 'audio', label: 'Piece', help: "The battle's music: any piece, or off. Default: the biome's own, or the Monolith's in a Pursuit.", practice: false, input: { kind: 'select', options: () => [['off', 'off'], ...Object.entries(BIOME_PIECES).map(([biome, id]): Option => [biome, `${id} (${biome})`]), [MONOLITH_PIECE, `${MONOLITH_PIECE} (a Pursuit)`]] }, parse: music },
  { key: 'latency', group: 'audio', label: 'Latency', help: "The sound's output buffer: larger rides out the busy moments on a slow machine, smaller is heard sooner. Default: playback. Takes a reload.", practice: false, input: { kind: 'select', options: () => LATENCIES.map((l): Option => [l, l]) }, parse: oneOf(LATENCIES, DEFAULT_LATENCY) },
  { key: 'rate', group: 'audio', label: 'Sample rate', help: "The sound: full, at the device's own sample rate but never above 48 kHz; or the lighter sound a slow machine gets, 32 kHz (a third cheaper; nothing above 16 kHz is heard; every struck voice baked unless Bake voices says). Default: a quick check at start picks the lighter sound on a machine it reads as too slow for the music. Takes a reload.", practice: false, input: { kind: 'select', options: () => [['device', "full: the device's own, at most 48 kHz"], ['32000', 'lighter: 32 kHz']] }, parse: oneOf(RATES, 'auto') },
  { key: 'contexts', group: 'audio', label: 'Audio contexts', help: "Two: the battle's music on an audio context of its own, apart from the effects, so a browser works each on a thread of its own (Chrome, Edge). One: both on one, as before Dec 21, to compare and to fall back on. The same sound either way. Default: two. Takes a reload.", practice: false, input: { kind: 'select', options: () => [['two', 'two: the music on its own'], ['one', 'one: music and effects together']] }, parse: oneOf(['two', 'one'], 'two') },
  { key: 'bake', group: 'audio', label: 'Bake voices', help: "Renders every note of that voice the battle's piece can play ahead, on this machine, three takes each (one of the timpani), and plays them from memory: lighter on a slow machine. Each note plays live until its takes are ready (the debug overlay's BAKE lines). Default: the col legno; on the slow-machine tier (sample rate 32000), all of them.", practice: false, input: { kind: 'selectFrom', list: 'bakeVoices' }, parse: (t) => t },
  { key: 'heat', group: 'audio', label: 'Heat', help: "Holds the music's heat (0 to 1) to hear each level; the last stand is still full.", practice: false, input: { kind: 'number', min: 0, max: 1, step: 0.1 }, parse: number({ blank: 'bad', min: 0, max: 1 }) },
  { key: 'desk', group: 'audio', label: 'Sound desk session', help: "Plays the battle music with what the sound desk (sound.html) last saved in this browser: its settings, and each piece's changed parts.", practice: false, input: { kind: 'flag' }, parse: flag },

  { key: 'discoveries', group: 'dev', label: 'Discoveries', help: "Each unit's first-sighting popup: fresh (as if none were ever met; still saved), or all (none shown). Default: the saved list.", practice: false, input: { kind: 'select', options: () => [['fresh', 'fresh'], ['all', 'all met']] }, parse: oneOf(['fresh', 'all']) },
  { key: 'record', group: 'dev', label: 'Service record', help: "The service record this page plays with: fresh (an empty one, as a new player's), or all (every kind identified, every commendation earned, every choice open, the held-back Directives too). Keeps the title; nothing is saved to the real record while it's set. Default: the saved record.", practice: false, input: { kind: 'select', options: () => [['fresh', 'fresh'], ['all', 'all']] }, parse: oneOf(['all', 'fresh']) },
  { key: 'commend', group: 'dev', label: 'Commendations', help: `Commendations granted, or taken back with a -, over the saved record or the one above. Keeps the title; nothing is saved to the real record while it's set. Granting firstExtraction or deepStrike also opens the Directive held back behind it (Interdiction, Breakthrough; all with record=all). Ids: ${COMMENDATION_IDS.join(', ')}.`, practice: false, input: { kind: 'text', placeholder: 'skirtChaser,-deepStrike' }, parse: commend },
  { key: 'locks', group: 'dev', label: 'Every lock', help: "Every lock for this page: open (every hull, Directive, difficulty, run length, and No extraction open in the run setup, and every field-trial weapon for sale, with nothing awarded: the record stays as earned) or earned (as the record earned them). Keeps the title; while it's set, what this browser keeps of it is neither read nor changed. Default: as this browser keeps it.", practice: false, input: { kind: 'select', options: () => [['open', 'open'], ['earned', 'earned']] }, parse: (t) => (t === 'open' ? true : t === 'earned' ? false : undefined) },
  { key: 'survivors', group: 'dev', label: 'Sample survivors', help: "Puts N sample survivors (1 to 8) on this page's list for No extraction, in place of the saved ones: six hulls, trailers, deck bays, grades, mods, and damage between them. Keeps the title (with commend=scrapMerchant, No extraction is open); nothing is saved or read from the real survivors while it's set, and no run's end keeps one.", practice: false, input: { kind: 'number', min: 1, max: 8, step: 1 }, parse: number({ absent: null, whole: true, min: 1, max: 8 }) },
  { key: 'god', group: 'dev', label: 'God mode', help: 'Hits land but take nothing off (dev console).', practice: false, input: { kind: 'flag' }, parse: flag },
  { key: 'freeze', group: 'dev', label: 'Freeze enemies', help: 'Enemies hold still and hold fire (dev console).', practice: false, input: { kind: 'flag' }, parse: flag },
  { key: 'nospawns', group: 'dev', label: 'No spawns', help: 'Nothing new arrives: no posts filled, no waves (dev console).', practice: false, input: { kind: 'flag' }, parse: flag },
  { key: 'debug', group: 'dev', label: 'Debug readout', help: 'The debug overlay on from the start (backtick).', practice: false, input: { kind: 'flag' }, parse: flag },
  { key: 'speed', group: 'dev', label: 'Sim speed', help: 'Sim speed multiplier from the start (dev console).', practice: false, input: { kind: 'select', options: () => ['0.1', '0.25', '0.5', '1', '2', '4'].map((k): Option => [k, `×${k}`]) }, parse: number({ absent: 1, blank: 'bad', over: 0 }) },
  { key: 'attract', group: 'dev', label: 'Title preview hull', help: "Holds the title's attract mode on that hull, clip after clip (it keeps the title). Default: the hulls in turn.", practice: false, input: { kind: 'select', options: () => Object.values(CHASSIS).map((c): Option => [c.id, c.name]) }, parse: inTable(CHASSIS) },
  { key: 'bot', group: 'dev', label: 'Bot', help: 'A playtest bot of that style plays whatever is launched, battles and the screens between, its choices paced and logged to the browser console. The dev console takes it back. Default: off.', practice: false, input: { kind: 'select', options: () => BOT_STYLE_IDS.map((id): Option => [id, BOT_STYLES[id].name]) }, parse: oneOf(BOT_STYLE_IDS, null) },
  { key: 'perf', group: 'dev', label: 'Performance report', help: "Plays the battle by itself at full, low, and off light, the first 15 s of it each, then shows a report of how this machine drew it, to copy and send (no dev needed: the link for anyone). Alone it plays the standard scene (seed 3, an Assault at threat 12, temperate, the standard bot, god on); the battle's params given beside it are played instead. Never saves.", practice: true, input: { kind: 'flag' }, parse: flag },
  { key: 'slowstart', group: 'dev', label: 'Slow start', help: "Each step of the start after the game's code has arrived takes this many times as long (the page waits out the rest after it), so the start-up screen's bar and its lines can be watched; nothing made is changed. 1 to 20. Default: as fast as it goes.", practice: false, input: { kind: 'number', min: 1, max: 20, step: 1, placeholder: '1' }, parse: number({ absent: 1, min: 1, max: 20 }) },
  { key: 'res', group: 'dev', label: 'Resolution', help: 'Internal resolution (default 576×324).', practice: false, input: { kind: 'select', options: () => [['480', '480×270'], ['576', '576×324'], ['640', '640×360']] }, parse: (t) => (t !== null && Object.hasOwn(RESOLUTIONS, t) ? RESOLUTIONS[t]! : RESOLUTIONS['576']!) },

  // The page's own: rows so the table's record is whole, with no control in the builder, which carries them over from the page (`PASSTHROUGH_KEYS`).
  { key: 'dev', group: 'dev', label: 'Dev console', help: 'Turns on the dev console outside the dev server (it is always on in the dev server).', practice: false, input: { kind: 'none' }, parse: flag },
  { key: 'terrain', group: 'dev', label: 'Terrain preview', help: "Opens the terrain preview instead of the game: a battle's terrain with nothing on it.", practice: false, input: { kind: 'none' }, parse: flag },
] as const satisfies readonly ParamDef[];

/** A param's key: a name not in the table fails the typecheck. */
export type ParamKey = (typeof PARAM_DEFS)[number]['key'];

/** What the table reads to: every param's value, of its row's type (what the address gives, or each row's default). */
export type ParamValues = UrlValues<typeof PARAM_DEFS>;

const BY_KEY = new Map(PARAM_DEFS.map((d): [string, UrlParam] => [d.key, d]));

/** One param's value in these params, read by its row. */
export function paramValue<K extends ParamKey>(key: K, p: URLSearchParams): ParamValues[K] {
  return readUrlParam(BY_KEY.get(key)!, p) as ParamValues[K];
}

/** Every param's value in these params: the whole table read into one record. */
export function paramValues(p: URLSearchParams): ParamValues {
  return readUrlParams(PARAM_DEFS, p);
}

/** The params that make a practice run. */
export const PRACTICE_KEYS: readonly string[] = PARAM_DEFS.filter((p) => p.practice).map((p) => p.key);

/** Params the builder never touches: kept as they are on launch (`dev` and `terrain` are rows with no control; `col` and `zoom` are the terrain preview's own and not rows). */
export const PASSTHROUGH_KEYS: readonly string[] = ['dev', 'terrain', 'col', 'zoom'];

export function paramDef(key: string): ParamDef | undefined {
  return PARAM_DEFS.find((p) => p.key === key);
}
