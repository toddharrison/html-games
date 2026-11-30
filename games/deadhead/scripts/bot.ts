// Bot v2 (SPEC 17.7): plays Free and Clear on many seeds and writes renders/bot/report.txt.
//
//   npm run bot -- [--seeds N] [--days D] [--from prefix]

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { botReport, playBot, type BotRun } from '../src/tools/bot.ts';

const args = process.argv.slice(2);
const flag = (name: string, d: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] ?? d : d;
};
const seeds = Number(flag('seeds', '20'));
const days = Number(flag('days', '1800'));
const prefix = flag('from', 'bot');
const runs: BotRun[] = [];
const t0 = performance.now();
for (let i = 1; i <= seeds; i++) {
  const r = playBot(`${prefix}-${i}`, { maxDays: days });
  runs.push(r);
  console.log(`${r.seed}: ${r.ended} on day ${r.days}, ${r.state.tally.trips} trips, owed ${r.state.debt.principal}`);
}
const report = botReport(runs, { maxDays: days }) + `\nTook ${((performance.now() - t0) / 1000).toFixed(1)} s.\n`;
const dir = resolve(import.meta.dirname, '../renders/bot');
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, 'report.txt'), report);
console.log('\n' + report);
