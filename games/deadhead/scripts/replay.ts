// Replays a run copied from the dev panel's "Copy replay" (SPEC 17.6, the playtest kit) headless, and prints
// its hash against the one copied, whether it was dev-touched, and the last lines of its log. Exits non-zero
// if the hash differs (the sim has changed since, or the file isn't the run it says).
//
//   npm run replay -w deadhead -- <file.json> [--log N]

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hashValue } from '../src/sim/hash.ts';
import { calendar } from '../src/sim/clock.ts';
import { nameAt } from '../src/sim/sector/tell.ts';
import { readReplay, runReplay } from '../src/tools/cheats.ts';
import { logLine } from '../src/ui/words.ts';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const logAt = args.indexOf('--log');
const lines = logAt >= 0 ? Number(args[logAt + 1] ?? 12) : 12;
if (!file) {
  console.error('usage: npm run replay -w deadhead -- <file.json> [--log N]');
  process.exit(2);
}
const r = readReplay(readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8'));
if (typeof r === 'string') {
  console.error(`${file}: ${r}`);
  process.exit(2);
}
const t0 = performance.now();
const s = runReplay(r);
const hash = hashValue(s);
const c = calendar(s.time, s.year);
console.log(`seed ${r.setup.seed}${r.scene ? `, from the scene "${r.scene}"` : ''}; ${r.recorded.length} commands; ${r.ticks} ticks in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
console.log(r.devTouched ? `DEV-TOUCHED: ${r.cheats.length} cheat(s), replayed where they were made: ${r.cheats.map((x) => `${x.cheat.k}@${x.at}`).join(', ')}` : 'clean: no cheats');
console.log(`day ${c.day}, month ${c.month}, year ${c.year}, ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}; ${s.ship.docked !== null ? `docked at ${nameAt(s.sector, `#l${s.ship.docked}`)}` : `under way for ${nameAt(s.sector, `#l${s.flight?.to}`)}`}; cash ${s.money}`);
console.log(`hash ${hash}${hash === r.hash ? ' (matches the copy)' : ` (the copy says ${r.hash}: DIFFERENT)`}`);
console.log('\nlast log lines:');
for (const l of s.log.slice(-lines)) {
  const t = calendar(l.t, s.year);
  console.log(`  ${String(t.day).padStart(2)}/${t.month} ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}  ${logLine(s, l)}`);
}
if (hash !== r.hash) process.exit(1);
