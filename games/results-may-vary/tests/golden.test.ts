// Golden replays (SPEC 18.8, src/tools/goldens.ts): a day of the applicant driven by held keys replays to a known
// hash; and a run saved and loaded midway goes exactly as the same run straight through, hash for hash. A day's
// hash that moves means the sim plays differently (check the change is meant, then write the new one here); a
// mismatch midway means something kept between ticks lives outside GameState, or the save drops or rebuilds wrongly
// something play made. The file takes about a tenth of a second here.

import { describe, expect, it } from 'vitest';
import { hashState, replay } from '../src/sim/step.ts';
import { heldKeysDay, SAVE_GOLDENS, savedMidway } from '../src/tools/goldens.ts';

describe('a day driven by held keys', () => {
  it('replays to its hash', () => {
    const day = heldKeysDay();
    const kinds = new Set<string>(day.recorded.map((r) => r.cmd.c));
    for (const c of ['move', 'climb', 'stop', 'use', 'build', 'pickup', 'dial', 'fire', 'goto']) expect(kinds.has(c)).toBe(true);
    const s = replay(day.setup, day.recorded, day.end);
    expect(s.tick).toBe(7200);
    expect(hashState(s)).toBe('91b7b01b');
  });
});

describe('a run saved midway plays on as one straight through', () => {
  for (const g of SAVE_GOLDENS) {
    it(g.name, () => {
      const r = savedMidway(g);
      expect(r.ticks[0]).toBeGreaterThan(0);
      expect(r.loaded).toEqual(r.straight);
    });
  }
});
