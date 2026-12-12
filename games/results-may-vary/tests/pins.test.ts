// The pinned seeds (SPEC 18.10): every pin still offers what its rule asks (tools/pinRules.ts). When one doesn't,
// `npm run repin` finds a seed that does and writes tools/pins.ts. Each rule is a new game: a few milliseconds.

import { describe, expect, it } from 'vitest';
import { PIN_RULES } from '../src/tools/pinRules.ts';
import { PINS, type Pin } from '../src/tools/pins.ts';

describe('the pinned seeds', () => {
  it('has a rule for every pin, and a pin for every rule', () => {
    expect(Object.keys(PIN_RULES).sort()).toEqual(Object.keys(PINS).sort());
  });

  for (const pin of Object.keys(PINS) as Pin[]) {
    it(`${pin} (${PINS[pin]}) satisfies its rule`, () => {
      expect(PIN_RULES[pin].holds(PINS[pin])).toBeNull();
    });
  }
});
