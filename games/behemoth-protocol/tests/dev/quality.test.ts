import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { shadowCasters, type OpenFrame } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { keepOutside, lightPilot, lightQuality, outsideKey, setLightQuality, startLight } from '../../src/render/lightSwitch';
import { TILE } from '../../src/render/tileFrames';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The light's quality as the page stands at it (SPEC §11.5 "Slow machines and old browsers"; render/lightSwitch.ts): full, low, off, and off by itself without WebGL2. */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** The pilot's own code, as main.ts fetches it. */
const load = () => import('../../src/render/light/pilot');
/** A pilot that stands in for one a browser with WebGL2 makes: the layer keeps what it was handed. */
const standIn = () => ({ look: 'soft', layer: { render: () => {} } }) as unknown as LightPilot;
const withPilot = async (quality: 'full' | 'low') => startLight(quality, async () => ({ makeLight: standIn }));

/** A browser with no WebGL2: every canvas gives no context. */
function noWebgl2(): void {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
}

afterEach(() => vi.unstubAllGlobals());

describe('the page at its quality (startLight, as main.ts starts it)', () => {
  it('at full and at low there is a pilot, and the page is at what was asked', async () => {
    await withPilot('full');
    expect(lightQuality()).toBe('full');
    expect(lightPilot()).not.toBeNull();
    await withPilot('low');
    expect(lightQuality()).toBe('low');
  });

  it("at off nothing of the pilot's code is fetched, and there is no pilot", async () => {
    await withPilot('full');
    const fetched = vi.fn(load);
    await startLight('off', fetched);
    expect(fetched).not.toHaveBeenCalled();
    expect(lightPilot()).toBeNull();
    expect(lightQuality()).toBe('off');
  });

  it('a browser without WebGL2 (the layer gives none) is at off by itself, with no error, at whatever was asked', async () => {
    noWebgl2();
    for (const asked of ['full', 'low'] as const) {
      await expect(startLight(asked, load)).resolves.toBeUndefined();
      expect(lightPilot(), asked).toBeNull();
      expect(lightQuality(), asked).toBe('off');
    }
  });

  it("without WebGL2 a battle's setup goes as the game's at off: no pilot to give it a light, and its world steps", async () => {
    noWebgl2();
    await startLight('full', load);
    // What TopDownBattleScene asks while it sets a battle up (`create`): the swap and the battle's light come from the pilot, and there is none.
    const w = nightBattle();
    expect(lightPilot()?.battle({} as Phaser.Scene, battleLayout(RESOLUTION, TILE), w) ?? null).toBeNull();
    // And what the weather asks to set the night's veil: the light is not worked.
    expect(lightQuality()).toBe('off');
    for (let i = 0; i < 120; i++) stepWorld(w, demoCommand(w));
    expect(w.tick).toBe(120);
  });

  it("the dev console's lever moves full and low live, and leaves a page at off at off", async () => {
    await withPilot('full');
    setLightQuality('low');
    expect(lightQuality()).toBe('low');
    setLightQuality('full');
    expect(lightQuality()).toBe('full');
    await startLight('off', load);
    setLightQuality('low');
    expect(lightQuality()).toBe('off');
  });
});

/** The pilot battle's ground by night, its standard bot driving: the hull's lamps lit, the headlights of what drives. */
function nightBattle(): World {
  return createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'night' });
}

/** A battle's light with the pilot standing in, its time set by hand. */
function battleLight(w: World, time: BattleLight['time']): BattleLight {
  // The picture of heights is an ImageData, which Node has not got.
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
  const scene = { textures: { exists: () => false } } as unknown as Phaser.Scene;
  const light = new BattleLight(standIn(), scene, battleLayout(RESOLUTION, TILE), w);
  light.time = time;
  return light;
}

/** What the layer is handed for one frame at a quality. */
async function frameAt(quality: 'full' | 'low', w: World, blasts: number): Promise<OpenFrame> {
  await withPilot(quality);
  const light = battleLight(w, 'night');
  const b = w.behemoth;
  for (let i = 0; i < blasts; i++) light.lights.blast(b.x + 60 + 20 * i, b.y + 30, 12, 0.4);
  light.light(0, 0, w);
  return light.last!;
}

describe('low: the same look and the same lights, fewer of them throwing shadows', () => {
  /** A clear battle under the moon (`?sun=night`): no sight limit, so every vehicle's lamps are lit. */
  const moonlit = () => {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth });
    w.encounter.off = true;
    const b = w.behemoth;
    for (let i = 0; i < 4; i++) spawnEnemy(w, 'lightTank', b.x + 80 + 30 * i, b.y - 40 + 25 * i);
    return w;
  };
  const throwing = (f: OpenFrame) => shadowCasters([...f.lights!, ...f.lines!], f.casters).filter(Boolean).length;
  /** The headlights that throw shadows: the short spots (the hull's three reach far further). */
  const headlightShadows = (f: OpenFrame) => f.lights!.filter((l) => l.spot && l.reach === LIGHT.headlights.reach && l.shadows).length;
  /** The frame with the shadows' say taken out: every other number. */
  const rest = (f: OpenFrame) => ({ ...f, casters: 0, lights: f.lights!.map((l) => ({ ...l, shadows: false })), lines: f.lines!.map((l) => ({ ...l, shadows: false })) });

  it('its number is fewer than full\'s', () => {
    expect(LIGHT.lowCasters).toBeGreaterThan(0);
    expect(LIGHT.lowCasters).toBeLessThan(LIGHT.casters);
  });

  for (const blasts of [0, 2]) {
    it(`fewer lights throw shadows than at full, every other number handed to the layer the same (${blasts} blasts by night)`, async () => {
      const full = await frameAt('full', moonlit(), blasts);
      const low = await frameAt('low', moonlit(), blasts);
      expect(full.casters).toBe(LIGHT.casters);
      expect(low.casters).toBe(LIGHT.lowCasters);
      expect(full.lights!.length).toBe(3 + 8 + blasts);
      expect(throwing(low)).toBeLessThan(throwing(full));
      expect(throwing(low)).toBe(LIGHT.lowCasters);
      expect(rest(low)).toEqual(rest(full));
    });
  }

  it("the headlights' share of shadows follows the quality: what is left of its number after the hull's lamps and the blasts", async () => {
    const share = (casters: number, blasts: number) => Math.max(0, Math.min(8, casters - 3 - blasts));
    for (const blasts of [0, 1, 2]) {
      expect(headlightShadows(await frameAt('full', moonlit(), blasts)), `full, ${blasts} blasts`).toBe(share(LIGHT.casters, blasts));
      expect(headlightShadows(await frameAt('low', moonlit(), blasts)), `low, ${blasts} blasts`).toBe(share(LIGHT.lowCasters, blasts));
    }
    // And they follow the number as the Tweaks change it, live.
    const was = LIGHT.lowCasters;
    try {
      (LIGHT as { lowCasters: number }).lowCasters = 6;
      expect(headlightShadows(await frameAt('low', moonlit(), 0))).toBe(3);
    } finally {
      (LIGHT as { lowCasters: number }).lowCasters = was;
    }
  });
});

describe('the sim is untouched by the quality', () => {
  /** The battle's world stepped 15 s with the light worked every step at `quality` (none at off): a hash of what the sim holds, and the most lights the layer was handed in a frame. */
  async function played(quality: 'full' | 'low' | 'off'): Promise<{ hash: string; most: number }> {
    if (quality === 'off') await startLight('off', load);
    else await withPilot(quality);
    const w = nightBattle();
    const b = w.behemoth;
    // The pilot battle's spawn (`spawn=lightTank:2,infantry:3`), close, so there are flashes and headlights to light.
    for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 110, b.y - 30 + 60 * i);
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'infantry', b.x + 90, b.y - 40 + 40 * i);
    const light = quality === 'off' ? null : battleLight(w, 'night');
    let most = 0;
    for (let i = 0; i < 900; i++) {
      stepWorld(w, demoCommand(w));
      light?.light(0, 0, w);
      most = Math.max(most, light?.last?.lights?.length ?? 0);
    }
    const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.vx, b.vy, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp, e.heading]), w.projectiles.length]));
    return { hash, most };
  }

  it('the same seeded battle gives the same state hash at full, low, and off', async () => {
    const off = await played('off');
    const full = await played('full');
    // The light had something to work: the hull's three lamps and more (headlights, flashes, blasts).
    expect(full.most).toBeGreaterThan(3);
    expect(full.hash).toBe(off.hash);
    expect((await played('low')).hash).toBe(off.hash);
  }, 60_000);
});

describe('the screens outside the battle keep their own pictures (keepOutside, outsideKey)', () => {
  /** A texture manager holding canvases by key, as Phaser's does for the boot's textures. */
  function textures() {
    const made = new Map<string, { canvas: { width: number; height: number }; drawn: unknown[]; frames: Map<string, number[]> }>();
    const make = (key: string, width: number, height: number) => {
      const tex = { canvas: { width, height }, drawn: [] as unknown[], frames: new Map<string, number[]>() };
      made.set(key, tex);
      return {
        getContext: () => ({ drawImage: (source: unknown) => tex.drawn.push(source) }),
        add: (name: string, _source: number, x: number, y: number, w: number, h: number) => tex.frames.set(name, [x, y, w, h]),
        refresh: () => {},
      };
    };
    const manager = {
      exists: (key: string) => made.has(key),
      get: (key: string) => {
        const tex = made.get(key)!;
        return { getSourceImage: () => tex.canvas, getFrameNames: () => [...tex.frames.keys()], get: (name: string) => ({ cutX: tex.frames.get(name)![0], cutY: tex.frames.get(name)![1], cutWidth: tex.frames.get(name)![2], cutHeight: tex.frames.get(name)![3] }) };
      },
      createCanvas: make,
    };
    return { made, make, manager: manager as unknown as Phaser.Textures.TextureManager };
  }

  it('each boot texture the light takes is copied as it was, frames and all, once, and the record draws the copy; one it leaves alone is drawn as it is', () => {
    const { made, make, manager } = textures();
    make('lt_body', 18, 12);
    const tread = make('bh_tread', 64, 44);
    for (let i = 0; i < 4; i++) tread.add(String(i), 0, 0, 11 * i, 64, 11);
    make('mine_ring', 8, 8);
    keepOutside(manager, ['lt_body', 'bh_tread', 'nothing_made']);
    keepOutside(manager, ['lt_body', 'bh_tread']);
    expect(outsideKey(manager, 'lt_body')).toBe('lt_body~outside');
    expect(outsideKey(manager, 'bh_tread')).toBe('bh_tread~outside');
    expect(outsideKey(manager, 'mine_ring')).toBe('mine_ring');
    const copy = made.get('bh_tread~outside')!;
    expect(copy.canvas).toEqual({ width: 64, height: 44 });
    expect(copy.drawn).toEqual([made.get('bh_tread')!.canvas]);
    expect([...copy.frames]).toEqual([...made.get('bh_tread')!.frames]);
    expect(made.get('lt_body~outside')!.drawn.length).toBe(1);
    expect(made.has('nothing_made~outside')).toBe(false);
  });

  it('at off nothing is copied, and every screen draws the key itself', () => {
    const { make, manager } = textures();
    make('lt_body', 18, 12);
    expect(outsideKey(manager, 'lt_body')).toBe('lt_body');
  });
});
