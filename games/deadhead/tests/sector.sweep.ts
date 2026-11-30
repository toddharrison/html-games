// The sector sweep (SPEC 17.6), run by hand with `npm run sweep`: 1,000 sectors on the default form (set
// SWEEP_COUNT for fewer, SWEEP_FORM=all to cycle through every size, temper, length, and start), every
// check, and the spread of what they hold against SPEC 5.2.7's scale. Too slow for `npm test`.

import { describe, expect, it } from 'vitest';
import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import { validate } from '../src/sim/sector/present.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { checkSector } from './sectorChecks.ts';

const COUNT = Number(process.env.SWEEP_COUNT ?? 1000);
const ALL = process.env.SWEEP_FORM === 'all';

function formFor(k: number): SectorForm {
  if (!ALL) return DEFAULT_FORM;
  const sizes = ['small', 'standard', 'large'] as const;
  const tempers = ['peaceful', 'mixed', 'warTorn'] as const;
  const starts = ['asLeft', 'peace', 'war'] as const;
  const settled = ['sparse', 'standard', 'crowded'] as const;
  return { size: sizes[k % 3]!, temper: tempers[Math.floor(k / 3) % 3]!, start: starts[Math.floor(k / 9) % 3]!, settled: settled[Math.floor(k / 27) % 3]!, years: [100, 200, 300][Math.floor(k / 81) % 3]! };
}

describe('sector sweep', () => {
  it(`${COUNT} sectors all pass`, () => {
    const failed: string[] = [];
    const retries: Record<string, number> = {};
    const spread: Record<string, number[]> = {};
    const add = (k: string, v: number) => (spread[k] ??= []).push(v);
    const t0 = performance.now();
    for (let k = 0; k < COUNT; k++) {
      const seed = `sweep-${k}`;
      try {
        const t = performance.now();
        const g = beginGeneration(seed, formFor(k));
        while (!stepGeneration(g, 50));
        const s = g.w.s;
        add('ms', Math.round(performance.now() - t));
        add('attempts', s.attempts);
        add('extra years', s.year - s.form.years);
        add('ports', s.ports.length);
        add('polities ever', s.polities.length);
        add('governments', s.governments.length);
        add('people ever', s.people.length);
        add('people alive', s.people.filter((p) => p.died < 0).length);
        add('ships ever', s.ships.length);
        add('entries', s.chronicle.length);
        add('wars', s.wars.length);
        add('wars on', s.wars.filter((w) => w.ended < 0).length);
        for (const f of g.failures) for (const p of f.slice(f.indexOf(': ') + 2).split('; ')) {
          const why = p.replace(/\d+/g, 'n');
          retries[why] = (retries[why] ?? 0) + 1;
        }
        const problems = [...validate(s, false), ...checkSector(s)];
        if (problems.length) failed.push(`${seed}: ${problems.slice(0, 4).join('; ')}`);
      } catch (e) {
        failed.push(`${seed}: ${(e as Error).message.split('\n')[0]}`);
      }
    }
    console.log(`${COUNT} sectors in ${((performance.now() - t0) / 1000).toFixed(1)} s${ALL ? ' (every form)' : ' (default form)'}.`);
    for (const [k, v] of Object.entries(spread)) {
      v.sort((a, b) => a - b);
      const at = (q: number) => v[Math.min(v.length - 1, Math.floor(v.length * q))]!;
      console.log(`  ${k.padEnd(14)} min ${v[0]}  10% ${at(0.1)}  median ${at(0.5)}  90% ${at(0.9)}  max ${v[v.length - 1]}`);
    }
    for (const [why, n] of Object.entries(retries).sort((a, b) => b[1] - a[1])) console.log(`  remade ${n}x: ${why}`);
    for (const f of failed.slice(0, 20)) console.log(`  FAILED ${f}`);
    expect(failed).toEqual([]);
  });
});
