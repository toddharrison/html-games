// The bot (SPEC 17.7): plays Free and Clear on many seeds and writes renders/bot/report.txt (v2, alone) or
// renders/bot/report-crew<N>-<terms>.txt (v3, with N hands). The seeds run in parallel on worker threads
// (scripts/botPool.ts; the cores, at most 8); `--threads 1` runs them one after another in this process, and
// `--check` does both and fails unless every run's state hash, and the report, are the same.
//
//   npm run bot -- [--seeds N] [--days D] [--from prefix] [--crew N] [--terms wage|share] [--upkeep] [--smuggle] [--opensky] [--threads N] [--check]
//   --upkeep is bot v4 (SPEC 17.7, M3): it keeps the ship; its report is report-v4-crew<N>-<terms>.txt.
//   --smuggle is the smuggler (SPEC 17.7, M5a): an ex-smuggler who runs a fence's loads; its report is smuggler-<name>.txt.
//   --opensky plays the Open Sky preset (SPEC 4.4, M5b); its report is opensky-<name>.txt.

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hashValue } from '../src/sim/hash.ts';
import { botReport, playBot, type BotOptions, type BotRun } from '../src/tools/bot.ts';
import { defaultThreads, playBots } from './botPool.ts';

const args = process.argv.slice(2);
const flag = (name: string, d: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] ?? d : d;
};
const seeds = Number(flag('seeds', '20'));
const days = Number(flag('days', '1800'));
const prefix = flag('from', 'bot');
const crew = Number(flag('crew', '0'));
const terms = flag('terms', 'wage') === 'share' ? 'share' : 'wage';
const threads = Number(flag('threads', String(defaultThreads())));
const check = args.includes('--check');
const upkeep = args.includes('--upkeep');
const smuggle = args.includes('--smuggle');
const openSky = args.includes('--opensky');
const o: BotOptions = { maxDays: days, crew, terms, upkeep, smuggle, openSky };
const names = Array.from({ length: seeds }, (_, i) => `${prefix}-${i + 1}`);
const line = (r: BotRun) => `${r.seed}: ${r.ended} on day ${r.days}, ${r.state.tally.trips} trips, owed ${r.state.debt.principal}`;

/** One after another, in this process. */
function serial(): BotRun[] {
  return names.map((seed) => {
    const r = playBot(seed, o);
    console.log(line(r));
    return r;
  });
}

/** In parallel; each line printed once every run before it is in, so the output reads as a serial run's. */
async function parallel(): Promise<BotRun[]> {
  const got: (BotRun | undefined)[] = [];
  let shown = 0;
  return playBots(names, o, threads, (r, i) => {
    got[i] = r;
    while (got[shown]) console.log(line(got[shown++]!));
  });
}

const t0 = performance.now();
const runs = threads <= 1 && !check ? serial() : await parallel();
const took = (performance.now() - t0) / 1000;
const report = botReport(runs, o) + `\nTook ${took.toFixed(1)} s on ${threads <= 1 && !check ? 1 : Math.min(threads, seeds)} thread(s).\n`;
const dir = resolve(import.meta.dirname, '../renders/bot');
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, `${openSky ? 'opensky-' : ''}${smuggle ? 'smuggler-' : ''}${upkeep ? `report-v4-crew${crew}-${terms}.txt` : crew ? `report-crew${crew}-${terms}.txt` : 'report.txt'}`), report);
console.log('\n' + report);

if (check) {
  console.log('--check: the same seeds one after another, in this process...');
  const t1 = performance.now();
  const one = serial();
  const differ = runs.filter((r, i) => hashValue(r.state) !== hashValue(one[i]!.state) || r.recorded.length !== one[i]!.recorded.length);
  const same = botReport(runs, o) === botReport(one, o);
  console.log(`serial took ${((performance.now() - t1) / 1000).toFixed(1)} s; parallel ${took.toFixed(1)} s.`);
  console.log(differ.length === 0 && same ? `--check: all ${seeds} runs and the report are identical.` : `--check FAILED: ${differ.map((r) => r.seed).join(', ') || 'the report'} differ.`);
  if (differ.length || !same) process.exit(1);
}
