// The scripted play (Acceptance 3, SPEC 11.5, 18.5): from a seed, by real commands only (the scientist walking by
// `goto` and working the stations by `use`, everything else the sheets' commands), a bare growth ray is built and
// tried on the rats and on the caught animal until its page inks; and the run replayed from its setup and record
// comes to the same state. It takes 5 to 20 ms here; the timeout is set well over ten times that.

import { describe, expect, it } from 'vitest';
import { newGame } from '../src/sim/newGame.ts';
import type { Setup } from '../src/sim/state.ts';
import { hashState, replay } from '../src/sim/step.ts';
import { player } from '../src/tools/play.ts';
import { trialsUntilInked } from '../src/tools/scenes.ts';

describe('the scripted play', () => {
  for (const seed of ['scripted-play', '271828']) {
    it(`inks a bare core on ${seed} by commands, and replays to the same hash`, () => {
      const setup: Setup = { seed, applicant: '' };
      const p = player(newGame(setup));
      const s = p.s;
      const core = s.hook.pieces[0]!.kind;
      const device = p.build(core);
      expect(device.mods).toEqual([]);
      p.mount();
      const trials = trialsUntilInked(p, core);

      // Inked by the rule: three sightings of one sign over two kinds of subject, a rat and the caught animal.
      const page = s.known.kinds.find((k) => k.kind === core)!;
      expect(page.ink).not.toBeNull();
      const sightings = page.tallies.filter((t) => t.sign === page.ink!.sign);
      expect(sightings.reduce((a, t) => a + t.n, 0)).toBeGreaterThanOrEqual(3);
      expect(new Set(sightings.map((t) => t.species))).toEqual(new Set(['rat', 'boar']));
      expect(new Set(trials.map((t) => t.species))).toEqual(new Set(['rat', 'boar']));

      // Real commands only: the walks are `goto`s, and nothing in the record is outside the command set.
      const kinds = new Set(p.recorded.map((r) => r.cmd.c));
      expect(kinds.has('goto')).toBe(true);
      expect([...kinds].every((c) => ['goto', 'use', 'build', 'pickup', 'mount', 'unmount', 'recharge', 'load', 'dose', 'trial', 'release'].includes(c))).toBe(true);

      const again = replay(setup, p.recorded, s.tick);
      expect(hashState(again)).toBe(hashState(s));
      expect(again.known.kinds.find((k) => k.kind === core)!.ink).toEqual(page.ink);
    }, 5000);
  }
});
