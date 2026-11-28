// The user's feedback of 2026-11-28 that reached the simulation: sneaking (Shift), scrambling over small
// boulders, the moon, and the outlet thought.

import { describe, expect, it } from 'vitest';
import { DAY, MOON_MINUTES, SCRAMBLE_TICKS, TICKS_PER_MINUTE } from '../src/content/balance.ts';
import { F, T, WATER } from '../src/content/terrain.ts';
import { OUTLET_THOUGHT } from '../src/content/thoughtText.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules } from '../src/sim/rules.ts';
import { lightNow, moonlight, moonPhase, sightOf } from '../src/sim/sight.ts';
import type { GameState, SimEvent } from '../src/sim/state.ts';
import { canEnter, step } from '../src/sim/step.ts';
import { clock } from '../src/sim/time.ts';
import { ALL } from '../src/sim/weather.ts';
import { idx, rockSize, scrambleAt, stepTicks, type World } from '../src/sim/world.ts';
import { flatWorld } from './sample.ts';

function setup(edit?: (w: World) => void): { s: GameState; w: World } {
  const w = flatWorld();
  edit?.(w);
  const s = newGame('flat', { ...candidate('flat', 0), background: 'city', trait: 'restless', tool: 'hatchet', pockets: [] }, w, dealRules('flat'), 'grid');
  s.animals = [];
  return { s, w };
}

function run(s: GameState, w: World, ticks: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let k = 0; k < ticks; k++) all.push(...step(s, w, []));
  return all;
}

/** Run until the clock reads `hour`:00 (on whatever day comes next). */
function until(s: GameState, w: World, hour: number): void {
  for (let k = 0; k < 2 * DAY && clock(s.tick).hour !== hour; k++) step(s, w, []);
}

describe('sneaking (Shift held)', () => {
  it('walks at half speed', () => {
    const steps = (sneak: boolean) => {
      const { s, w } = setup();
      if (sneak) step(s, w, [{ t: s.tick, c: 'sneak', on: true }]);
      step(s, w, [{ t: s.tick, c: 'move', dir: 1 }]);
      run(s, w, 120);
      return s.player.x - 128;
    };
    const normal = steps(false);
    const quiet = steps(true);
    expect(quiet).toBeGreaterThan(0);
    expect(quiet).toBeLessThanOrEqual(Math.ceil(normal / 2) + 1);
  });

  it('lets the survivor come nearer an animal before it bolts', () => {
    // A hare senses the survivor at 4 tiles; sneaking, at 2.
    const closest = (sneak: boolean) => {
      const { s, w } = setup();
      until(s, w, 7);
      s.sleep = null; // the night has put the kid to sleep: up and about at dawn
      s.animals = [{ id: 0, kind: 'hare', x: 140, y: 128, hx: 140, hy: 128, mode: 'wander', t: 1, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0 }];
      if (sneak) step(s, w, [{ t: s.tick, c: 'sneak', on: true }]);
      step(s, w, [{ t: s.tick, c: 'move', dir: 1 }]);
      let min = 99;
      for (let k = 0; k < 600 && s.animals[0]!.mode !== 'flee'; k++) {
        step(s, w, []);
        min = Math.min(min, Math.abs(s.animals[0]!.x - s.player.x));
      }
      return min;
    };
    expect(closest(true)).toBeLessThan(closest(false));
  });

  it('Shift let go walks at the usual pace again', () => {
    const { s, w } = setup();
    step(s, w, [{ t: s.tick, c: 'sneak', on: true }]);
    step(s, w, [{ t: s.tick, c: 'sneak', on: false }]);
    expect(s.player.sneak).toBeUndefined();
  });
});

describe('scrambling over small boulders', () => {
  /** A boulder at the first tile along row 128 from x 130 whose size passes `ok`. */
  function boulder(w: World, ok: (size: number) => boolean, from = 130): number {
    for (let x = from; x < 250; x++) {
      w.feature[idx(x, 128)] = F.boulder;
      if (ok(rockSize(w, x, 128))) return x;
      w.feature[idx(x, 128)] = F.none;
    }
    throw new Error('no boulder of that size');
  }

  it('a small boulder can be stood on, slowly; a big one blocks', () => {
    const { s, w } = setup();
    const small = boulder(w, (n) => n <= 1);
    const big = boulder(w, (n) => n >= 2, small + 2);
    expect(scrambleAt(w, small, 128)).toBe(true);
    expect(canEnter(s, w, small, 128)).toBe(true);
    expect(scrambleAt(w, big, 128)).toBe(false);
    expect(canEnter(s, w, big, 128)).toBe(false);
    expect(stepTicks(w, idx(small - 1, 128), idx(small, 128))).toBeGreaterThanOrEqual(SCRAMBLE_TICKS);
  });

  it('outcrops are never scrambled over', () => {
    const { s, w } = setup((g) => {
      g.feature[idx(131, 128)] = F.outcrop;
    });
    expect(canEnter(s, w, 131, 128)).toBe(false);
  });
});

describe('the moon', () => {
  it('goes through its phases about every 29½ days', () => {
    const a = moonPhase(0).phase;
    const b = moonPhase(MOON_MINUTES * TICKS_PER_MINUTE).phase; // one full cycle on
    expect(Math.abs(a - b)).toBeLessThan(1e-9);
    expect(moonPhase(0).lit).toBeGreaterThan(0.6); // a waxing gibbous moon at the start
  });

  it('on a clear night near full, the survivor sees further than on a cloudy one', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('clear'));
    // Day 4 is near full: midnight, the moon high.
    while (clock(s.tick).day < 4) s.tick += 60 * TICKS_PER_MINUTE;
    until(s, w, 0);
    expect(moonlight(s)).toBeGreaterThan(0.7);
    const clear = sightOf(s);
    expect(clear).toBeGreaterThan(2);
    s.weather.f = s.weather.f.map(() => ALL.indexOf('rain'));
    expect(lightNow(s)).toBeLessThan(10);
    expect(sightOf(s)).toBeLessThan(clear);
  });

  it('gives no light at new moon', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('clear'));
    // About half a cycle on from full (day 4): day 19 is near new.
    while (clock(s.tick).day < 19) s.tick += 60 * TICKS_PER_MINUTE;
    until(s, w, 0);
    expect(moonlight(s)).toBeLessThan(0.15);
  });
});

describe('the outlet', () => {
  it('seeing the lake pour over the rim, by day, the kid knows the river is no way out (once)', () => {
    const { s, w } = setup((g) => {
      for (let y = 0; y < 4; y++) {
        g.terrain[idx(128, y)] = T.waterfall;
        g.water[idx(128, y)] = WATER.lake;
      }
    });
    s.player.x = s.player.fromX = 128;
    s.player.y = s.player.fromY = 7;
    const events = run(s, w, 3 * 60 * TICKS_PER_MINUTE);
    const said = events.filter((e) => e.type === 'thought' && e.text === OUTLET_THOUGHT.text);
    expect(said.length).toBe(1);
  });
});
