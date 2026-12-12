// The bot (SPEC 18.9): plays every pinned seed the bot plays (src/tools/bot.ts `BOT_PINS`) in the learning and told
// modes, with the careful, bold, and reckless policies, and writes renders/bot/report.txt (src/tools/botReport.ts).
// The runs go on worker threads (scripts/botPool.ts; the cores, at most 8); `--threads 1` plays them one after
// another in this process, and `--check` does both and fails unless every run's final state hash, its record, and
// the report are the same.
//
//   npm run bot [-- --days D] [--threads N] [--check]
//     --days: the day limit (src/tools/bot.ts `BOT_DAYS`, 10).

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TICKS_PER_DAY } from '../src/sim/clock.ts';
import { BOT_DAYS, BOT_PINS, MODES, playBot, POLICIES, type BotRun } from '../src/tools/bot.ts';
import { botReport } from '../src/tools/botReport.ts';
import { PINS } from '../src/tools/pins.ts';
import { defaultThreads, playBots, type BotJob } from './botPool.ts';

const args = process.argv.slice(2);
const flag = (name: string, d: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? d) : d;
};
const days = Number(flag('days', String(BOT_DAYS)));
const threads = Number(flag('threads', String(defaultThreads())));
const check = args.includes('--check');

const pins = Object.fromEntries(BOT_PINS.map((p) => [p, PINS[p]]));
const jobs: BotJob[] = BOT_PINS.flatMap((pin) => POLICIES.flatMap((policy) => MODES.map((mode) => ({ seed: PINS[pin], o: { mode, policy, days } }))));
const line = (r: BotRun) => `${r.seed} ${r.o.mode} ${r.o.policy}: ${r.ended === 'going' ? `going at day ${days}` : `${r.ended} on day ${Math.floor(r.tick / TICKS_PER_DAY) + 1}`}, inked ${r.inked.map((i) => i.as).join(', ') || 'nothing'}`;

/** One after another, in this process. */
function serial(): BotRun[] {
  return jobs.map((j) => {
    const r = playBot(j.seed, j.o);
    console.log(line(r));
    return r;
  });
}

/** In parallel; each line printed once every run before it is in, so the output reads as a serial run's. */
function parallel(): Promise<BotRun[]> {
  const got: (BotRun | undefined)[] = [];
  let shown = 0;
  return playBots(jobs, threads, (r, i) => {
    got[i] = r;
    while (got[shown]) console.log(line(got[shown++]!));
  });
}

const pooled = threads > 1 || check;
const t0 = performance.now();
const runs = pooled ? await parallel() : serial();
const took = (performance.now() - t0) / 1000;
const report = botReport(runs, pins);
const dir = resolve(import.meta.dirname, '../renders/bot');
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, 'report.txt'), report);
console.log(`\n${report}\nTook ${took.toFixed(1)} s on ${pooled ? Math.min(threads, jobs.length) : 1} thread(s); written to renders/bot/report.txt.`);

if (check) {
  console.log('--check: the same runs one after another, in this process...');
  const t1 = performance.now();
  const one = serial();
  const differ = runs.filter((r, i) => r.hash !== one[i]!.hash || JSON.stringify(r.recorded) !== JSON.stringify(one[i]!.recorded));
  const same = botReport(one, pins) === report;
  console.log(`serial took ${((performance.now() - t1) / 1000).toFixed(1)} s; pooled ${took.toFixed(1)} s.`);
  console.log(differ.length === 0 && same ? `--check: all ${runs.length} runs and the report are identical.` : `--check FAILED: ${differ.map((r) => `${r.seed} ${r.o.mode} ${r.o.policy}`).join('; ') || 'the report'} differ.`);
  if (differ.length || !same) process.exit(1);
}
