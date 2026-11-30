// Golden replays (SPEC 17.4): a seed and a command list run to a tick must give a known state hash. A
// mismatch prints the new hash; paste it into src/tools/goldens.ts only once the change that moved it is meant.

import { describe, expect, it } from 'vitest';
import { GOLDENS, runGolden } from '../src/tools/goldens.ts';

describe('golden replays', () => {
  for (const g of GOLDENS) {
    it(g.name, () => {
      const r = runGolden(g);
      expect(r.stateHash, `new hash for "${g.name}"`).toBe(g.stateHash);
      // Each golden ends docked at the first job's port with the fault fixed and the cargo signed for: it
      // covers the whole first flight.
      expect(r.state.ship.docked).toBe(g.to);
      expect(r.state.first?.job.to).toBe(g.to);
      expect(r.state.first?.handed).toBe(true);
      expect(r.state.log.map((l) => l.key)).toContain('log.repaired');
      expect(r.state.log.map((l) => l.key)).toContain('log.deliver');
    });
  }

  it('runs the same twice', () => {
    const g = GOLDENS[0]!;
    expect(runGolden(g).stateHash).toBe(runGolden(g).stateHash);
  });

  it('notices a change: one command moved by a tick gives another hash', () => {
    const g = GOLDENS[0]!;
    const moved = { ...g, commands: g.commands.map((c, i) => (i === 3 ? { ...c, at: c.at + 1 } : c)) };
    expect(runGolden(moved).stateHash).not.toBe(g.stateHash);
  });
});
