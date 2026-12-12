// The pinned seeds, checked and found again (SPEC 18.10). A change to the deal or to what a new game makes may take
// from a pinned seed what its rule asks (src/tools/pinRules.ts): this asks every rule of its pin, and where one no
// longer holds tries `<from>-1`, `<from>-2`, ... until one does, then writes src/tools/pins.ts. The rules are a new
// game each (a few milliseconds), so one loop is enough.
//
//   npm run repin [-- <pin...>] [--check] [--max N]
//     --check: say which rules hold and change nothing (exits non-zero if any doesn't).
//     --max: seeds tried for a pin before giving up (500).

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PIN_RULES } from '../src/tools/pinRules.ts';
import { PINS, type Pin } from '../src/tools/pins.ts';

const args = process.argv.slice(2);
const check = args.includes('--check');
const at = args.indexOf('--max');
const max = at >= 0 ? Number(args[at + 1]) : 500;
const named = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--max') as Pin[];
for (const n of named) if (!(n in PINS)) throw new Error(`no pin "${n}" (${Object.keys(PINS).join(', ')})`);

const why = (pin: Pin, seed: string): string | null => {
  try {
    return PIN_RULES[pin].holds(seed);
  } catch (e) {
    return (e as Error).message;
  }
};

const pins = { ...PINS } as Record<Pin, string>;
let failed = 0;
for (const pin of named.length ? named : (Object.keys(PINS) as Pin[])) {
  const t0 = performance.now();
  const no = why(pin, pins[pin]);
  if (no === null) {
    console.log(`${pin}: ${pins[pin]} holds`);
    continue;
  }
  console.log(`${pin}: ${pins[pin]} no longer holds: ${no}`);
  failed++;
  if (check) continue;
  const { from } = PIN_RULES[pin];
  let found: string | null = null;
  for (let i = 1; i <= max && !found; i++) if (why(pin, `${from}-${i}`) === null) found = `${from}-${i}`;
  if (!found) throw new Error(`${pin}: no seed in ${from}-1 to ${from}-${max}`);
  console.log(`${pin}: ${pins[pin]} -> ${found} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  pins[pin] = found;
}

if (!check) {
  const file = resolve(import.meta.dirname, '../src/tools/pins.ts');
  const was = readFileSync(file, 'utf8');
  let text = was;
  for (const pin of Object.keys(pins) as Pin[]) text = text.replace(new RegExp(`(\\n  ${pin}: )'[^']*'`), `$1'${pins[pin]}'`);
  if (text !== was) writeFileSync(file, text);
}
if (check && failed) process.exit(1);
