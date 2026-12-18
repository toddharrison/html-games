// The scripted hireling (src/tools/bot.ts) on 60 seeds with each of its four ways of being the help, each played to
// the expedition's end, and a table with a column for each: how the expeditions ended and how long they took, the
// orders heard, how well each of the three saw, what they thought of the hireling at the end; the fights, who fell
// and who died of what, whom the tappers struck and who killed what, Ivaine's spells and calls, the flames put out by
// a take and the life the takes cost against ordinary burning, the hireling's bindings; and what a turn of the sim
// costs.
//
//   npm run bot [-- --seeds N]

import { FILE } from '../src/content/party.ts';
import { type BotRun, playBot, POLICIES, type Whom } from '../src/tools/bot.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--seeds');
const seeds = at >= 0 ? Number(args[at + 1]) : 60;

const pct = (n: number, of: number) => `${Math.round((n * 100) / Math.max(1, of))}%`;
/** Least, median, and most. */
const spread = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? `${v[0]}/${v[Math.floor(v.length / 2)]}/${v.at(-1)}` : '-';
};
const sum = (xs: number[]) => xs.reduce((a, n) => a + n, 0);
const mean = (xs: number[], of: number) => (sum(xs) / Math.max(1, of)).toFixed(1);
const PEOPLE: Whom[] = ['hireling', ...FILE];
/** How many of each, in this order, joined by '/'. */
const tally = (xs: Whom[], of: readonly Whom[] = PEOPLE) => of.map((w) => xs.filter((x) => x === w).length).join('/');

let simMs = 0;
let slowest = 0;
let turns = 0;
const byPolicy: BotRun[][] = [];
for (const policy of POLICIES) {
  const runs: BotRun[] = [];
  for (let i = 0; i < seeds; i++) runs.push(playBot(`bot-${i}`, policy));
  for (const r of runs) {
    simMs += r.simMs;
    slowest = Math.max(slowest, r.slowest);
    turns += r.turns;
  }
  byPolicy.push(runs);
}

/** A row: its name, and what it says for each policy's runs. */
const row = (name: string, f: (runs: BotRun[]) => string) => [name, ...byPolicy.map(f)];
const kinds = ['light', 'closer', 'follow', 'wait'] as const;
const ENDINGS = ['withParty', 'alone', 'ran', 'dead', null] as const;
/** The dead of one body, with what gave the wound that bled most and where: "2 (tapper body 1, moth left arm 1)". */
const deaths = (runs: BotRun[], who: Whom) => {
  const d = runs.flatMap((r) => r.deaths).filter((x) => x.who === who);
  const causes: Record<string, number> = {};
  for (const x of d) causes[`${x.by} ${x.place}`] = (causes[`${x.by} ${x.place}`] ?? 0) + 1;
  return d.length ? `${d.length} (${Object.entries(causes).map(([k, n]) => `${k} ${n}`).join(', ')})` : '0';
};
const rows: string[][] = [
  ['', ...POLICIES],
  row('runs', (rs) => `${rs.length}`),
  row('endings: with party/alone/ran/dead/none', (rs) => ENDINGS.map((k) => rs.filter((r) => r.end === k).length).join('/')),
  row('there & back (crystal, up with the party)', (rs) => `${rs.filter((r) => r.crystal && r.end === 'withParty').length}`),
  row('turns there & back min/med/max', (rs) => spread(rs.filter((r) => r.crystal && r.end === 'withParty').map((r) => r.turns))),
  row('turns to any other end min/med/max', (rs) => spread(rs.filter((r) => !(r.crystal && r.end === 'withParty')).map((r) => r.turns))),
  row('party reached the crystal / gave up', (rs) => `${rs.filter((r) => r.crystal).length}/${rs.filter((r) => r.gaveUp).length}`),
  row('orders a run L/C/F/W (all min/med/max)', (rs) => `${kinds.map((k) => mean(rs.map((r) => r.orders[k]), rs.length)).join('/')} (${spread(rs.map((r) => sum(kinds.map((k) => r.orders[k]))))})`),
  row("Ivaine's calls, all runs", (rs) => `${sum(rs.map((r) => r.calls))}`),
  ...FILE.map((w) =>
    row(`${w} saw well/poor/none`, (rs) => {
      const t = rs.reduce((a, r) => ({ well: a.well + r.saw[w].well, poorly: a.poorly + r.saw[w].poorly, none: a.none + r.saw[w].none }), { well: 0, poorly: 0, none: 0 });
      const all = t.well + t.poorly + t.none;
      return `${pct(t.well, all)}/${pct(t.poorly, all)}/${pct(t.none, all)}`;
    }),
  ),
  row('tone at end well/plain/sour', (rs) => {
    const tones = rs.flatMap((r) => r.tones);
    return ['well', 'plain', 'sour'].map((t) => tones.filter((x) => x === t).length).join('/');
  }),
  row('stuck (anyone standing left below)', (rs) => `${rs.filter((r) => r.stuck).length}`),
  row('runs with a fight', (rs) => `${rs.filter((r) => r.fights > 0 || r.blows > 0).length}`),
  row('fights a run min/med/max', (rs) => spread(rs.map((r) => r.fights))),
  ...PEOPLE.map((w) => row(`deaths: ${w} (of what, where)`, (rs) => deaths(rs, w))),
  row('falls (down) H/A/B/I, all runs', (rs) => tally(rs.flatMap((r) => r.downs))),
  row("tapper's blows landed on H/A/B/I", (rs) => tally(rs.flatMap((r) => r.tapped))),
  row('runs a tapper landed a blow', (rs) => `${rs.filter((r) => r.tapped.length > 0).length}`),
  row('moths killed by H/A/B/I', (rs) => tally(rs.flatMap((r) => r.killed.filter((k) => k.what === 'moth').map((k) => k.by)))),
  row('tappers killed by H/A/B/I', (rs) => tally(rs.flatMap((r) => r.killed.filter((k) => k.what === 'tapper').map((k) => k.by)))),
  row('spills (power 4 or less) / pales / nothing to draw', (rs) => {
    const sp = rs.flatMap((r) => r.spills);
    return `${sp.length} (${sp.filter((p) => p <= 4).length}) / ${sum(rs.map((r) => r.pales))} / ${sum(rs.map((r) => r.nothing))}`;
  }),
  row('spills a fight', (rs) => mean(rs.map((r) => r.spills.length), sum(rs.map((r) => r.fights)))),
  row('spill power min/med/max', (rs) => spread(rs.flatMap((r) => r.spills))),
  row('flames drawn out / eaten out', (rs) => `${sum(rs.map((r) => r.drawnOut))} / ${sum(rs.map((r) => r.eatenOut))}`),
  row('flame life a run, turns: draws/moths/burning', (rs) => (['draw', 'moths', 'burnt'] as const).map((k) => mean(rs.map((r) => r.life[k]), rs.length)).join('/')),
  row('hireling bound others / own', (rs) => `${sum(rs.map((r) => r.bound.others))} / ${sum(rs.map((r) => r.bound.own))}`),
];
const widths = rows[0]!.map((_, c) => Math.max(...rows.map((r) => r[c]!.length)));
for (const r of rows) console.log(r.map((v, c) => v.padEnd(widths[c]!)).join('  '));
console.log(`\nThe sim: ${((simMs * 1000) / turns).toFixed(0)} µs a turn on average over ${turns} turns; the slowest ${slowest.toFixed(2)} ms.`);
