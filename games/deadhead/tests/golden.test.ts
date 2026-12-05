// Golden replays (SPEC 17.4): a seed and a command list run to a tick must give a known state hash. A
// mismatch prints the new hash; paste it into src/tools/goldens.ts only once the change that moved it is meant.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { forgetGames, newGame } from '../src/sim/newGame.ts';
import { run } from '../src/sim/step.ts';
import type { GameState } from '../src/sim/state.ts';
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

  // A game as it is made has played its fleet's months already (SPEC 6.9.3), and what it worked out on the way
  // (routes, reaches) is remembered; a copy, as a save loaded is, starts with nothing remembered. Both must go
  // the same way: what is remembered may only be what the state alone gives (SPEC 17.3). Routes once took the
  // day's positions of the worlds, so one first asked for on another day came out another length.
  it('a game made and its copy (a save loaded) play on the same', () => {
    const g = GOLDENS.find((x) => x.name.includes('autopilot'))!;
    forgetGames();
    const made = newGame(g.seed);
    const copy = JSON.parse(JSON.stringify(made)) as GameState;
    expect(hashValue(run(made, g.commands, g.ticks))).toBe(hashValue(run(copy, g.commands, g.ticks)));
  });

  it('notices a change: one command moved by a tick gives another hash', () => {
    const g = GOLDENS[0]!;
    const moved = { ...g, commands: g.commands.map((c, i) => (i === 3 ? { ...c, at: c.at + 1 } : c)) };
    expect(runGolden(moved).stateHash).not.toBe(g.stateHash);
  });
});
