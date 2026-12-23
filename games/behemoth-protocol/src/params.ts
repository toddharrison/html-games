import { APPROACHES } from './content/approaches';
import { BIOME_IDS, BIOMES } from './content/biomes';
import { BOT_STYLE_IDS, BOT_STYLES } from './content/botStyles';
import { CHASSIS } from './content/chassis';
import { COMMENDATION_IDS } from './content/commendations';
import { CONDITIONS } from './content/conditions';
import { DIFFICULTIES } from './content/difficulties';
import { DIRECTIVES } from './content/directives';
import { DOCTRINES } from './content/doctrines';
import { MODES } from './content/modes';
import { TRIAL_IDS } from './content/trials';
import { LIGHT } from './content/tuning';
import { WEAPONS } from './content/weapons';
import { LATENCIES } from './audio/context';
import { BAKE, BAKE_VOICES } from './audio/music/bake';
import { JUGGERNAUT, PIECES } from './audio/music/scores';
import { LOOKS } from './render/looks';

/**
 * Every URL parameter the game reads, declared once (FEATURES §1 "Practice URL parameters", "Mission
 * builder"). `config.ts` parses them, and the dev console's mission builder (`dev/builder.ts`) draws a
 * control for each from here, so a parameter added to this table is in both. **A new feature that
 * can be set up for a test gets a parameter here**: a plain value (`select`, `number`, `text`,
 * `flag`) gets its control for free; a compound one names a `widget`, and the builder's `WIDGETS`
 * table must draw it (the typecheck fails until it does).
 *
 * Option lists come from the content tables, so a new biome, mode, doctrine, piece, or look shows
 * up without touching this file (`tests/paramsCoverage.test.ts` checks).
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

export type Option = readonly [value: string, label: string];

export type ParamInput =
  | { kind: 'select'; options: () => readonly Option[] }
  | { kind: 'number'; min?: number; max?: number; step?: number; placeholder?: string }
  | { kind: 'text'; placeholder?: string }
  /** Present or not (`?god`); no value. */
  | { kind: 'flag' }
  | { kind: 'widget'; widget: WidgetId };

export interface ParamDef {
  key: string;
  group: ParamGroup;
  label: string;
  /** One line for the builder (its tooltip and hint). */
  help: string;
  /** Makes a practice run: skips the title, never saves (`PRACTICE` in config.ts). */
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
 * Why a page with no quality asked for starts with the light off by itself (render/lightChoice.ts):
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

/** In the builder's order within each group. */
export const PARAM_DEFS: readonly ParamDef[] = [
  // Start: where the practice run opens (one of these, or the opening battle).
  { key: 'objective', group: 'start', label: 'Objective battle', help: "Straight into sector N's objective battle (the Directive's).", practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'map', group: 'start', label: 'Sector map', help: 'Opens the sector map at the start of sector N instead of a battle.', practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'depot', group: 'start', label: 'Depot', help: 'Opens the depot after N battles won (stock for sector ⌈N/2⌉), with salvage to spend.', practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'event', group: 'start', label: 'Event', help: 'Opens that event (blank: one drawn from the seed) with a worn Behemoth.', practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'summary', group: 'start', label: 'Run summary', help: "Previews the run summary screen (endless: an endless run's).", practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'endless', group: 'start', label: 'No extraction', help: 'An endless run (No extraction) on the hull, ground, weather, and seed asked for, from supply line N with its threat and distance (blank: the start). Ignores the lock; never counts for the endless best or the record.', practice: true, input: { kind: 'widget', widget: 'start' } },
  { key: 'survivor', group: 'start', label: 'As survivor', help: "An endless run (No extraction) as the K-th survivor on this page's list (the first is 1): the samples with survivors=N under Dev switches, else the ones saved in this browser. Repaired and rearmed, under its own callsign; with the supply line, ground, weather, and seed asked for. Ignores the lock; never counts for the endless best or the record.", practice: true, input: { kind: 'number', min: 1, max: 8, step: 1 } },

  { key: 'seed', group: 'run', label: 'Seed', help: 'The run seed; its opening battle uses it. Blank: random.', practice: true, input: { kind: 'number', min: 0, step: 1, placeholder: 'random' } },
  { key: 'difficulty', group: 'run', label: 'Difficulty', help: 'The run\'s difficulty (a practice run without it is Normal).', practice: true, input: { kind: 'select', options: () => named(DIFFICULTIES) } },
  { key: 'sectors', group: 'run', label: 'Sectors', help: "The run's length in sectors.", practice: true, input: { kind: 'number', min: 1, max: BIOME_IDS.length, step: 1 } },
  { key: 'directive', group: 'run', label: 'Directive', help: "The run's Directive (sets what its objective battles ask).", practice: true, input: { kind: 'select', options: () => named(DIRECTIVES) } },
  { key: 'salvage', group: 'run', label: 'Salvage', help: 'Salvage the run starts with (the depot and events default to their own).', practice: true, input: { kind: 'number', min: 0, step: 50 } },

  { key: 'mode', group: 'battle', label: 'Mode', help: 'Every battle in that mode.', practice: true, input: { kind: 'select', options: () => named(MODES) } },
  { key: 'strength', group: 'battle', label: 'Strength', help: "The battle's strength (sets the objective's target count and a fortress's size).", practice: true, input: { kind: 'select', options: () => [['normal', 'normal'], ['strong', 'strong'], ['objective', 'objective']] } },
  { key: 'threat', group: 'battle', label: 'Threat', help: "The battle's threat, after the difficulty (sizes posts, waves, and a train's guns). Default: the node's.", practice: true, input: { kind: 'number', min: 0, step: 0.5 } },
  { key: 'guard', group: 'battle', label: 'Gun truck guards', help: 'A gun truck on guard at every field battery and Breach wall (on), or at none (off). Default: the odds (`GUARD`: a battery in three, a wall in two, an objective\'s wall always).', practice: true, input: { kind: 'select', options: () => [['on', 'on'], ['off', 'off']] } },
  { key: 'post', group: 'battle', label: 'Command post', help: "A command post: mobile (on treads, waiting to run when the hull comes) or static (standing still). A Decapitation objective Breach's (with ?objective=N and ?directive=decapitation): default the battle's own draw, half and half (`DIRECTIVE.mobile`). A Pursuit's (?mode=pursuit, or Decapitation's last objective): default mobile, always.", practice: true, input: { kind: 'select', options: () => [['mobile', 'mobile'], ['static', 'static']] } },
  { key: 'pace', group: 'battle', label: 'Alert pace', help: 'How fast the alert clock runs (×). Default: 1, or the Directive\'s for an objective battle.', practice: true, input: { kind: 'number', min: 0.05, step: 0.25 } },
  { key: 'exit', group: 'battle', label: 'Exit (m)', help: 'Extraction line this many meters out. Alone, keeps the title and the save.', practice: false, input: { kind: 'number', min: 1, step: 10 } },
  { key: 'lead', group: 'battle', label: 'Lead (m)', help: "A Pursuit's Monolith starts with its prow this many meters behind the machine (mode Pursuit); 0: caught at once. Given, it starts there with no entrance. Default: it runs up from under the frame to `PURSUIT.lead`, a short one.", practice: false, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'monolith', group: 'battle', label: 'Monolith pace', help: "A Pursuit's Monolith runs at this share of the cruise the hull enters the battle with (×; mode Pursuit). Default: `PURSUIT.pace`.", practice: false, input: { kind: 'number', min: 0, step: 0.05 } },
  { key: 'battery', group: 'battle', label: 'Monolith volleys (s)', help: "Seconds between the volleys of a Pursuit's Monolith's batteries (mode Pursuit); 0: it has none. Default: `PURSUIT.battery.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'bays', group: 'battle', label: 'Monolith bays (s)', help: "Seconds between the releases from a Pursuit's Monolith's bays (mode Pursuit); 0: it has none. Default: `PURSUIT.bays.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'rocket', group: 'battle', label: 'Monolith rockets (s)', help: "Seconds between the heavy rockets of a Pursuit's Monolith (mode Pursuit); 0: it has none. Default: `PURSUIT.rocket.every`.", practice: false, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'train', group: 'battle', label: 'Train', help: "An Intercept's train, front to back (mode Intercept). Blank: built from strength, threat, and doctrine.", practice: false, input: { kind: 'widget', widget: 'train' } },

  { key: 'biome', group: 'ground', label: 'Biome', help: 'Every battle in that biome.', practice: true, input: { kind: 'select', options: () => named(BIOMES) } },
  { key: 'citygun', group: 'ground', label: 'City railway gun', help: "A railway gun standing on a city's line about two thirds of the way through (SPEC §4.6 \"Rail\"; not the hull's railgun, ?trial=railgun): on for certain, off for none. On still needs a city (?approach=urban) and whole rail within a tenth of the battle's length of two thirds, else none; never beside a train (Intercept, Gauntlet) or in an endless run. Default: the battle's own draw, one city battle in four.", practice: true, input: { kind: 'select', options: () => (['on', 'off'] as const).map((s): Option => [s, s]) } },
  { key: 'approach', group: 'ground', label: 'Approach', help: "Every battle on that approach (none: the biome's own mix).", practice: true, input: { kind: 'select', options: () => [['none', 'none (biome mix)'], ...named(APPROACHES)] } },
  { key: 'look', group: 'ground', label: 'Look', help: "Every battle's look (season); one the biome lacks is ignored. Cosmetic.", practice: false, input: { kind: 'select', options: () => BIOME_IDS.flatMap((b) => LOOKS[b].map((l): Option => [l.id, `${l.name} (${b})`])) } },
  { key: 'condition', group: 'ground', label: 'Weather', help: 'Every battle in that condition.', practice: true, input: { kind: 'select', options: () => [['none', 'clear'], ...ids(CONDITIONS)] } },
  { key: 'sun', group: 'ground', label: 'Time of day', help: "With the light worked (quality full or low): where the sun stands. Default: a clear battle's is drawn from its seed among morning, noon, and afternoon; a night battle's is night (moonlight).", practice: true, input: { kind: 'select', options: () => ids(LIGHT.sun) } },
  { key: 'fire', group: 'ground', label: 'Alight', help: "Something burning at the start, for looking at fire and plasma as lights (any of them, by commas): ahead (a fire 150 ahead of the hull: what burns round the nearest house, wood, or hedge catches, and other ground burns a few seconds), wreck (a light tank brewed up on open ground ahead, burning 7 s), plasma (the plasma thrower's pool on the hull's line 80 ahead, burning 3 s). The dev console's Light section sets each again.", practice: true, input: { kind: 'text', placeholder: 'ahead,plasma' } },
  { key: 'squall', group: 'ground', label: 'Squall', help: "In a storm or a thunderstorm (with ?condition=storm or thunderstorm, or the node's own): now opens the battle in a squall at its height, so a link need not wait for the first one (12 to 22 s in). It dies away and the squalls come on their own schedule after it. The dev console's Weather row blows one in and stops it.", practice: true, input: { kind: 'select', options: () => [['now', 'now']] } },
  { key: 'lamps', group: 'ground', label: 'Lamps', help: "Each kind of lamp on or off from the start, whatever the time of day or weather (any of them, by commas, each kind:on or kind:off): hull (the hull's three spotlights), enemy (the enemy's vehicles' headlights, the train's engine among them), traffic (the civilian cars' headlights), street (the lamp posts' streetlights; in the wasteland only its few still alight), building (the lit buildings' windows and doors, yard lamps, and roof lights: about two in five of a town's or a city's buildings, every works', the wasteland's one in thirty; the same ones lit by day with on), search (the searchlights: the Monolith's three in a Pursuit, and a Breach wall's on its positions, each hunting the hull within its reach; on lights them by day too). A kind not named is as the battle has it: lit by night only. On shows nothing the sim hides. The dev console's Light section sets each again.", practice: true, input: { kind: 'text', placeholder: 'traffic:on,hull:off' } },
  { key: 'quality', group: 'ground', label: 'Light quality', help: "How much light is worked: full (the battle under the light, every light it has), low (the same look and the same lights, fewer of them throwing shadows), or off (the game as it was drawn before the light: the old pictures, the night's veil, a storm's haze). Default: chosen as the page starts: full, or off by itself where the browser is drawing in software, the light alone is too slow on this machine, or the browser has no WebGL2, the title saying why. Asked for, it is obeyed on any machine, with no check and no notice. The whole visit plays at it; the dev console's Light section changes it.", practice: false, input: { kind: 'select', options: () => QUALITIES.map((q): Option => [q, q]) } },
  { key: 'lightcheck', group: 'ground', label: 'Light check (pretend)', help: "With no quality asked for: the start's light check finds this, as a machine that has it would, and the page starts with the light off and its first title says why: software (the browser drawing without the graphics card), slow (the light alone too slow on this machine), or nowebgl2 (a browser that can't run the light). A quality in the address still wins over it. The dev console's Light section brings the light back. Default: what the check really finds.", practice: false, input: { kind: 'select', options: () => LIGHT_CAUSES.map((c): Option => [c, c]) } },
  { key: 'lightrate', group: 'ground', label: 'Light rate', help: "With the light worked (quality full or low): every (the light worked and shown every frame), late (worked every frame, but the picture shown is the one worked the frame before, laid on the ground it was worked for: in Firefox the hand-over then no longer waits for the graphics card), or half (worked and shown every other frame, the picture held where it lies between). Asked for, it is obeyed on any machine, with nothing timed. Default: chosen by itself in the visit's first battle: late where handing the light's picture to the game's takes over LIGHT.slowHandOver (Firefox), else every. The dev console's Light section changes it live.", practice: false, input: { kind: 'select', options: () => LIGHT_RATES.map((r): Option => [r, r]) } },
  { key: 'lightratecheck', group: 'ground', label: 'Light rate check (pretend)', help: "With no light rate asked for: the timing of the light's hand-over finds this, and the rate is chosen by it as the battle's first frames are timed: slow (late is chosen, as in Firefox) or fast (every, as in Chromium). The dev console's Light section says what was chosen and why. Default: what the timing really finds.", practice: false, input: { kind: 'select', options: () => LIGHT_RATE_CHECKS.map((c): Option => [c, c]) } },

  { key: 'doctrine', group: 'enemy', label: 'Doctrine', help: "The defenders' doctrine (their mix, and how they split posts and waves).", practice: true, input: { kind: 'select', options: () => named(DOCTRINES) } },
  { key: 'mix', group: 'enemy', label: 'Mix', help: "Every battle's enemy mix (relative odds), replacing the doctrine's.", practice: true, input: { kind: 'widget', widget: 'mix' } },
  { key: 'sappers', group: 'enemy', label: 'Sappers', help: "A sapper team put on the hull at the start, in one state: climb (at its right side; add freeze to hold it there, or it falls off a hull above the boarding speed), aboard (on deck, crossing to a part), set (the charge set on a part, its fuse running), or laid (a charge on the hull's line ahead). aboard and set take a part's id after a colon (aboard:turret, set:reactor); without one, aboard is the team's own pick and set is the main gun.", practice: true, input: { kind: 'text', placeholder: 'aboard:turret' } },
  { key: 'jumptroops', group: 'enemy', label: 'Jump troops', help: "A pair of jump troops beside the hull at the start (added when none is alive), in one state: leap (leapfrogging as in play), air (one held at the top of a leap, riding beside the hull, the other on the ground), or ground (both held on the ground, still firing). A state holds until the dev console sets another.", practice: true, input: { kind: 'select', options: () => (['leap', 'air', 'ground'] as const).map((s): Option => [s, s]) } },
  { key: 'radar', group: 'enemy', label: 'Mobile radar', help: "A mobile radar ahead at the start, tracking the hull where it can: beside a field battery, beside a missile launcher (both put down 100 off the hull's line), or alone (130 off it). Each use adds one.", practice: true, input: { kind: 'select', options: () => (['battery', 'launcher', 'none'] as const).map((s): Option => [s, s]) } },
  { key: 'laser', group: 'enemy', label: 'Laser tower', help: "A heavy laser tower at the start, reloaded and laying its lane at once: near (in view ahead, 170 on and 70 off the hull's line), or far (800 ahead, past the frame: its lane on screen, its edge arrow); or wall (every Breach wall has one, in place of one of its guns).", practice: true, input: { kind: 'select', options: () => (['near', 'far', 'wall'] as const).map((s): Option => [s, s]) } },
  { key: 'apc', group: 'enemy', label: 'APC', help: "An APC at the start: run (in view near the frame's leading edge, making for its drop point ahead of the hull and off its line as in play) or drop (at its drop point, stopping to unload at once). It carries ?apcload, or a load drawn from the battle's mix.", practice: true, input: { kind: 'select', options: () => (['run', 'drop'] as const).map((s): Option => [s, s]) } },
  { key: 'apcload', group: 'enemy', label: 'APC load', help: "What ?apc carries: one or two teams inside (infantry, weaponsTeam, sappers), or an infantry regiment alone (infantryRegiment: it fills the hold), then after a slash what rides its deck (infantry, jumpTroops, or none): sappers,infantry/jumpTroops. Blank: drawn from the battle's mix.", practice: true, input: { kind: 'text', placeholder: 'sappers,infantry/jumpTroops' } },
  { key: 'regiment', group: 'enemy', label: 'Regiment', help: "An infantry regiment at the start, its sixteen riflemen packed in one tile, then fanning out into their line as in play: near (in view, 150 ahead of the hull, coming into reach) or post (just past the frame's leading edge, where a post's units come on). ?spawn=infantryRegiment:1 gives a whole regiment too.", practice: true, input: { kind: 'select', options: () => (['near', 'post'] as const).map((s): Option => [s, s]) } },
  { key: 'jeep', group: 'enemy', label: 'Command jeep', help: "A command jeep at the start, in view ahead of the hull, behind units for it to command: guns (a gun emplacement, a light tank, and an infantry squad off the hull's line), regiment (an infantry regiment's line), or alone. Its ring shows its reach; the units in it reload a quarter faster.", practice: true, input: { kind: 'select', options: () => (['guns', 'regiment', 'alone'] as const).map((s): Option => [s, s]) } },
  { key: 'chaser', group: 'enemy', label: 'Brake chaser', help: "The siege tank that catches a braking hull (SPEC §7.14): now (the brake's count full at the start: the warning at once, the tank 5 s later), short (the count fills in 2 s on the brake, CHASER.devShort), or off (none this battle). Default: on, filling in 10 s on the brake.", practice: true, input: { kind: 'select', options: () => (['now', 'short', 'off'] as const).map((s): Option => [s, s]) } },
  { key: 'spawn', group: 'enemy', label: 'Spawn at start', help: 'Units put on screen ahead when the battle starts, on top of its own.', practice: true, input: { kind: 'widget', widget: 'spawn' } },

  { key: 'chassis', group: 'behemoth', label: 'Chassis', help: 'The hull built.', practice: true, input: { kind: 'select', options: () => Object.values(CHASSIS).map((c): Option => [c.id, c.name]) } },
  { key: 'addons', group: 'behemoth', label: 'Add-ons', help: 'Add-ons bolted on (mounts come with a gun).', practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'trailer', group: 'behemoth', label: 'Trailer', help: "The trailer's modules, front bay first.", practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'deck', group: 'behemoth', label: 'Deck bays', help: "What the hull's deck bays hold, first first (- empties one). Default: the hull's own.", practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'weapons', group: 'behemoth', label: 'Weapons', help: 'A weapon per slot (- empties it).', practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'trial', group: 'behemoth', label: 'Field trial', help: 'A weapon on field trial, every other one for sale: on loan in a battle (the first slot it fits), offered by a depot.', practice: true, input: { kind: 'select', options: () => TRIAL_IDS.map((id): Option => [id, WEAPONS[id].name]) } },
  { key: 'trialcount', group: 'behemoth', label: 'Trial count', help: "How much is counted toward that trial so far (its goal or more: passed, to keep or hand back). A depot then opens with the weapon on loan.", practice: true, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'shells', group: 'behemoth', label: 'Shells', help: 'Main guns loaded with that shell.', practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'bindings', group: 'behemoth', label: 'Bindings', help: 'What fires a weapon, by slot: LMB, RMB, Space, or Auto, as the depot allows it (Auto only while fire control has a channel).', practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'grades', group: 'behemoth', label: 'Grades', help: 'Core components above Gen 1.', practice: true, input: { kind: 'widget', widget: 'loadout' } },
  { key: 'mods', group: 'behemoth', label: 'Mods', help: 'Mod levels by part and track.', practice: true, input: { kind: 'widget', widget: 'loadout' } },

  { key: 'wear', group: 'state', label: 'Wear', help: "Integrity left at the start, in percent (ammo, weapons, add-ons, trailer, modules, and the bays' stores too); a drive set by its id wears that set alone.", practice: true, input: { kind: 'widget', widget: 'wear' } },
  { key: 'immobilize', group: 'state', label: 'Immobilize at (s)', help: 'Treads destroyed this many seconds in: the last stand.', practice: true, input: { kind: 'number', min: 0, step: 1 } },
  { key: 'cookoff', group: 'state', label: 'Cook-off at (s)', help: 'Magazine destroyed this many seconds in.', practice: true, input: { kind: 'number', min: 0, step: 1 } },

  { key: 'music', group: 'audio', label: 'Piece', help: "The battle's music: any piece, or off. Default: the biome's own, or the Monolith's in a Pursuit.", practice: false, input: { kind: 'select', options: () => [['off', 'off'], ...Object.entries(PIECES).map(([biome, p]): Option => [biome, `${p.id} (${biome})`]), [JUGGERNAUT.id, `${JUGGERNAUT.id} (a Pursuit)`]] } },
  { key: 'latency', group: 'audio', label: 'Latency', help: "The sound's output buffer: larger rides out the busy moments on a slow machine, smaller is heard sooner. Default: playback. Takes a reload.", practice: false, input: { kind: 'select', options: () => LATENCIES.map((l): Option => [l, l]) } },
  { key: 'rate', group: 'audio', label: 'Sample rate', help: "The sound: full, at the device's own sample rate but never above 48 kHz; or the lighter sound a slow machine gets, 32 kHz (a third cheaper; nothing above 16 kHz is heard; every struck voice baked unless Bake voices says). Default: a quick check at start picks the lighter sound on a machine it reads as too slow for the music. Takes a reload.", practice: false, input: { kind: 'select', options: () => [['device', "full: the device's own, at most 48 kHz"], ['32000', 'lighter: 32 kHz']] } },
  { key: 'contexts', group: 'audio', label: 'Audio contexts', help: "Two: the battle's music on an audio context of its own, apart from the effects, so a browser works each on a thread of its own (Chrome, Edge). One: both on one, as before Dec 21, to compare and to fall back on. The same sound either way. Default: two. Takes a reload.", practice: false, input: { kind: 'select', options: () => [['two', 'two: the music on its own'], ['one', 'one: music and effects together']] } },
  { key: 'bake', group: 'audio', label: 'Bake voices', help: "Renders every note of that voice the battle's piece can play ahead, on this machine, three takes each (one of the timpani), and plays them from memory: lighter on a slow machine. Each note plays live until its takes are ready (the debug overlay's BAKE lines). Default: the col legno; on the slow-machine tier (sample rate 32000), all of them.", practice: false, input: { kind: 'select', options: (): Option[] => [['none', 'none: every note live'], ...BAKE_VOICES.map((v): Option => [v, BAKE[v].name]), ['all', 'all of them']] } },
  { key: 'heat', group: 'audio', label: 'Heat', help: "Holds the music's heat (0 to 1) to hear each level; the last stand is still full.", practice: false, input: { kind: 'number', min: 0, max: 1, step: 0.1 } },
  { key: 'desk', group: 'audio', label: 'Sound desk session', help: "Plays the battle music with what the sound desk (sound.html) last saved in this browser: its settings, and each piece's changed parts.", practice: false, input: { kind: 'flag' } },

  { key: 'discoveries', group: 'dev', label: 'Discoveries', help: "Each unit's first-sighting popup: fresh (as if none were ever met; still saved), or all (none shown). Default: the saved list.", practice: false, input: { kind: 'select', options: () => [['fresh', 'fresh'], ['all', 'all met']] } },
  { key: 'record', group: 'dev', label: 'Service record', help: "The service record this page plays with: fresh (an empty one, as a new player's), or all (every kind identified, every commendation earned, every choice open, the held-back Directives too). Keeps the title; nothing is saved to the real record while it's set. Default: the saved record.", practice: false, input: { kind: 'select', options: () => [['fresh', 'fresh'], ['all', 'all']] } },
  { key: 'commend', group: 'dev', label: 'Commendations', help: `Commendations granted, or taken back with a -, over the saved record or the one above. Keeps the title; nothing is saved to the real record while it's set. Granting firstExtraction or deepStrike also opens the Directive held back behind it (Interdiction, Breakthrough; all with record=all). Ids: ${COMMENDATION_IDS.join(', ')}.`, practice: false, input: { kind: 'text', placeholder: 'skirtChaser,-deepStrike' } },
  { key: 'locks', group: 'dev', label: 'Every lock', help: "Every lock for this page: open (every hull, Directive, difficulty, run length, and No extraction open in the run setup, and every field-trial weapon for sale, with nothing awarded: the record stays as earned) or earned (as the record earned them). Keeps the title; while it's set, what this browser keeps of it is neither read nor changed. Default: as this browser keeps it.", practice: false, input: { kind: 'select', options: () => [['open', 'open'], ['earned', 'earned']] } },
  { key: 'survivors', group: 'dev', label: 'Sample survivors', help: "Puts N sample survivors (1 to 8) on this page's list for No extraction, in place of the saved ones: six hulls, trailers, deck bays, grades, mods, and damage between them. Keeps the title (with commend=scrapMerchant, No extraction is open); nothing is saved or read from the real survivors while it's set, and no run's end keeps one.", practice: false, input: { kind: 'number', min: 1, max: 8, step: 1 } },
  { key: 'god', group: 'dev', label: 'God mode', help: 'Hits land but take nothing off (dev console).', practice: false, input: { kind: 'flag' } },
  { key: 'freeze', group: 'dev', label: 'Freeze enemies', help: 'Enemies hold still and hold fire (dev console).', practice: false, input: { kind: 'flag' } },
  { key: 'nospawns', group: 'dev', label: 'No spawns', help: 'Nothing new arrives: no posts filled, no waves (dev console).', practice: false, input: { kind: 'flag' } },
  { key: 'debug', group: 'dev', label: 'Debug readout', help: 'The debug overlay on from the start (backtick).', practice: false, input: { kind: 'flag' } },
  { key: 'speed', group: 'dev', label: 'Sim speed', help: 'Sim speed multiplier from the start (dev console).', practice: false, input: { kind: 'select', options: () => ['0.1', '0.25', '0.5', '1', '2', '4'].map((k): Option => [k, `×${k}`]) } },
  { key: 'attract', group: 'dev', label: 'Title preview hull', help: "Holds the title's attract mode on that hull, clip after clip (it keeps the title). Default: the hulls in turn.", practice: false, input: { kind: 'select', options: () => Object.values(CHASSIS).map((c): Option => [c.id, c.name]) } },
  { key: 'bot', group: 'dev', label: 'Bot', help: 'A playtest bot of that style plays whatever is launched, battles and the screens between, its choices paced and logged to the browser console. The dev console takes it back. Default: off.', practice: false, input: { kind: 'select', options: () => BOT_STYLE_IDS.map((id): Option => [id, BOT_STYLES[id].name]) } },
  { key: 'perf', group: 'dev', label: 'Performance report', help: "Plays the battle by itself at full, low, and off light, the first 15 s of it each, then shows a report of how this machine drew it, to copy and send (no dev needed: the link for anyone). Alone it plays the standard scene (seed 3, an Assault at threat 12, temperate, the standard bot, god on); the battle's params given beside it are played instead. Never saves.", practice: true, input: { kind: 'flag' } },
  { key: 'slowstart', group: 'dev', label: 'Slow start', help: "Each step of the start after the game's code has arrived takes this many times as long (the page waits out the rest after it), so the start-up screen's bar and its lines can be watched; nothing made is changed. 1 to 20. Default: as fast as it goes.", practice: false, input: { kind: 'number', min: 1, max: 20, step: 1, placeholder: '1' } },
  { key: 'res', group: 'dev', label: 'Resolution', help: 'Internal resolution (default 576×324).', practice: false, input: { kind: 'select', options: () => [['480', '480×270'], ['576', '576×324'], ['640', '640×360']] } },
];

/** The params that make a practice run. */
export const PRACTICE_KEYS: readonly string[] = PARAM_DEFS.filter((p) => p.practice).map((p) => p.key);

/** Params the builder never touches: kept as they are on launch. */
export const PASSTHROUGH_KEYS: readonly string[] = ['dev', 'terrain', 'col', 'zoom'];

export function paramDef(key: string): ParamDef | undefined {
  return PARAM_DEFS.find((p) => p.key === key);
}
