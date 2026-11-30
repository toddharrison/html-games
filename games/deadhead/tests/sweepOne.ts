// One sector of the sweep (tests/sector.sweep.ts), and a slice of them: run on the sweep's worker threads
// (tests/sweepWorker.ts) or in-process. Each sector is a pure function of its seed and form, so a slice's
// results don't depend on where it ran.

import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import { validate } from '../src/sim/sector/present.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { checkSector } from './sectorChecks.ts';

function formFor(k: number, all: boolean): SectorForm {
  if (!all) return DEFAULT_FORM;
  const sizes = ['small', 'standard', 'large'] as const;
  const tempers = ['peaceful', 'mixed', 'warTorn'] as const;
  const starts = ['asLeft', 'peace', 'war'] as const;
  const settled = ['sparse', 'standard', 'crowded'] as const;
  return { size: sizes[k % 3]!, temper: tempers[Math.floor(k / 3) % 3]!, start: starts[Math.floor(k / 9) % 3]!, settled: settled[Math.floor(k / 27) % 3]!, years: [100, 200, 300][Math.floor(k / 81) % 3]! };
}

export interface SweepSlice {
  /** By sector number, so a merge can put them back in order. */
  failed: { k: number; why: string }[];
  retries: Record<string, number>;
  spread: Record<string, number[]>;
}

/** Sectors `from` to `to` (exclusive), every check, and the spread of what they hold. */
export function sweepSlice(from: number, to: number, all: boolean): SweepSlice {
  const out: SweepSlice = { failed: [], retries: {}, spread: {} };
  const add = (k: string, v: number) => (out.spread[k] ??= []).push(v);
  for (let k = from; k < to; k++) {
    const seed = `sweep-${k}`;
    try {
      const t = performance.now();
      const g = beginGeneration(seed, formFor(k, all));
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
        out.retries[why] = (out.retries[why] ?? 0) + 1;
      }
      const problems = [...validate(s, false), ...checkSector(s)];
      if (problems.length) out.failed.push({ k, why: `${seed}: ${problems.slice(0, 4).join('; ')}` });
    } catch (e) {
      out.failed.push({ k, why: `${seed}: ${(e as Error).message.split('\n')[0]}` });
    }
  }
  return out;
}
