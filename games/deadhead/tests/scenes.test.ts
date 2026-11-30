// The jump-to scenes (tools/scenes.ts, SPEC 17.6): each reaches its state on two seeds, by commands only, so
// its seed, form, and record replay to the same hash.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { playScene, SCENES, sceneCheck } from '../src/tools/scenes.ts';
import { sectorFor } from '../src/sim/newGame.ts';
import { presetSetup } from '../src/sim/setup.ts';

describe('jump-to scenes', () => {
  for (const seed of ['tour-1', 'golden-1']) {
    for (const scene of SCENES) {
      it(`${scene.name} on ${seed}`, () => {
        // A class's scene needs a hull of that class in a lender's hands: where the sector has none, it says so.
        if ((scene.name === 'whippet' || scene.name === 'bullock') && !sectorFor(presetSetup(seed)).others[scene.name]) {
          expect(() => playScene(scene.name, seed)).toThrow(/lender/);
          return;
        }
        const r = playScene(scene.name, seed);
        expect(sceneCheck(scene.name, r)).toBeNull();
        expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
      }, 10000);
    }
  }

  it('refuses a scene it doesn\'t know', () => {
    expect(() => playScene('nowhere')).toThrow(/no scene/);
  });
});
