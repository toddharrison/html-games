// The lender's application (SPEC 4.5): signed from the top only as printed, the quick start. Filling anything in,
// a name included, means signing at the foot; the sector reference is the form's serial and doesn't count.

import { describe, expect, it } from 'vitest';
import { asPrinted, openSkySetup, presetSetup } from '../src/sim/setup.ts';

describe('the form as printed (SPEC 4.5)', () => {
  it('the preset is as printed, whatever its reference', () => {
    expect(asPrinted(presetSetup('a'))).toBe(true);
    expect(asPrinted(presetSetup('another-ref'))).toBe(true);
  });

  it('anything filled in or changed is not: a name, a ship\'s name, a choice, the mode, the help', () => {
    const changes: ((s: ReturnType<typeof presetSetup>) => void)[] = [
      (s) => (s.applicant.given = 'Odile'),
      (s) => (s.applicant.family = 'Varga'),
      (s) => (s.applicant.shipName = 'Long Odds'),
      (s) => (s.applicant.background = 'purser'),
      (s) => (s.applicant.shipClass = 'whippet'),
      (s) => (s.sector.size = 'small'),
      (s) => (s.terms.rates = 'hard'),
      (s) => (s.trouble.pirates = 'many'),
      (s) => (s.help.slip = false),
    ];
    for (const change of changes) {
      const s = presetSetup('a');
      change(s);
      expect(asPrinted(s)).toBe(false);
    }
    expect(asPrinted(openSkySetup('a'))).toBe(false);
  });
});
