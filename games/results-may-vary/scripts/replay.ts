// Plays a run copied from the dev panel's Copy replay (SPEC 18.5, 18.10) in Node, from its setup, with its cheats
// where they were made, and prints its hash against the one copied, whether it was dev-touched, where the run got
// to, and the notebook's last lines. Exits 1 if the hash differs (the sim has changed since, or the file isn't the
// run it says), 2 if the file can't be read.
//
//   npm run replay -w results-may-vary -- <file.json> [--lines N]

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { timeOf } from '../src/sim/clock.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { hashState } from '../src/sim/step.ts';
import { readReplay, runReplay } from '../src/tools/cheats.ts';

const args = process.argv.slice(2);
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--lines');
const at = args.indexOf('--lines');
const lines = at >= 0 ? Number(args[at + 1]) : 5;
if (!file) {
  console.error('usage: npm run replay -w results-may-vary -- <file.json> [--lines N]');
  process.exit(2);
}
const r = readReplay(readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8'));
if (typeof r === 'string') {
  console.error(`${file}: ${r}`);
  process.exit(2);
}

const t0 = performance.now();
const s = runReplay(r);
const hash = hashState(s);
const clock = (tick: number) => {
  const t = timeOf(tick);
  return `day ${t.day}, ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
};
console.log(`seed ${r.setup.seed} (${s.applicant}), copied from ${r.version}; ${r.record.length} commands; ${r.ticks} ticks in ${((performance.now() - t0) / 1000).toFixed(2)} s`);
console.log(r.devTouched ? `DEV-TOUCHED: ${r.cheats.length} cheat(s), replayed where they were made: ${r.cheats.map((c) => `${c.cheat.k}@${c.at}`).join(', ')}` : 'clean: no cheats');
console.log(`${clock(s.tick)}; ${s.ending ? `ended (${s.ending.kind}) at ${clock(s.ending.tick)}` : 'the run goes on'}; harm ${s.bodies[0]!.harm}; ${s.known.kinds.filter((p) => p.ink).length} page(s) inked`);
console.log(`hash ${hash}${hash === r.hash ? ' (matches the copy)' : ` (the copy says ${r.hash}: DIFFERENT)`}`);
if (lines > 0 && s.known.lines.length) {
  console.log('\nthe notebook\'s last lines:');
  for (const l of s.known.lines.slice(-lines)) console.log(`  ${clock(l.tick)}  ${sayLine(l)}`);
}
if (hash !== r.hash) process.exit(1);
