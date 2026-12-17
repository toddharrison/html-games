// The scripted hireling (src/tools/bot.ts) on 60 seeds with each of its four ways of being the help, and a short
// table: how many parties reached the crystal and came back out, the turns that took, the orders heard, how well each
// of the three saw, what they thought of the hireling at the end, how many runs left anyone stuck, and what a turn of
// the sim costs.
//
//   npm run bot [-- --seeds N]

import { FILE } from '../src/content/party.ts';
import { type BotRun, playBot, POLICIES } from '../src/tools/bot.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--seeds');
const seeds = at >= 0 ? Number(args[at + 1]) : 60;

const pct = (n: number, of: number) => `${Math.round((n * 100) / Math.max(1, of))}%`;
/** Least, median, and most. */
const spread = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? `${v[0]}/${v[Math.floor(v.length / 2)]}/${v.at(-1)}` : '-';
};

let simMs = 0;
let slowest = 0;
let turns = 0;
const rows: string[][] = [['hireling', 'there & back', 'gave up', 'turns min/med/max', 'orders a run: mean L/C/F/W (all min/med/max)', ...FILE.map((w) => `${w} well/poor/none`), 'tone at end well/plain/sour', 'stuck']];
for (const policy of POLICIES) {
  const runs: BotRun[] = [];
  for (let i = 0; i < seeds; i++) runs.push(playBot(`bot-${i}`, policy));
  for (const r of runs) {
    simMs += r.simMs;
    slowest = Math.max(slowest, r.slowest);
    turns += r.turns;
  }
  const kinds = ['light', 'closer', 'follow', 'wait'] as const;
  const perRun = runs.map((r) => kinds.reduce((a, k) => a + r.orders[k], 0));
  const tones = runs.flatMap((r) => r.tones);
  rows.push([
    policy,
    `${runs.filter((r) => r.crystal && r.home).length}/${runs.length}`,
    `${runs.filter((r) => r.gaveUp).length}`,
    spread(runs.map((r) => r.turns)),
    `${kinds.map((k) => (runs.reduce((a, r) => a + r.orders[k], 0) / runs.length).toFixed(1)).join('/')} (${spread(perRun)})`,
    ...FILE.map((w) => {
      const t = runs.reduce((a, r) => ({ well: a.well + r.saw[w].well, poorly: a.poorly + r.saw[w].poorly, none: a.none + r.saw[w].none }), { well: 0, poorly: 0, none: 0 });
      const all = t.well + t.poorly + t.none;
      return `${pct(t.well, all)}/${pct(t.poorly, all)}/${pct(t.none, all)}`;
    }),
    `${tones.filter((t) => t === 'well').length}/${tones.filter((t) => t === 'plain').length}/${tones.filter((t) => t === 'sour').length}`,
    `${runs.filter((r) => r.stuck).length}`,
  ]);
}
const widths = rows[0]!.map((_, c) => Math.max(...rows.map((r) => r[c]!.length)));
for (const r of rows) console.log(r.map((v, c) => v.padEnd(widths[c]!)).join('  '));
console.log(`\nThe sim: ${((simMs * 1000) / turns).toFixed(0)} µs a turn on average over ${turns} turns; the slowest ${slowest.toFixed(2)} ms.`);
