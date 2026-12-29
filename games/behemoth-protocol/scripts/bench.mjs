// Autopilot bench: plays battles with the autopilot (src/input/demoBot.ts) in the bare sim, with no
// browser, rendering, or sound, as fast as the CPU goes, and prints a table (src/dev/bench.ts). Use it
// to tune the autopilot or check battles; `npm run playtest` is for seeing the real page.
//
//   npm run bench [-- [--count N] [--first K] [--seconds S] [--stock] [--hull ID] [--style ID] [--mode ID]
//                     [--threat N] [--doctrine ID] [--patch FILE] [--tally]]
//
//   --count    battles to play (default 12)
//   --first    the first attract-mode clip setting to play (default 0); each battle is the next clip's
//              biome, mode, approach, and condition
//   --seconds  most battle seconds each (default 120); a battle stops sooner on extraction or death
//   --stock    each hull's starting loadout instead of each clip's random one
//   --hull     one hull to play, by chassis id: class2, lance, strider, skimmer, dreadnought, carrier.
//              Without it, every hull plays the same battles (each its own random loadout from the
//              clip's seed), a table each, then a line a hull comparing them.
//   --style    the bot's play style, by id: cautious, standard, aggressive (default standard;
//              src/content/botStyles.ts). Any but standard is named in the header line.
//   --mode     every battle is its clip's fought as this mode (assault, breach, chase, intercept,
//              gauntlet, pursuit), at its ordinary length on the real battlefield (21 rows, not the
//              attract mode's 36), and the header line names it. pursuit: the Monolith behind, its
//              command post ahead, default --seconds 300; it prints a line a hull (post destroyed,
//              outcomes, immobilized, seconds caught, the lowest and the mean lead, treads, armor),
//              then a posts-lost table, a line a hull: battles whose command post got away over the
//              extraction line ahead of the hull (away), and whose post was left behind the frame or
//              under the Monolith (behind). No battle-by-battle tables.
//   --threat   every battle fought at this threat (what the defenders may field at once) in place of
//              each clip's own (10); the header line names it.
//   --doctrine every battle against this doctrine's forces (combined, armoredFist, entrenched, raiders,
//              longGuns) in place of each clip's own; the header line names it.
//   --patch    a JSON file of values deep-merged into the content and tuning tables for the run, by
//              table (enemies, doctrines, weapons, modes, biomes, approaches, chassis, tuning), e.g.
//              {"doctrines": {"combined": {"mix": {"sappers": 0}}}}. A weight of 0 in a mix is the
//              unit's absence. The header line names the file.
//   --tally    after the tables, a line a hull of means a battle: sapper teams aboard, their charges
//              gone off on the hull and on the ground, Breach wall guns and field batteries destroyed,
//              and the player's rounds shot down by enemy point defense; then a second table for jump
//              troops: pairs and soldiers fielded, soldiers killed and by what (the hull's PD, hunter
//              drones, other fire on the ground, crushed, the reactor's blast), the hull damage their
//              rockets did, all means a battle, and how long a soldier killed and a pair wiped out lived;
//              then a third for mobile radars: fielded, seconds of track, killed and by what (crushed,
//              missiles, shells, guns, beams, other), the hits and damage the hull took from the enemy's
//              lobbed shells and its missiles (every battle), and how long a radar killed lived;
//              then a fourth for the siege tanks, a line each kind: battles with one, totals fielded,
//              seen, killed and by what, rounds fired and those on the hull or the trailer, their
//              damage a tank seen (main gun, other turrets, both) and a minute in sight, and how long
//              one killed lived from first sight (the mean and the range); then a line a hull for the
//              tanks the brake brought (SPEC §7.14): battles with one warned, totals warned, on the
//              field, killed, and left behind (they are in the siege tanks' table too); then a fifth for the fixed
//              guns, a line each kind (the heavy laser tower, the field battery, the howitzer pit, the
//              weapon tower): battles with one, totals fielded, on a Breach wall, seen, killed, hits on
//              the hull or the trailer, their damage a gun seen and a minute in sight; and a line a hull
//              of the towers' lanes laid, beams fired, beams on the hull, posts taken in and towers at
//              posts, and Breach walls and those with a tower; then a sixth for the APCs, a line a hull:
//              battles with one, totals fielded, seen, killed, killed before their drop, drops, teams
//              let out of the ramp, riders who got down, riders thrown off alive, riders killed on the
//              deck, teams lost inside, and their loads (teams inside by kind, decks by rider); and a
//              seventh setting the APC beside the heavy tank, the light tank, and the gun truck, a line
//              each kind: battles with one, totals fielded and seen, their rounds on the hull or the
//              trailer and their damage a unit seen, with a line for the troops the APCs let out (their
//              rounds on the hull and their damage a seen APC; sapper charges are the first table's);
//              then the infantry regiments (SPEC §7.12), a line a hull: battles with one, totals of
//              regiments fielded, seen, wiped out, riflemen fielded, killed, and left alive, rifle
//              rounds fired, on the hull or the trailer, and on drones, their damage a regiment seen,
//              and a regiment's life from first sight to its last death (mean and range); what killed
//              the riflemen (a shot by its weapon); and the regiment beside the infantry squad and the
//              heavy weapons team, a line each: as the seventh table's; then the command jeeps (SPEC §7.13),
//              a line a hull: battles with one, totals of jeeps fielded, seen, and killed, the rounds
//              of the armed units it commands (in the frame) a unit-minute, within a live jeep's
//              reach and out of it, the hull's damage a battle with a jeep and without, and a jeep's
//              life from first sight to its death (mean and range); and what killed the jeeps; then the scramblers
//              (SPEC §7.15), a line a hull: battles with one, then means a battle of scramblers fielded, seconds of
//              lock held (summed over them), seconds the controls were switched, scramblers killed and by what
//              (crushed, missiles, shells, guns, beams, other), and how long one killed lived from its fielding.
//
// The command post (SPEC §7.9), mobile against static, instead of battles (src/dev/runBench.ts `benchPost`):
//
//   npm run bench -- --posts N [--hull ID] [--style ID] [--first K] [--seconds S]
//
//   --posts    seeds a hull: K, K+1, …; each seed's Decapitation run on Normal, straight into its first
//              objective battle with the hull's own loadout, fought twice: the post forced mobile, then static
//   --hull     one hull, by chassis id (default every hull, the same seeds)
//   --style    the bot's play style (default standard)
//   --first    the first seed (default 1)
//   --seconds  most battle seconds each (default 900, the run bench's cap)
//
// It prints a line a hull: the mobile post caught, escaped over the extraction line, bypassed, still
// standing at the end, the hull lost, the catch rate, and the seconds from its pull-out to its death
// (mean and range); then the static post's kills and the hull lost on the same battles.
//
// The kinds of armor (SPEC §5.7 "The balance"), instead of battles (src/dev/bench.ts `runArmorBench`):
//
//   npm run bench -- --armor KIND|all [--count N] [--first K] [--seconds S] [--hull ID] [--style ID]
//
//   --armor    composite, faceHardened, reactive, or ablative: the hull's armor made that kind; all: the
//              four, one after another, over the same battles
//   --count    clips a doctrine and sector (default 20; a multiple of 5 gives every biome the same share)
//   --first    the first clip (default 0)
//   --seconds  most battle seconds each (default 300)
//   --hull     the hull, by chassis id (default class2), on its stock loadout
//   --style    the bot's play style (default standard)
//
// Every doctrine's Assault on the real battlefield at a sector 1 and a sector 3 threat (7.4 and 11.1, as
// the armor measure played them), a set each. It prints a table an armor and sector, a line a doctrine
// and one for all: battles won, lost, and still going; means a battle of the armor's points lost, by
// kind, what its kind saved, and what reactive armor caught; what the treads and the other parts lost;
// the armor and treads left at the end; and a depot's bill to mend the hull (armor, parts, repairs),
// over the hulls that came out alive. With all, a last table sets the four side by side.
//
// The scramblers (SPEC §7.15), as built and without, instead of battles (src/dev/bench.ts `runScramblerBench`):
//
//   npm run bench -- --scramblers [--count N] [--first K] [--seconds S] [--threat N] [--hull ID] [--style ID]
//
//   --count    clips a doctrine and hull (default 12)
//   --first    the first clip (default 0)
//   --seconds  most battle seconds each (default 300)
//   --threat   every battle's threat (default 10, the battle bench's own; the posts field about 1.5
//              scramblers a battle for the mobile raiders, 0.8 for the entrenched, 0.5 for combined arms)
//   --hull     one hull, by chassis id (default every hull, the same battles)
//   --style    the bot's play style (default standard)
//
// The three doctrines that buy a scrambler (mobile raiders, entrenched, combined arms), each the clips'
// Assaults on the real battlefield, every hull on its stock loadout, played as built and again with the
// scrambler's chance at 0 on the same seeds. It prints a table a doctrine, a line a hull and one for all:
// the scramblers' columns as built (the --tally table's), then battles won, armor and parts lost, and
// treads left, as built and with none.
//
// Whole runs instead of battles: `npm run bench -- --runs N [...]`, the run bench (scripts/run-bench.mjs,
// whose header lists its flags): the bot plays N whole runs a hull and style, map, depots, and events.
//
// No extraction, the endless run (SPEC §3.2), instead of battles (src/dev/endlessBench.ts):
//
//   npm run bench -- --endless [--count N] [--hull ID] [--seconds S] [--line N]
//
//   --count    runs to play a hull (default 6); run K is seed 7919 x (K + 1), the same ground for every hull
//   --hull     one hull, by chassis id; without it, every hull plays the same seeds
//   --seconds  most battle seconds a run (default 3600); a run still going then is counted under "cap"
//   --line     every run starts at this supply line (its threat and its distance), default 0
//
// Every run is the mode's own: the hull's stock loadout (there is no other fit to ask for, so --stock
// changes nothing), the biome and condition its seed draws. It prints a line a hull: runs; mean and best distance (m); means a run of lines crossed, kills, and the
// final blast's kills; the mean score's parts from kills and from the blast (m) and the mean and best
// score; and how many runs ended with the reactor (drive working), with the drive (the last stand),
// or at the cap.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadGame } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

// The run bench is loaded only when asked for: the battle bench never imports the run bot.
if (args.includes('--runs')) await import('./run-bench.mjs');
else if (args.includes('--posts')) await postBench();
else if (args.includes('--endless')) await endlessBench();
else if (args.includes('--armor')) await armorBench();
else if (args.includes('--scramblers')) await scramblerBench();
else await battleBench();

async function postBench() {
  const value = (name, dflt) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? dflt : args[i + 1];
  };
  const game = await loadGame(root);
  try {
    const bench = await game.load('/src/dev/runBench.ts');
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    const { BOT_STYLES, DEFAULT_BOT_STYLE } = await game.load('/src/content/botStyles.ts');
    const count = Number(value('posts'));
    const first = Number(value('first', 1));
    const cap = Number(value('seconds', bench.RUN_BENCH_DEFAULTS.cap));
    const hull = value('hull');
    const style = value('style', DEFAULT_BOT_STYLE);
    if (!Number.isInteger(count) || count < 1) throw new Error('--posts: a whole number of 1 or more');
    if (hull !== undefined && !(hull in CHASSIS)) throw new Error(`--hull: no chassis "${hull}" (${Object.keys(CHASSIS).join(', ')})`);
    if (!(style in BOT_STYLES)) throw new Error(`--style: no style "${style}" (${Object.keys(BOT_STYLES).join(', ')})`);
    const hulls = hull !== undefined ? [hull] : Object.keys(CHASSIS);
    const t0 = performance.now();
    const results = hulls.flatMap((h) => Array.from({ length: count }, (_, k) => ['mobile', 'static'].map((post) => bench.benchPost({ seed: first + k, hull: h, style, post, cap }))).flat());
    console.log(`Command posts: ${hulls.map((h) => CHASSIS[h].name).join(', ')}; seeds ${first}-${first + count - 1}; ${BOT_STYLES[style].name}\n`);
    console.log(bench.postReport(results));
    console.log(`\n${results.length} battles in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } finally {
    await game.close();
  }
}

async function endlessBench() {
  const number = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? {} : { [name]: Number(args[i + 1]) };
  };
  const i = args.indexOf('--hull');
  const hull = i < 0 ? undefined : args[i + 1];
  const opts = { ...number('count'), ...number('seconds'), ...number('line') };
  const game = await loadGame(root);
  try {
    const bench = await game.load('/src/dev/endlessBench.ts');
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    if (hull !== undefined && !(hull in CHASSIS)) throw new Error(`--hull: no chassis "${hull}" (${Object.keys(CHASSIS).join(', ')})`);
    const t0 = performance.now();
    const all = hull !== undefined ? [{ hull, rows: bench.runEndlessBench({ ...opts, hull }) }] : bench.runEndlessBenchAll(opts);
    const simSeconds = all.reduce((t, { rows }) => t + rows.reduce((u, r) => u + r.seconds, 0), 0);
    console.log(`No extraction: ${all.map(({ hull }) => CHASSIS[hull].name).join(', ')}; stock fits${opts.line ? `; from line ${opts.line}` : ''}\n`);
    console.log(bench.endlessReport(all));
    const ms = performance.now() - t0;
    console.log(`\n${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s (${Math.round((simSeconds * 1000) / ms)}x real time)`);
  } finally {
    await game.close();
  }
}

async function battleBench() {
  const value = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const given = (name, convert = String) => (value(name) === undefined ? {} : { [name]: convert(value(name)) });
  const opts = {
    ...given('count', Number),
    ...given('first', Number),
    ...given('seconds', Number),
    loadout: args.includes('--stock') ? 'stock' : 'random',
    ...given('hull'),
    ...given('style'),
    ...given('mode'),
    ...given('threat', Number),
    ...given('doctrine'),
  };
  const patch = value('patch') === undefined ? undefined : JSON.parse(readFileSync(value('patch'), 'utf8'));

  // Vite compiles the TypeScript sim for Node; nothing is served.
  const game = await loadGame(root);
  try {
    const bench = await game.load('/src/dev/bench.ts');
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    const { BOT_STYLES, DEFAULT_BOT_STYLE } = await game.load('/src/content/botStyles.ts');
    if (opts.hull !== undefined && !(opts.hull in CHASSIS)) throw new Error(`--hull: no chassis "${opts.hull}" (${Object.keys(CHASSIS).join(', ')})`);
    if (opts.style !== undefined && !(opts.style in BOT_STYLES)) throw new Error(`--style: no style "${opts.style}" (${Object.keys(BOT_STYLES).join(', ')})`);
    const { MODES } = await game.load('/src/content/modes.ts');
    const { DOCTRINES } = await game.load('/src/content/doctrines.ts');
    if (opts.mode !== undefined && !(opts.mode in MODES)) throw new Error(`--mode: no mode "${opts.mode}" (${Object.keys(MODES).join(', ')})`);
    if (opts.threat !== undefined && !(opts.threat > 0)) throw new Error('--threat: more than 0');
    if (opts.doctrine !== undefined && !(opts.doctrine in DOCTRINES)) throw new Error(`--doctrine: no doctrine "${opts.doctrine}" (${Object.keys(DOCTRINES).join(', ')})`);
    const pursuit = opts.mode === 'pursuit';
    const style =
      (opts.style !== undefined && opts.style !== DEFAULT_BOT_STYLE ? `; style: ${BOT_STYLES[opts.style].name}` : '') +
      (opts.mode !== undefined && !pursuit ? `; mode: ${MODES[opts.mode].name}` : '') +
      (opts.threat !== undefined ? `; threat: ${opts.threat}` : '') +
      (opts.doctrine !== undefined ? `; doctrine: ${DOCTRINES[opts.doctrine].name}` : '') +
      (patch !== undefined ? `; patch: ${value('patch')}` : '');
    const t0 = performance.now();
    const all = bench.withBenchPatch(patch, () => (opts.hull !== undefined ? [{ hull: opts.hull, rows: bench.runBench(opts) }] : bench.runBenchAll(opts)));
    const simSeconds = all.reduce((t, { rows }) => t + rows.reduce((u, r) => u + r.seconds, 0), 0);
    if (pursuit) {
      const stock = opts.loadout === 'stock' ? 'stock fits' : 'random fits';
      console.log(`Pursuit: ${all.map(({ hull }) => CHASSIS[hull].name).join(', ')}; ${stock}${style}\n`);
      console.log(bench.pursuitReport(all));
    } else if (opts.hull !== undefined) {
      console.log(`Hull: ${CHASSIS[opts.hull].name}${style}\n`);
      console.log(bench.benchReport(all[0].rows));
    } else {
      console.log(`Hulls: ${all.map(({ hull }) => CHASSIS[hull].name).join(', ')}${style}\n`);
      console.log(bench.benchAllReport(all));
    }
    if (args.includes('--tally')) {
      const groups = all.map(({ hull, rows }) => ({ name: CHASSIS[hull].name, tallies: rows.map((r) => r.tally) }));
      console.log(`\n${bench.tallyReport(groups)}\n\n${bench.chaserTallyReport(groups)}\n\n${bench.fixedTallyReport(groups)}\n\n${bench.apcTallyReport(groups)}\n\n${bench.regimentTallyReport(groups)}\n\n${bench.jeepTallyReport(groups)}\n\n${bench.scramblerTallyReport(groups)}`);
    }
    const ms = performance.now() - t0;
    console.log(`\n${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s (${Math.round((simSeconds * 1000) / ms)}x real time)`);
  } finally {
    await game.close();
  }
}

async function armorBench() {
  const value = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const given = (name, convert = String) => (value(name) === undefined ? {} : { [name]: convert(value(name)) });
  const opts = { ...given('count', Number), ...given('first', Number), ...given('seconds', Number), ...given('hull'), ...given('style') };
  const game = await loadGame(root);
  try {
    const bench = await game.load('/src/dev/bench.ts');
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    const { BOT_STYLES, DEFAULT_BOT_STYLE } = await game.load('/src/content/botStyles.ts');
    const { ARMOR_KINDS } = await game.load('/src/content/upgrades.ts');
    const armor = value('armor');
    const names = ['composite', ...ARMOR_KINDS];
    if (armor !== 'all' && !names.includes(armor)) throw new Error(`--armor: all, or one of ${names.join(', ')}`);
    if (opts.hull !== undefined && !(opts.hull in CHASSIS)) throw new Error(`--hull: no chassis "${opts.hull}" (${Object.keys(CHASSIS).join(', ')})`);
    if (opts.style !== undefined && !(opts.style in BOT_STYLES)) throw new Error(`--style: no style "${opts.style}" (${Object.keys(BOT_STYLES).join(', ')})`);
    const kinds = (armor === 'all' ? names : [armor]).map((k) => (k === 'composite' ? null : k));
    const t0 = performance.now();
    const sets = kinds.flatMap((k) => bench.runArmorBench(k, opts));
    const rows = sets.flatMap((s) => s.rows);
    const simSeconds = rows.reduce((t, r) => t + r.seconds, 0);
    const style = opts.style !== undefined && opts.style !== DEFAULT_BOT_STYLE ? `; style: ${BOT_STYLES[opts.style].name}` : '';
    console.log(`Armor: ${armor}; ${CHASSIS[opts.hull ?? 'class2'].name}, stock fit, Assault${style}\n`);
    console.log(bench.armorBenchReport(sets));
    if (kinds.length > 1) console.log(`\n${bench.armorCompareReport(sets)}`);
    const ms = performance.now() - t0;
    console.log(`\n${rows.length} battles, ${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s (${Math.round((simSeconds * 1000) / ms)}x real time)`);
  } finally {
    await game.close();
  }
}

async function scramblerBench() {
  const value = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const given = (name, convert = String) => (value(name) === undefined ? {} : { [name]: convert(value(name)) });
  const opts = { ...given('count', Number), ...given('first', Number), ...given('seconds', Number), ...given('threat', Number), ...given('hull'), ...given('style') };
  const game = await loadGame(root);
  try {
    const bench = await game.load('/src/dev/bench.ts');
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    const { BOT_STYLES, DEFAULT_BOT_STYLE } = await game.load('/src/content/botStyles.ts');
    if (opts.hull !== undefined && !(opts.hull in CHASSIS)) throw new Error(`--hull: no chassis "${opts.hull}" (${Object.keys(CHASSIS).join(', ')})`);
    if (opts.style !== undefined && !(opts.style in BOT_STYLES)) throw new Error(`--style: no style "${opts.style}" (${Object.keys(BOT_STYLES).join(', ')})`);
    if (opts.threat !== undefined && !(opts.threat > 0)) throw new Error('--threat: more than 0');
    const t0 = performance.now();
    const sets = bench.runScramblerBench(opts);
    const rows = sets.flatMap((s) => [...s.built, ...s.without]);
    const simSeconds = rows.reduce((t, r) => t + r.seconds, 0);
    const style = opts.style !== undefined && opts.style !== DEFAULT_BOT_STYLE ? `; style: ${BOT_STYLES[opts.style].name}` : '';
    const hulls = opts.hull !== undefined ? CHASSIS[opts.hull].name : 'every hull';
    console.log(`Scramblers: ${hulls}, stock fits, Assault${style}\n`);
    console.log(bench.scramblerBenchReport(sets, opts.threat ?? bench.SCRAMBLER_BENCH.threat));
    const ms = performance.now() - t0;
    console.log(`\n${rows.length} battles, ${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s (${Math.round((simSeconds * 1000) / ms)}x real time)`);
  } finally {
    await game.close();
  }
}
