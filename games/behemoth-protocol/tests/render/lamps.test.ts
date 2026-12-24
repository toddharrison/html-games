import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import type { OpenFrame, OpenLight } from '@html-games/light/webgl';
import { battleLayout, pageSetup, RESOLUTION, type LampKind } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { NOTHING_DRAWN, type Drawn, type DrawnBeam } from '../../src/render/light/drawn';
import { Lamps, underMonolith } from '../../src/render/light/lamps';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { litSky, startLight } from '../../src/render/light/lightSwitch';
import { MONO, MONO_BAY } from '../../src/render/oldPictures/monolithArt';
import { LitBuildings } from '../../src/render/light/litBuildings';
import { StreetPosts } from '../../src/render/light/streetLamps';
import { TILE } from '../../src/render/views/tileFrames';
import type { Civilian } from '../../src/sim/civilians';
import { stepCivilians } from '../../src/sim/civilians';
import { devFire } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import type { MonolithState } from '../../src/sim/monolith';
import { newRun } from '../../src/sim/run';
import { LINK } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

/**
 * The lamps by kind (SPEC §11.5 "The lights", "Stage 3's calls"; docs/features/12-lamps.md "The
 * lamps by kind"): one answer to "are the lamps on?" that every kind asks by its name, a lever each,
 * the civilian traffic's headlights, and no lamp shining out from under the Monolith's body.
 */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
/** The most a place may move in a frame (60 a second). */
const STEP = DT / LIGHT.fade.seconds + 1e-9;
const KINDS: readonly LampKind[] = ['hull', 'enemy', 'traffic'];
/** Each kind's lamps by the name it is handed under. */
const KEY: Record<LampKind, RegExp> = { hull: /^lamp:/, enemy: /^head:/, traffic: /^car:/, street: /^street:/, building: /^building:/, search: /^search:/ };
const kindOf = (key: string) => KINDS.find((k) => KEY[k].test(key));

function standInImageData(): void {
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      constructor(
        readonly width: number,
        readonly height: number,
      ) {
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
}

/** The page at a quality, its light layer stood in for (none at off). */
async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

/** A battle (clear, by night, or a storm), nothing coming, the hull's guns quiet. */
function battle(condition?: 'night' | 'storm', seed = 1, opts: object = {}): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, ...(condition ? { condition } : {}), ...opts });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

function battleLight(w: World, time: BattleLight['time'] = 'night'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false }, cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** One frame of the light, `dt` on: what the layer was handed. */
function frame(light: BattleLight, w: World, drawn: Drawn = NOTHING_DRAWN, dt = DT): OpenFrame {
  light.light(-104, Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104, w, dt, drawn);
  return light.last!;
}

/** Each light handed, by its name. */
function named(light: BattleLight): Map<string, OpenLight> {
  return new Map(light.lastKeys.lights.map((k, i) => [k, light.last!.lights![i]!]));
}

/** A light's place in its fade (the traffic's own, or the rest's). */
const placeOf = (light: BattleLight, key: string) => (key.startsWith('car:') ? light.traffic : light.fade).stateOf(key)!.place;

/** The kinds that have a lamp handed. */
const kindsLit = (light: BattleLight) => KINDS.filter((k) => light.lastKeys.lights.some((key) => KEY[k].test(key)));

/** A car under way at (x, y) of the sim, `heading` radians from up the field (as sim/civilians.ts makes one). */
function car(w: World, x: number, y: number, heading = 0): Civilian {
  const c: Civilian = { id: w.nextId++, x, y, heading, speed: 30, dir: LINK.fwd, col: 0, row: 0, variant: 0 };
  w.civilians.push(c);
  return c;
}

/** A night battle with all three kinds near the hull: its lamps, two light tanks' headlights, two cars'. */
function allKinds(condition?: 'night' | 'storm'): World {
  const w = battle(condition);
  const b = w.behemoth;
  for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 70, b.y - 30 + 60 * i);
  for (const e of w.enemies) e.stunned = 99;
  car(w, b.x + 40, b.y + 40);
  car(w, b.x + 60, b.y - 50, Math.PI / 2);
  return w;
}

/** Frames until the fade is at rest. */
function settle(light: BattleLight, w: World, frames = 30): void {
  for (let i = 0; i < frames; i++) frame(light, w);
}

describe("the traffic's headlights", () => {
  it('by night each driven car near the hull hands the layer a pair of lights ahead of it, turned with it', async () => {
    await at('full');
    const w = battle('night');
    const b = w.behemoth;
    const T = LIGHT.traffic;
    const cars = [car(w, b.x + 50, b.y + 30, 0), car(w, b.x + 40, b.y - 40, Math.PI / 2), car(w, b.x + 70, b.y, -Math.PI / 2)];
    const light = battleLight(w);
    settle(light, w);
    const lit = named(light);
    for (const c of cars) {
      const pair = [-1, 1].map((side) => lit.get(`car:${c.id}:${side}`)!);
      for (const l of pair) {
        expect(l).toBeDefined();
        // Ahead of the car, at its nose, beamed the way it drives, warm, short, no shadow, at full strength once eased in.
        expect(l.spot!.bearing).toBeCloseTo(c.heading, 9);
        expect(l).toMatchObject({ reach: T.reach, strength: T.strength, add: T.add, color: T.color, shadows: false });
        const ahead = (simX: number, simY: number) => (simX - c.x) * Math.cos(c.heading) + (simY - c.y) * Math.sin(c.heading);
        // The view's (x, y) back to the sim's: x is the sim's y, y its −x.
        expect(ahead(-l.y, l.x)).toBeCloseTo(T.forward, 6);
      }
      // One either side of its nose.
      expect(Math.hypot(pair[0]!.x - pair[1]!.x, pair[0]!.y - pair[1]!.y)).toBeCloseTo(2 * T.side, 6);
    }
    // Turned with it: a car heading right (the sim's +y) has its pair to its right on the screen; one heading up the field, above it.
    const right = lit.get(`car:${cars[1]!.id}:1`)!;
    expect(right.x).toBeGreaterThan(viewX(cars[1]!.x, cars[1]!.y));
    const up = lit.get(`car:${cars[0]!.id}:1`)!;
    expect(up.y).toBeLessThan(viewY(cars[0]!.x));
  });

  it('smaller than the enemy\'s: no longer or brighter than a jeep\'s, the same warmth or a touch paler', () => {
    const [T, H] = [LIGHT.traffic, LIGHT.headlights];
    expect(T.reach).toBeLessThanOrEqual(H.reach);
    expect(T.strength).toBeLessThanOrEqual(H.strength);
    expect(T.add).toBeLessThanOrEqual(H.add);
    // Warm (red over green over blue), and no warmer than the enemy's.
    expect(T.color[0]).toBeGreaterThanOrEqual(T.color[1]!);
    expect(T.color[1]).toBeGreaterThan(T.color[2]!);
    for (const c of [1, 2]) expect(T.color[c]).toBeGreaterThanOrEqual(H.color[c]!);
  });

  it('a parked car hands none: a town by night before any car pulls out has no traffic lamps', async () => {
    await at('full');
    const w = town();
    const t = w.terrain;
    // There are parked cars ahead of the hull.
    let parked = 0;
    for (let col = 0; col < 400; col++) for (let row = 0; row < t.rows; row++) if (t.tile(col, row)?.mat === 'car') parked++;
    expect(parked).toBeGreaterThan(0);
    expect(w.civilians).toHaveLength(0);
    const light = battleLight(w);
    settle(light, w);
    expect(light.lastKeys.lights.filter((k) => k.startsWith('car:'))).toEqual([]);
  });

  it('a car run down while lit has its lamps fall through the fade, not in one frame', async () => {
    await at('full');
    const w = battle('night');
    const b = w.behemoth;
    // Lit, then driven into the hull's prow: the sim runs it down, and it is gone from the list.
    const c = car(w, b.x + b.chassis.length / 2 + 40, b.y);
    const light = battleLight(w);
    settle(light, w);
    expect(light.traffic.stateOf(`car:${c.id}:1`)!.place).toBe(1);
    [c.x, c.heading, c.dir] = [b.x + b.chassis.length / 2 - 2, Math.PI, LINK.back];
    stepCivilians(w, DT);
    expect(w.events.some((e) => e.type === 'civilian' && e.what === 'crushed')).toBe(true);
    expect(w.civilians).toHaveLength(0);
    let was = 1;
    let frames = 0;
    for (; frames < 60; frames++) {
      frame(light, w);
      const s = light.traffic.stateOf(`car:${c.id}:1`);
      if (!s) break;
      expect(was - s.place).toBeGreaterThan(0);
      expect(was - s.place).toBeLessThanOrEqual(STEP);
      was = s.place;
    }
    // Out over the fade's length, never in one frame.
    expect(frames).toBeGreaterThanOrEqual(Math.floor(LIGHT.fade.seconds / DT) - 1);
    expect(frames).toBeLessThan(60);
  });

  it('a car that slows or stands a moment keeps them', async () => {
    await at('full');
    const w = battle('night');
    const b = w.behemoth;
    const c = car(w, b.x + 60, b.y);
    const light = battleLight(w);
    settle(light, w);
    for (const speed of [0, 2, 0, 30]) {
      c.speed = speed;
      for (let i = 0; i < 20; i++) {
        frame(light, w);
        for (const side of [-1, 1]) expect(light.traffic.stateOf(`car:${c.id}:${side}`)!.place).toBe(1);
      }
    }
  });

  it('with more cars than the stated number near the hull no more than that number are lit, the nearest first', async () => {
    await at('full');
    const w = battle('night');
    const b = w.behemoth;
    const n = 2 * LIGHT.traffic.most;
    const cars = Array.from({ length: n }, (_, i) => car(w, b.x + 30 + 9 * i, b.y + (i % 2 ? 30 : -30)));
    const light = battleLight(w);
    settle(light, w);
    const lit = new Set(light.lastKeys.lights.filter((k) => k.startsWith('car:')).map((k) => Number(k.split(':')[1])));
    expect(lit.size).toBe(LIGHT.traffic.most);
    const far = (c: Civilian) => Math.hypot(c.x - b.x, c.y - b.y);
    expect([...lit].sort((a, c) => a - c)).toEqual([...cars].sort((a, c) => far(a) - far(c)).slice(0, LIGHT.traffic.most).map((c) => c.id).sort((a, c) => a - c));
  });
});

describe('every other light is the same with the traffic as without it', () => {
  /** The village ahead (seed 37) by night, alight if `burning`, `tanks` tanks' headlights, the hull's lamps, a tank given away by firing; blasts, two beams, and a strike go off. With `cars` cars round the hull. */
  async function play(cars: number, quality: 'full' | 'low', tanks: number, burning: boolean) {
    await at(quality);
    const w = battle('night', 37);
    if (burning) devFire(w);
    const b = w.behemoth;
    for (let i = 0; i < tanks; i++) spawnEnemy(w, 'lightTank', b.x + 50 + 12 * i, b.y - 60 + 20 * i);
    for (const e of w.enemies) e.stunned = 99;
    w.enemies[0]!.exposed = 2.5;
    for (let i = 0; i < cars; i++) car(w, b.x + 20 + 6 * i, b.y + (i % 2 ? 40 : -40), (i % 4) * (Math.PI / 2));
    const light = battleLight(w);
    const beam = (key: string, k: number): DrawnBeam => ({ key, kind: 'beam', x0: b.x + 20, y0: b.y + k * 6, x1: b.x + 160, y1: b.y + k * 6, strength: 1 });
    let beams: DrawnBeam[] = [];
    const out: { keys: string[]; lights: OpenLight[]; lines: number; casters: number; cars: number; shading: number }[] = [];
    for (let i = 0; i < 200; i++) {
      if (i % 30 === 10) light.lights.blast(b.x + 80, b.y + 20 - i / 10, 14, 0.3);
      if (i === 60) beams = [beam('laser:prow', 0), beam('laser:sponsonL', 1)];
      if (i === 90) beams = [];
      if (i === 120) light.lights.strike([{ x: b.x + 90, y: b.y + 10 }]);
      light.lights.step(DT);
      const f = frame(light, w, { ...NOTHING_DRAWN, beams });
      const keep = light.lastKeys.lights.map((k) => !k.startsWith('car:'));
      out.push({
        keys: light.lastKeys.lights.filter((_, j) => keep[j]),
        lights: f.lights!.filter((_, j) => keep[j]),
        lines: f.lines!.length,
        casters: f.casters,
        cars: keep.filter((k) => !k).length,
        shading: f.lights!.filter((l, j) => !keep[j] && l.shadows).length,
      });
    }
    return out;
  }

  for (const [quality, burning] of [['full', false], ['low', false], ['full', true], ['low', true]] as const) {
    it(`the blasts', beams', strike's, hull's, enemy's, exposed, ${burning ? "and fires' " : ''}lights handed are the same with twice the stated number of cars as with none, frame for frame (${quality}${burning ? ', the town alight and four tanks: the layer nearly full, the traffic left what room there is' : ', two tanks'})`, async () => {
      const tanks = burning ? 4 : 2;
      const none = await play(0, quality, tanks, burning);
      const busy = await play(2 * LIGHT.traffic.most, quality, tanks, burning);
      // The traffic was lit as far as there was room (the stated number of cars, or what the layer's held places leave), and threw no shadow.
      const most = Math.max(...busy.map((f) => f.cars));
      if (!burning) expect(most).toBe(2 * LIGHT.traffic.most);
      else expect(most).toBeLessThan(2 * LIGHT.traffic.most);
      expect(most).toBeGreaterThan(0);
      expect(busy.every((f) => f.shading === 0)).toBe(true);
      // Something of every other kind was there.
      const all = none.flatMap((f) => f.keys);
      for (const k of [/^lamp:/, /^head:/, ...(burning ? [/^fire:/] : []), /^blast:/, /^exposed:/, /:end$/, /^strike/]) expect(all.some((key) => k.test(key)), String(k)).toBe(true);
      for (let i = 0; i < none.length; i++) {
        const { cars: _a, shading: _b, ...a } = none[i]!;
        const { cars: _c, shading: _d, ...c } = busy[i]!;
        expect(c, `frame ${i}`).toEqual(a);
      }
    });
  }
});

describe('the one question', () => {
  it('by day no kind is lit; in a storm by day none; by night every kind is; in a storm under ?sun=night every kind is', async () => {
    await at('full');
    for (const [condition, time, lit] of [
      [undefined, 'noon', []],
      [undefined, 'morning', []],
      ['storm', 'noon', []],
      ['night', 'night', KINDS],
      [undefined, 'night', KINDS],
      ['storm', 'night', KINDS],
    ] as const) {
      const w = allKinds(condition);
      const light = battleLight(w, time);
      settle(light, w);
      expect(kindsLit(light), `${condition ?? 'clear'} at ${time}`).toEqual(lit);
    }
  });

  it('is one place: made to answer yes by day (as a storm with lamps would), every kind is lit and nothing else changes', async () => {
    await at('full');
    const run = (yes: boolean) => {
      const w = allKinds('storm');
      const light = battleLight(w, 'noon');
      if (yes) vi.spyOn(light.lamps, 'byBattle').mockReturnValue(true);
      light.lights.blast(w.behemoth.x + 60, w.behemoth.y, 12, 0.4);
      settle(light, w);
      return light;
    };
    const plain = run(false);
    const asked = run(true);
    expect(kindsLit(plain)).toEqual([]);
    expect(kindsLit(asked)).toEqual(KINDS);
    // Everything else handed is as it was: the sun, the sky, the least light, and every light that is not a lamp.
    const rest = (l: BattleLight) => {
      const f = l.last!;
      return { sun: f.sun, least: f.least, lights: f.lights!.filter((_, i) => !kindOf(l.lastKeys.lights[i]!)).map((x) => ({ ...x, shadows: false })), lines: f.lines };
    };
    expect(rest(asked)).toEqual(rest(plain));
  });

  it('the battle\'s answer sees the weather the light shows, and a view beside the light can ask it', async () => {
    await at('full');
    const w = allKinds('storm');
    const light = battleLight(w, 'noon');
    const asked = vi.spyOn(light.lamps, 'byBattle');
    frame(light, w);
    expect(asked).toHaveBeenCalledWith({ time: 'noon', storm: 1, squall: w.condition!.squall });
    // A view (a streetlight's own drawn lamp, say) asks the battle's answer for its kind through litSky().
    expect(litSky()!.lamps!('traffic')).toBe(false);
    light.lamps.levers.traffic = 'on';
    frame(light, w);
    expect(litSky()!.lamps!('traffic')).toBe(true);
    expect(litSky()!.lamps!('hull')).toBe(false);
  });
});

describe('the levers', () => {
  it('each at off puts out its own kind and no other, by night, through the fade', async () => {
    await at('full');
    for (const kind of KINDS) {
      const w = allKinds('night');
      const light = battleLight(w);
      settle(light, w);
      expect(kindsLit(light)).toEqual(KINDS);
      light.lamps.levers[kind] = 'off';
      // Eased out, never in one frame.
      const places = () => light.lastKeys.lights.filter((k) => KEY[kind].test(k)).map((k) => placeOf(light, k));
      frame(light, w);
      expect(places().length).toBeGreaterThan(0);
      for (const p of places()) expect(p).toBeCloseTo(1 - STEP, 6);
      settle(light, w);
      expect(kindsLit(light), kind).toEqual(KINDS.filter((k) => k !== kind));
    }
  });

  it('each at on lights its own kind and no other, by day and in a storm by day, through the fade', async () => {
    await at('full');
    for (const condition of [undefined, 'storm'] as const) {
      for (const kind of KINDS) {
        const w = allKinds(condition);
        const light = battleLight(w, 'noon');
        settle(light, w);
        light.lamps.levers[kind] = 'on';
        frame(light, w);
        for (const k of light.lastKeys.lights.filter((k) => KEY[kind].test(k))) expect(placeOf(light, k)).toBeCloseTo(STEP, 6);
        settle(light, w);
        expect(kindsLit(light), `${kind} ${condition ?? 'clear'}`).toEqual([kind]);
      }
    }
  });

  it('as the battle has it, set or left alone, the battle is what it was with no lever: the same lights handed', async () => {
    await at('full');
    const run = (levers: boolean) => {
      const w = allKinds('night');
      const light = battleLight(w);
      if (levers) for (const k of KINDS) light.lamps.levers[k] = 'battle';
      settle(light, w);
      return { keys: light.lastKeys, frame: light.last };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('a new battle starts as the battle has it, or as ?lamps= sets it', () => {
    expect(new Lamps().levers).toEqual({});
    const l = new Lamps({ traffic: 'on', hull: 'off' });
    const sky = { time: 'night', storm: 0, squall: 0 } as const;
    const day = { time: 'noon', storm: 1, squall: 1 } as const;
    expect(KINDS.map((k) => l.on(k, sky))).toEqual([false, true, true]);
    expect(KINDS.map((k) => l.on(k, day))).toEqual([false, false, true]);
  });
});

describe('?lamps= acted on where the light\'s battle is made', () => {
  it('a battle opened with ?lamps=traffic:on,hull:off has those levers from its first frame', async () => {
    vi.resetModules();
    // The battle's light is handed the lamps of that address's setup, as the battle scene hands them: it reads no address.
    const { lamps, sun } = pageSetup(new URLSearchParams('?lamps=traffic:on,hull:off')).values;
    const { BattleLight: Fresh } = await import('../../src/render/light/pilot');
    const fresh = await import('../../src/render/light/lightSwitch');
    const pilot = { look: 'soft', layer: { render: () => {} } } as unknown as LightPilot;
    await fresh.startLight('full', async () => ({ makeLight: () => pilot }));
    const w = allKinds();
    standInImageData();
    const scene = { textures: { exists: () => false } } as unknown as Phaser.Scene;
    const light = new Fresh(pilot, scene, LAYOUT, w, { lamps, sun });
    light.time = 'noon';
    expect(light.lamps.levers).toEqual({ traffic: 'on', hull: 'off' });
    for (let i = 0; i < 30; i++) light.light(-104, Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104, w, DT);
    expect(KINDS.filter((k) => light.lastKeys.lights.some((key) => KEY[k].test(key)))).toEqual(['traffic']);
    vi.resetModules();
  });
});

describe("the battle's light takes what it is handed (cleanup step 3b)", () => {
  const made = (w: World, asked?: ConstructorParameters<typeof BattleLight>[4]) => {
    standInImageData();
    return new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w, asked);
  };

  it("the time of day handed in (?sun=) is its time; with none, the battle's own: night by night, else drawn from its seed", () => {
    const night = battle('night');
    expect(made(night).time).toBe('night');
    expect(made(night, {}).time).toBe('night');
    expect(made(night, { sun: null }).time).toBe('night');
    expect(made(night, { sun: 'noon' }).time).toBe('noon');
    const clear = battle(undefined, 7);
    expect(made(clear, { sun: null }).time).toBe(made(clear).time);
    expect(made(clear).time).not.toBe('night');
    expect(made(clear, pageSetup(new URLSearchParams('sun=afternoon&lamps=hull:off')).values).time).toBe('afternoon');
  });

  it('the lamps handed in (?lamps=) are its levers from the start; with none, every kind is as the battle has it', () => {
    expect(made(battle('night')).lamps.levers).toEqual({});
    expect(made(battle('night'), { lamps: { search: 'on', street: 'off' } }).lamps.levers).toEqual({ search: 'on', street: 'off' });
  });

  it("its levers are its own copy: the dev console's lever on one battle leaves the page's setup, and the next battle, as the address has them", () => {
    const asked = pageSetup(new URLSearchParams('lamps=hull:off,traffic:on')).values;
    const w = battle('night');
    const first = made(w, asked);
    first.lamps.levers.hull = 'on';
    first.lamps.levers.enemy = 'off';
    expect(first.lamps.levers).toEqual({ hull: 'on', traffic: 'on', enemy: 'off' });
    expect(asked.lamps).toEqual({ hull: 'off', traffic: 'on' });
    expect(made(w, asked).lamps.levers).toEqual({ hull: 'off', traffic: 'on' });
  });
});

describe('no lamp shines out from under the Monolith', () => {
  /** A Pursuit by night, the Monolith's prow `behind` world units behind the hull's middle, nothing of its own firing or releasing. */
  function pursuit(behind: number): World {
    const w = battle('night', 1, { objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0 } } });
    w.monolith!.x = w.behemoth.x - behind;
    return w;
  }

  it('is judged by the body as drawn: behind the prow line across the whole field, and the teeth\'s line only at a bay\'s frame and a tread', () => {
    const m = { x: 1000, alive: true } as MonolithState;
    const W = 324;
    const line = viewY(m.x);
    const gap = W / 2 + (MONO_BAY.at[0] + MONO_BAY.at[1]) / 2;
    expect(underMonolith(null, W, gap, line + 50)).toBe(false);
    for (const x of [1, 60, gap, W - 1]) {
      expect(underMonolith(m, W, x, line + 0.5)).toBe(true);
      expect(underMonolith(m, W, x, line - MONO.teeth - 0.5)).toBe(false);
    }
    // Between the line and the teeth's tips: covered at a bay mouth's frame and a tread, open between the teeth.
    for (const at of MONO_BAY.at) expect(underMonolith(m, W, W / 2 + at, line - 2)).toBe(true);
    expect(underMonolith(m, W, 10, line - 2)).toBe(true);
    expect(underMonolith(m, W, W - 10, line - 2)).toBe(true);
    expect(underMonolith(m, W, gap, line - 2)).toBe(false);
    // Its wreck still stands.
    expect(underMonolith({ ...m, alive: false }, W, gap, line + 10)).toBe(true);
  });

  it('an enemy vehicle in a bay hands no lamps; driving out, its lamps come up through the fade as they clear the body; one beside it is lit', async () => {
    await at('full');
    const w = pursuit(60);
    const m = w.monolith!;
    const b = w.behemoth;
    const mouth = w.terrain.height / 2 + MONO_BAY.at[1];
    // In the bay: its nose at the line (sim/monolith.ts `mouthSpot`); beside it, a tank already out.
    const inBay = spawnEnemy(w, 'lightTank', m.x - 7 - 2, mouth)!;
    const out = spawnEnemy(w, 'lightTank', m.x + 30, mouth - 60)!;
    for (const e of w.enemies) [e.stunned, e.heading] = [99, 0];
    const light = battleLight(w);
    // Within the night's sight of the hull, so only the Monolith decides.
    expect(Math.hypot(inBay.x - b.x, inBay.y - b.y)).toBeLessThan(140);
    settle(light, w);
    const keys = (e: { id: number }) => light.lastKeys.lights.filter((k) => k.startsWith(`head:${e.id}:`));
    expect(keys(inBay)).toEqual([]);
    expect(keys(out)).toHaveLength(2);
    // Driving out at 30 a second: its lamps come up through the fade once they clear the line, never in one frame.
    let was = 0;
    let first = -1;
    for (let i = 0; i < 60; i++) {
      inBay.x += 0.5;
      frame(light, w);
      const s = light.fade.stateOf(`head:${inBay.id}:1`);
      const place = s?.place ?? 0;
      expect(place - was).toBeLessThanOrEqual(STEP);
      if (place > 0 && first < 0) first = i;
      was = place;
    }
    expect(inBay.x + LIGHT.headlights.kinds.lightTank.forward).toBeGreaterThan(m.x);
    expect(first).toBeGreaterThan(0);
    expect(was).toBe(1);
    // And down through the fade as it goes back under.
    for (let i = 0; i < 4; i++) {
      inBay.x -= 10;
      frame(light, w);
      const s = light.fade.stateOf(`head:${inBay.id}:1`);
      expect(was - (s?.place ?? 0)).toBeLessThanOrEqual(STEP);
      was = s?.place ?? 0;
    }
    expect(was).toBeGreaterThan(0);
  });

  it("a car under the body hands no lamps and one beside it does; the Monolith's wreck covers as it does alive", async () => {
    await at('full');
    const w = pursuit(40);
    const m = w.monolith!;
    const under = car(w, m.x - 20, w.behemoth.y + 30, Math.PI / 2);
    const clear = car(w, m.x + 25, w.behemoth.y - 30, Math.PI / 2);
    const light = battleLight(w);
    settle(light, w);
    const keys = (c: Civilian) => light.lastKeys.lights.filter((k) => k.startsWith(`car:${c.id}:`));
    expect(keys(under)).toEqual([]);
    expect(keys(clear)).toHaveLength(2);
    m.alive = false;
    settle(light, w);
    expect(keys(under)).toEqual([]);
    expect(keys(clear)).toHaveLength(2);
  });

  it("the hull's own lamps, the prow moved on over it by hand (in play a stopped hull's reactor goes first): each goes out through the fade as the body covers its own place", async () => {
    await at('full');
    const w = pursuit(80);
    const m = w.monolith!;
    const b = w.behemoth;
    const light = battleLight(w);
    settle(light, w);
    expect(light.lastKeys.lights.filter((k) => k.startsWith('lamp:'))).toEqual(['lamp:0', 'lamp:1', 'lamp:2']);
    // The prow comes on over the hull, a pixel a frame: the turret's lamp (further back) goes first, then the prow's two.
    const gone: Record<string, number> = {};
    const was: Record<string, number> = { 'lamp:0': 1, 'lamp:1': 1, 'lamp:2': 1 };
    for (let i = 0; i < 200; i++) {
      m.x += 1;
      frame(light, w);
      for (const k of Object.keys(was)) {
        const p = light.fade.stateOf(k)?.place ?? 0;
        expect(was[k]! - p, `${k} at ${i}`).toBeLessThanOrEqual(STEP);
        if (p === 0 && gone[k] === undefined) gone[k] = i;
        was[k] = p;
      }
    }
    expect(Object.keys(gone).sort()).toEqual(['lamp:0', 'lamp:1', 'lamp:2']);
    expect(gone['lamp:2']!).toBeLessThan(gone['lamp:0']!);
    // Past the hull's front, none.
    expect(m.x).toBeGreaterThan(b.x + b.chassis.length / 2);
    expect(light.lastKeys.lights.filter((k) => k.startsWith('lamp:'))).toEqual([]);
  });
});

describe('at low, at off, and twice', () => {
  it('at low the same lamps, fewer of them throwing shadows, by the low number', async () => {
    const lamps = async (quality: 'full' | 'low') => {
      await at(quality);
      const w = allKinds('night');
      const b = w.behemoth;
      for (let i = 0; i < 4; i++) spawnEnemy(w, 'lightTank', b.x + 90, b.y - 60 + 40 * i);
      for (const e of w.enemies) e.stunned = 99;
      const light = battleLight(w);
      settle(light, w);
      const f = light.last!;
      return { keys: light.lastKeys.lights, shading: f.lights!.filter((l) => l.shadows).length, strengths: f.lights!.map((l) => l.strength) };
    };
    const full = await lamps('full');
    const low = await lamps('low');
    expect(low.keys).toEqual(full.keys);
    expect(low.strengths).toEqual(full.strengths);
    expect(full.shading).toBe(LIGHT.casters);
    expect(low.shading).toBe(LIGHT.lowCasters);
  });

  it('at off nothing of it is worked: no light handed, no lamp asked', async () => {
    await at('off');
    const w = allKinds('night');
    const light = battleLight(w);
    const asked = vi.spyOn(light.lamps, 'on');
    for (let i = 0; i < 10; i++) light.update(DT, w);
    expect(light.last).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('the same battle gives the same lights handed twice', async () => {
    const run = async () => {
      await at('full');
      const w = town();
      const light = battleLight(w);
      const hashes: string[] = [];
      for (let i = 0; i < 40 * 60; i++) {
        stepWorld(w, demoCommand(w));
        w.events.length = 0;
        light.lights.step(DT);
        frame(light, w);
        if (i % 60 === 0) hashes.push(fnv1a(JSON.stringify([light.lastKeys, light.last!.lights])));
      }
      return hashes;
    };
    const a = await run();
    expect(a.length).toBe(40);
    expect(await run()).toEqual(a);
  }, 60_000);
});

/** The night town with traffic: seed 5, a temperate city, the Class II driven by the standard bot, two light tanks ahead. */
function town(): World {
  const w = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, condition: 'night' });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  const b = w.behemoth;
  for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 140, b.y - 30 + 60 * i);
  return w;
}

describe('the sim is untouched', () => {
  /**
   * The night town played 90 s with the light worked every step at `quality` (none at off), its lamp
   * posts placed and felled beside the sim at every quality and handed to the light (section 8), and
   * its lit buildings placed and put out beside it the same way (section 9); `bare`, the sim alone,
   * nothing of the picture beside it (no posts, no buildings, no light): a hash of what the sim
   * holds, the civilians in it, and how many cars fled, were run down, and were lit at most, how many
   * streetlights were lit at most (full lights, and pools), and the buildings' pools at most.
   */
  async function played(quality: 'full' | 'low' | 'off' | 'bare') {
    if (quality !== 'bare') await at(quality);
    const w = town();
    const b = w.behemoth;
    const posts = quality === 'bare' ? null : new StreetPosts(w.terrain);
    const buildings = posts && new LitBuildings(w.terrain, posts.ground);
    const light = quality === 'off' || quality === 'bare' ? null : battleLight(w);
    let [fled, crushed, lit, full, pools, windows] = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 90 * 60; i++) {
      stepWorld(w, demoCommand(w));
      posts?.step(w);
      buildings?.step(w);
      for (const e of w.events) if (e.type === 'civilian') e.what === 'flees' ? fled++ : crushed++;
      w.events.length = 0;
      if (light) {
        light.lights.step(DT);
        frame(light, w, { ...NOTHING_DRAWN, street: posts, buildings });
        lit = Math.max(lit, light.lastKeys.lights.filter((k) => k.startsWith('car:')).length);
        full = Math.max(full, light.streets.full.length);
        pools = Math.max(pools, light.streets.pools?.size ?? 0);
        windows = Math.max(windows, light.windows.pools?.size ?? 0);
      }
    }
    const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.vx, b.vy, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp, e.heading]), w.projectiles.length, w.civilians.map((c) => [c.id, c.x, c.y, c.heading, c.speed, c.dir]), [...w.civilianSpent]]));
    return { hash, fled, crushed, lit, full, pools, windows };
  }

  it('the night town battle with traffic gives the same state hash at full, low, and off as the sim alone, run beside it', async () => {
    // Compared with the sim played alone in this test, never a hash written down: the deploy's x64 runner plays a long seeded battle differently from an arm64 Mac.
    const bare = await played('bare');
    expect(bare.fled).toBeGreaterThan(0);
    const same = { hash: bare.hash, fled: bare.fled, crushed: bare.crushed };
    expect(await played('off')).toMatchObject(same);
    const full = await played('full');
    expect(full).toMatchObject(same);
    // The traffic was lit: as many cars as may be, and those easing out as nearer ones came in.
    expect(full.lit).toBeGreaterThanOrEqual(2 * LIGHT.traffic.most);
    // The city's streetlights were lit: the full ones offered nearest the hull (those easing out are handed besides), and pools.
    expect(full.full).toBe(LIGHT.street.full);
    expect(full.pools).toBeGreaterThan(LIGHT.street.full);
    // And its buildings (section 9).
    expect(full.windows).toBeGreaterThan(20);
    expect(await played('low')).toMatchObject(same);
  }, 120_000);
});
