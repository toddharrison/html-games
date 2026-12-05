// The sector's property test (SPEC 5.7, 17.6), apart from tests/sector.test.ts so the two run side by side:
// every short history passes the checks.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import type { Sector, SectorForm } from '../src/sim/sector/types.ts';
import { checkSector } from './sectorChecks.ts';

const SHORT: SectorForm = { ...DEFAULT_FORM, years: 40 };
/** A short history, made once: the history may not reach a start, which property tests don't need. */
function short(seed: string, form: SectorForm = SHORT): Sector {
  const g = beginGeneration(seed, form, { relaxed: true, attempts: 1 });
  while (!stepGeneration(g, 50));
  return g.w.s;
}

describe('the chronicle (SPEC 5.2.4)', () => {
  it('property: every short history passes the checks (causes, lives, the present, ships)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 8 }), fc.constantFrom<SectorForm['size']>('small', 'standard', 'large'), fc.constantFrom<SectorForm['temper']>('peaceful', 'mixed', 'warTorn'), (seed, size, temper) => {
        const s = short(seed, { ...SHORT, size, temper });
        expect(checkSector(s), seed).toEqual([]);
      }),
      { numRuns: 25 },
    );
  }, 60000);
});
