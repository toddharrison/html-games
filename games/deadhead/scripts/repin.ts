// The pinned seeds, checked and found again (SPEC 17.6). A change to the history changes every seed's sector,
// and a scene or a test pinned to a seed for what its sector offers may find it gone. Each pin has a rule
// (src/tools/pinRules.ts); this asks every rule of its pin, and where one no longer holds tries `<from>-1`,
// `<from>-2`, ... on worker threads until one does, then writes src/tools/pins.ts.
//
//   npm run repin [-- <pin...>] [--check] [--goldens] [--max N] [--threads N]
//     --check: say which rules hold and change nothing (exits non-zero if any doesn't).
//     --goldens: record the golden replays again from the first flight (src/tools/goldens.ts). Only when the
//       change that moved them is meant.
//     --max: seeds tried for a pin before giving up (600).

import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { hashValue } from '../src/sim/hash.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';
import { GOLDENS } from '../src/tools/goldens.ts';
import { PIN_RULES } from '../src/tools/pinRules.ts';
import { PINS, type Pin } from '../src/tools/pins.ts';

const args = process.argv.slice(2);
const valueOf = (name: string, d: string): string => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? d : d;
};
const check = args.includes('--check');
const goldens = args.includes('--goldens');
const max = Number(valueOf('--max', '600'));
const threads = Math.max(1, Number(valueOf('--threads', String(Math.min(8, availableParallelism())))));
const named = args.filter((a, i) => !a.startsWith('--') && !['--max', '--threads'].includes(args[i - 1] ?? '')) as Pin[];
for (const n of named) if (!(n in PINS)) throw new Error(`no pin "${n}" (${Object.keys(PINS).join(', ')})`);
const root = resolve(import.meta.dirname, '..');

const workers = Array.from({ length: threads }, () => new Worker(new URL('./repinWorker.ts', import.meta.url)));
/** Ask a pin's rule of seeds side by side: why each fails, or null, in the seeds' order. */
function ask(pin: Pin, seeds: string[]): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(seeds.length);
  let next = 0;
  const one = (w: Worker): Promise<void> =>
    new Promise((ok, fail) => {
      const go = () => {
        if (next >= seeds.length) {
          w.off('message', got);
          w.off('error', fail);
          ok();
          return;
        }
        const i = next++;
        w.postMessage({ i, pin, seed: seeds[i] });
      };
      const got = (m: { i: number; why: string | null }) => {
        out[m.i] = m.why;
        go();
      };
      w.on('message', got);
      w.on('error', fail);
      go();
    });
  return Promise.all(workers.map(one)).then(() => out);
}

/** The first seed a pin's rule holds on: another pin's seed if the rule names one, then `<from>-1` upward. */
async function find(pin: Pin, pins: Record<Pin, string>): Promise<string | null> {
  const rule = PIN_RULES[pin];
  if (rule.first && (await ask(pin, [pins[rule.first]]))[0] === null) return pins[rule.first];
  for (let at = 1; at <= max; at += threads * 2) {
    const seeds = Array.from({ length: Math.min(threads * 2, max - at + 1) }, (_, i) => `${rule.from}-${at + i}`);
    const why = await ask(pin, seeds);
    const hit = why.findIndex((w) => w === null);
    if (hit >= 0) return seeds[hit]!;
    console.log(`  ${pin}: not ${seeds[0]} to ${seeds[seeds.length - 1]} (${why[0]})`);
  }
  return null;
}

/** A recorded command as the goldens file writes it. */
function literal(v: unknown): string {
  if (typeof v === 'string') return `'${v}'`;
  if (typeof v !== 'object' || v === null) return String(v);
  if (Array.isArray(v)) return `[${v.map(literal).join(', ')}]`;
  return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${literal(x)}`).join(', ')} }`;
}

/** The golden replays recorded again from the first flight, each entry's numbers rewritten in place. */
function regold(): void {
  const file = resolve(root, 'src/tools/goldens.ts');
  let text = readFileSync(file, 'utf8');
  for (const g of GOLDENS) {
    const r = playFirstFlight(g.seed, { helm: g.name.includes('helm'), repair: true });
    const hash = hashValue(r.state);
    const at = text.indexOf(`name: '${g.name}'`);
    const end = text.indexOf('stateHash:', at);
    if (at < 0 || end < 0) throw new Error(`no golden "${g.name}" in goldens.ts`);
    const lineEnd = text.indexOf('\n', end);
    const entry = [
      `name: '${g.name}',`,
      `    seed: '${g.seed}',`,
      `    ticks: ${r.state.tick},`,
      `    to: ${r.state.ship.docked},`,
      '    commands: [',
      ...r.recorded.map((c) => `      { at: ${c.at}, cmd: ${literal(c.cmd)} },`),
      '    ],',
      `    stateHash: '${hash}',`,
    ].join('\n');
    text = text.slice(0, at) + entry + text.slice(lineEnd);
    console.log(`golden "${g.name}": ${g.stateHash} -> ${hash}${hash === g.stateHash ? ' (the same)' : ''}, ${r.state.tick} ticks to port ${r.state.ship.docked}`);
  }
  writeFileSync(file, text);
}

const pins = { ...PINS } as Record<Pin, string>;
let failed = 0;
try {
  for (const pin of (named.length ? named : (Object.keys(PINS) as Pin[]))) {
    const t0 = Date.now();
    const why = (await ask(pin, [pins[pin]]))[0]!;
    if (why === null) {
      console.log(`${pin}: ${pins[pin]} holds (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      continue;
    }
    console.log(`${pin}: ${pins[pin]} no longer holds: ${why}`);
    failed++;
    if (check) continue;
    const seed = await find(pin, pins);
    if (!seed) throw new Error(`${pin}: no seed in ${PIN_RULES[pin].from}-1 to ${PIN_RULES[pin].from}-${max}`);
    console.log(`${pin}: ${pins[pin]} -> ${seed} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    pins[pin] = seed;
  }
} finally {
  await Promise.all(workers.map((w) => w.terminate()));
}

if (!check) {
  const file = resolve(root, 'src/tools/pins.ts');
  let text = readFileSync(file, 'utf8');
  for (const pin of Object.keys(pins) as Pin[]) text = text.replace(new RegExp(`(\\n  ${pin}: )'[^']*'`), `$1'${pins[pin]}'`);
  if (text !== readFileSync(file, 'utf8')) writeFileSync(file, text);
  if (goldens) regold();
}
if (check && failed) process.exit(1);
