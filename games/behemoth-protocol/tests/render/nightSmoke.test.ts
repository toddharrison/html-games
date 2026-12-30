import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeLight, encodeLight, lightHeights, type OpenFrame } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION, type TimeOfDay } from '../../src/config';
import { BIOME_IDS } from '../../src/content/biomes';
import { CONCEALMENT, LIGHT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { Effects } from '../../src/render/effects/effects';
import { rampTable } from '../../src/render/effects/flameField';
import { FlameLayer, SMOKE_RAMP } from '../../src/render/effects/flameLayer';
import { FULL, levelsOf, type HeightField, type HeightPicture } from '../../src/render/light/heights';
import { sunOf } from '../../src/render/light/lights';
import { LIGHT_DEPTH } from '../../src/render/light/order';
import { BattleLight, FieldBuild, type LightPilot, type Thing } from '../../src/render/light/pilot';
import { litSky, setLitSky, startLight } from '../../src/render/light/lightSwitch';
import { shadeDepth, shadeLean } from '../../src/render/effects/smokeShade';
import { TILE } from '../../src/render/views/tileFrames';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { spawnPool } from '../../src/sim/pools';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { distance, grounds, groundAt, lightOn, luma, MOON, nightLights, NOON, smokeAt, standInImageData, unitAt, UNITS, type Colour } from './nightMeasure';
import { hush } from '../sim/hush';

/**
 * Night and smoke made of light (SPEC §11.5 "Night", "Smoke"; stage 3, section 5): the moon and the least light by
 * night with no veil, what the sim shows always seen, a unit given away by firing, a fading picture's shadow, the
 * effects by night, smoke's shade, and smoke taking the light. Measured in Node, the light by the package's CPU twin.
 */

// The pilot, the flame layer, and the effects are Phaser code; nothing here draws.
vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {}, FilterMode: { LINEAR: 1 } },
    GameObjects: { Image: class {} },
    BlendModes: { ADD: 1, NORMAL: 0 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } },
    Scene: class {},
  },
}));

afterEach(() => vi.unstubAllGlobals());

/** The page at a quality, its light layer stood in for (none at off). */
async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

/** The light worked under `time`'s sky, as a battle's light says it each frame. */
const skyAt = (time: TimeOfDay) => setLitSky({ time, sun: sunOf(time), least: time === 'night' ? LIGHT.nightLeast : LIGHT.least });

/** A point of open ground in the view, away from any light. */
const OPEN = { x: 100, y: -300 };

/**
 * The stated margins: a unit the sim shows by night differs from the ground beside it, pixel for pixel on average, by
 * at least `apart` (of 0 to 1: five steps of 255) and by at least `share` of the ground's own brightness; the
 * player's and the enemy's differ in colour by at least `sides`.
 */
const MARGIN = { apart: 0.02, share: 0.25, sides: 0.04 };

describe('the moon and the least light, with no veil', () => {
  it('open ground under the moon alone is a quarter to a third as bright as at noon in every biome, and its ground, road, and water stay apart', () => {
    for (const biome of BIOME_IDS) {
      const g = grounds(biome);
      const kinds = [g.ground, g.road, g.water];
      for (const c of kinds) {
        const share = groundAt(c, OPEN, MOON) / groundAt(c, OPEN, NOON);
        expect(share, biome).toBeGreaterThanOrEqual(0.25);
        expect(share, biome).toBeLessThanOrEqual(1 / 3);
      }
      // Grass from road from water: each pair as far apart in colour as a fifth of its noon distance and more (the moon is cool, so a warm ground greys).
      const lit = (c: Colour, how: typeof MOON) => [0, 1, 2].map((k) => c[k]! * (how.sun.sky[k]! + how.sun.color[k]! * how.sun.strength)) as unknown as Colour;
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) expect(distance(lit(kinds[a]!, MOON), lit(kinds[b]!, MOON)), `${biome} ${a}/${b}`).toBeGreaterThan(0.2 * distance(lit(kinds[a]!, NOON), lit(kinds[b]!, NOON)));
    }
  }, 20_000);

  it('the moon throws soft, faint shadows: ground in one is darker than in the open, by less than half, and never under the least light', () => {
    for (const biome of BIOME_IDS) {
      const c = grounds(biome).ground;
      const [open, shade] = [groundAt(c, OPEN, MOON), groundAt(c, OPEN, { ...MOON, shadowed: true })];
      expect(shade, biome).toBeLessThan(open * 0.9);
      expect(shade, biome).toBeGreaterThan(open * 0.5);
      expect(shade, biome).toBeGreaterThanOrEqual(luma(c) * decodeLight(encodeLight(LIGHT.nightLeast)) - 1e-3);
    }
  }, 20_000);

  it("a unit the sim shows by night, the player's and the enemy's, in open moonlight and in a moon shadow, differs from the ground under it by the stated margin in every biome, and the two sides differ", () => {
    for (const biome of BIOME_IDS) {
      const ground = grounds(biome).ground;
      for (const how of [MOON, { ...MOON, shadowed: true }]) {
        const where = `${biome}${how.shadowed ? ', in a moon shadow' : ''}`;
        const seen = Object.fromEntries([...UNITS.player, ...UNITS.enemy].map((key) => [key, unitAt(key, ground, OPEN, how)]));
        for (const [key, m] of Object.entries(seen)) {
          expect(m.apart, `${key}, ${where}`).toBeGreaterThanOrEqual(MARGIN.apart);
          expect(m.apart / m.ground, `${key}, ${where}`).toBeGreaterThanOrEqual(MARGIN.share);
        }
        for (const p of UNITS.player) for (const e of UNITS.enemy) expect(distance(seen[p]!.colour, seen[e]!.colour), `${p} / ${e}, ${where}`).toBeGreaterThanOrEqual(MARGIN.sides);
      }
    }
  }, 300_000);

  it("the battle hands the layer the night's least light by night and the day's by day; the moon's sky is over the night's least light", async () => {
    await at('full');
    const w = battle('night');
    const light = battleLight(w, 'night');
    expect(frame(light, w).least).toBe(LIGHT.nightLeast);
    light.time = 'noon';
    expect(frame(light, w).least).toBe(LIGHT.least);
    expect(Math.min(...LIGHT.sun.night.sky)).toBeGreaterThan(LIGHT.nightLeast);
  });
});

const LAYOUT = battleLayout(RESOLUTION, TILE);

/** A battle with nothing coming, the hull's guns quiet. */
function battle(condition?: 'night'): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  hush(w);
  return w;
}

function battleLight(w: World, time: TimeOfDay): BattleLight {
  standInImageData();
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w);
  light.time = time;
  return light;
}

const corner = (w: World) => ({ x: -104, y: Math.floor(-w.behemoth.x - 0.75 * LAYOUT.height) - 104 });
function frame(light: BattleLight, w: World, dt = 1 / 60): OpenFrame {
  const c = corner(w);
  light.light(c.x, c.y, w, dt);
  return light.last!;
}

describe('a unit given away by firing, by night', () => {
  /** A light tank ahead that has just fired: the sim shows it so. */
  const fired = (w: World) => {
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 120, w.behemoth.y + 30);
    e.hidden = false;
    e.exposed = CONCEALMENT.afterFire;
    return e;
  };
  const exposedLight = (light: BattleLight, id: number) => {
    const i = light.lastKeys.lights.indexOf(`exposed:${id}`);
    return i < 0 ? null : light.last!.lights![i]!;
  };

  it('carries a small warm light while the sim shows it so: eased in, going down with its exposure, eased out, no shadow; none by day', async () => {
    await at('full');
    const w = battle('night');
    const light = battleLight(w, 'night');
    // The light running a while before the unit gives itself away.
    for (let i = 0; i < 10; i++) frame(light, w);
    const e = fired(w);
    let was = 0;
    const strengths: number[] = [];
    // Its exposure runs out over the sim's own `afterFire`; the light follows it down, never stepping more than the fade's share a frame.
    for (let i = 0; i < 60 * (CONCEALMENT.afterFire + 0.5); i++) {
      e.exposed = Math.max(0, e.exposed - 1 / 60);
      frame(light, w);
      const l = exposedLight(light, e.id);
      const s = l?.strength ?? 0;
      if (l) expect(l.shadows).toBe(false);
      expect(Math.abs(s - was)).toBeLessThanOrEqual(LIGHT.exposed.strength * (1 / (60 * LIGHT.fade.seconds) + 1 / (60 * CONCEALMENT.afterFire)) + 1e-9);
      strengths.push(s);
      was = s;
    }
    expect(Math.max(...strengths)).toBeGreaterThan(LIGHT.exposed.strength * 0.8);
    expect(strengths.at(-1)).toBe(0);
    expect(light.lastKeys.lights.some((k) => k.startsWith('exposed:'))).toBe(false);
    // By day, nothing of it.
    const day = battle();
    const d = fired(day);
    const noon = battleLight(day, 'noon');
    for (let i = 0; i < 30; i++) frame(noon, day);
    expect(exposedLight(noon, d.id)).toBeNull();
  });
});

describe("a fading picture's shadow (FieldBuild)", () => {
  const W = 72;
  const H = 72;
  const unit: HeightPicture & { overlay: boolean } = { w: 8, h: 8, levels: levelsOf(Array(64).fill(10), LIGHT.top), overlay: false };
  const f = {};
  const reader = {
    heightsOf: (frame: object) => (frame === f ? unit : undefined),
    vary: () => undefined,
    stillOf: () => undefined,
    rideOf: () => 0,
    coversOf: () => false,
    drawnUnderOf: () => undefined,
    groundOf: () => undefined,
  } as unknown as ConstructorParameters<typeof FieldBuild>[0];
  const image = (alpha: number): Thing => ({ type: 'Image', depth: 3, scrollFactorX: 1, x: 40, y: 20, rotation: 0, scaleX: 1, scaleY: 1, frame: f as Thing['frame'], displayOriginX: 0, displayOriginY: 0, alpha });
  /** The field built with the unit drawn at `alpha`: its height there (a share of the top), and how far its shadow reaches down the screen from it under the noon sun, in pixels. */
  const at = (alpha: number) => {
    const field: HeightField = { w: W, h: H, data: new Uint32Array(W * H) };
    new FieldBuild(reader, field).build([image(alpha)], 0, 0);
    const data = Uint8Array.from(field.data, (v) => v & 0xff);
    const fine = Uint8Array.from(field.data, (v) => v >>> 24);
    const light = lightHeights({ w: W, h: H, data, fine }, { area: { x: 0, y: 0, w: W, h: H }, top: LIGHT.top, sun: sunOf('noon'), casters: 0, least: LIGHT.least, steps: LIGHT.steps, shadow: LIGHT.shadow }, 'soft');
    const open = decodeLight(light[1]!);
    // Down its middle column, from its foot.
    let reach = 0;
    for (let y = 28; y < H; y++) if (decodeLight(light[(y * W + 44) * 4 + 1]!) < 0.9 * open) reach = y - 27;
    return { top: ((field.data[24 * W + 44]! & 0xff) * 256 + (field.data[24 * W + 44]! >>> 24)) / FULL, reach };
  };

  it('rises with the alpha, by no more than its share a frame; none at alpha 0; at alpha 1 as before', { timeout: 20_000 }, () => {
    const full = at(1);
    expect(full.top).toBeCloseTo(10 / LIGHT.top, 3);
    // 10 px tall under the noon sun: a shadow of 9 px.
    expect(full.reach).toBeGreaterThanOrEqual(7);
    expect(at(0)).toEqual({ top: 0, reach: 0 });
    // A fade of a third of a second at 60 frames a second: a twentieth of it a frame. The height is that share of
    // the whole; the shadow's reach follows it, never back by more than a pixel (the package tilts the ground beside a
    // step lower than a pixel) and never on by more than two in a frame (its share is under half a pixel).
    let was = at(0);
    for (let k = 1; k <= 20; k++) {
      const now = at(k / 20);
      expect(now.top, `alpha ${k / 20}`).toBeCloseTo((k / 20) * full.top, 2);
      expect(now.reach, `alpha ${k / 20}`).toBeGreaterThanOrEqual(was.reach - 1);
      expect(now.reach - was.reach, `alpha ${k / 20}`).toBeLessThanOrEqual(2);
      expect(now.reach, `alpha ${k / 20}`).toBeLessThanOrEqual(Math.ceil((k / 20) * full.reach) + 2);
      was = now;
    }
    expect(was).toEqual(full);
  });
});

/** A scene the flame layer and the effects can be made on: what they make, kept to be read. */
function scene() {
  class Thing {
    x = 0;
    y = 0;
    visible = true;
    depth = 0;
    constructor(
      readonly key: string,
      readonly config?: { tint?: number[] },
    ) {}
    setOrigin = () => this;
    setScale = () => this;
    setBlendMode = () => this;
    setDepth = (d: number) => ((this.depth = d), this);
    setVisible = (v: boolean) => ((this.visible = v), this);
    setPosition = (x: number, y: number) => ((this.x = x), (this.y = y), this);
  }
  const made = new Map<string, Thing>();
  const particles: Thing[] = [];
  const pictures = new Map<string, Uint8ClampedArray>();
  const listeners = new Map<string, (() => void)[]>();
  const s = {
    textures: {
      exists: () => false,
      remove: () => {},
      createCanvas: (key: string) => {
        const t = { setFilter: () => t, getContext: () => ({ putImageData: (d: ImageData) => pictures.set(key, d.data.slice()) }), refresh: () => t };
        return t;
      },
    },
    add: {
      image: (_x: number, _y: number, key: string) => {
        const t = new Thing(key);
        made.set(key, t);
        return t;
      },
      particles: (_x: number, _y: number, key: string, config: { tint?: number[] }) => {
        const t = new Thing(key, config);
        particles.push(t);
        return t;
      },
    },
    events: {
      on: (name: string, f: () => void) => listeners.set(name, [...(listeners.get(name) ?? []), f]),
      once: (name: string, f: () => void) => listeners.set(name, [...(listeners.get(name) ?? []), f]),
      off: () => {},
    },
  };
  const emit = (name: string) => (listeners.get(name) ?? []).forEach((f) => f());
  return { scene: s as unknown as Phaser.Scene, made, particles, pictures, emit };
}

/** A lcg for the smoke's puffs, so the same feed twice is the same smoke. */
const rand = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

describe("smoke's shade, and smoke taking the light", () => {
  const cam = { scrollY: -300 } as Phaser.Cameras.Scene2D.Camera;
  /** Thick smoke as a fire pours it (fireView's 14 puffs a second over each smoky tile): over 3 × 3 tiles round a sim point, for `seconds`, then nothing, `after` seconds on. */
  function smoked(seconds: number, after = 0, puff: 'thick' | 'wisp' = 'thick') {
    standInImageData();
    const s = scene();
    const layer = new FlameLayer(s.scene, LAYOUT);
    const next = rand(7);
    const looks: { y: number; alpha: Uint8ClampedArray | undefined; visible: boolean; x: number }[] = [];
    layer.update(1 / 60, cam);
    for (let i = 0; i < 60 * (seconds + after); i++) {
      if (i < 60 * seconds) {
        if (puff === 'thick') for (let t = 0; t < 9; t++) if (next() < 14 / 60) layer.smoke(150 + (t % 3) * 16 + next() * 16, 140 + Math.floor(t / 3) * 16 + next() * 16, 6 + next() * 5, 170 + next() * 85);
        // A flamethrower's last licks, or a burning unit: small, thin puffs now and then.
        if (puff === 'wisp' && next() < 0.3) layer.smoke(170, 160, 3 + next() * 3, 70 + next() * 50);
      }
      layer.update(1 / 60, cam);
      const img = s.made.get('smoke_shade')!;
      looks.push({ y: img.y, x: img.x, visible: img.visible, alpha: s.pictures.get('smoke_shade') });
    }
    return { looks, s };
  }
  const alphas = (p: Uint8ClampedArray | undefined) => (p ? Array.from({ length: p.length / 4 }, (_, i) => p[i * 4 + 3]!) : []);

  it('under thick smoke at noon the ground is dimmer by the number, never below the least light at any time of day; by night the moon\'s, hardly seen', () => {
    expect(shadeDepth({ time: 'noon', sun: sunOf('noon'), least: LIGHT.least })).toBe(LIGHT.smoke.shade);
    for (const time of ['morning', 'noon', 'afternoon', 'night'] as const) {
      const sun = sunOf(time);
      const least = time === 'night' ? LIGHT.nightLeast : LIGHT.least;
      const depth = shadeDepth({ time, sun, least });
      expect(depth, time).toBeGreaterThan(0);
      // What any surface takes at the least (its sky, in a shadow and turned away, or the least light), less the shade, is still the least light.
      for (let c = 0; c < 3; c++) expect((1 - depth) * Math.max(sun.sky[c]!, least), time).toBeGreaterThanOrEqual(least - 1e-12);
    }
    expect(shadeDepth({ time: 'night', sun: sunOf('night'), least: LIGHT.nightLeast })).toBeLessThan(LIGHT.smoke.shade / 2);
  });

  it('at noon the shade is the number deep where the smoke is thick, soft at its edge, and falls straight under the smoke a little away from the sun', async () => {
    await at('full');
    skyAt('noon');
    const { looks, s } = smoked(2);
    const last = looks.at(-1)!;
    expect(last.visible).toBe(true);
    const a = alphas(last.alpha);
    expect(Math.max(...a)).toBe(Math.round(255 * LIGHT.smoke.shade));
    // Soft: from its thickest to nothing over cells, no step between two cells beside each other more than a third of its depth.
    const gw = Math.floor((LAYOUT.fieldW + 8) / 4);
    let steepest = 0;
    for (let i = 0; i < a.length; i++) if ((i + 1) % gw !== 0) steepest = Math.max(steepest, Math.abs(a[i]! - a[i + 1]!), Math.abs(a[i]! - (a[i + gw] ?? a[i]!)));
    expect(steepest).toBeLessThanOrEqual(Math.round(255 * LIGHT.smoke.shade) / 3);
    // Where the smoke's own picture is, leaning away from the noon sun (down the screen).
    const smoke = s.made.get('smoke_field')!;
    const lean = shadeLean(sunOf('noon'));
    expect(lean.y).toBeGreaterThan(0);
    expect([last.x, last.y]).toEqual([smoke.x + lean.x, smoke.y + lean.y]);
  }, 20_000);

  it('it follows the smoke as it rolls, and is gone when the smoke is; a wisp gives none', async () => {
    await at('full');
    skyAt('noon');
    const { looks } = smoked(1.5, 8);
    // The shade's middle, row by row of its picture: it rises up the screen with the smoke after the feed stops.
    const gw = Math.floor((LAYOUT.fieldW + 8) / 4);
    const middle = (p: Uint8ClampedArray | undefined) => {
      let [sum, all] = [0, 0];
      alphas(p).forEach((v, i) => ((sum += v * Math.floor(i / gw)), (all += v)));
      return sum / all;
    };
    const rows = [90, 150, 210].map((i) => middle(looks[i]!.alpha));
    expect(rows[1]!).toBeLessThan(rows[0]! - 1);
    expect(rows[2]!).toBeLessThan(rows[1]! - 1);
    expect(looks.at(-1)!.visible).toBe(false);
    expect(alphas(looks.at(-1)!.alpha).every((v) => v === 0) || !looks.at(-1)!.visible).toBe(true);
    // A flamethrower's smoke, or a burning unit's: never any.
    const wisp = smoked(3, 0, 'wisp');
    expect(wisp.looks.every((l) => !l.visible)).toBe(true);
  }, 30_000);

  it('a day battle with no smoke draws no shade and nothing of the night', async () => {
    await at('full');
    skyAt('noon');
    standInImageData();
    const s = scene();
    const layer = new FlameLayer(s.scene, LAYOUT);
    for (let i = 0; i < 120; i++) layer.update(1 / 60, cam);
    expect(s.made.get('smoke_shade')!.visible).toBe(false);
    expect(s.pictures.has('smoke_shade')).toBe(false);
    // And the frame handed by day: the day's least light, the sun of its time, nothing for a unit that fired.
    const w = battle();
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 120, w.behemoth.y);
    e.exposed = CONCEALMENT.afterFire;
    const f = frame(battleLight(w, 'noon'), w);
    expect([f.least, f.sun]).toEqual([LIGHT.least, sunOf('noon')]);
    expect(f.lights!.length).toBe(0);
  });

  it('the same smoke gives the same shade', async () => {
    await at('full');
    skyAt('noon');
    const [one, two] = [smoked(1.5), smoked(1.5)];
    expect(two.looks.map((l) => [l.x, l.y, l.visible, alphas(l.alpha).join()])).toEqual(one.looks.map((l) => [l.x, l.y, l.visible, alphas(l.alpha).join()]));
  }, 20_000);

  it('by night the smoke is darker of itself; at off neither the shade nor that, and the smoke is drawn as before', async () => {
    const painted = (s: ReturnType<typeof scene>) => s.pictures.get('smoke_field')!;
    await at('full');
    skyAt('night');
    const night = smoked(1).s;
    await at('off');
    expect(litSky()).toBeNull();
    const off = smoked(1);
    expect(off.looks.every((l) => !l.visible)).toBe(true);
    // At off the smoke's pixels are its own ramp's colours; by night the same pixels, `LIGHT.smoke.night` of each.
    const ramp = new Uint8Array(rampTable(SMOKE_RAMP).buffer);
    const colours = new Set(Array.from({ length: 256 }, (_, h) => Array.from(ramp.subarray(h * 4, h * 4 + 4)).join()));
    const o = painted(off.s);
    const n = painted(night);
    let thick = 0;
    for (let i = 0; i < o.length / 4; i++) {
      if (o[i * 4 + 3] === 0) continue;
      expect(colours.has(Array.from(o.subarray(i * 4, i * 4 + 4)).join())).toBe(true);
      expect(n[i * 4 + 3]).toBe(o[i * 4 + 3]);
      for (let c = 0; c < 3; c++) expect(n[i * 4 + c]).toBe(Math.round(o[i * 4 + c]! * LIGHT.smoke.night));
      thick++;
    }
    expect(thick).toBeGreaterThan(100);
  }, 20_000);

  it("smoke over a fire by night takes the fire's colour and is brighter than smoke far from one, which is darker than the same smoke by day", () => {
    const { fires, byFire } = nightLights();
    for (const biome of BIOME_IDS) {
      const ground = grounds(biome).ground;
      const day = smokeAt(ground, OPEN, NOON, false);
      const dark = smokeAt(ground, OPEN, MOON, true);
      const alight = smokeAt(ground, byFire, { ...MOON, lights: fires }, true);
      expect(dark.luma, biome).toBeLessThan(day.luma * 0.5);
      expect(alight.luma, biome).toBeGreaterThan(dark.luma * 3);
      // The fire's orange: red over green over blue, where the moon's is blue over the rest.
      expect(alight.colour[0], biome).toBeGreaterThan(alight.colour[1]!);
      expect(alight.colour[1], biome).toBeGreaterThan(alight.colour[2]!);
      expect(dark.colour[2], biome).toBeGreaterThan(dark.colour[0]!);
      // Away from a fire it is a dark shape: no brighter than the moonlit ground beside it.
      expect(dark.luma, biome).toBeLessThanOrEqual(groundAt(ground, OPEN, MOON) + 1e-9);
    }
  }, 30_000);

  it('plasma lays no smoke: a burning pool leaves the sim no smoke to draw', () => {
    const w = battle();
    const spec = WEAPONS.plasmaThrower.projectile;
    if (spec.kind !== 'shell' || !spec.pool) throw new Error('no pool');
    spawnPool(w, w.behemoth.x + 80, w.behemoth.y + 40, spec, spec.pool);
    for (let i = 0; i < 120; i++) stepWorld(w, IDLE_COMMAND);
    expect(w.smoke.size).toBe(0);
  });
});

describe('the effects by night (nothing daylit in the dark)', () => {
  /** The effects made on a scene, then a frame's end: the emitters' depths, the smoke and dust first. */
  const depths = () => {
    const s = scene();
    new Effects(s.scene, {} as FlameLayer);
    s.emit('postupdate');
    return s.particles.map((p) => ({ key: p.key, tint: p.config?.tint, depth: p.depth }));
  };

  it('by night with the light worked, the smoke and dust puffs, debris, leaves, and spray sit just under the light, over the drones, in their order; the glows stay over it; by day and at off, all as before', async () => {
    const moon = lightOn(OPEN, MOON);
    await at('off');
    const before = depths();
    for (const quality of ['full', 'low'] as const) {
      await at(quality);
      skyAt('noon');
      expect(depths(), `${quality}, noon`).toEqual(before);
      skyAt('night');
      const night = depths();
      const moved = night.filter((p, i) => p.depth !== before[i]!.depth);
      // The six that neither glow nor warn.
      expect(moved.length, quality).toBe(6);
      for (const p of moved) {
        expect(p.depth).toBeLessThan(LIGHT_DEPTH);
        expect(p.depth).toBeGreaterThan(5.72);
      }
      // In the order they had.
      const order = (list: { depth: number }[]) => list.map((_, i) => i).sort((a, b) => list[a]!.depth - list[b]!.depth);
      const was = before.filter((_, i) => night[i]!.depth !== before[i]!.depth);
      expect(order(moved)).toEqual(order(was));
      // What is left over the light glows of itself (burning fragments, sparks, plasma, arcs, embers) or was under it already (trails, the column).
      for (const p of night.filter((p, i) => p.depth === before[i]!.depth)) expect(p.depth > LIGHT_DEPTH ? !p.tint : true, p.key).toBe(true);
      // Lit by the moon away from any light: no brighter than a third of itself.
      for (const p of moved) for (const t of p.tint ?? []) {
        const c: Colour = [((t >> 16) & 0xff) / 255, ((t >> 8) & 0xff) / 255, (t & 0xff) / 255];
        expect(luma([0, 1, 2].map((k) => c[k]! * moon.light[k]! + moon.added[k]!) as unknown as Colour)).toBeLessThanOrEqual(luma(c) / 3 + 1e-3);
      }
    }
    await at('off');
    expect(litSky()).toBeNull();
    expect(depths()).toEqual(before);
  }, 20_000);
});
