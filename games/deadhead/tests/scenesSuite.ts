// The jump-to scenes (tools/scenes.ts, SPEC 17.6): each reaches its state on two seeds, by commands only, so
// its seed, form, and record replay to the same hash. The suite is played in parts, a test file each
// (`scenes.N.test.ts`), so the parts run side by side: the whole of it in one file was the longest in `npm test`.
// The seeds are the pins (tools/pins.ts): `npm run repin` finds them again when a history change moves them.

import { describe, expect, it } from 'vitest';
import { PIN_RULES, scenePlays } from '../src/tools/pinRules.ts';
import { PINS, type Pin } from '../src/tools/pins.ts';
import { playScene, SCENES, sceneSeed } from '../src/tools/scenes.ts';

/** One part in `of` of the scenes on the two tour seeds; the last part also plays the scenes with seeds of their own. */
export function sceneSuite(part: number, of: number): void {
  describe(`jump-to scenes (${part + 1} of ${of})`, () => {
    for (const seed of [PINS.scene, PINS.banned]) {
      for (const scene of SCENES.filter((_, i) => i % of === part)) {
        it(`${scene.name} on ${seed}`, () => {
          // It plays, gets where it says, and replays; or, where the sector lacks its situation (a class in a
          // lender's hands, a band's waters, a region in reach, a law on gaming), it says so as it may.
          const why = scenePlays(scene.name, seed);
          if (why !== null) expect(why).toMatch(scene.mayFail ?? /^$/);
          // On the seed pinned for it, it plays.
          if (scene.pin && PINS[scene.pin] === seed) expect(why).toBeNull();
        }, 30000);
      }
    }

    if (part !== of - 1) return;

    // The scenes with a seed of their own, played there.
    for (const scene of SCENES.filter((x) => x.pin && x.pin !== 'banned')) {
      it(`${scene.name} on its own seed (${sceneSeed(scene.name)})`, () => {
        expect(scenePlays(scene.name, sceneSeed(scene.name))).toBeNull();
      }, 30000);
    }

    it('a scene with no seed named plays on its pin', () => {
      expect(sceneSeed('pirates')).toBe(PINS.pirates);
      expect(sceneSeed('start')).toBe(PINS.scene);
      expect(playScene('start').state.seed).toBe(PINS.scene);
    });

    // The pins not asked of above (the scenes' two are the suite itself; `npm run repin -- --check` asks them all).
    it('the cheap pins hold: what the tests are pinned for is there', () => {
      for (const pin of ['lift', 'living', 'noBullock', 'bothClasses'] as Pin[]) expect(PIN_RULES[pin].holds(PINS[pin]), pin).toBeNull();
      expect(Object.keys(PIN_RULES).sort()).toEqual(Object.keys(PINS).sort());
    }, 30000);

    it('refuses a scene it doesn\'t know', () => {
      expect(() => playScene('nowhere')).toThrow(/no scene/);
    });
  });
}
