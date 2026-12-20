// The scripted hireling (src/tools/bot.ts) on 60 seeds with each of its six ways of being the help, each played to
// the expedition's end, and a table with a column for each: how the expeditions ended, how many of the party came
// back, and how long they took (in turns, in the Deep's time, and the least a player running could take); the orders
// heard, how well each of the three saw, what they thought of the hireling at the end; the fights, who fell and who
// died of what, whom the tappers struck and who killed what, Ivaine's spells and calls, the flames put out by a take,
// the life the takes cost against ordinary burning, and the light left at the end; the hireling's bindings. Under
// it, where the wounds that killed were, and what a turn of the sim costs. No line is wider than 160 characters.
//
//   npm run bot [-- --seeds N]

import { FILE } from '../src/content/party.ts';
import { TIME } from '../src/content/time.ts';
import { type BotRun, playBot, POLICIES, type Whom } from '../src/tools/bot.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--seeds');
const seeds = at >= 0 ? Number(args[at + 1]) : 60;

const pct = (n: number, of: number) => `${Math.round((n * 100) / Math.max(1, of))}%`;
/** Least, median, and most, each as `f` writes it. */
const spread = (xs: number[], f: (n: number) => string = String) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? `${f(v[0]!)}/${f(v[Math.floor(v.length / 2)]!)}/${f(v.at(-1)!)}` : '-';
};
/** Seconds as minutes and seconds, "6:52". */
const clock = (seconds: number) => {
  const t = Math.round(seconds);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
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
/** How many of each key, in the order first met: "moth leftArm 5, moth head 1". */
const counted = (keys: string[]) => {
  const n: Record<string, number> = {};
  for (const k of keys) n[k] = (n[k] ?? 0) + 1;
  return Object.entries(n).map(([k, c]) => `${k} ${c}`).join(', ');
};
/** The dead of one body, with what gave the wound that bled most: "2 (tapper 1, moth 1)" (where, under the table). */
const deaths = (runs: BotRun[], who: Whom) => {
  const d = runs.flatMap((r) => r.deaths).filter((x) => x.who === who);
  return d.length ? `${d.length} (${counted(d.map((x) => x.by))})` : '0';
};
const rows: string[][] = [
  ['', ...POLICIES],
  row('runs', (rs) => `${rs.length}`),
  row('endings: with party/alone/ran/dead/none', (rs) => ENDINGS.map((k) => rs.filter((r) => r.end === k).length).join('/')),
  row('ran (went up, any of the three below)', (rs) => `${rs.filter((r) => r.end === 'ran').length}`),
  row('of the three came back: all/some/none', (rs) => [rs.filter((r) => r.back === 3), rs.filter((r) => r.back > 0 && r.back < 3), rs.filter((r) => r.back === 0)].map((x) => x.length).join('/')),
  row('there & back (crystal, up with party)', (rs) => `${rs.filter((r) => r.crystal && r.end === 'withParty').length}`),
  row('turns there & back min/med/max', (rs) => spread(rs.filter((r) => r.crystal && r.end === 'withParty').map((r) => r.turns))),
  row('turns to any other end min/med/max', (rs) => spread(rs.filter((r) => !(r.crystal && r.end === 'withParty')).map((r) => r.turns))),
  row('turns, every run min/med/max', (rs) => spread(rs.map((r) => r.turns))),
  row("the Deep's time, every run (m:ss)", (rs) => spread(rs.map((r) => r.turns * TIME.seconds), clock)),
  row('least to play, running 1x (m:ss)', (rs) => spread(rs.map((r) => r.turns / TIME.running), clock)),
  row('least to play, running 2x (m:ss)', (rs) => spread(rs.map((r) => r.turns / (2 * TIME.running)), clock)),
  row('party reached the crystal / gave up', (rs) => `${rs.filter((r) => r.crystal).length}/${rs.filter((r) => r.gaveUp).length}`),
  row('orders a run L/C/F/W', (rs) => kinds.map((k) => mean(rs.map((r) => r.orders[k]), rs.length)).join('/')),
  row('orders a run, all min/med/max', (rs) => spread(rs.map((r) => sum(kinds.map((k) => r.orders[k]))))),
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
  ...PEOPLE.map((w) => row(`deaths: ${w} (of what)`, (rs) => deaths(rs, w))),
  row('falls (down) H/A/B/I, all runs', (rs) => tally(rs.flatMap((r) => r.downs))),
  row("tapper's blows landed on H/A/B/I", (rs) => tally(rs.flatMap((r) => r.tapped))),
  row('runs a tapper landed a blow', (rs) => `${rs.filter((r) => r.tapped.length > 0).length}`),
  row('moths killed by H/A/B/I', (rs) => tally(rs.flatMap((r) => r.killed.filter((k) => k.what === 'moth').map((k) => k.by)))),
  row('tappers killed by H/A/B/I', (rs) => tally(rs.flatMap((r) => r.killed.filter((k) => k.what === 'tapper').map((k) => k.by)))),
  row('spills (power 4 or less)/pales/nothing', (rs) => {
    const sp = rs.flatMap((r) => r.spills);
    return `${sp.length} (${sp.filter((p) => p <= 4).length})/${sum(rs.map((r) => r.pales))}/${sum(rs.map((r) => r.nothing))}`;
  }),
  row('spills a fight', (rs) => mean(rs.map((r) => r.spills.length), sum(rs.map((r) => r.fights)))),
  row('spill power min/med/max', (rs) => spread(rs.flatMap((r) => r.spills))),
  row('flames drawn out / eaten out', (rs) => `${sum(rs.map((r) => r.drawnOut))} / ${sum(rs.map((r) => r.eatenOut))}`),
  row('life a run, turns: draws/moths/burning', (rs) => (['draw', 'moths', 'burnt'] as const).map((k) => mean(rs.map((r) => r.life[k]), rs.length)).join('/')),
  row('light left a run, turns: flames/oil', (rs) => (['flames', 'oil'] as const).map((k) => Math.round(sum(rs.map((r) => r.left[k])) / rs.length)).join('/')),
  row('hireling bound others / own', (rs) => `${sum(rs.map((r) => r.bound.others))} / ${sum(rs.map((r) => r.bound.own))}`),
];
const widths = rows[0]!.map((_, c) => Math.max(...rows.map((r) => r[c]!.length)));
for (const r of rows) console.log(r.map((v, c) => v.padEnd(widths[c]!)).join('  ').trimEnd());
console.log('\nWhere the wounds that killed were (who: what, where, how many):');
POLICIES.forEach((policy, i) => {
  const d = byPolicy[i]!.flatMap((r) => r.deaths);
  const line = PEOPLE.filter((w) => d.some((x) => x.who === w)).map((w) => `${w}: ${counted(d.filter((x) => x.who === w).map((x) => `${x.by} ${x.place}`))}`);
  console.log(`  ${policy}: ${line.length ? line.join('; ') : 'none'}`);
});
console.log(`\nThe sim: ${((simMs * 1000) / turns).toFixed(0)} µs a turn on average over ${turns} turns; the slowest ${slowest.toFixed(2)} ms.`);
