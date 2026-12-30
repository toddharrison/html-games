import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { lightHeights, type OpenFrame, type OpenLight, type Rgb } from '@html-games/light/webgl';
import { battleLayout, pageSetup, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { NOTHING_DRAWN, type Drawn, type DrawnBeam } from '../../src/render/light/drawn';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { Pools } from '../../src/render/light/pools';
import { flicker } from '../../src/render/light/streets';
import { startLight } from '../../src/render/light/lightSwitch';
import type { StreetLamp, StreetLamps } from '../../src/render/light/streetLamps';
import { TILE } from '../../src/render/views/tileFrames';
import type { Civilian } from '../../src/sim/civilians';
import { devFire } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { LINK } from '../../src/sim/terrain';
import { createWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';
import { hush } from '../sim/hush';

/**
 * The streetlights (SPEC §11.5 "The lights" *Streetlights*; docs/features/12-streetlights.md
 * "Streetlights"): by night each standing working lamp is a pool on the road, the few nearest the
 * hull full lights that throw shadows, the change between them unseen; a felled lamp goes out
 * through the fade; the wasteland's few flicker; and every light before them is handed as it was.
 * The posts are plain lists here (render/light/streetLamps.ts places the battle's own).
 */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
const S = LIGHT.street;
/** The most a lamp's light may fall in a frame: its fall, or the fade's, whichever is quicker. */
const STEP = DT / Math.min(S.fall, LIGHT.fade.seconds) + 1e-9;

/** Posts as a plain list, the battle's seam (render/light/streetLamps.ts): added, felled. */
class Posts implements StreetLamps {
  lamps: StreetLamp[] = [];
  version = 0;
  add(x: number, y: number, alight: StreetLamp['alight'] = 'steady', z = 10): StreetLamp {
    const l: StreetLamp = { key: `street:${Math.floor(x)}:${Math.floor(y)}`, x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5, z, alight, standing: true };
    this.lamps.push(l);
    this.version++;
    return l;
  }
  fell(key: string): void {
    this.lamps = this.lamps.map((l) => (l.key === key ? { ...l, standing: false } : l));
    this.version++;
  }
}

/** A street along the hull's way, `y` to its side (the sim's), from `from` ahead of it, `n` posts at the spacing, alternating sides. */
function street(w: World, n: number, opts: { y?: number; from?: number; alight?: (i: number) => StreetLamp['alight']; posts?: Posts } = {}): Posts {
  const posts = opts.posts ?? new Posts();
  const b = w.behemoth;
  for (let i = 0; i < n; i++) posts.add(b.x + (opts.from ?? 20) + i * S.spacing, b.y + (opts.y ?? 30) + (i % 2 ? 5 : -5), opts.alight?.(i) ?? 'steady');
  return posts;
}

async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

function battle(condition?: 'night' | 'storm', seed = 1, opts: object = {}): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, ...(condition ? { condition } : {}), ...opts });
  w.encounter.off = true;
  hush(w);
  return w;
}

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

function battleLight(w: World, time: BattleLight['time'] = 'night'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false }, cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** The height picture's corner the battle would hand for the hull where it is (as tests/render/lamps.test.ts). */
const corner = (w: World) => [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104] as const;

function frame(light: BattleLight, w: World, posts: StreetLamps | null, drawn: Partial<Drawn> = {}, dt = DT): OpenFrame {
  const [x0, y0] = corner(w);
  light.light(x0, y0, w, dt, { ...NOTHING_DRAWN, ...drawn, street: posts });
  return light.last!;
}

function settle(light: BattleLight, w: World, posts: StreetLamps | null, frames = 30): void {
  for (let i = 0; i < frames; i++) frame(light, w, posts);
}

const streetKeys = (light: BattleLight) => light.lastKeys.lights.filter((k) => k.startsWith('street:'));
const viewOf = (l: StreetLamp) => ({ x: viewX(l.x, l.y), y: viewY(l.x) });

/**
 * The streetlights' light on bare level road at a point of the view, as the frame lays it: the full
 * lights handed (by the light package's CPU twin, on level ground, with nothing else) and the pools'
 * picture there, at the kind's share. A multiplier, a channel.
 */
function streetLightAt(light: BattleLight, p: { x: number; y: number }): Rgb {
  const handed = light.last!.lights!.filter((_, i) => light.lastKeys.lights[i]!.startsWith('street:')).map((l) => ({ ...l, shadows: false, z: l.z }));
  const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
  const out = lightHeights({ w: 1, h: 1, data: new Uint8Array(1) }, { area: { x, y, w: 1, h: 1 }, top: LIGHT.top, sun: { bearing: 0, elevation: 0, color: [0, 0, 0], strength: 0, sky: [0, 0, 0] }, lights: handed, casters: 0, least: 0, steps: LIGHT.steps, shadow: LIGHT.shadow }, 'soft');
  const pool = light.streets.pools?.at(p.x, p.y).light ?? [0, 0, 0];
  return [0, 1, 2].map((c) => (out[c]! / 255) * 2 + pool[c]! * light.streets.shown) as unknown as Rgb;
}

describe('by night every standing working lamp is a pool; the nearest few are full lights', () => {
  it('by night: a pool for each working lamp, the stated number nearest the hull full lights with shadows, none for a dead lamp', async () => {
    await at('full');
    const w = battle('night');
    const posts = street(w, 10, { alight: (i) => (i === 3 ? 'dead' : 'steady') });
    const light = battleLight(w);
    settle(light, w, posts);
    expect(light.streets.pools!.size).toBe(9);
    const full = streetKeys(light);
    expect(full).toHaveLength(S.full);
    // The nearest the hull, a dead one never.
    const b = w.behemoth;
    const near = posts.lamps.filter((l) => l.alight !== 'dead').sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y));
    expect(full).toEqual(near.slice(0, S.full).map((l) => l.key));
    expect(full).not.toContain(posts.lamps[3]!.key);
    expect(light.streets.pools!.shareOf(posts.lamps[3]!.key)).toBe(0);
    // A full light is all its own: its pool holds nothing of it; every other lamp's pool is whole.
    for (const l of posts.lamps) if (l.alight !== 'dead') expect(light.streets.pools!.shareOf(l.key)).toBe(full.includes(l.key) ? 0 : 1);
    // Each full light where its lamp hangs, at its height over the ground, lit all round, at its strength, its shadow given (at full the cap leaves room after the hull's).
    const lit = new Map(light.lastKeys.lights.map((k, i) => [k, light.last!.lights![i]!]));
    for (const key of full) {
      const post = posts.lamps.find((l) => l.key === key)!;
      expect(lit.get(key)).toMatchObject({ ...viewOf(post), z: post.z, strength: S.strength, reach: S.reach, add: S.add, shadows: true });
      expect(lit.get(key)!.spot).toBeUndefined();
    }
  });

  it('by day none, nor in a storm by day; in a storm under ?sun=night they are lit', async () => {
    await at('full');
    for (const [condition, time, on] of [
      [undefined, 'noon', false],
      [undefined, 'morning', false],
      ['storm', 'noon', false],
      ['night', 'night', true],
      ['storm', 'night', true],
    ] as const) {
      const w = battle(condition);
      const posts = street(w, 8);
      const light = battleLight(w, time);
      settle(light, w, posts);
      expect(streetKeys(light).length > 0, `${condition ?? 'clear'} at ${time}`).toBe(on);
      expect((light.streets.pools?.size ?? 0) > 0).toBe(on);
      expect(light.streets.shown).toBe(on ? 1 : 0);
    }
  });

  it('by day nothing of them is worked: no pools, no lamp looked at', async () => {
    await at('full');
    const w = battle();
    const posts = street(w, 40);
    const light = battleLight(w, 'noon');
    settle(light, w, posts);
    expect(light.streets.pools).toBeNull();
    expect(light.streets.full).toEqual([]);
  });
});

describe('the change between a full lamp and a cheap pool is not seen on bare road', () => {
  /** The most the light on bare road under any lamp differs, at any frame of the hull driven past a street, from every lamp as a whole pool. */
  async function drive(quality: 'full' | 'low') {
    await at(quality);
    const w = battle('night');
    const b = w.behemoth;
    const posts = street(w, 14, { from: -200 });
    const light = battleLight(w);
    const whole = new Pools(600, 900);
    let most = 0;
    let changes = 0;
    let was = '';
    for (let i = 0; i < 420; i++) {
      b.x += 2;
      frame(light, w, posts);
      const now = streetKeys(light).join();
      if (now !== was) changes++;
      was = now;
      const [x0, y0] = corner(w);
      whole.view(x0, y0);
      if (i === 0) posts.lamps.forEach((l) => whole.set(l.key, { ...viewOf(l), z: l.z, reach: S.reach, color: [S.color[0]!, S.color[1]!, S.color[2]!], strength: S.strength, add: S.add }));
      const pools = light.streets.pools!;
      for (const l of posts.lamps) {
        const p = viewOf(l);
        // In the light picture (the pools' less its margin): what the frame lays.
        if (p.y < pools.y0 + 8 || p.y >= pools.y0 + pools.h - 8) continue;
        const got = streetLightAt(light, p);
        const want = whole.at(p.x, p.y).light;
        for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(got[c]! - want[c]!));
      }
    }
    return { most, changes };
  }

  for (const quality of ['full', 'low'] as const) {
    it(`by no more than a byte of the light picture (1/128 of the light) at any frame as the hull drives past (${quality})`, async () => {
      const { most, changes } = await drive(quality);
      // The full lamps changed as it went.
      expect(changes).toBeGreaterThan(5);
      expect(most).toBeLessThanOrEqual(2 / 255 + 1e-9);
    });
  }
});

describe('a felled lamp goes out through the fade; none shines from under the Monolith', () => {
  it('felled, a cheap pool and a full light each fall over the stated time, never in one frame', async () => {
    await at('full');
    const w = battle('night');
    const posts = street(w, 10);
    const light = battleLight(w);
    settle(light, w, posts);
    const full = streetKeys(light)[0]!;
    const cheap = posts.lamps.find((l) => !streetKeys(light).includes(l.key))!.key;
    const lightOf = (key: string) => {
      const p = viewOf(posts.lamps.find((l) => l.key === key)!);
      return streetLightAt(light, p)[0]!;
    };
    const was = { [full]: lightOf(full), [cheap]: lightOf(cheap) };
    posts.fell(full);
    posts.fell(cheap);
    let frames = 0;
    for (; frames < 60; frames++) {
      frame(light, w, posts);
      const now = { [full]: lightOf(full), [cheap]: lightOf(cheap) };
      for (const key of [full, cheap]) {
        // Down, by no more than a frame's share of the light (as was) a frame.
        expect(now[key]!).toBeLessThanOrEqual(was[key]! + 1e-6);
        expect(was[key]! - now[key]!).toBeLessThanOrEqual(STEP * S.strength * 1.05 + 2 / 255);
      }
      Object.assign(was, now);
      if (now[full]! < 1e-3 && now[cheap]! < 1e-3) break;
    }
    expect(frames).toBeGreaterThanOrEqual(Math.floor(Math.min(S.fall, LIGHT.fade.seconds) / DT) - 2);
    expect(frames).toBeLessThan(60);
    // Out for good, and another lamp has taken the full one's place.
    settle(light, w, posts);
    expect(streetKeys(light)).not.toContain(full);
    expect(streetKeys(light)).toHaveLength(S.full);
  });

  it('a lamp the Monolith\'s body comes over goes out over the fall, and no full light is handed from under it', async () => {
    await at('full');
    const w = battle('night', 1, { objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0 } } });
    const b = w.behemoth;
    // A street behind the hull, the Monolith's prow well behind it.
    const posts = street(w, 6, { from: -260, y: 20 });
    const m = w.monolith!;
    m.x = b.x - 400;
    const light = battleLight(w);
    settle(light, w, posts);
    const first = posts.lamps[0]!;
    expect(light.streets.pools!.shareOf(first.key) + (streetKeys(light).includes(first.key) ? 1 : 0)).toBeGreaterThan(0);
    // The prow comes over the first post (its own post standing: the light asks the body itself).
    m.x = first.x + 1;
    let frames = 0;
    for (; frames < 60; frames++) {
      frame(light, w, posts);
      const handed = light.lastKeys.lights.indexOf(first.key);
      if (handed >= 0) expect(light.last!.lights![handed]!.strength).toBeLessThan(S.strength);
      if (light.streets.pools!.shareOf(first.key) <= 0 && handed < 0) break;
    }
    expect(frames).toBeGreaterThanOrEqual(Math.floor(S.fall / DT) - 2);
    expect(frames).toBeLessThan(60);
  });
});

describe("the frame's work does not grow with the number of lamps", () => {
  /** The pools' work and the lamps looked at, a frame, with the hull standing and with it driving, for a street in view and `far` more streets' posts up the field. */
  async function work(far: number) {
    await at('full');
    const w = battle('night');
    const posts = street(w, 8);
    for (let k = 0; k < far; k++) street(w, 60, { posts, from: 1200 + 40 * k, y: -80 + 20 * (k % 8) });
    const light = battleLight(w);
    settle(light, w, posts);
    light.streets.pools!.take();
    const still: number[] = [];
    for (let i = 0; i < 20; i++) {
      frame(light, w, posts);
      still.push(light.streets.pools!.take().worked);
    }
    let moving = 0;
    for (let i = 0; i < 60; i++) {
      w.behemoth.x += 1;
      frame(light, w, posts);
      moving += light.streets.pools!.take().worked;
    }
    return { still, moving, held: light.streets.pools!.size };
  }

  it('standing still, nothing is worked; driving, the same work with ten times the posts on the field', async () => {
    const one = await work(1);
    const ten = await work(10);
    expect(ten.held).toBeGreaterThan(5 * one.held);
    expect(one.still.every((n) => n === 0)).toBe(true);
    expect(ten.still.every((n) => n === 0)).toBe(true);
    expect(ten.moving).toBe(one.moving);
  });
});

describe('every light ranked before the streetlights is handed the same with them as without', () => {
  /** The village ahead (seed 37) by night, alight if `burning`; in a fight, `tanks` tanks' headlights, one given away by firing, blasts, two beams, a strike; the hull's lamps; cars round the hull; two streets of lamps if `lamps`. */
  async function play(lamps: boolean, quality: 'full' | 'low', tanks: number, burning: boolean) {
    await at(quality);
    const w = battle('night', 37);
    if (burning) devFire(w);
    const b = w.behemoth;
    for (let i = 0; i < tanks; i++) spawnEnemy(w, 'lightTank', b.x + 50 + 12 * i, b.y - 60 + 20 * i);
    for (const e of w.enemies) e.stunned = 99;
    if (w.enemies[0]) w.enemies[0].exposed = 2.5;
    for (let i = 0; i < 2 * LIGHT.traffic.most; i++) {
      const c: Civilian = { id: w.nextId++, x: b.x + 20 + 6 * i, y: b.y + (i % 2 ? 40 : -40), heading: (i % 4) * (Math.PI / 2), speed: 30, dir: LINK.fwd, col: 0, row: 0, variant: 0 };
      w.civilians.push(c);
    }
    const posts = lamps ? street(w, 12, { from: -100, y: 25 }) : null;
    if (posts) street(w, 12, { posts, from: -90, y: -45 });
    const light = battleLight(w);
    const beam = (key: string, k: number): DrawnBeam => ({ key, kind: 'beam', x0: b.x + 20, y0: b.y + k * 6, x1: b.x + 160, y1: b.y + k * 6, strength: 1 });
    let beams: DrawnBeam[] = [];
    const out: { keys: string[]; lights: OpenLight[]; lines: unknown; shading: number; casters: number; street: number; streetShading: number; cars: number }[] = [];
    // A fight: blasts, two beams, and a strike go off. A quiet street has none.
    const fight = tanks > 0;
    for (let i = 0; i < 200; i++) {
      if (fight && i % 30 === 10) light.lights.blast(b.x + 80, b.y + 20 - i / 10, 14, 0.3);
      if (fight && i === 60) beams = [beam('laser:prow', 0), beam('laser:sponsonL', 1)];
      if (i === 90) beams = [];
      if (fight && i === 120) light.lights.strike([{ x: b.x + 90, y: b.y + 10 }]);
      light.lights.step(DT);
      b.x += 0.5;
      const f = frame(light, w, posts, { beams });
      const keys = light.lastKeys.lights;
      const before = keys.map((k) => !k.startsWith('street:') && !k.startsWith('car:'));
      const st = keys.map((k) => k.startsWith('street:'));
      const shadows = f.lights!.filter((l) => l.shadows).length + f.lines!.filter((l) => l.shadows).length;
      out.push({
        keys: keys.filter((_, j) => before[j]),
        lights: f.lights!.filter((_, j) => before[j]),
        lines: f.lines,
        shading: shadows,
        casters: f.casters,
        street: st.filter(Boolean).length,
        streetShading: f.lights!.filter((l, j) => st[j] && l.shadows).length,
        cars: keys.filter((k) => k.startsWith('car:')).length,
      });
    }
    return out;
  }

  for (const [quality, tanks, burning] of [
    ['full', 0, false],
    ['low', 0, false],
    ['full', 3, false],
    ['low', 3, false],
    ['full', 4, true],
    ['low', 4, true],
  ] as const) {
    const scene = burning ? 'a burning town' : tanks ? 'a fight' : 'a quiet street';
    it(`frame for frame, on ${scene} at ${quality}; the traffic after them`, async () => {
      const none = await play(false, quality, tanks, burning);
      const lit = await play(true, quality, tanks, burning);
      expect(Math.max(...lit.map((f) => f.street))).toBeGreaterThan(0);
      for (let i = 0; i < none.length; i++) {
        expect(lit[i]!.keys, `frame ${i}`).toEqual(none[i]!.keys);
        expect(lit[i]!.lights, `frame ${i}`).toEqual(none[i]!.lights);
        expect(lit[i]!.lines, `frame ${i}`).toEqual(none[i]!.lines);
        // The package is told enough casters that it cuts no shadow it is handed.
        expect(lit[i]!.casters).toBeGreaterThanOrEqual(lit[i]!.shading);
        // The traffic is left what the streetlights leave: never more cars than without them.
        expect(lit[i]!.cars).toBeLessThanOrEqual(none[i]!.cars);
      }
      // At low, with the hull's three spotlights lit, no streetlight throws a shadow once at rest.
      if (quality === 'low') expect(lit.slice(30).every((f) => f.streetShading === 0)).toBe(true);
      // At full on a quiet street the cap leaves them shadows; in a fight the headlights' claim comes first.
      // (one more for the fade's length while a newcomer's shadow comes in as another's goes).
      else if (!tanks) expect(lit.slice(30).every((f) => f.streetShading === S.full || f.streetShading === S.full + 1)).toBe(true);
    }, 30_000);
  }
});

describe('the lever and ?lamps=', () => {
  it('off by night puts out the streetlights alone, through the fade; on by day lights them, the wasteland only its alight ones; as battle is as no lever', async () => {
    await at('full');
    const run = (time: BattleLight['time'], lever: 'battle' | 'on' | 'off' | null, flick = false) => {
      const w = battle(time === 'night' ? 'night' : undefined);
      const b = w.behemoth;
      spawnEnemy(w, 'lightTank', b.x + 70, b.y - 30).stunned = 99;
      const posts = street(w, 10, { alight: (i) => (flick ? (i % 3 === 0 ? 'flicker' : 'dead') : 'steady') });
      const light = battleLight(w, time);
      settle(light, w, posts);
      const was = light.streets.shown;
      if (lever) light.lamps.levers.street = lever;
      const shown: number[] = [];
      for (let i = 0; i < 30; i++) {
        frame(light, w, posts);
        shown.push(light.streets.shown);
      }
      const rest = light.lastKeys.lights.filter((k) => !k.startsWith('street:'));
      return { was, shown, rest, pools: light.streets.pools?.size ?? 0, full: streetKeys(light).length, keys: streetKeys(light), posts };
    };
    const plain = run('night', null);
    const off = run('night', 'off');
    expect(plain.full).toBe(S.full);
    expect(off.full).toBe(0);
    expect(off.pools).toBe(0);
    // Through the fade: down a frame's share at a time.
    expect(off.shown.slice(0, 3).every((v) => v > 0 && v < 1)).toBe(true);
    for (let i = 1; i < off.shown.length; i++) expect(off.shown[i - 1]! - off.shown[i]!).toBeLessThanOrEqual(DT / LIGHT.fade.seconds + 1e-9);
    // No other kind touched.
    expect(off.rest).toEqual(plain.rest);
    expect(run('night', 'battle')).toEqual(plain);
    // On by day: lit, eased in; the other kinds as the day has them.
    const day = run('noon', null);
    const on = run('noon', 'on');
    expect(day.full).toBe(0);
    expect(on.full).toBe(S.full);
    expect(on.shown[0]).toBeGreaterThan(0);
    expect(on.shown[0]).toBeLessThan(1);
    expect(on.rest).toEqual(day.rest);
    // The wasteland's dead ones never: only its alight ones, on by day too.
    const sick = run('noon', 'on', true);
    expect(sick.pools).toBe(sick.posts.lamps.filter((l) => l.alight === 'flicker').length);
    expect(sick.full).toBeGreaterThan(0);
    for (const key of sick.keys) expect(sick.posts.lamps.find((l) => l.key === key)!.alight).toBe('flicker');
  });

  it('?lamps=street:off opens a night battle with them out from its first frame; street:on, by day lit', async () => {
    for (const [search, time, lit] of [
      ['?lamps=street:off', 'night', false],
      ['?lamps=street:on', 'noon', true],
    ] as const) {
      vi.resetModules();
      // The battle's light is handed the lamps of that address's setup, as the battle scene hands them: it reads no address.
      const { lamps, sun } = pageSetup(new URLSearchParams(search)).values;
      const { BattleLight: Fresh } = await import('../../src/render/light/pilot');
      const fresh = await import('../../src/render/light/lightSwitch');
      const pilot = { look: 'soft', layer: { render: () => {} } } as unknown as LightPilot;
      await fresh.startLight('full', async () => ({ makeLight: () => pilot }));
      const w = battle(time === 'night' ? 'night' : undefined);
      const posts = street(w, 8);
      standInImageData();
      const light = new Fresh(pilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w, { lamps, sun });
      light.time = time;
      const [x0, y0] = corner(w);
      light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, street: posts });
      expect(light.streets.shown, search).toBe(lit ? 1 : 0);
      expect(light.lastKeys.lights.some((k) => k.startsWith('street:'))).toBe(lit);
    }
    vi.resetModules();
  });
});

describe("the wasteland's flicker", () => {
  /** A lamp's flicker at 60 a second for `seconds`. */
  const trace = (h: number, seconds = 120) => Array.from({ length: seconds * 60 }, (_, i) => flicker(h, i / 60));
  /** When it goes out: each frame it falls under a quarter from over a half. */
  const outs = (v: number[]) => {
    const at: number[] = [];
    let up = true;
    v.forEach((x, i) => {
      if (up && x < 0.25) [at[at.length], up] = [i / 60, false];
      else if (x > 0.5) up = true;
    });
    return at;
  };

  it('holds, dips, and stutters out and catches again; never more than three outs in a second (no strobe), never evenly spaced (no regular blink)', () => {
    for (let k = 0; k < 12; k++) {
      const h = 0x9e3779b1 * (k + 1);
      const v = trace(h >>> 0);
      expect(v.every((x) => x >= 0 && x <= 1)).toBe(true);
      // Mostly held, with dips that are not outs.
      expect(v.filter((x) => x === 1).length / v.length).toBeGreaterThan(0.4);
      expect(v.some((x) => x > 0.5 && x < 0.95)).toBe(true);
      const at = outs(v);
      expect(at.length, `lamp ${k}`).toBeGreaterThanOrEqual(5);
      // No strobe: in any second, three outs at most.
      for (const t of at) expect(at.filter((u) => u >= t && u < t + 1).length).toBeLessThanOrEqual(3);
      // No regular blink: the time between outs varies by more than a third of its mean.
      const gaps = at.slice(1).map((t, i) => t - at[i]!);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
      expect(sd / mean).toBeGreaterThan(0.33);
    }
    // Each lamp in its own time.
    expect(outs(trace(1)).slice(0, 5)).not.toEqual(outs(trace(2)).slice(0, 5));
  });

  it('a flickering lamp is the same light full or cheap, and the same battle flickers the same twice', async () => {
    const run = async () => {
      await at('full');
      const w = battle('night', 3, { recipe: { biome: 'wasteland', approach: null } });
      const posts = street(w, 12, { alight: (i) => (i % 2 ? 'flicker' : 'dead') });
      const light = battleLight(w);
      const seen: string[] = [];
      for (let i = 0; i < 600; i++) {
        w.time += DT;
        w.behemoth.x += 1;
        frame(light, w, posts);
        if (i % 20 === 0) seen.push(fnv1a(JSON.stringify([light.lastKeys.lights, light.last!.lights, [...posts.lamps].map((l) => light.streets.pools!.shareOf(l.key))])));
        // Full: its strength is its flicker, at the fade's place; cheap: its pool's share the rest.
        for (const key of streetKeys(light)) {
          const l = light.last!.lights![light.lastKeys.lights.indexOf(key)]!;
          expect(l.color).toEqual(S.sick.color);
          const place = light.street.stateOf(key)!.place;
          expect(l.strength / S.sick.strength + light.streets.pools!.shareOf(key)).toBeLessThanOrEqual(1 + 1e-9);
          expect(l.strength).toBeLessThanOrEqual(S.sick.strength * place + 1e-9);
        }
      }
      return seen;
    };
    const a = await run();
    expect(await run()).toEqual(a);
  });
});

describe('at low, at off, and twice', () => {
  it('at low the same lamps and pools, with the low number of shadows at most', async () => {
    const handed = async (quality: 'full' | 'low') => {
      await at(quality);
      const w = battle('night');
      const posts = street(w, 10);
      const light = battleLight(w, 'night');
      light.lamps.levers.hull = 'off';
      settle(light, w, posts, 40);
      return { keys: streetKeys(light), pools: light.streets.pools!.size, shading: light.last!.lights!.filter((l) => l.shadows).length };
    };
    const full = await handed('full');
    const low = await handed('low');
    expect(low.keys).toEqual(full.keys);
    expect(low.pools).toBe(full.pools);
    expect(full.shading).toBe(S.full);
    expect(low.shading).toBe(Math.min(S.full, LIGHT.lowCasters));
  });

  it('at off nothing of them is worked', async () => {
    await at('off');
    const w = battle('night');
    const posts = street(w, 10);
    const light = battleLight(w);
    const stepped = vi.spyOn(light.streets, 'step');
    for (let i = 0; i < 10; i++) light.update(DT, w, { ...NOTHING_DRAWN, street: posts });
    expect(stepped).not.toHaveBeenCalled();
    expect(light.streets.pools).toBeNull();
  });

  it('the same battle hands the same lights and pools twice', async () => {
    const run = async () => {
      await at('full');
      const w = battle('night', 5);
      const posts = street(w, 20, { from: -300 });
      const light = battleLight(w);
      const out: string[] = [];
      for (let i = 0; i < 400; i++) {
        w.behemoth.x += 1.5;
        if (i === 150) posts.fell(posts.lamps[7]!.key);
        frame(light, w, posts);
        if (i % 25 === 0) out.push(fnv1a(JSON.stringify([light.lastKeys, light.last!.lights, Array.from(light.streets.pools!.bytes.subarray(0, 4096))])));
      }
      return out;
    };
    const a = await run();
    expect(await run()).toEqual(a);
  });
});
