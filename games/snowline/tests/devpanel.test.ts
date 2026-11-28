// The dev panel's commands (`?debug=1`, src/ui/debug.ts): free roam, the weather, the clock, and jumping.

import { describe, expect, it } from 'vitest';
import { DAY, HOUR } from '../src/content/balance.ts';
import { T } from '../src/content/terrain.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules } from '../src/sim/rules.ts';
import type { GameState, SimEvent } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { clock } from '../src/sim/time.ts';
import { ALL, periodAt, weatherAt } from '../src/sim/weather.ts';
import { idx, type World } from '../src/sim/world.ts';
import { interestingPlaces } from '../src/tools/places.ts';
import { flatWorld } from './sample.ts';

function setup(): { s: GameState; w: World } {
  const w = flatWorld();
  const s = newGame('flat', { ...candidate('flat', 0), background: 'city', trait: 'restless', tool: 'hatchet', pockets: [] }, w, dealRules('flat'));
  return { s, w };
}

/** Run `ticks`, gathering the events. */
function run(s: GameState, w: World, ticks: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let k = 0; k < ticks; k++) all.push(...step(s, w, []));
  return all;
}

describe('the dev panel', () => {
  it('free roam keeps the survivor whole, alive, and unbothered', () => {
    const { s, w } = setup();
    step(s, w, [{ t: s.tick, c: 'debug-safe', on: true }]);
    s.vitals.health = 3;
    s.vitals.hydration = 0;
    s.vitals.warmth = 0;
    s.weather.f = s.weather.f.map(() => ALL.indexOf('rain'));
    const events = run(s, w, 3 * DAY);
    expect(s.over).toBeNull();
    expect(s.vitals.health).toBe(100);
    expect(s.vitals.hydration).toBe(100);
    expect(s.vitals.warmth).toBe(100);
    expect(s.conditions).toEqual([]);
    expect(events.some((e) => e.type === 'thought' || e.type === 'over')).toBe(false);
  });

  it('without it, three days of rain and no water end the run', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('rain'));
    s.vitals.hydration = 0;
    run(s, w, 6 * DAY);
    expect(s.over?.kind).toBe('death');
  });

  it('free roam can be turned off again', () => {
    const { s, w } = setup();
    step(s, w, [{ t: s.tick, c: 'debug-safe', on: true }]);
    step(s, w, [{ t: s.tick, c: 'debug-safe', on: false }]);
    s.vitals.hydration = 40;
    run(s, w, 2 * HOUR);
    expect(s.vitals.hydration).toBeLessThan(40);
  });

  it('sets the weather from now on, or from some hours on', () => {
    const { s, w } = setup();
    step(s, w, [{ t: s.tick, c: 'debug-weather', w: ALL.indexOf('cloudy'), ahead: 0 }]);
    step(s, w, [{ t: s.tick, c: 'debug-weather', w: ALL.indexOf('thunderstorm'), ahead: 2 }]);
    expect(weatherAt(s)).toBe('cloudy');
    expect(ALL[s.weather.f[periodAt(s.tick) + 1]!]).toBe('cloudy');
    expect(ALL[s.weather.f[periodAt(s.tick) + 2]!]).toBe('thunderstorm');
    expect(weatherAt(s, s.tick + 5 * DAY)).toBe('thunderstorm');
    // Nonsense is ignored.
    step(s, w, [{ t: s.tick, c: 'debug-weather', w: 99, ahead: 0 }]);
    expect(weatherAt(s)).toBe('cloudy');
  });

  it('jumps the clock on', () => {
    const { s, w } = setup();
    const before = clock(s.tick);
    step(s, w, [{ t: s.tick, c: 'debug-skip', minutes: 90 }]);
    const after = clock(s.tick);
    expect(after.day * 1440 + after.minute - (before.day * 1440 + before.minute)).toBe(90);
    step(s, w, [{ t: s.tick, c: 'debug-skip', minutes: 10 * 1440 }]);
    expect(clock(s.tick).day).toBe(after.day + 10);
  });

  it('a jump onto water or rock lands on the nearest ground', () => {
    const { s, w } = setup();
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) w.terrain[idx(60 + dx, 60 + dy)] = T.deep;
    step(s, w, [{ t: s.tick, c: 'debug-teleport', x: 60, y: 60 }]);
    expect(Math.max(Math.abs(s.player.x - 60), Math.abs(s.player.y - 60))).toBe(3);
    step(s, w, [{ t: s.tick, c: 'debug-teleport', x: 90, y: 91 }]);
    expect([s.player.x, s.player.y]).toEqual([90, 91]);
  });

  it('lists places to jump to, each somewhere the survivor can stand', () => {
    const { w } = setup();
    const places = interestingPlaces(w);
    expect(places.find((p) => p.name === 'crash')).toBeTruthy();
    for (const p of places) expect(w.terrain[idx(p.x, p.y)]).not.toBe(T.deep);
  });
});
