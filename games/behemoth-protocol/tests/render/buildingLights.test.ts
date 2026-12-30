import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { battleLayout, pageSetup, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { NOTHING_DRAWN, type Drawn } from '../../src/render/light/drawn';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { startLight } from '../../src/render/light/lightSwitch';
import { LitBuildings, type BuildingLamps, type LitBuilding, type Outlet } from '../../src/render/light/litBuildings';
import { StreetPosts } from '../../src/render/light/streetLamps';
import { TILE } from '../../src/render/views/tileFrames';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';
import { hush } from '../sim/hush';

/**
 * The lit buildings' light (SPEC §11.5 "The lights" *Lit buildings*; docs/features/12-lit-buildings.md
 * "Lit buildings"; render/light/windows.ts): by night every outlet of every lit building is a cheap
 * pool, never a full light, kept off the building's own roof but for its roof light; the kind's lever
 * and `?lamps=building:` as section 7's; a building put out falls over its stated time, all its pools
 * together; and every light handed, and the streetlights' pools, are the same with the buildings as
 * without. Which buildings are lit, and when they go out, is tests/render/litBuildings.test.ts.
 */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
const B = LIGHT.building;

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

async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

function battleLight(w: World, time: BattleLight['time'] = 'night'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false }, cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** Seed 5's temperate city (the night town of tests/render/lamps.test.ts), two light tanks ahead, in `condition` (none: clear). */
function city(condition: 'night' | 'storm' | null = 'night'): World {
  const w = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  hush(w);
  const b = w.behemoth;
  for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 140, b.y - 30 + 60 * i);
  return w;
}

/** The city's lit buildings as the battle holds them, placed from the ground it starts on. */
function placed(w: World): LitBuildings {
  const lb = new LitBuildings(w.terrain);
  lb.step(w);
  return lb;
}

/** The height picture's corner the battle would hand for the hull where it is (as tests/render/lamps.test.ts). */
const corner = (w: World) => [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104] as const;

function frame(light: BattleLight, w: World, buildings: BuildingLamps | null, drawn: Partial<Drawn> = {}): void {
  const [x0, y0] = corner(w);
  light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, buildings, ...drawn });
}

function settle(light: BattleLight, w: World, buildings: BuildingLamps | null, frames = 30): void {
  for (let i = 0; i < frames; i++) frame(light, w, buildings);
}

const outletsLit = (lb: BuildingLamps) => lb.buildings.filter((b) => b.lit).reduce((n, b) => n + b.outlets.length, 0);
/** Whether any key handed to the layer is a building's. */
const handedAny = (light: BattleLight) => light.lastKeys.lights.some((k) => k.startsWith('building:'));

describe('by night every outlet of a lit building is a cheap pool, never a full light', () => {
  it('by night all of them, laid whole; by day none and nothing worked; in a storm by day none; in a storm by night all', async () => {
    await at('full');
    for (const [condition, time, on] of [
      [null, 'noon', false],
      [null, 'morning', false],
      ['storm', 'noon', false],
      ['night', 'night', true],
      ['storm', 'night', true],
    ] as const) {
      const w = city(condition);
      const lb = placed(w);
      expect(outletsLit(lb)).toBeGreaterThan(40);
      const light = battleLight(w, time);
      settle(light, w, lb);
      const what = `${condition ?? 'clear'} at ${time}`;
      expect(light.windows.shown, what).toBe(on ? 1 : 0);
      if (on) {
        expect(light.windows.pools!.size, what).toBe(outletsLit(lb));
        for (const b of lb.buildings) for (const o of b.outlets) expect(light.windows.pools!.shareOf(o.key)).toBe(b.lit ? 1 : 0);
      } else expect(light.windows.pools, what).toBeNull();
      expect(light.lastKeys.lights.some((k) => k.startsWith('building:'))).toBe(false);
    }
  });

  it("no window or yard light falls on a building's own ground, or any building's: only a roof light, on its own roof; each window's foot lit", async () => {
    await at('full');
    const w = city();
    // Eight chunks of the city held, to find roof lights.
    w.terrain.ensure(0, 8 * 16 * 16 - 1);
    const lb = placed(w);
    const light = battleLight(w);
    const roofs: Outlet[] = lb.buildings.filter((b) => b.lit).flatMap((b) => b.outlets.filter((o) => o.sort === 'roof'));
    const onRoof = (x: number, y: number) => roofs.some(({ clip: c }) => x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1);
    let [looked, lit, roofLit] = [0, 0, 0];
    // The view at the hull and every 160 px up those chunks (the hull moved, the sim not stepped).
    const start = w.behemoth.x;
    for (let ahead = 0; ahead <= 1600; ahead += 160) {
      w.behemoth.x = start + ahead;
      settle(light, w, lb, 2);
      const pools = light.windows.pools!;
      const inView = (y: number) => y >= pools.y0 && y < pools.y0 + pools.h;
      for (const b of [...lb.found.values()].flat()) {
        for (const [c, r] of b.tiles) {
          for (let y = -(c + 1) * 16; y < -c * 16; y++) {
            if (!inView(y)) continue;
            for (let x = r * 16; x < r * 16 + 16; x++) {
              looked++;
              const v = pools.at(x + 0.5, y + 0.5).light;
              if (v[0] + v[1] + v[2] <= 0) continue;
              expect(onRoof(x, y), `${b.key} lit at ${x},${y}`).toBe(true);
              roofLit++;
            }
          }
        }
      }
      for (const b of lb.buildings)
        for (const o of b.outlets) {
          if (!b.lit || o.sort === 'roof' || !inView(o.y)) continue;
          expect(pools.at(o.x, o.y).light[0], o.key).toBeGreaterThan(0);
          lit++;
        }
    }
    expect(looked).toBeGreaterThan(20_000);
    expect(lit).toBeGreaterThan(30);
    expect(roofs.length).toBeGreaterThan(0);
    expect(roofLit).toBeGreaterThan(0);
  });
});

describe('the lever and ?lamps=', () => {
  it('off by night puts out the buildings alone, through the fade; on by day lights them; as battle is as no lever', async () => {
    await at('full');
    const run = (time: BattleLight['time'], lever: 'battle' | 'on' | 'off' | null) => {
      const w = city(time === 'night' ? 'night' : null);
      const lb = placed(w);
      const light = battleLight(w, time);
      settle(light, w, lb);
      if (lever) light.lamps.levers.building = lever;
      const shown: number[] = [];
      for (let i = 0; i < 30; i++) {
        frame(light, w, lb);
        shown.push(light.windows.shown);
      }
      return { shown, rest: light.lastKeys.lights, lights: light.last!.lights, pools: light.windows.pools?.size ?? 0, street: light.streets.shown, want: outletsLit(lb) };
    };
    const plain = run('night', null);
    const off = run('night', 'off');
    expect(plain.pools).toBe(plain.want);
    expect(off.pools).toBe(0);
    expect(off.shown.slice(0, 3).every((v) => v > 0 && v < 1)).toBe(true);
    for (let i = 1; i < off.shown.length; i++) expect(off.shown[i - 1]! - off.shown[i]!).toBeLessThanOrEqual(DT / LIGHT.fade.seconds + 1e-9);
    // No other kind touched.
    expect(off.rest).toEqual(plain.rest);
    expect(off.lights).toEqual(plain.lights);
    expect(run('night', 'battle')).toEqual(plain);
    // On by day: lit, eased in; the rest as the day has them.
    const day = run('noon', null);
    const on = run('noon', 'on');
    expect(day.pools).toBe(0);
    expect(on.pools).toBe(on.want);
    expect(on.shown[0]).toBeGreaterThan(0);
    expect(on.shown[0]).toBeLessThan(1);
    expect(on.rest).toEqual(day.rest);
  });

  it('?lamps=building:off opens a night battle with them out from its first frame; building:on, by day lit', async () => {
    for (const [search, time, lit] of [
      ['?lamps=building:off', 'night', false],
      ['?lamps=building:on', 'noon', true],
    ] as const) {
      vi.resetModules();
      // The battle's light is handed the lamps of that address's setup, as the battle scene hands them: it reads no address.
      const { lamps, sun } = pageSetup(new URLSearchParams(search)).values;
      const { BattleLight: Fresh } = await import('../../src/render/light/pilot');
      const fresh = await import('../../src/render/light/lightSwitch');
      const pilot = { look: 'soft', layer: { render: () => {} } } as unknown as LightPilot;
      await fresh.startLight('full', async () => ({ makeLight: () => pilot }));
      const w = city(time === 'night' ? 'night' : null);
      const lb = placed(w);
      standInImageData();
      const light = new Fresh(pilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w, { lamps, sun });
      light.time = time;
      const [x0, y0] = corner(w);
      light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, buildings: lb });
      expect(light.windows.shown, search).toBe(lit ? 1 : 0);
      expect((light.windows.pools?.size ?? 0) > 0, search).toBe(lit);
    }
    vi.resetModules();
  });
});

describe('a building put out falls, all its pools together, over its stated time', () => {
  /** Two lit buildings as a plain list, the battle's seam: one put out by hand. */
  class Two implements BuildingLamps {
    buildings: LitBuilding[];
    version = 0;
    constructor(w: World) {
      const [x, y] = [viewX(w.behemoth.x, w.behemoth.y), viewY(w.behemoth.x) - 120];
      const one = (k: number): LitBuilding => {
        const [x0, y0] = [Math.floor(x) - 60 + 80 * k, Math.floor(y)];
        const outlet = (i: number): Outlet => ({ key: `building:${k}:${i}`, sort: 'wall', x: x0 + 6.5 + 16 * i, y: y0 + 32.5, clip: { x0: x0 - 8, y0: y0 + 32, x1: x0 + 40, y1: y0 + 60 } });
        return { key: `building:${k}`, lantern: false, outlets: [outlet(0), outlet(1)], lit: true };
      };
      this.buildings = [one(0), one(1)];
    }
    out(k: number): void {
      this.buildings = this.buildings.map((b, i) => (i === k ? { ...b, lit: false } : b));
      this.version++;
    }
  }

  it('by no more than a frame\'s share of the fall a frame, never in one frame, and stays out; the other building as it was', async () => {
    await at('full');
    const w = city();
    const two = new Two(w);
    const light = battleLight(w);
    settle(light, w, two);
    const pools = light.windows.pools!;
    const [a, b] = two.buildings.map((x) => x.outlets.map((o) => o.key));
    expect([...a!, ...b!].map((k) => pools.shareOf(k))).toEqual([1, 1, 1, 1]);
    two.out(0);
    let was = 1;
    let frames = 0;
    for (; frames < 60; frames++) {
      frame(light, w, two);
      const now = pools.shareOf(a![0]!);
      expect(pools.shareOf(a![1]!)).toBe(now);
      expect(b!.map((k) => pools.shareOf(k))).toEqual([1, 1]);
      expect(now).toBeLessThanOrEqual(was);
      expect(was - now).toBeLessThanOrEqual(DT / B.fall + 1e-9);
      was = now;
      if (now <= 0) break;
    }
    expect(frames).toBeGreaterThanOrEqual(Math.floor(B.fall / DT) - 2);
    expect(frames).toBeLessThan(60);
    settle(light, w, two);
    expect(pools.size).toBe(2);
    expect(pools.at(two.buildings[0]!.outlets[0]!.x, two.buildings[0]!.outlets[0]!.y).light).toEqual([0, 0, 0]);
  });
});

describe('at low, at off', () => {
  it('at low the same pools, the same bytes', async () => {
    const bytes = async (quality: 'full' | 'low') => {
      await at(quality);
      const w = city();
      const lb = placed(w);
      const light = battleLight(w);
      settle(light, w, lb);
      return Array.from(light.windows.pools!.bytes);
    };
    const full = await bytes('full');
    expect(await bytes('low')).toEqual(full);
  });

  it('at off nothing of them is worked', async () => {
    await at('off');
    const w = city();
    const lb = placed(w);
    const light = battleLight(w);
    const stepped = vi.spyOn(light.windows, 'step');
    for (let i = 0; i < 10; i++) light.update(DT, w, { ...NOTHING_DRAWN, buildings: lb });
    expect(stepped).not.toHaveBeenCalled();
    expect(light.windows.pools).toBeNull();
  });
});

function bytesHash(b: ArrayLike<number>): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
function textHash(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

describe('every light handed, and the streetlights\' pools, are the same with the buildings as without', () => {
  /**
   * The night city driven 30 s by the attract bot, its posts and buildings placed and put out beside the
   * sim and handed to the light, the buildings' lever at `lever` (`none`: no buildings placed or handed
   * at all, the streetlights alone): a hash run over every frame's lights handed (keys, lights, lines,
   * casters), the streetlights' pool picture every 10 s, and the buildings'.
   */
  async function driven(quality: 'full' | 'low', lever: 'battle' | 'off' | 'none') {
    await at(quality);
    const w = city();
    const posts = new StreetPosts(w.terrain);
    const buildings = lever === 'none' ? null : new LitBuildings(w.terrain, posts.ground);
    const light = battleLight(w);
    if (lever !== 'none') light.lamps.levers.building = lever;
    let handed = '';
    let [most, building] = [0, false];
    const streets: string[] = [];
    const windows: string[] = [];
    for (let i = 0; i < 30 * 60; i++) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      buildings?.step(w);
      w.events.length = 0;
      light.lights.step(DT);
      frame(light, w, null, { street: posts, buildings });
      building ||= handedAny(light);
      handed = textHash(handed + JSON.stringify([light.lastKeys, light.last!.lights, light.last!.lines, light.last!.casters]));
      most = Math.max(most, light.windows.pools?.size ?? 0);
      if ((i + 1) % 600 === 0) {
        streets.push(bytesHash(light.streets.pools!.bytes));
        windows.push(light.windows.pools ? bytesHash(light.windows.pools.bytes) : '-');
      }
    }
    return { handed, streets: streets.join(','), windows: windows.join(','), most, building };
  }

  it('frame for frame at full and at low, lit and with the lever off, as with no buildings at all, run beside them; and the same battle the same twice', async () => {
    // Compared with the drive with the streetlights alone in this test, never a hash written down: the deploy's x64 runner plays a long seeded battle differently from an arm64 Mac.
    for (const quality of ['full', 'low'] as const) {
      const none = await driven(quality, 'none');
      expect(none.most).toBe(0);
      expect(none.building).toBe(false);
      const lit = await driven(quality, 'battle');
      expect(lit.most, quality).toBeGreaterThan(20);
      expect(lit.building).toBe(false);
      expect(lit.handed, quality).toBe(none.handed);
      expect(lit.streets, quality).toBe(none.streets);
      const off = await driven(quality, 'off');
      expect(off.most).toBe(0);
      expect(off.building).toBe(false);
      expect(off.handed, quality).toBe(none.handed);
      expect(off.streets, quality).toBe(none.streets);
      if (quality === 'full') expect((await driven('full', 'battle')).windows).toBe(lit.windows);
    }
  }, 240_000);
});
