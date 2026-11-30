// The first job's property test (SPEC 4.5.1), apart from tests/firstJob.test.ts so the two run side by side:
// every start, over short histories of every size and temper, gets a destination in reach with a job board.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIRST_JOB } from '../src/content/tutorial.ts';
import { estimate } from '../src/sim/course.ts';
import { newGame } from '../src/sim/newGame.ts';
import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { presetSetup } from '../src/sim/setup.ts';

/** A short history with a start (or null if it reached none), and a run begun in it. */
function shortRun(seed: string, form: SectorForm) {
  const g = beginGeneration(seed, form, { relaxed: true, attempts: 1 });
  while (!stepGeneration(g, 50));
  if (!g.w.s.start) return null;
  const setup = presetSetup(seed);
  setup.sector = form;
  return newGame(setup, g.w.s);
}

describe('the first contract (SPEC 4.5, 7.1)', () => {
  it('property: every start gets a destination in reach on the first tank with a job board', { timeout: 60000 }, () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), fc.constantFrom('small', 'standard', 'large'), fc.constantFrom('peaceful', 'mixed', 'warTorn'), (n, size, temper) => {
        const s = shortRun(`fj-${n}`, { ...DEFAULT_FORM, years: 40, size, temper } as SectorForm);
        if (!s) return true;
        const f = s.first;
        expect(f).not.toBeNull();
        expect(['work', 'far']).toContain(f!.rule);
        const j = f!.job;
        expect(s.sector.ports.find((p) => p.place === j.to)!.size).toBeGreaterThanOrEqual(FIRST_JOB.boardSize);
        const e = estimate(s, j.from, j.to, 'cruise')!;
        expect(e.fuel + FIRST_JOB.fuelLeft).toBeLessThanOrEqual(e.fuelAboard);
        return true;
      }),
      { numRuns: 40 },
    );
  });
});
