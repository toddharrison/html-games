import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import type { OpenFrame, OpenLight, Rgb, Sun } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION, type TimeOfDay } from '../../src/config';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { CONDITION, LIGHT } from '../../src/content/tuning';
import { Effects } from '../../src/render/effects/effects';
import type { FlameLayer } from '../../src/render/effects/flameLayer';
import { Interp } from '../../src/render/interp';
import { overcast, strikeShare, sunOf } from '../../src/render/light/lights';
import { LIGHT_DEPTH } from '../../src/render/light/order';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { litSky, setLitSky, startLight, type LitSky } from '../../src/render/light/lightSwitch';
import { shadeDepth } from '../../src/render/effects/smokeShade';
import { TILE } from '../../src/render/views/tileFrames';
import { moteColor, STORM, WeatherView } from '../../src/render/effects/weatherView';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { devCondition, devSquall, devStrike } from '../../src/sim/dev';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { groundAt, grounds, luma, standInImageData, type Colour, type Lighting } from './nightMeasure';
import { hush } from '../sim/hush';

/**
 * Storms and lightning made of light (SPEC §11.5 "Storms"; stage 3, section 6): the overcast following the squall and
 * never stepping, a clear day and a night as before, the storm's colour, `litSky()`, the motes and the effects in the
 * storm's light, the strike's light through the one fade, the white sheet gone where the light is worked, and nothing
 * of it at off. Brightness measured in Node by the light package's CPU twin (tests/render/nightMeasure.ts).
 */

// The pilot, the weather, and the effects are Phaser code; nothing here draws. An image made by the weather's view gives back anything asked of it.
vi.mock('phaser', () => {
  class Image {
    constructor() {
      const anything: unknown = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
      return anything as Image;
    }
  }
  return {
    default: {
      Textures: { CanvasTexture: class {}, FilterMode: { LINEAR: 1 } },
      GameObjects: { Image },
      BlendModes: { ADD: 1, NORMAL: 0 },
      TintModes: { FILL: 1, MULTIPLY: 0 },
      Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } },
      Scene: class {},
    },
  };
});

afterEach(() => vi.unstubAllGlobals());

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
const OPEN = { x: 100, y: -300 };

/**
 * The stated numbers: open ground at a squall's height is `open` of the same time's clear light, give or take `near`,
 * and never under `never`; the ground in a shadow there is within `shadow` of the open ground beside it; no number of the
 * sun, the sky, or the least light handed changes by more than `step` a frame (60 a second; the sun's elevation in
 * radians); away from every light a mote or an effect is no brighter than `mote` of its own colour in a squall by day,
 * and `moteNight` under the moon.
 */
const STATED = { open: 0.6, near: 0.05, never: 0.5, shadow: 0.1, step: 0.01, mote: 0.65, moteNight: 0.25 };

/** The page at a quality, its light layer stood in for (none at off). */
async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

const hazeOf = (biome: BiomeId): Rgb => {
  const c = STORM[biome].color;
  return [((c >> 16) & 0xff) / 255, ((c >> 8) & 0xff) / 255, (c & 0xff) / 255];
};

/** The light a storm in `biome` hands at `time`, `squall` 0 (between squalls) to 1 (its height), as the battle works it. */
function storming(biome: BiomeId, time: TimeOfDay, squall: number): Lighting {
  const { sun, least } = overcast(sunOf(time), time === 'night' ? LIGHT.nightLeast : LIGHT.least, 1, squall, hazeOf(biome));
  return { sun, least };
}
const clear = (time: TimeOfDay): Lighting => ({ sun: sunOf(time), least: time === 'night' ? LIGHT.nightLeast : LIGHT.least });
/** In a shadow: a tall wall just toward the sun (near, since a storm's shadows are short). */
const shaded = (how: Lighting): Lighting => ({ ...how, shadowed: true, wallAt: 3 });

/** A battle in a condition, nothing coming, the hull's guns quiet. */
function battle(condition?: 'storm' | 'thunderstorm' | 'night', biome: BiomeId = 'temperate', seed = 1): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, recipe: { biome, approach: null }, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  hush(w);
  return w;
}

function battleLight(w: World, time?: TimeOfDay): BattleLight {
  standInImageData();
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w);
  if (time) light.time = time;
  return light;
}

/** One frame: the sim stepped (unless `still`), the strikes it made handed to the light as the scene hands them, the lights on, and the frame worked. */
function frame(light: BattleLight, w: World, still = false): OpenFrame {
  if (!still) {
    stepWorld(w, IDLE_COMMAND);
    for (const ev of w.events) if (ev.type === 'lightning') light.lights.strike(ev.points);
    w.events.length = 0;
  }
  light.lights.step(DT);
  light.light(-104, Math.floor(-w.behemoth.x - 0.75 * LAYOUT.height) - 104, w, DT);
  return light.last!;
}

/** Every number of the sun, its sky, and the least light handed, in a row. */
const numbers = (f: OpenFrame): number[] => [f.sun.strength, f.sun.elevation, f.sun.bearing, ...f.sun.sky, ...f.sun.color, f.least];
/** The most any of them changed from one frame to the next. */
function biggestStep(frames: OpenFrame[]): number {
  let most = 0;
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [numbers(frames[i - 1]!), numbers(frames[i]!)];
    for (let k = 0; k < a.length; k++) most = Math.max(most, Math.abs(a[k]! - b[k]!));
  }
  return most;
}

/** How far apart two colours' hues are: each at the brightness of the other (its channels over its luma), as far apart as that. */
const hueApart = (a: Colour, b: Colour): number => Math.hypot(...[0, 1, 2].map((k) => a[k]! / luma(a) - b[k]! / luma(b)));
const lit = (c: Colour, sun: Sun): Colour => [0, 1, 2].map((k) => c[k]! * (sun.sky[k]! + sun.color[k]! * sun.strength)) as unknown as Colour;

describe("a storm's overcast", () => {
  it('between squalls the sun is weaker than the clear day, and weaker again at a squall, the sky and the least light higher; open ground at a squall is about three fifths of the clear light in every biome, keeping its hue, and a shadow there is within a tenth of the open ground', () => {
    for (const time of ['morning', 'noon', 'afternoon', 'night'] as const) {
      for (const biome of BIOME_IDS) {
        const where = `${biome}, ${time}`;
        const [day, calm, squall] = [clear(time), storming(biome, time, 0), storming(biome, time, 1)];
        expect(calm.sun.strength, where).toBeLessThan(day.sun.strength);
        expect(squall.sun.strength, where).toBeLessThan(calm.sun.strength);
        for (const k of [0, 1, 2]) expect(squall.sun.sky[k]!, where).toBeGreaterThan(day.sun.sky[k]!);
        expect(squall.least, where).toBeGreaterThan(day.least);
        // Shorter shadows: the sun stands higher.
        expect(squall.sun.elevation, where).toBeGreaterThan(day.sun.elevation);
        const g = grounds(biome).ground;
        const open = groundAt(g, OPEN, squall);
        const share = open / groundAt(g, OPEN, day);
        expect(share, where).toBeGreaterThan(Math.max(STATED.never, STATED.open - STATED.near));
        expect(share, where).toBeLessThan(STATED.open + STATED.near);
        // Its own colours: lit by the storm it is no further from its own paint, at the same brightness, than the clear time's light leaves it, or 0.05 (give or take 0.01).
        expect(hueApart(lit(g, squall.sun), g), where).toBeLessThanOrEqual(Math.max(hueApart(lit(g, day.sun), g), 0.05) + 0.01);
        // Faint at a squall's height; a little fainter than a clear day's between squalls.
        expect(groundAt(g, OPEN, shaded(squall)), where).toBeGreaterThanOrEqual(open * (1 - STATED.shadow));
        const shadowShare = (how: Lighting) => groundAt(g, OPEN, shaded(how)) / groundAt(g, OPEN, how);
        expect(shadowShare(calm), where).toBeGreaterThan(shadowShare(day));
      }
    }
  }, 180_000);

  it("each storm's light leans toward its own colour, by no more than the stated share: a sandstorm's warmer than a rainstorm's", () => {
    const warmth = (biome: BiomeId) => {
      const s = storming(biome, 'noon', 1).sun;
      return s.color[0] / s.color[2];
    };
    expect(warmth('desert')).toBeGreaterThan(warmth('temperate'));
    expect(warmth('desert')).toBeGreaterThan(sunOf('noon').color[0] / sunOf('noon').color[2]);
    expect(warmth('arctic')).toBeLessThan(sunOf('noon').color[0] / sunOf('noon').color[2]);
    for (const biome of BIOME_IDS) {
      const s = storming(biome, 'noon', 1).sun;
      const own = sunOf('noon').color;
      const haze = hazeOf(biome);
      const k = luma(own) / luma(haze);
      const far = Math.hypot(...[0, 1, 2].map((i) => haze[i]! * k - own[i]!));
      expect(Math.hypot(...[0, 1, 2].map((i) => s.color[i]! - own[i]!)), biome).toBeLessThanOrEqual(LIGHT.storm.squall.tint * far + 1e-9);
    }
  });

  it('the battle hands the storm\'s light in a storm and a thunderstorm, by the squall; litSky() answers it, and smoke\'s shade under a squall is shallower than under a clear noon', async () => {
    await at('full');
    for (const condition of ['storm', 'thunderstorm'] as const) {
      const w = battle(condition, 'desert');
      const light = battleLight(w, 'noon');
      const calm = frame(light, w, true);
      expect(calm.sun).toEqual(storming('desert', 'noon', 0).sun);
      devSquall(w, 'now');
      const light2 = battleLight(w, 'noon');
      const height = frame(light2, w, true);
      expect(height.sun).toEqual(storming('desert', 'noon', 1).sun);
      expect(height.least).toBe(storming('desert', 'noon', 1).least);
      const sky = litSky()!;
      expect(sky.sun).toEqual(height.sun);
      expect(sky.least).toBe(height.least);
      expect(sky.storm).toBe(1);
      expect(shadeDepth(sky)).toBeLessThan(shadeDepth({ time: 'noon', sun: sunOf('noon'), least: LIGHT.least }));
    }
  });

  it('a clear day and a night hand the layer exactly what they did before this section', async () => {
    for (const quality of ['full', 'low'] as const) {
      await at(quality);
      for (const [condition, time] of [[undefined, 'noon'], [undefined, 'morning'], [undefined, 'night'], ['night', 'night'], ['night', 'noon']] as const) {
        const w = battle(condition);
        const light = battleLight(w, time);
        for (let i = 0; i < 30; i++) {
          const f = frame(light, w);
          expect(f.sun, `${condition} ${time}`).toEqual(sunOf(time));
          expect(f.least).toBe(time === 'night' ? LIGHT.nightLeast : LIGHT.least);
          expect(f.shadow).toBe(LIGHT.shadow);
        }
        expect(litSky()!.storm).toBe(0);
      }
    }
  });

  it('a storm under ?sun=night is the overcast acting on the moon, never under the night\'s least light', async () => {
    await at('full');
    const w = battle('thunderstorm');
    devSquall(w, 'now');
    const light = battleLight(w, 'night');
    const f = frame(light, w, true);
    expect(f.least).toBeGreaterThanOrEqual(LIGHT.nightLeast);
    expect(f.sun.strength).toBeLessThan(sunOf('night').strength);
    expect(f.sun).toEqual(storming('temperate', 'night', 1).sun);
  });
});

describe('nothing steps', () => {
  it(`through a whole squall (build, hold, decay) no number of the sun, the sky, or the least light changes by more than ${STATED.step} a frame`, async () => {
    await at('full');
    const w = battle('storm');
    const light = battleLight(w, 'morning');
    const gust = w.condition!.gust!;
    const frames: OpenFrame[] = [];
    let peak = 0;
    while (w.time < gust.end + 1) {
      frames.push(frame(light, w));
      peak = Math.max(peak, w.condition!.squall);
    }
    expect(peak).toBe(1);
    expect(biggestStep(frames)).toBeLessThanOrEqual(STATED.step);
    // It came to the squall's height and went back to between squalls.
    const strengths = frames.map((f) => f.sun.strength);
    expect(Math.min(...strengths)).toBeCloseTo(storming('temperate', 'morning', 1).sun.strength, 6);
    expect(strengths.at(-1)).toBeCloseTo(storming('temperate', 'morning', 0).sun.strength, 6);
  }, 60_000);

  it("through the console's squall in and out, a strike, and the weather switched live, it never steps either", async () => {
    await at('full');
    const w = battle('thunderstorm');
    const light = battleLight(w, 'noon');
    const frames: OpenFrame[] = [];
    let struck = false;
    const run = (s: number) => {
      for (let t = 0; t < s; t += DT) {
        frames.push(frame(light, w));
        struck ||= light.lastKeys.lights.some((k) => /^strike:\d+$/.test(k));
      }
    };
    run(0.5);
    devSquall(w, 'in');
    run(1.2);
    devSquall(w, 'out');
    run(0.8);
    devSquall(w, 'in');
    run(3);
    // A strike: its light comes and goes, the overcast does not move for it.
    devStrike(w, 'ahead');
    run(CONDITION.lightning.warn + 0.5);
    expect(struck).toBe(true);
    devSquall(w, 'out');
    run(1);
    // Switched live: to a storm, to clear, to a storm, mid-squall to clear.
    devCondition(w, null);
    run(2.5);
    devCondition(w, 'storm');
    run(3);
    devSquall(w, 'in');
    run(1.5);
    devCondition(w, null);
    run(2.5);
    expect(biggestStep(frames)).toBeLessThanOrEqual(STATED.step);
    // And it is clear again at the end.
    expect(frames.at(-1)!.sun).toEqual(sunOf('noon'));
  }, 60_000);
});

describe("the strike's light", () => {
  /** A thunderstorm in a squall, a strike come down 80 ahead of the hull, its light handed from its first frame. */
  function struck(detonation = false, blasts = 0) {
    const w = battle('thunderstorm');
    devSquall(w, 'now');
    const light = battleLight(w, 'noon');
    const b = w.behemoth;
    if (detonation) light.lights.detonation(b.x - 40, b.y);
    for (let i = 0; i < blasts; i++) light.lights.blast(b.x + 40 + 10 * i, b.y + 30, 12, 1);
    light.lights.strike([{ x: b.x + 80, y: b.y }, { x: b.x + 100, y: b.y + 20 }, { x: b.x + 130, y: b.y + 10 }]);
    return { w, light };
  }
  const strikeOf = (light: BattleLight): { light: OpenLight; index: number } | null => {
    const index = light.lastKeys.lights.findIndex((k) => /^strike:\d+$/.test(k));
    return index < 0 ? null : { light: light.last!.lights![index]!, index };
  };

  it('hands the layer a white light with a little blue where it came down, at full in its first frame, then down with its one flicker, gone at the end of the flash', async () => {
    await at('full');
    const { w, light } = struck();
    const seen: number[] = [];
    for (let t = 0; t < CONDITION.lightning.flash + 0.1; t += DT) {
      frame(light, w, true);
      seen.push(strikeOf(light)?.light.strength ?? 0);
    }
    expect(seen[0]).toBeCloseTo(LIGHT.strike.strength, 6);
    // Down, one softer flicker back up, then down to nothing; nothing after the flash.
    const ups = seen.slice(1).filter((v, i) => v > seen[i]! + 1e-9).length;
    expect(ups).toBeGreaterThan(0);
    expect(ups).toBeLessThanOrEqual(3);
    expect(Math.max(...seen.slice(5))).toBeLessThan(LIGHT.strike.strength);
    expect(seen.slice(Math.ceil(CONDITION.lightning.flash / DT) + 1).every((v) => v === 0)).toBe(true);
    // White with a little blue, low over the ground, reaching across the field's side.
    const S = LIGHT.strike;
    expect(S.color[2]!).toBeGreaterThan(S.color[0]!);
    expect(Math.min(...S.color)).toBeGreaterThan(0.8);
    expect(S.strength).toBeLessThan(LIGHT.detonation.strength);
    expect(S.strength).toBeGreaterThan(Math.max(LIGHT.sun.noon.strength, LIGHT.blast.strength, LIGHT.lamps.strength, LIGHT.fire.strength));
    expect(strikeShare(0)).toBe(1);
    expect(strikeShare(CONDITION.lightning.flash)).toBe(0);
  });

  it('is first for shadows after the detonation, before the blasts; at low it still throws one; its leaps are lines of light with none', async () => {
    for (const quality of ['full', 'low'] as const) {
      await at(quality);
      for (const detonation of [false, true]) {
        const { w, light } = struck(detonation, 6);
        frame(light, w, true);
        const s = strikeOf(light)!;
        expect(s.light.shadows, `${quality}, detonation ${detonation}`).toBe(true);
        expect(s.index).toBe(detonation ? 1 : 0);
        expect(light.lastKeys.lights.findIndex((k) => k.startsWith('blast:'))).toBeGreaterThan(s.index);
        if (detonation) expect(light.last!.lights![0]!.shadows).toBe(true);
        const leaps = light.lastKeys.lines.filter((k) => /^strike:\d+:\d+$/.test(k));
        expect(leaps.length).toBe(2);
        for (const l of light.last!.lines!.filter((_, i) => light.lastKeys.lines[i]!.startsWith('strike:'))) expect(l.shadows).toBe(false);
      }
    }
  });

  it("by night in a squall it is by far the brightest thing: the ground beside it many times the overcast moon's", async () => {
    await at('full');
    const w = battle('thunderstorm');
    devSquall(w, 'now');
    const light = battleLight(w, 'night');
    const b = w.behemoth;
    light.lights.strike([{ x: b.x + 80, y: b.y }]);
    const f = frame(light, w, true);
    const s = strikeOf(light)!.light;
    for (const l of f.lights!) if (l !== s) expect(s.strength).toBeGreaterThan(1.5 * l.strength);
    const g = grounds('temperate').ground;
    const how = { sun: f.sun, least: f.least };
    expect(groundAt(g, { x: s.x + 60, y: s.y }, { ...how, lights: [s] })).toBeGreaterThan(4 * groundAt(g, OPEN, how));
  });

  it('at off nothing of the storm is worked: no light handed, litSky() null', async () => {
    await at('off');
    const { w, light } = struck();
    light.update(DT, w);
    expect(light.last).toBeNull();
    expect(litSky()).toBeNull();
  });
});

/** A scene that draws nothing and gives back anything asked of it; what the weather draws is kept. */
function weatherScene() {
  const drawn = { fills: [] as number[], styles: [] as { color: number; alpha: number }[], chains: 0 };
  const anything: unknown = new Proxy(function () {}, {
    get: (_, key) =>
      key === Symbol.toPrimitive
        ? () => 0
        : key === 'fill'
          ? (_c: number, alpha: number) => (drawn.fills.push(alpha), anything)
          : key === 'fillStyle'
            ? (color: number, alpha: number) => (drawn.styles.push({ color, alpha }), anything)
            : key === 'chain'
              ? () => (drawn.chains++, anything)
              : anything,
    apply: () => anything,
  });
  return { scene: anything as Phaser.Scene, cam: anything as Phaser.Cameras.Scene2D.Camera, drawn };
}

describe('the motes and the effects take the light', () => {
  const squallSky = (time: TimeOfDay, lights: OpenLight[] = []): LitSky => ({ time, ...storming('temperate', time, 1), storm: 1, lights });
  const fire: OpenLight = { x: 0, y: 0, z: 8, color: [LIGHT.fire.color[0]!, LIGHT.fire.color[1]!, LIGHT.fire.color[2]!], strength: LIGHT.fire.strength, add: LIGHT.fire.add, reach: 40, shadows: false };
  const colour = (n: number): Colour => [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];

  it('motes near a fire take its colour and are brighter than motes far from one, which are no brighter than the stated share of their own colour in a squall and dimmer again under the moon', () => {
    for (const biome of BIOME_IDS) {
      const p = STORM[biome].particle;
      const own = luma(colour(p));
      const sky = { ...squallSky('noon', [fire]), ...storming(biome, 'noon', 1) };
      const near = colour(moteColor(p, sky, 8, 0));
      const far = colour(moteColor(p, sky, 200, 0));
      expect(luma(near), biome).toBeGreaterThan(luma(far));
      // Warmer: the fire's orange.
      expect(near[0] - near[2], biome).toBeGreaterThan(far[0] - far[2]);
      expect(luma(far), biome).toBeLessThanOrEqual(STATED.mote * own + 1e-3);
      const night = colour(moteColor(p, { ...sky, time: 'night', ...storming(biome, 'night', 1) }, 200, 0));
      expect(luma(night), biome).toBeLessThan(luma(far));
      expect(luma(night), biome).toBeLessThanOrEqual(STATED.moteNight * own + 1e-3);
    }
    // The same place, the same light: the same colour.
    expect(moteColor(0x9fb4c8, squallSky('noon', [fire]), 12, 5)).toBe(moteColor(0x9fb4c8, squallSky('noon', [fire]), 12, 5));
  });

  it("the weather draws its motes in the storm's light at full and low, and as before at off; the lightning's mark is drawn the same at every quality", async () => {
    const draw = (_quality: string) => {
      // The motes' own places and sizes roll Math.random: the same rolls each time.
      let seed = 1;
      vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
      const w = battle('thunderstorm');
      w.condition!.squall = 1;
      w.condition!.lightning!.marks.push({ x: w.behemoth.x + 80, y: w.behemoth.y, lands: w.time + 1 });
      const s = weatherScene();
      const view = WeatherView.create(s.scene, LAYOUT, w)!;
      view.update(w, new Interp(), s.cam, DT);
      vi.restoreAllMocks();
      return s.drawn.styles;
    };
    await at('off');
    const before = draw('off');
    const particle = STORM.temperate.particle;
    const marks = (styles: { color: number }[]) => styles.filter((st) => [0x9fd4ff, 0xffffff, 0xeaf6ff].includes(st.color)).length;
    expect(before.filter((st) => st.color === particle).length).toBeGreaterThan(100);
    for (const quality of ['full', 'low'] as const) {
      await at(quality);
      setLitSky(squallSky('noon'));
      const now = draw(quality);
      expect(now.length).toBe(before.length);
      const motes = now.filter((st, i) => before[i]!.color === particle && st.color !== before[i]!.color);
      expect(motes.length).toBeGreaterThan(100);
      for (const m of motes) expect(luma(colour(m.color))).toBeLessThanOrEqual(STATED.mote * luma(colour(particle)) + 1e-3);
      // The alphas are as before: the shapes and their number too.
      expect(now.map((st) => st.alpha)).toEqual(before.map((st) => st.alpha));
      expect(marks(now)).toBe(marks(before));
      expect(marks(now)).toBeGreaterThan(0);
    }
  });

  it("in a storm with the light worked the smoke and dust puffs, debris, leaves, and spray sit just under the light, no brighter there in a squall than the stated share; on a clear day and at off, where they were", async () => {
    const depths = () => {
      const handlers: Record<string, () => void> = {};
      const particles: { depth: number; tint?: number[] }[] = [];
      const emitter = (config?: { tint?: number[] }) => {
        const e = { depth: 0, tint: config?.tint };
        particles.push(e);
        // Anything else asked of it gives it back.
        const self: unknown = new Proxy(e, { get: (t, key) => (key === 'setDepth' ? (d: number) => ((t.depth = d), self) : key in t ? t[key as keyof typeof t] : () => self) });
        return self;
      };
      const scene = { add: { particles: (_x: number, _y: number, _k: string, config?: { tint?: number[] }) => emitter(config) }, events: { on: (k: string, f: () => void) => (handlers[k] = f), once: () => {}, off: () => {} } } as unknown as Phaser.Scene;
      new Effects(scene, {} as FlameLayer);
      handlers.postupdate?.();
      return particles.map((p) => ({ depth: p.depth, tint: p.tint }));
    };
    await at('off');
    const before = depths();
    await at('full');
    setLitSky({ time: 'noon', sun: sunOf('noon'), least: LIGHT.least, storm: 0 });
    expect(depths()).toEqual(before);
    const sky = squallSky('noon');
    setLitSky(sky);
    const storm = depths();
    const moved = storm.filter((p, i) => p.depth !== before[i]!.depth);
    expect(moved.length).toBe(6);
    const open = [0, 1, 2].map((k) => Math.max(sky.least, sky.sun.sky[k]! + sky.sun.color[k]! * sky.sun.strength));
    for (const p of moved) {
      expect(p.depth).toBeLessThan(LIGHT_DEPTH);
      for (const t of p.tint ?? []) {
        const c = colour(t);
        expect(luma([0, 1, 2].map((k) => c[k]! * open[k]!) as unknown as Colour)).toBeLessThanOrEqual(STATED.mote * luma(c) + 1e-3);
      }
    }
    await at('off');
    expect(depths()).toEqual(before);
  });
});

describe('the white sheet', () => {
  it('no white sheet is drawn for a strike at full and low; at off it is, as before; the haze lifts for it at every quality', async () => {
    for (const quality of ['full', 'low', 'off'] as const) {
      await at(quality);
      const w = battle('thunderstorm');
      w.condition!.squall = 1;
      const s = weatherScene();
      const view = WeatherView.create(s.scene, LAYOUT, w)!;
      view.update(w, new Interp(), s.cam, DT);
      const haze = s.drawn.fills.at(-1)!;
      view.handle([{ type: 'lightning', points: [{ x: w.behemoth.x + 80, y: w.behemoth.y }], hit: false }]);
      view.update(w, new Interp(), s.cam, DT);
      expect(s.drawn.chains, quality).toBe(quality === 'off' ? 1 : 0);
      expect(s.drawn.fills.at(-1)!, quality).toBeLessThan(haze * 0.2);
    }
  });
});

describe('the same battle, the same picture', () => {
  it('a thunderstorm stepped twice hands the same light, frame for frame, strikes and all', async () => {
    await at('full');
    const play = () => {
      const w = battle('thunderstorm', 'industrial', 7);
      devSquall(w, 'now');
      const light = battleLight(w, 'afternoon');
      const seen: string[] = [];
      let strikes = 0;
      for (let i = 0; i < 60 * 8; i++) {
        const f = frame(light, w);
        strikes += light.lastKeys.lights.filter((k) => /^strike:\d+$/.test(k)).length;
        seen.push(JSON.stringify([f.sun, f.least, f.lights, f.lines, light.lastKeys]));
      }
      return { hash: fnv1a(seen.join('\n')), strikes };
    };
    const a = play();
    expect(a.strikes).toBeGreaterThan(0);
    expect(play().hash).toBe(a.hash);
  }, 30_000);
});
