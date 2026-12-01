// The mail's property test (SPEC 7.6, M5+ item 2), apart from tests/mail.test.ts so they run side by side: over
// short histories of every temper, the post offices open with mail only between offices in reach, none across a
// war, and a pair under one government posts at least what it would across a border.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAIL } from '../src/content/mail.ts';
import { fronts } from '../src/sim/market.ts';
import { mailRate, postReach, tieOf } from '../src/sim/mail.ts';
import { newGame } from '../src/sim/newGame.ts';
import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { presetSetup } from '../src/sim/setup.ts';

function shortRun(seed: string, form: SectorForm) {
  const g = beginGeneration(seed, form, { relaxed: true, attempts: 1 });
  while (!stepGeneration(g, 50));
  if (!g.w.s.start) return null;
  const setup = presetSetup(seed);
  setup.sector = form;
  return newGame(setup, g.w.s);
}

describe('the mail posted by the sector (SPEC 7.6)', () => {
  it('property: mail only between offices in reach, none across a war, more under one government', { timeout: 60000 }, () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), fc.constantFrom('peaceful', 'mixed', 'warTorn'), (n, temper) => {
        const s = shortRun(`mail-${n}`, { ...DEFAULT_FORM, years: 40, temper } as SectorForm);
        if (!s) return true;
        const reach = postReach(s.sector);
        for (const h of s.mail) {
          expect(h.n).toBeGreaterThan(0);
          expect(reach.find((r) => r.from === h.from)?.list.some((r) => r.to === h.to)).toBe(true);
          expect(tieOf(s, h.from, h.to)).not.toBe('war');
        }
        const keys = s.mail.map((h) => h.from * 100000 + h.to);
        expect(keys).toEqual([...keys].sort((a, b) => a - b));
        // The same pair, made one government's, posts at least as much (the same ties at most ×3 / the weakest).
        const front = fronts(s);
        for (const { from, list } of reach) {
          for (const r of list.slice(0, 3)) {
            const a = s.sector.places[from]!;
            const b = s.sector.places[r.to]!;
            if (a.owner < 0 || a.owner === b.owner) continue;
            const across = mailRate(s, from, r.to, r.days, front);
            const was = b.owner;
            b.owner = a.owner;
            const same = mailRate(s, from, r.to, r.days, front);
            b.owner = was;
            expect(same).toBeGreaterThanOrEqual(across);
            if (tieOf(s, from, r.to) === 'war') expect(across).toBe(0);
          }
        }
        expect(MAIL.ties.war).toBe(0);
        return true;
      }),
      { numRuns: 6 },
    );
  });
});
