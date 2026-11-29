// The user's feedback of 2026-11-28 that reached the simulation: sneaking (Shift), scrambling over small
// boulders, the moon, and the outlet thought.

import { describe, expect, it } from 'vitest';
import { DAY, MIN, MOON_MINUTES, SCRAMBLE_TICKS, TICKS_PER_MINUTE, WEATHER_EASE } from '../src/content/balance.ts';
import { F, T, WATER } from '../src/content/terrain.ts';
import { OUTLET_THOUGHT, RIM_THOUGHT } from '../src/content/thoughtText.ts';
import { animalAt, animalsTick } from '../src/sim/animals.ts';
import { insectsOut } from '../src/sim/hazards.ts';
import { hear } from '../src/sim/hearing.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules } from '../src/sim/rules.ts';
import { lightNow, moonlight, moonPhase, onScreen, sightOf } from '../src/sim/sight.ts';
import type { Animal, GameState, SimEvent, SkySet } from '../src/sim/state.ts';
import { canEnter, step } from '../src/sim/step.ts';
import { clock } from '../src/sim/time.ts';
import { ALL, periodAt, skyNow, weatherMinute } from '../src/sim/weather.ts';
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

  it('keeping still, a timid animal drifts nearer, though never closer than two tiles', () => {
    const { s, w } = setup();
    until(s, w, 7);
    s.sleep = null;
    s.memory['last-step'] = s.tick;
    s.animals = [{ id: 0, kind: 'hare', x: 136, y: 128, hx: 136, hy: 128, mode: 'wander', t: 1, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0 }];
    let closest = 99;
    for (let k = 0; k < 60 * 20 * 20; k++) {
      step(s, w, []);
      const a = s.animals[0]!;
      closest = Math.min(closest, Math.max(Math.abs(a.x - s.player.x), Math.abs(a.y - s.player.y)));
    }
    expect(s.animals[0]!.mode).not.toBe('flee');
    expect(closest).toBeLessThanOrEqual(3);
    expect(closest).toBeGreaterThanOrEqual(2);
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

describe('the weather comes on slowly', () => {
  it('rain starts as a few drops and builds over the first hour, and stops the same way', () => {
    const { s, w } = setup();
    // Dry until the next period, then rain.
    const next = periodAt(s.tick) + 1;
    s.weather.f = s.weather.f.map((_, p) => (p >= next && p < next + 1 ? ALL.indexOf('rain') : ALL.indexOf('clear')));
    while (periodAt(s.tick) < next) step(s, w, []);
    const start = skyNow(s).rain;
    s.tick += (WEATHER_EASE / 4) * MIN;
    const quarter = skyNow(s).rain;
    s.tick += (WEATHER_EASE / 2) * MIN;
    const most = skyNow(s).rain;
    s.tick += WEATHER_EASE * MIN;
    const full = skyNow(s).rain;
    expect(start).toBeLessThan(0.05);
    expect(quarter).toBeGreaterThan(start);
    expect(quarter).toBeLessThan(0.25);
    expect(most).toBeGreaterThan(quarter);
    expect(full).toBeCloseTo(0.7, 5);
    // The next period is dry: it tails off rather than stopping dead.
    while (periodAt(s.tick) < next + 1) s.tick += MIN;
    s.tick += 10 * MIN;
    expect(skyNow(s).rain).toBeGreaterThan(0.3);
    s.tick += WEATHER_EASE * MIN;
    expect(skyNow(s).rain).toBe(0);
  });
});

describe('the kid only reports what the player can see', () => {
  it('the screen reaches eleven tiles to the side and six up and down', () => {
    const { s } = setup();
    const { x, y } = s.player;
    expect(onScreen(s, x + 11, y + 6)).toBe(true);
    expect(onScreen(s, x, y + 7)).toBe(false);
    expect(onScreen(s, x + 12, y)).toBe(false);
  });

  it('a bear nine rows off is within the kid\'s sight but not on screen, so not seen; four rows off, it is', () => {
    const { s, w } = setup();
    until(s, w, 12);
    s.sleep = null;
    expect(sightOf(s)).toBeGreaterThan(9);
    s.animals = [{ id: 0, kind: 'bear', x: s.player.x, y: s.player.y - 9, hx: s.player.x, hy: s.player.y - 9, mode: 'wander', t: 1, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0 }];
    for (let k = 0; k < 40; k++) {
      s.animals[0]!.t = 1;
      s.animals[0]!.x = s.player.x;
      s.animals[0]!.y = s.player.y - 9;
      step(s, w, []);
    }
    expect(s.memory['bear-seen']).toBeUndefined();
    s.animals[0]!.y = s.player.y - 4;
    s.animals[0]!.t = 1;
    step(s, w, []);
    expect(s.memory['bear-seen']).toBeDefined();
  });
});

// ---- The second batch (2026-11-28): the rim, sheltering animals, one fire a storm, insects heard first ----

describe('the rim', () => {
  it('at the foot of the rim by day, the kid knows it can\'t be climbed (once)', () => {
    const { s, w } = setup((g) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 256; x++) g.terrain[idx(x, y)] = T.headwall;
    });
    s.player.x = s.player.fromX = 128;
    s.player.y = s.player.fromY = 4;
    const events = run(s, w, 3 * 60 * TICKS_PER_MINUTE);
    expect(events.filter((e) => e.type === 'thought' && e.text === RIM_THOUGHT.text).length).toBe(1);
  });
});

describe('animals take shelter in rain and snow', () => {
  const animal = (id: number, kind: Animal['kind'], x: number, y: number, hx = x, hy = y): Animal => ({ id, kind, x, y, hx, hy, mode: 'wander', t: 1, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0 });
  /** Conifers in a block east of the start, a grouse beside it, a marmot near its burrow; midday. */
  function scene(sky: SkySet) {
    const { s, w } = setup((g) => {
      for (let y = 126; y <= 130; y++) for (let x = 156; x <= 158; x++) g.feature[idx(x, y)] = F.conifer;
    });
    s.animals = [animal(1, 'grouse', 151, 128), animal(2, 'marmot', 128, 141, 128, 140)];
    s.dev = { safe: false, sky };
    return { s, w };
  }
  const ticks = (s: GameState, w: World, n: number) => {
    for (let k = 0; k < n; k++) {
      s.tick++;
      animalsTick(s, w, [], 10);
    }
  };

  it('in steady rain a grouse makes for the conifers and stays under them; a marmot goes down its hole', () => {
    const { s, w } = scene({ rain: 1 });
    ticks(s, w, 48 * 30);
    const [grouse, marmot] = s.animals as [Animal, Animal];
    expect(w.feature[idx(grouse.x, grouse.y)]).toBe(F.conifer);
    expect(marmot.mode).toBe('den');
    expect(animalAt(s, marmot.x, marmot.y)).toBeNull();
  });

  it('falling snow sends them in too; a drizzle doesn\'t', () => {
    const snow = scene({ rain: 0.3, snow: true });
    ticks(snow.s, snow.w, 36 * 20);
    expect(snow.s.animals[1]!.mode).toBe('den');
    const drizzle = scene({ rain: 0.3 });
    ticks(drizzle.s, drizzle.w, 36 * 20);
    expect(drizzle.s.animals[1]!.mode).not.toBe('den');
  });

  it('when the weather passes, the marmot comes out again', () => {
    const { s, w } = scene({ rain: 1 });
    ticks(s, w, 36 * 20);
    expect(s.animals[1]!.mode).toBe('den');
    s.dev = { safe: false, sky: { rain: 0 } };
    ticks(s, w, 120);
    expect(s.animals[1]!.mode).toBe('wander');
  });
});

describe('one fire a lightning storm', () => {
  it('a storm sets at most one tree alight, however many flashes; the next storm may light another', () => {
    const { s, w } = setup();
    // Six hours of thunderstorm, three clear, six more of thunderstorm.
    const now = periodAt(s.tick);
    const storm = ALL.indexOf('thunderstorm');
    const clear = ALL.indexOf('clear');
    s.weather.f = s.weather.f.map((_, p) => (p >= now && p < now + 2) || (p >= now + 3 && p < now + 5) ? storm : clear);
    let lit = 0;
    let flashes = 0;
    const minutes = (n: number) => {
      for (let k = 0; k < n; k++) {
        s.tick += MIN;
        const ev: SimEvent[] = [];
        weatherMinute(s, w, ev, () => {}, () => (lit++, true));
        flashes += ev.filter((e) => e.type === 'lightning').length;
      }
    };
    minutes(5 * 60);
    expect(flashes).toBeGreaterThan(2);
    expect(lit).toBe(1);
    minutes(5 * 60);
    expect(lit).toBe(2);
  });
});

describe('insects are heard before they bite', () => {
  it('at dusk, a creek a few tiles off whines before the kid is near enough to be bitten; ten tiles off, it doesn\'t', () => {
    const { s, w } = setup((g) => {
      for (let y = 100; y < 160; y++) g.terrain[idx(140, y)] = T.stream;
    });
    until(s, w, 19);
    s.sleep = null;
    s.player.y = s.player.fromY = 128;
    const swarm = () => hear(s, w).sources.some((h) => h.kind === 'swarm');
    s.player.x = s.player.fromX = 130;
    expect(swarm()).toBe(false);
    s.player.x = s.player.fromX = 135;
    expect(insectsOut(s, w)).toBe(false);
    expect(swarm()).toBe(true);
    s.player.x = s.player.fromX = 138;
    expect(insectsOut(s, w)).toBe(true);
  });
});

describe('drying under cover in the rain (2026-11-28)', () => {
  it('under the overhang, by a fire, wet clothes dry even while it rains', () => {
    const { s, w } = setup((g) => (g.terrain[idx(128, 128)] = T.shelter));
    s.dev = { safe: false, sky: { rain: 1 } };
    s.fires.push({ x: 128, y: 129, fuel: 600, coals: 0, banked: false, smoke: 0, signal: false });
    s.player.wet = 100;
    run(s, w, 60 * TICKS_PER_MINUTE);
    expect(s.player.wet).toBeLessThan(50);
  });
});
