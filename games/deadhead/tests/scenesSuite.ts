// The jump-to scenes (tools/scenes.ts, SPEC 17.6): each reaches its state on two seeds, by commands only, so
// its seed, form, and record replay to the same hash. The suite is played in parts, a test file each
// (`scenes.N.test.ts`), so the parts run side by side: the whole of it in one file was the longest in `npm test`.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { playScene, SCENES, sceneCheck } from '../src/tools/scenes.ts';
import { sectorFor } from '../src/sim/newGame.ts';
import { presetSetup } from '../src/sim/setup.ts';

/** One part in `of` of the scenes on the two tour seeds; the last part also plays the scenes with seeds of their own. */
export function sceneSuite(part: number, of: number): void {
  describe(`jump-to scenes (${part + 1} of ${of})`, () => {
    for (const seed of ['tour-76', 'tour-121']) {
      for (const scene of SCENES.filter((_, i) => i % of === part)) {
        it(`${scene.name} on ${seed}`, () => {
          // A class's scene needs a hull of that class in a lender's hands: where the sector has none, it says so.
          if ((scene.name === 'whippet' || scene.name === 'bullock') && !sectorFor(presetSetup(seed)).others[scene.name]) {
            expect(() => playScene(scene.name, seed)).toThrow(/lender/);
            return;
          }
          // Pirates keep to their own waters: a start a long way from any band says so, and is played on a seed that has them.
          if (scene.name === 'pirates' || scene.name === 'fight') {
            expect(() => playScene(scene.name, seed)).toThrow(/pirate waters/);
            return;
          }
          // A region may lie beyond a tank's reach of the start (SPEC 5.10): it says so, and is played on SKY_SEED.
          if (scene.name === 'sky') {
            expect(() => playScene(scene.name, seed)).toThrow(/try seed sky-/);
            return;
          }
          // A band's raids are where a band is (SPEC 6.9.7): elsewhere it says so, and is played on RAID_SEED.
          if (scene.name === 'raids') {
            let r: ReturnType<typeof playScene> | null = null;
            try {
              r = playScene(scene.name, seed);
            } catch (e) {
              expect(String(e)).toMatch(/try seed pirate-/);
            }
            if (r) expect(sceneCheck(scene.name, r)).toBeNull();
            return;
          }
          // Gaming is against the law under some governments (SPEC 7.7): with none in reach of the start it says so.
          if (scene.name === 'backgame' || scene.name === 'raid') {
            let r: ReturnType<typeof playScene> | null = null;
            try {
              r = playScene(scene.name, seed);
            } catch (e) {
              expect(String(e)).toMatch(/try seed tour-121/);
            }
            if (r) {
              expect(sceneCheck(scene.name, r)).toBeNull();
              expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
            }
            return;
          }
          // The bot's careful hauler keeps no spares: on a seed where she doesn't live to month 3, the scene says so.
          if (scene.name === 'month3') {
            let r: ReturnType<typeof playScene> | null = null;
            try {
              r = playScene(scene.name, seed);
            } catch (e) {
              expect(String(e)).toMatch(/before month 3/);
            }
            if (r) expect(sceneCheck(scene.name, r)).toBeNull();
            return;
          }
          const r = playScene(scene.name, seed);
          expect(sceneCheck(scene.name, r)).toBeNull();
          expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
        }, 30000);
      }
    }

    if (part !== of - 1) return;

    // Played where a band's haven is within a lane of the start (the tour's PIRATE_SEED).
    for (const name of ['pirates', 'fight']) {
      it(`${name} on pirate-89`, () => {
        const r = playScene(name, 'pirate-89');
        expect(sceneCheck(name, r)).toBeNull();
        expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
      }, 30000);
    }

    it('raids on pirate-116', () => {
      const r = playScene('raids', 'pirate-116');
      expect(sceneCheck('raids', r)).toBeNull();
      expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
    }, 30000);

    it('sky on sky-20', () => {
      const r = playScene('sky', 'sky-20');
      expect(sceneCheck('sky', r)).toBeNull();
      expect(hashValue(replay(r.state.setup, r.recorded, r.state.tick))).toBe(hashValue(r.state));
    }, 30000);

    it('refuses a scene it doesn\'t know', () => {
      expect(() => playScene('nowhere')).toThrow(/no scene/);
    });
  });
}
