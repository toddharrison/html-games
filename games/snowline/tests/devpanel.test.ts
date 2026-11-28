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
import { BUILD_ACTIONS, craftOptions } from '../src/sim/craft.ts';
import { FIRE_ACTIONS } from '../src/sim/fire.ts';
import { hear } from '../src/sim/hearing.ts';
import { ALL, periodAt, skyNow, weatherAt, weatherNow } from '../src/sim/weather.ts';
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

  it('sets each part of the weather by hand, leaving the rest to the forecast', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('clear'));
    expect(skyNow(s)).toMatchObject({ wind: 0, rain: 0, wet: false, clear: true, set: false });
    // Windy and pouring, nothing else said: the cloud and fog stay the clear sky's.
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { wind: 0.7, rain: 0.9 } }]);
    expect(skyNow(s)).toMatchObject({ wind: 0.7, rain: 0.9, wet: true, gloom: 0, fog: 0, clear: false, set: true });
    expect(weatherNow(s, w).wetting).toBe(true);
    // Rain without wind, and the forecast's wind back.
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { rain: 0.35 } }]);
    expect(skyNow(s)).toMatchObject({ wind: 0, rain: 0.35 });
    // The rain the sim hears is how hard it falls.
    expect(hear(s, w).beds.rain).toBe(0.35);
    // Snow by hand, whatever the height and the cold.
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { rain: 0.5, snow: true } }]);
    expect(weatherNow(s, w).snow).toBe(true);
    // Back to the forecast; free roam is kept through it all.
    step(s, w, [{ t: s.tick, c: 'debug-safe', on: true }]);
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: null }]);
    expect(skyNow(s).set).toBe(false);
    expect(s.dev?.safe).toBe(true);
    // Nonsense is clamped or dropped.
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { wind: 7, rain: Number.NaN, thunder: 5 } }]);
    expect(s.dev?.sky).toEqual({ wind: 1, thunder: 2 });
  });

  it('thunder overhead by hand brings lightning, and none keeps the forecast storm quiet', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('clear'));
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { thunder: 2 } }]);
    expect(run(s, w, 6 * HOUR).some((e) => e.type === 'lightning')).toBe(true);
    s.weather.f = s.weather.f.map(() => ALL.indexOf('thunderstorm'));
    step(s, w, [{ t: s.tick, c: 'debug-sky', sky: { thunder: 0 } }]);
    expect(run(s, w, 6 * HOUR).some((e) => e.type === 'lightning')).toBe(false);
    expect(hear(s, w).beds.thunder).toBe(0);
  });

  it('free builds: anything made or built from nothing, fires too, unknown or not, nothing used up (and off again)', () => {
    const { s, w } = setup();
    s.inventory = [];
    s.animals = [];
    // Cord needs fibre and a technique the city kid doesn't know: not offered.
    expect(craftOptions(s, w).find((o) => o.recipe === 'cord')).toBeUndefined();
    step(s, w, [{ t: s.tick, c: 'debug-free', on: true }]);
    expect(craftOptions(s, w).find((o) => o.recipe === 'cord')?.missing).toBe('');
    step(s, w, [{ t: s.tick, c: 'craft', recipe: 'cord' }]);
    run(s, w, 60 * 20 * 2);
    expect(s.inventory.find((i) => i.k === 'cord')?.n).toBe(1);
    // A lean-to goes up at once, with nothing carried.
    const lean = BUILD_ACTIONS.find((a) => a.id === 'place:lean-to')!;
    const tile = idx(s.player.x + 1, s.player.y);
    lean.done(s, w, tile, []);
    expect(s.builds.some((b) => b.kind === 'lean-to' && b.x === s.player.x + 1)).toBe(true);
    // A fire laid and lit from nothing.
    const fireTile = idx(s.player.x - 1, s.player.y);
    FIRE_ACTIONS.find((a) => a.id === 'place:fire')!.done(s, w, fireTile, []);
    const lightIt = FIRE_ACTIONS.find((a) => a.id === 'fire-light')!;
    expect(lightIt.offer(s, w, fireTile, true)).toBe('Light the fire');
    const lit: SimEvent[] = [];
    lightIt.done(s, w, fireTile, lit);
    expect(s.fires.some((f) => f.x === s.player.x - 1 && f.y === s.player.y && f.fuel > 0)).toBe(true);
    expect(lit.some((e) => e.type === 'fire-lit')).toBe(true);
    expect(s.inventory.filter((i) => i.k !== 'cord')).toEqual([]);
    step(s, w, [{ t: s.tick, c: 'debug-free', on: false }]);
    expect(s.dev?.free).toBeUndefined();
    expect(craftOptions(s, w).find((o) => o.recipe === 'cord')).toBeUndefined();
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
