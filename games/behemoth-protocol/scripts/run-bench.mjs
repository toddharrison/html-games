// Run bench: the bot plays whole runs in the bare sim (src/dev/runBench.ts), with no browser,
// rendering, or sound, from a new run through the map, battles, depots, and events to the run's
// end, in parallel worker processes, and prints two tables a hull and style: how the runs ended,
// and where the salvage came from and went. `npm run bench -- --runs N` comes here (scripts/bench.mjs).
//
//   npm run bench -- --runs N [--style ID|all] [--hull ID] [--difficulty ID] [--sectors N]
//                    [--directive ID] [--first K] [--seconds S] [--workers N] [--patch FILE] [--tally]
//
//   --runs        runs a hull and style; seeds K, K+1, …, the same for every hull and style, so
//                 each plays the same maps (each run's Directive is its seed's, as a practice run's)
//   --style       the bot's play style: cautious, standard, aggressive, or all (default standard)
//   --hull        one hull, by chassis id (default every hull, in the Hull row's order)
//   --difficulty  easy, normal, hard (default normal)
//   --sectors     the run's length (default the standard, SECTOR_MAP.sectors: 3)
//   --directive   every run's Directive: decapitation, interdiction, breakthrough (default each seed's own)
//   --first       the first run's seed (default 1)
//   --seconds     sim seconds a battle may run before the run is cut off (default 900)
//   --workers     processes (default: CPU count less one)
//   --patch       a JSON file of values deep-merged into the content and tuning tables for every run
//                 (the battle bench's --patch, scripts/bench.mjs); the header line names the file
//   --tally       after the tables, a line a hull and style of means over every battle fought: sapper
//                 teams aboard, their charges gone off on the hull and on the ground, Breach wall guns
//                 and field batteries destroyed, the player's rounds shot down by enemy point defense;
//                 then the jump troops' table, the mobile radars', and the siege tanks' (the battle
//                 bench's --tally, scripts/bench.mjs)

import { fork } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? dflt : args[i + 1];
};

// Vite compiles the TypeScript sim for Node; nothing is served.
async function load(path) {
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  return { server, mod: await server.ssrLoadModule(path) };
}

const patch = opt('patch') === undefined ? undefined : JSON.parse(readFileSync(opt('patch'), 'utf8'));

if (process.env.RUN_BENCH_WORKER) {
  // A worker: play the runs it's sent (with the patch, which it reads for itself), answer each with its result.
  const { server, mod } = await load('/src/dev/runBench.ts');
  const { withBenchPatch } = await server.ssrLoadModule('/src/dev/bench.ts');
  process.on('message', (job) => {
    if (job === 'done') {
      server.close().then(() => process.exit(0));
      return;
    }
    try {
      process.send({ i: job.i, result: withBenchPatch(patch, () => mod.benchRun(job.opts)) });
    } catch (e) {
      process.send({ i: job.i, error: e instanceof Error ? (e.stack ?? e.message) : String(e) });
    }
  });
  process.send('ready');
} else {
  const { server, mod: bench } = await load('/src/dev/runBench.ts');
  const { CHASSIS } = await server.ssrLoadModule('/src/content/chassis.ts');
  const { BOT_STYLES, BOT_STYLE_IDS, DEFAULT_BOT_STYLE } = await server.ssrLoadModule('/src/content/botStyles.ts');
  const { DIFFICULTIES } = await server.ssrLoadModule('/src/content/difficulties.ts');
  const { DIRECTIVES } = await server.ssrLoadModule('/src/content/directives.ts');
  await server.close();

  const d = bench.RUN_BENCH_DEFAULTS;
  const runs = Number(opt('runs'));
  const style = opt('style', DEFAULT_BOT_STYLE);
  const hull = opt('hull');
  const difficulty = opt('difficulty', d.difficulty);
  const sectors = Number(opt('sectors', d.sectors));
  const directive = opt('directive');
  const first = Number(opt('first', 1));
  const cap = Number(opt('seconds', d.cap));
  const workers = Number(opt('workers', Math.max(1, availableParallelism() - 1)));
  const count = (v, name) => {
    if (!Number.isInteger(v) || v < 1) throw new Error(`--${name}: a whole number of 1 or more`);
  };
  count(runs, 'runs');
  count(sectors, 'sectors');
  count(workers, 'workers');
  if (!Number.isInteger(first)) throw new Error('--first: a whole number');
  if (!(cap > 0)) throw new Error('--seconds: more than 0');
  if (hull !== undefined && !(hull in CHASSIS)) throw new Error(`--hull: no chassis "${hull}" (${Object.keys(CHASSIS).join(', ')})`);
  if (style !== 'all' && !(style in BOT_STYLES)) throw new Error(`--style: no style "${style}" (${Object.keys(BOT_STYLES).join(', ')}, all)`);
  if (directive !== undefined && !(directive in DIRECTIVES)) throw new Error(`--directive: no Directive "${directive}" (${Object.keys(DIRECTIVES).join(', ')})`);
  if (!(difficulty in DIFFICULTIES)) throw new Error(`--difficulty: no difficulty "${difficulty}" (${Object.keys(DIFFICULTIES).join(', ')})`);

  const styles = style === 'all' ? BOT_STYLE_IDS : [style];
  const hulls = hull !== undefined ? [hull] : Object.keys(CHASSIS);
  const jobs = styles.flatMap((s) => hulls.flatMap((h) => Array.from({ length: runs }, (_, k) => ({ seed: first + k, hull: h, style: s, difficulty, sectors, cap, ...(directive === undefined ? {} : { directive }) }))));

  const t0 = performance.now();
  const results = [];
  const errors = [];
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, jobs.length) }, () =>
      new Promise((ok) => {
        const child = fork(import.meta.filename, args, { env: { ...process.env, RUN_BENCH_WORKER: '1' } });
        const feed = () => (next < jobs.length ? child.send({ i: next, opts: jobs[next++] }) : child.send('done'));
        child.on('message', (m) => {
          if (m !== 'ready') {
            if (m.error) errors.push(`${JSON.stringify(jobs[m.i])}\n${m.error}`);
            else results[m.i] = m.result;
            if (++done % Math.max(1, Math.round(jobs.length / 10)) === 0) process.stderr.write(`${done}/${jobs.length}\n`);
          }
          feed();
        });
        child.on('exit', ok);
      }),
    ),
  );
  const ms = performance.now() - t0;
  if (errors.length > 0) throw new Error(`${errors.length} run(s) threw:\n${errors.join('\n\n')}`);

  const seeds = runs === 1 ? `seed ${first}` : `seeds ${first}-${first + runs - 1}`;
  console.log(
    `Runs: ${runs} a hull and style (${seeds}, ${directive === undefined ? "each its seed's Directive" : `every run a ${DIRECTIVES[directive].name}`}); ${DIFFICULTIES[difficulty].name}; ${sectors} sector${sectors === 1 ? '' : 's'}; a battle cut off at ${cap} s; ${styles.map((s) => BOT_STYLES[s].name).join(', ')}${patch === undefined ? '' : `; patch: ${opt('patch')}`}\n`,
  );
  console.log(bench.runBenchReport(results));
  if (args.includes('--tally')) console.log(`\n${bench.runTallyReport(results)}`);
  const battles = results.reduce((t, r) => t + r.summary.battles, 0);
  const simSeconds = results.reduce((t, r) => t + r.summary.time, 0);
  console.log(`\n${results.length} runs, ${battles} battles won, ${Math.round(simSeconds)} s of battle in ${(ms / 1000).toFixed(1)} s on ${Math.min(workers, jobs.length)} workers`);
}
