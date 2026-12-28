import Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { shadowCasters, type OpenFrame } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { Interp } from '../../src/render/interp';
import { BattleLight, LightPilot } from '../../src/render/light/pilot';
import { BASE_FRAME, litOverlays, litOwnSheets, litSheet, makeLitSet, type LitPicture, type LitSet } from '../../src/render/lit';
import { hashOf, oldArt, oldSheets, type OldTexture } from '../../src/render/lit/old';
import { pictureOnce, setOnce, sheetOnce } from '../../src/render/lit/once';
import { keepOutside, lightPilot, lightQuality, outsideKey, setLightQuality, startLight } from '../../src/render/light/lightSwitch';
import { LOOKS } from '../../src/render/looks';
import { TILE } from '../../src/render/views/tileFrames';
import { WeatherView } from '../../src/render/effects/weatherView';
import { devFire, devSmoke } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The light's quality as the page stands at it (SPEC §11.5 "Slow machines and old browsers"; render/light/lightSwitch.ts): full, low, off, and off by itself without WebGL2. */

// The pilot is Phaser code; nothing here draws. The weather's view makes images of its own: anything asked of one gives it back.
vi.mock('phaser', () => {
  class Image {
    constructor() {
      const anything: unknown = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
      return anything as Image;
    }
  }
  return { default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } };
});

/** The pilot's own code, as main.ts fetches it. */
const load = () => import('../../src/render/light/pilot');
/** A pilot that stands in for one a browser with WebGL2 makes: the layer keeps what it was handed. */
const standIn = () => ({ look: 'soft', layer: { render: () => {} } }) as unknown as LightPilot;
const withPilot = async (quality: 'full' | 'low') => startLight(quality, async () => ({ makeLight: standIn }));

/** A browser with no WebGL2: every canvas gives no context. */
function noWebgl2(): void {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
}

/** Two real pilots, made once (each makes the whole lit set and its once-lit set): one with a stand-in light layer, one without (at off). */
let pilots: { lit: LightPilot; dark: LightPilot } | null = null;
/** The page started at `quality` with a real pilot: its light layer stood in for where the light is worked. */
async function withLitPilot(quality: 'full' | 'low' | 'off'): Promise<LightPilot> {
  pilots ??= { lit: new LightPilot({} as HTMLCanvasElement, { render: () => {} } as never), dark: new LightPilot({} as HTMLCanvasElement, null) };
  const pilot = quality === 'off' ? pilots.dark : pilots.lit;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
  return pilot;
}

let once: LitSet | null = null;
/** The boot set lit once, as the pilot makes it. */
const onceSet = (): LitSet => (once ??= setOnce(makeLitSet(), litOverlays()));
const bytes = (p: LitPicture): string => hashOf(p.rgba);

/** Node has no ImageData: one that holds what it is made from (a size, or pixels and their size). */
function standInImageData(): void {
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(a: number | Uint8ClampedArray, b: number, c?: number) {
        [this.data, this.width, this.height] = typeof a === 'number' ? [new Uint8ClampedArray(a * b * 4), a, b] : [a, b, c!];
      }
    },
  );
}

/** A canvas texture as the pilot and `keepOutside` read and write one: its pixels and frames. */
class Tex extends (Phaser.Textures.CanvasTexture as unknown as new () => object) {
  readonly frames = new Map<string, { name: string; cutX: number; cutY: number; cutWidth: number; cutHeight: number }>();
  readonly data: Uint8ClampedArray;
  constructor(
    readonly key: string,
    readonly width: number,
    readonly height: number,
  ) {
    super();
    this.data = new Uint8ClampedArray(width * height * 4);
    this.add(BASE_FRAME, 0, 0, 0, width, height);
  }
  add(name: string | number, _source: number, x: number, y: number, w: number, h: number) {
    const frame = { name: String(name), cutX: x, cutY: y, cutWidth: w, cutHeight: h };
    this.frames.set(String(name), frame);
    return frame;
  }
  has = (name: string | number) => this.frames.has(String(name));
  get = (name: string | number = BASE_FRAME) => this.frames.get(String(name))!;
  getFrameNames = () => [...this.frames.keys()].filter((n) => n !== BASE_FRAME);
  getSourceImage = () => this;
  getContext = () => ({
    putImageData: (img: { width: number; height: number; data: Uint8ClampedArray }, x: number, y: number) => {
      for (let j = 0; j < img.height; j++) this.data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), ((y + j) * this.width + x) * 4);
    },
    drawImage: (source: Tex) => this.data.set(source.data),
  });
  refresh = () => this;
}

/** The temperate spring battle's two terrain sheets, by key. */
const SHEETS = ['tiles_temperate_spring', 'clumps_temperate_spring'] as const;
const oldSheetOf = (key: string): OldTexture => oldSheets('temperate', LOOKS.temperate[0]!)[key.startsWith('tiles') ? 'tiles' : 'clumps'];

/** A page's textures as a battle has them before the light's pictures go in: every texture the boot makes, and a temperate spring battle's two sheets, in the old art. */
function battleTextures() {
  standInImageData();
  const made = new Map<string, Tex>();
  const make = (key: string, w: number, h: number) => {
    const tex = new Tex(key, w, h);
    made.set(key, tex);
    return tex;
  };
  const from = (key: string, old: OldTexture) => {
    const tex = make(key, old.w, old.h);
    tex.data.set(old.rgba);
    for (const [name, f] of old.frames) tex.add(name, 0, f.x, f.y, f.w, f.h);
  };
  for (const [key, old] of oldArt()) from(key, old);
  for (const key of SHEETS) from(key, oldSheetOf(key));
  const manager = { exists: (key: string) => made.has(key), get: (key: string) => made.get(key)!, createCanvas: make } as unknown as Phaser.Textures.TextureManager;
  /** A frame's pixels as the texture holds them now. */
  const pixels = (key: string, frame: string = BASE_FRAME): string => {
    const tex = made.get(key)!;
    const f = tex.get(frame);
    const out = new Uint8ClampedArray(f.cutWidth * f.cutHeight * 4);
    for (let j = 0; j < f.cutHeight; j++) out.set(tex.data.subarray(((f.cutY + j) * tex.width + f.cutX) * 4, ((f.cutY + j) * tex.width + f.cutX + f.cutWidth) * 4), j * f.cutWidth * 4);
    return hashOf(out);
  };
  return { manager, pixels };
}

/** What the battle's veil or haze (render/effects/weatherView.ts) draws in a frame at the page's quality, on a scene that draws nothing: how dark each fill, and how many holes are erased in it. */
function veilDrawn(w: World): { fills: number[]; holes: number } {
  const fills: number[] = [];
  let holes = 0;
  // A scene, its textures, its camera, and every game object it makes: anything asked of one gives it back; a number of it is 0.
  const anything: unknown = new Proxy(function () {}, {
    get: (_, key) =>
      key === Symbol.toPrimitive
        ? () => 0
        : key === 'fill'
          ? (_color: number, alpha: number) => (fills.push(alpha), anything)
          : key === 'erase'
            ? (images: unknown[]) => ((holes += images.length), anything)
            : anything,
    apply: () => anything,
  });
  const view = WeatherView.create(anything as Phaser.Scene, battleLayout(RESOLUTION, TILE), w)!;
  view.update(w, new Interp(), anything as Phaser.Cameras.Scene2D.Camera, 1 / 60);
  return { fills, holes };
}

/** How dark the night's veil is drawn over a battle at the page's quality. */
const veilOf = (w: World): number | undefined => veilDrawn(w).fills[0];

afterEach(() => vi.unstubAllGlobals());

describe('the page at its quality (startLight, as main.ts starts it)', () => {
  it('at full and at low there is a pilot, and the page is at what was asked', async () => {
    await withPilot('full');
    expect(lightQuality()).toBe('full');
    expect(lightPilot()).not.toBeNull();
    await withPilot('low');
    expect(lightQuality()).toBe('low');
  });

  it("at off the pilot's code is fetched and made, with its pictures and no light layer: none is asked for", async () => {
    const canvas = { getContext: vi.fn(() => null) };
    vi.stubGlobal('document', { createElement: () => canvas });
    const fetched = vi.fn(load);
    await startLight('off', fetched);
    expect(fetched).toHaveBeenCalledOnce();
    expect(lightPilot()).not.toBeNull();
    expect(lightPilot()!.layer).toBeNull();
    expect(canvas.getContext).not.toHaveBeenCalled();
    expect(lightQuality()).toBe('off');
  }, 20_000);

  it('a browser without WebGL2 (the layer gives none) is at off by itself, with no error, at whatever was asked', async () => {
    noWebgl2();
    for (const asked of ['full', 'low'] as const) {
      await expect(startLight(asked, load)).resolves.toBeUndefined();
      expect(lightPilot(), asked).not.toBeNull();
      expect(lightPilot()!.layer, asked).toBeNull();
      expect(lightQuality(), asked).toBe('off');
    }
  }, 20_000);

  it("without WebGL2 a battle's setup goes as at off: the pictures lit once under the battle's keys, its light idle, the veil at its old strength, and its world steps", async () => {
    noWebgl2();
    await startLight('full', load);
    const pilot = lightPilot()!;
    const { manager, pixels } = battleTextures();
    // What BootScene and TopDownBattleScene ask while they set a battle up (`create`): the swap, and the battle's light.
    keepOutside(manager, pilot.bootKeys());
    pilot.swap(manager);
    expect(pixels('lt_body')).toBe(bytes(onceSet().get('lt_body')!.get(BASE_FRAME)!));
    const w = nightBattle();
    standInImageData();
    const light = pilot.battle({ textures: { exists: () => false } } as unknown as Phaser.Scene, battleLayout(RESOLUTION, TILE), w);
    // At off it works nothing a frame: nothing is handed to a layer, and nothing throws a shadow up the field past the view.
    for (let i = 0; i < 120; i++) {
      stepWorld(w, demoCommand(w));
      light.update(1 / 60, w);
    }
    expect(light.last).toBeNull();
    expect(light.reach).toBe(0);
    expect(w.tick).toBe(120);
    // And the night's veil is the game's without the light, with its holes.
    expect(veilOf(w)).toBe(0.8);
    // The lever asks for the light: there is no WebGL2 to work it with, and the page stays at off.
    expect(setLightQuality('full', manager)).toBe('off');
    expect(pixels('lt_body')).toBe(bytes(onceSet().get('lt_body')!.get(BASE_FRAME)!));
  }, 20_000);

  it('by night with the light worked no veil is drawn and nothing of it worked; raised in the Tweaks it is back over the moonlight with its pool of sight and its holes; at off it is the old one', async () => {
    expect(LIGHT.veil).toBe(0);
    // A unit that has just fired, for a hole of its own beside the hull's pool of sight.
    const fired = () => {
      const w = nightBattle();
      const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 120, w.behemoth.y);
      e.hidden = false;
      e.exposed = 2;
      return w;
    };
    for (const quality of ['full', 'low'] as const) {
      await withPilot(quality);
      expect(veilDrawn(fired()), quality).toEqual({ fills: [], holes: 0 });
      try {
        (LIGHT as { veil: number }).veil = 0.4;
        expect(veilDrawn(fired()), `${quality}, raised`).toEqual({ fills: [0.4], holes: 2 });
      } finally {
        (LIGHT as { veil: number }).veil = 0;
      }
    }
    vi.stubGlobal('document', { createElement: () => ({}) });
    await startLight('off', load);
    expect(veilDrawn(fired())).toEqual({ fills: [0.8], holes: 2 });
  }, 20_000);

  it("a storm's haze and its sight hole are drawn the same at full, low, and off with LIGHT.storm.haze at its start, and thinner at full and low when it is lowered", async () => {
    const storm = () => {
      const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'storm' });
      w.condition!.squall = 0.7;
      return w;
    };
    expect(LIGHT.storm.haze).toBe(1);
    await withPilot('full');
    const full = veilDrawn(storm());
    expect(full.fills[0]).toBeGreaterThan(0);
    expect(full.holes).toBe(1);
    await withPilot('low');
    expect(veilDrawn(storm())).toEqual(full);
    vi.stubGlobal('document', { createElement: () => ({}) });
    await startLight('off', load);
    expect(veilDrawn(storm())).toEqual(full);
    // Thinned in the Tweaks: thinner where the light is worked, its sight hole still cut; at off as before.
    try {
      (LIGHT.storm as { haze: number }).haze = 0.5;
      expect(veilDrawn(storm())).toEqual(full);
      for (const quality of ['full', 'low'] as const) {
        await withPilot(quality);
        const thin = veilDrawn(storm());
        expect(thin.fills[0]).toBeCloseTo(full.fills[0]! * 0.5, 9);
        expect(thin.holes).toBe(1);
      }
    } finally {
      (LIGHT.storm as { haze: number }).haze = 1;
    }
  }, 20_000);

  it("the dev console's lever moves full, low, and off live; off and back puts the other pictures in", async () => {
    const pilot = await withLitPilot('full');
    const { manager, pixels } = battleTextures();
    keepOutside(manager, pilot.bootKeys());
    pilot.swap(manager);
    expect(setLightQuality('low', manager)).toBe('low');
    expect(lightQuality()).toBe('low');
    expect(pixels('lt_body')).toBe(bytes(makeLitSet().get('lt_body')!.get(BASE_FRAME)!));
    expect(setLightQuality('off', manager)).toBe('off');
    expect(lightQuality()).toBe('off');
    expect(pixels('lt_body')).toBe(bytes(onceSet().get('lt_body')!.get(BASE_FRAME)!));
    expect(setLightQuality('full', manager)).toBe('full');
    expect(pixels('lt_body')).toBe(bytes(makeLitSet().get('lt_body')!.get(BASE_FRAME)!));
  }, 20_000);
});

/** The pilot battle's ground by night, its standard bot driving: the hull's lamps lit, the headlights of what drives. */
function nightBattle(): World {
  return createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'night' });
}

/** A battle's light with the pilot standing in, its time set by hand. */
function battleLight(w: World, time: BattleLight['time']): BattleLight {
  // The picture of heights is an ImageData, which Node has not got.
  standInImageData();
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
  async function played(quality: 'full' | 'low' | 'off', alight = false): Promise<{ hash: string; most: number }> {
    if (quality === 'off') {
      // The pilot is made at off too (it makes no layer, and asks the canvas nothing).
      vi.stubGlobal('document', { createElement: () => ({}) });
      await startLight('off', load);
    }
    else await withPilot(quality);
    const w = nightBattle();
    const b = w.behemoth;
    // The pilot battle's spawn (`spawn=lightTank:2,infantry:3`), close, so there are flashes and headlights to light.
    for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 110, b.y - 30 + 60 * i);
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'infantry', b.x + 90, b.y - 40 + 40 * i);
    // And, asked for, a fire and thick smoke ahead (section 5's night and smoke).
    if (alight) {
      devFire(w);
      devSmoke(w);
    }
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

  /**
   * A thunderstorm battle (seed 11, temperate, the Class II, the demo bot, two light tanks and three infantry close) played
   * 60 s, through two squalls and four strikes, with the light worked every step at `quality` (none at off) and each
   * strike handed to it as the battle scene hands it: a hash of what the sim holds, and how many strikes the light was handed.
   */
  async function stormPlayed(quality: 'full' | 'low' | 'off'): Promise<{ hash: string; strikes: number }> {
    if (quality === 'off') {
      vi.stubGlobal('document', { createElement: () => ({}) });
      await startLight('off', load);
    } else await withPilot(quality);
    const opts = { frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate' as const, approach: null }, condition: 'thunderstorm' as const };
    // The mix as it was when the hash was written down: without the Hedgehog and the Scorcher, added after.
    const { hedgehog: _h, scorcher: _s, ...mix } = createWorld(opts).mix;
    const w = createWorld({ ...opts, mix });
    const b = w.behemoth;
    for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 110, b.y - 30 + 60 * i);
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'infantry', b.x + 90, b.y - 40 + 40 * i);
    const light = quality === 'off' ? null : battleLight(w, 'noon');
    let strikes = 0;
    for (let i = 0; i < 60 * 60; i++) {
      stepWorld(w, demoCommand(w));
      for (const ev of w.events) if (ev.type === 'lightning') (light?.lights.strike(ev.points), strikes++);
      w.events.length = 0;
      light?.lights.step(1 / 60);
      light?.light(0, 0, w, 1 / 60);
    }
    const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.vx, b.vy, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp, e.heading]), w.projectiles.length]));
    return { hash, strikes };
  }

  it('a thunderstorm battle gives the same state hash at full, low, and off, the one it gave before storms were made of light', async () => {
    // Written down before section 6's first edit to src/ (Dec 21), with no lever pulled and no ?squall.
    const BEFORE = 'e5a1abb0';
    const off = await stormPlayed('off');
    expect(off.strikes).toBe(4);
    expect(off.hash).toBe(BEFORE);
    expect((await stormPlayed('full')).hash).toBe(BEFORE);
    expect((await stormPlayed('low')).hash).toBe(BEFORE);
  }, 60_000);

  it('a night battle with fires and thick smoke gives the same state hash at full, low, and off', async () => {
    const off = await played('off', true);
    const full = await played('full', true);
    expect(full.most).toBeGreaterThan(3);
    expect(full.hash).toBe(off.hash);
    expect((await played('low', true)).hash).toBe(off.hash);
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

});

describe('the pictures lit once: what off draws, and what the screens outside the battle show', () => {
  /** Every boot key's every frame and both terrain sheets of a biome and look, as the textures hold them, as one string. */
  const shot = (pixels: (key: string, frame?: string) => string) =>
    [...makeLitSet()].flatMap(([key, frames]) => [...frames.keys()].map((f) => pixels(key, f))).join('|') + SHEETS.map((key) => [...oldSheetOf(key).frames.keys()].map((f) => pixels(key, f)).join('|')).join('|');

  it("the service record's pictures are the ones lit once at full, low, and off, while the battle's textures hold the lit ones where the light is worked", async () => {
    const once = onceSet();
    const lit = makeLitSet();
    for (const quality of ['full', 'low', 'off'] as const) {
      const pilot = await withLitPilot(quality);
      const { manager, pixels } = battleTextures();
      keepOutside(manager, pilot.bootKeys());
      pilot.swap(manager);
      for (const key of ['lt_body', 'bh_hull', 'bh_tread', 'inf_1', 'laser_turret', 'mono_body', 'bh_wear_rear']) {
        expect(outsideKey(manager, key), key).toBe(`${key}~outside`);
        for (const [frame, pic] of once.get(key)!) {
          expect(pixels(outsideKey(manager, key), frame), `${quality} ${key}#${frame} outside`).toBe(bytes(pic));
          expect(pixels(key, frame), `${quality} ${key}#${frame} in battle`).toBe(bytes((quality === 'off' ? once : lit).get(key)!.get(frame)!));
        }
      }
    }
  }, 60_000);

  it("the battle's setup at off puts the pictures lit once under the battle's keys: the boot's, the terrain's sheets, and the boulders", async () => {
    const pilot = await withLitPilot('off');
    const { manager, pixels } = battleTextures();
    keepOutside(manager, pilot.bootKeys());
    pilot.swap(manager);
    const once = onceSet();
    for (const [key, frames] of once) for (const [frame, pic] of frames) expect(pixels(key, frame), `${key}#${frame}`).toBe(bytes(pic));
    const sheet = sheetOnce(litSheet('temperate', LOOKS.temperate[0]!));
    for (const [name, pic] of sheet.tiles) expect(pixels('tiles_temperate_spring', name), name).toBe(bytes(pic));
    for (const [name, pic] of sheet.clumps) expect(pixels('clumps_temperate_spring', name), name).toBe(bytes(pic));
  }, 60_000);

  it("a family's own sheets (the wrecks on dry ground, a cutting's pieces, an overpass's) are made under their own keys: lit once at off, as drawn at full and low", async () => {
    const own = litOwnSheets('temperate', LOOKS.temperate[0]!);
    expect(own.map((o) => o.key).sort()).toEqual(['lit_cutting_temperate_spring', 'lit_overpass_temperate_spring', 'lit_wrecks_temperate_spring']);
    for (const quality of ['full', 'low', 'off'] as const) {
      const pilot = await withLitPilot(quality);
      const { manager, pixels } = battleTextures();
      keepOutside(manager, pilot.bootKeys());
      pilot.swap(manager);
      for (const { key, frames, edges } of own) {
        expect(manager.exists(key), `${quality} ${key}`).toBe(true);
        for (const [name, pic] of frames) expect(pixels(key, name), `${quality} ${key}#${name}`).toBe(bytes(quality === 'off' ? pictureOnce(pic, edges) : pic));
      }
    }
  }, 60_000);

  it('the lever, full to off and back, gives the same pictures under the battle\'s keys as a battle started at each', async () => {
    const started = async (quality: 'full' | 'off') => {
      const pilot = await withLitPilot(quality);
      const t = battleTextures();
      keepOutside(t.manager, pilot.bootKeys());
      pilot.swap(t.manager);
      return { pilot, ...t };
    };
    const atOff = shot((await started('off')).pixels);
    const full = await started('full');
    const atFull = shot(full.pixels);
    expect(atFull).not.toBe(atOff);
    setLightQuality('off', full.manager);
    expect(shot(full.pixels)).toBe(atOff);
    setLightQuality('full', full.manager);
    expect(shot(full.pixels)).toBe(atFull);
  }, 60_000);

});
