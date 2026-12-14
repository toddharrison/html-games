// Autopilot bench: plays battles with the autopilot (src/input/demoBot.ts) in the bare sim, with no
// browser, rendering, or sound, as fast as the CPU goes, and prints a table (src/dev/bench.ts). Use it
// to tune the autopilot or check battles; `npm run playtest` is for seeing the real page.
//
//   npm run bench [-- [--count N] [--first K] [--seconds S] [--stock] [--hull ID] [--style ID] [--mode pursuit]]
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
//   --mode     pursuit: every battle is its clip's as a Pursuit (the Monolith behind, its command post
//              ahead), on the real battlefield (21 rows, not the attract mode's 36), default --seconds
//              300; it prints a line a hull (post destroyed, outcomes, immobilized, seconds caught, the
//              lowest and the mean lead, treads, armor) and no battle-by-battle tables. The only mode taken.
//
// Whole runs instead of battles: `npm run bench -- --runs N [...]`, the run bench (scripts/run-bench.mjs,
// whose header lists its flags): the bot plays N whole runs a hull and style, map, depots, and events.

import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

// The run bench is loaded only when asked for: the battle bench never imports the run bot.
if (args.includes('--runs')) await import('./run-bench.mjs');
else await battleBench();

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
  };

  // Vite compiles the TypeScript sim for Node; nothing is served.
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
  try {
    const bench = await server.ssrLoadModule('/src/dev/bench.ts');
    const { CHASSIS } = await server.ssrLoadModule('/src/content/chassis.ts');
    const { BOT_STYLES, DEFAULT_BOT_STYLE } = await server.ssrLoadModule('/src/content/botStyles.ts');
    if (opts.hull !== undefined && !(opts.hull in CHASSIS)) throw new Error(`--hull: no chassis "${opts.hull}" (${Object.keys(CHASSIS).join(', ')})`);
    if (opts.style !== undefined && !(opts.style in BOT_STYLES)) throw new Error(`--style: no style "${opts.style}" (${Object.keys(BOT_STYLES).join(', ')})`);
    if (opts.mode !== undefined && opts.mode !== 'pursuit') throw new Error(`--mode: only "pursuit" (the other modes come in the clips)`);
    const style = opts.style !== undefined && opts.style !== DEFAULT_BOT_STYLE ? `; style: ${BOT_STYLES[opts.style].name}` : '';
    const t0 = performance.now();
    let simSeconds;
    if (opts.mode === 'pursuit') {
      const all = opts.hull !== undefined ? [{ hull: opts.hull, rows: bench.runBench(opts) }] : bench.runBenchAll(opts);
      simSeconds = all.reduce((t, { rows }) => t + rows.reduce((u, r) => u + r.seconds, 0), 0);
      const stock = opts.loadout === 'stock' ? 'stock fits' : 'random fits';
      console.log(`Pursuit: ${all.map(({ hull }) => CHASSIS[hull].name).join(', ')}; ${stock}${style}\n`);
      console.log(bench.pursuitReport(all));
    } else if (opts.hull !== undefined) {
      const rows = bench.runBench(opts);
      simSeconds = rows.reduce((t, r) => t + r.seconds, 0);
      console.log(`Hull: ${CHASSIS[opts.hull].name}${style}\n`);
      console.log(bench.benchReport(rows));
    } else {
      const all = bench.runBenchAll(opts);
      simSeconds = all.reduce((t, { rows }) => t + rows.reduce((u, r) => u + r.seconds, 0), 0);
      console.log(`Hulls: ${all.map(({ hull }) => CHASSIS[hull].name).join(', ')}${style}\n`);
      console.log(bench.benchAllReport(all));
    }
    const ms = performance.now() - t0;
    console.log(`\n${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s (${Math.round((simSeconds * 1000) / ms)}x real time)`);
  } finally {
    await server.close();
  }
}
