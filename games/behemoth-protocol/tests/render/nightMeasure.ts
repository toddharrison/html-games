import { decodeLight, LIGHT_MAX, lightHeights, type OpenLight, type Sun } from '@html-games/light/webgl';
import type Phaser from 'phaser';
import { battleLayout, RESOLUTION } from '../../src/config';
import type { BiomeId } from '../../src/content/biomes';
import { LIGHT } from '../../src/content/tuning';
import { SMOKE_RAMP } from '../../src/render/effects/flameLayer';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import type { Pools } from '../../src/render/light/pools';
import { sunOf } from '../../src/render/light/lights';
import { BASE_FRAME, makeLitSet, type LitPicture } from '../../src/render/lit';
import { LOOKS, lookPalette } from '../../src/render/looks';
import { shadeDepth } from '../../src/render/effects/smokeShade';
import { TILE } from '../../src/render/views/tileFrames';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { devFire } from '../../src/sim/dev';
import { newRun } from '../../src/sim/run';
import { createWorld, type World } from '../../src/sim/world';
import { viewY } from '../../src/viewTransform';

/**
 * How bright the night is, measured in Node (SPEC §11.5 "Night", "Smoke"; tests/render/nightSmoke.test.ts, and the
 * table `npm run lit:night` prints): the pictures' own colours under the light as the layer works it, by the light
 * package's CPU twin (`lightHeights`, the soft look), on a small window of level ground round the point measured. A
 * brightness is the Rec. 709 luma of what is drawn, 0 to 1 (the colour times the light, plus what the lights add).
 * Phaser must be stood in for by whoever imports this (the pilot is Phaser code; nothing here draws).
 */

export type Colour = readonly [number, number, number];

export const luma = (c: Colour): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hex = (s: string): Colour => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as unknown as Colour;
const rgbOf = (n: number): Colour => [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];

/** A biome's open ground (its first look's ground tone), its paved road, and its water, as painted. */
export function grounds(biome: BiomeId): { ground: Colour; road: Colour; water: Colour } {
  const look = LOOKS[biome][0]!;
  const pal = lookPalette(biome, look);
  return { ground: hex(look.tones[0][0]), road: hex(pal.asphalt), water: hex(pal.water) };
}

/** The units measured: the player's hull, trailer, and drone; the enemy's light tank, heavy tank, carrier, jeep, infantry, and spider walker. */
export const UNITS = { player: ['bh_hull', 'tr_body_trailer', 'drone'], enemy: ['lt_body', 'ht_body', 'apc_body', 'jeep_body', 'inf_1', 'walker_body'] } as const;

let set: ReturnType<typeof makeLitSet> | null = null;
/** A unit's lit picture (its first frame). */
export function pictureOf(key: string): LitPicture {
  set ??= makeLitSet();
  const frames = set.get(key)!;
  return frames.get(BASE_FRAME) ?? [...frames.values()][0]!;
}

/** What the light falls with: the sun or the moon, the least light, and the battle's lights. */
export interface Lighting {
  sun: Sun;
  least: number;
  lights?: readonly OpenLight[];
  /** The point is in the shadow of a tall wall standing toward the sun (a building's, a wood's). */
  shadowed?: boolean;
  /** How far from the point the wall's near face stands, px (default 14): nearer, for a sun so high its shadows are short (a storm's). */
  wallAt?: number;
}

/** Noon, and the moon by night, as the battle hands them to the layer. */
export const NOON: Lighting = { sun: sunOf('noon'), least: LIGHT.least };
export const MOON: Lighting = { sun: sunOf('night'), least: LIGHT.nightLeast };

const WINDOW = 64;
const WALL = 40;

/**
 * The light at each pixel of a window of level ground `WINDOW` px square with its middle at (x, y) of the view, and
 * `pic` standing in its middle if given: per pixel, the light (a multiplier) and what the lights add, by the CPU twin.
 */
function lit(at: { x: number; y: number }, how: Lighting, pic?: LitPicture): { light: Float32Array; added: Float32Array; x0: number; y0: number } {
  const top = LIGHT.top;
  const level = new Float32Array(WINDOW * WINDOW);
  const x0 = Math.round(at.x) - WINDOW / 2;
  const y0 = Math.round(at.y) - WINDOW / 2;
  if (pic) {
    const [px, py] = [WINDOW / 2 - Math.floor(pic.w / 2), WINDOW / 2 - Math.floor(pic.h / 2)];
    for (let j = 0; j < pic.h; j++) for (let i = 0; i < pic.w; i++) level[(py + j) * WINDOW + px + i] = pic.height[j * pic.w + i]!;
  }
  if (how.shadowed) {
    // A wall across the way to the sun, 14 (or `wallAt`) to 8 px past that from the middle: the middle and what stands there are in its shadow.
    const near = how.wallAt ?? 14;
    const [sx, sy] = [Math.sin(how.sun.bearing), -Math.cos(how.sun.bearing)];
    for (let j = 0; j < WINDOW; j++) {
      for (let i = 0; i < WINDOW; i++) {
        const [dx, dy] = [i + 0.5 - WINDOW / 2, j + 0.5 - WINDOW / 2];
        const along = dx * sx + dy * sy;
        if (along >= near && along <= near + 8 && Math.abs(dx * -sy + dy * sx) <= 24) level[j * WINDOW + i] = WALL;
      }
    }
  }
  const data = new Uint8Array(WINDOW * WINDOW);
  const fine = new Uint8Array(WINDOW * WINDOW);
  level.forEach((v, i) => {
    const l = (Math.min(v, top) / top) * 255;
    data[i] = Math.floor(l);
    fine[i] = Math.min(255, Math.round((l - Math.floor(l)) * 256));
  });
  const lights = (how.lights ?? []).map((l) => ({ ...l, shadows: false }));
  const out = lightHeights({ w: WINDOW, h: WINDOW, data, fine }, { area: { x: x0, y: y0, w: WINDOW, h: WINDOW }, top, sun: how.sun, lights, casters: 0, least: how.least, steps: LIGHT.steps, shadow: LIGHT.shadow, added: true }, 'soft');
  const light = new Float32Array(WINDOW * WINDOW * 3);
  const added = new Float32Array(WINDOW * WINDOW * 3);
  const half = WINDOW * WINDOW * 4;
  for (let i = 0; i < WINDOW * WINDOW; i++) {
    for (let c = 0; c < 3; c++) {
      light[i * 3 + c] = decodeLight(out[i * 4 + c]!);
      added[i * 3 + c] = out[half + i * 4 + c]! / 255;
    }
  }
  return { light, added, x0, y0 };
}

/** A colour under a pixel's light, as the layer lays it over the picture: colour × light, plus what the lights add, held to 1. */
function under(c: Colour, light: Float32Array, added: Float32Array, i: number): Colour {
  return [0, 1, 2].map((k) => Math.min(1, c[k]! * light[i * 3 + k]! + added[i * 3 + k]!)) as unknown as Colour;
}

/** The light on level open ground at a point of the view (its middle pixel), and what the lights add there. */
export function lightOn(at: { x: number; y: number }, how: Lighting): { light: Colour; added: Colour } {
  const { light, added } = lit(at, how);
  const i = (WINDOW / 2) * WINDOW + WINDOW / 2;
  return { light: [light[i * 3]!, light[i * 3 + 1]!, light[i * 3 + 2]!], added: [added[i * 3]!, added[i * 3 + 1]!, added[i * 3 + 2]!] };
}

/**
 * How bright `colour` is drawn on level open ground at a point of the view (its middle pixel) with
 * cheap pools of light laid in as the frame lays them (render/light/pools.ts, render/light/pilot.ts
 * `show`): the light by the CPU twin and the pools' light added to it (a byte each, as the two
 * pictures are laid together), and what both add, at `share` of the pools (the kind's eased share).
 */
export function pooledGroundAt(colour: Colour, at: { x: number; y: number }, how: Lighting, pools: Pools, share = 1): number {
  const { light, added } = lit(at, how);
  const i = (WINDOW / 2) * WINDOW + WINDOW / 2;
  const p = pools.at(at.x, at.y);
  const c = [0, 1, 2].map((k) => Math.min(1, colour[k]! * Math.min(LIGHT_MAX, light[i * 3 + k]! + p.light[k]! * share) + Math.min(1, added[i * 3 + k]! + p.added[k]! * share))) as unknown as Colour;
  return luma(c);
}

/** How bright `colour` is drawn on level open ground at a point of the view (its middle pixel). */
export function groundAt(colour: Colour, at: { x: number; y: number }, how: Lighting): number {
  const { light, added } = lit(at, how);
  return luma(under(colour, light, added, (WINDOW / 2) * WINDOW + WINDOW / 2));
}

/**
 * A unit standing at a point of the view on `ground`: how bright it is drawn (the mean of its pixels), how bright the
 * ground beside it, and how far its pixels are from the ground's brightness on average (what it is made out by).
 */
export function unitAt(key: string, ground: Colour, at: { x: number; y: number }, how: Lighting): { unit: number; ground: number; apart: number; colour: Colour } {
  const pic = pictureOf(key);
  const { light, added } = lit(at, how, pic);
  const flat = lit(at, how);
  const [px, py] = [WINDOW / 2 - Math.floor(pic.w / 2), WINDOW / 2 - Math.floor(pic.h / 2)];
  let [sum, apart, n] = [0, 0, 0];
  const mean = [0, 0, 0];
  for (let j = 0; j < pic.h; j++) {
    for (let i = 0; i < pic.w; i++) {
      const p = (j * pic.w + i) * 4;
      if (pic.rgba[p + 3]! < 128) continue;
      const at = (py + j) * WINDOW + px + i;
      const drawn = under([pic.rgba[p]! / 255, pic.rgba[p + 1]! / 255, pic.rgba[p + 2]! / 255], light, added, at);
      const beside = luma(under(ground, flat.light, flat.added, at));
      sum += luma(drawn);
      apart += Math.abs(luma(drawn) - beside);
      drawn.forEach((v, k) => (mean[k]! += v));
      n++;
    }
  }
  return { unit: sum / n, ground: groundAt(ground, at, how), apart: apart / n, colour: mean.map((v) => v / n) as unknown as Colour };
}

/** How far apart two colours are (Euclidean, 0 to 1 a channel): what tells the player's grey-blue from the enemy's rust. */
export const distance = (a: Colour, b: Colour): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The smoke's grey where it is thick (`SMOKE_RAMP` at heat 120, as drawn), and how opaque. */
export const THICK = (() => {
  const stop = [...SMOKE_RAMP].reverse().find((s) => s.heat <= 120)!;
  return { colour: rgbOf(stop.color), alpha: stop.alpha };
})();

/**
 * Thick smoke over `ground` at a point, as drawn: its grey (by night `LIGHT.smoke.night` of it) laid over the ground at
 * its opacity, the ground under it shaded by the smoke's shade, all of it under the light there.
 */
export function smokeAt(ground: Colour, at: { x: number; y: number }, how: Lighting, night: boolean): { luma: number; colour: Colour } {
  const { light, added } = lit(at, how);
  const k = night ? LIGHT.smoke.night : 1;
  const shade = 1 - shadeDepth({ time: night ? 'night' : 'noon', sun: how.sun, least: how.least });
  const c = [0, 1, 2].map((i) => ground[i]! * shade * (1 - THICK.alpha) + THICK.colour[i]! * k * THICK.alpha) as unknown as Colour;
  const colour = under(c, light, added, (WINDOW / 2) * WINDOW + WINDOW / 2);
  return { luma: luma(colour), colour };
}

/** Node has no ImageData: one that holds a size (the pilot's picture of heights is one; it is not built here). */
export function standInImageData(): void {
  globalThis.ImageData ??= class {
    readonly data: Uint8ClampedArray;
    constructor(
      readonly width: number,
      readonly height: number,
    ) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  } as unknown as typeof ImageData;
}

/**
 * The lights of a night battle as the battle hands them to the layer: seed 37's temperate village ahead set alight
 * (the console's *Fire ahead*), two seconds of the light on so every fire is up. Gives the hull's three spotlights,
 * the fires' lights, and two points of the view: one in the turret lamp's beam, 70 px out, and one beside the biggest fire.
 */
export function nightLights(): { world: World; lamps: OpenLight[]; fires: OpenLight[]; inLamp: { x: number; y: number }; byFire: { x: number; y: number } } {
  standInImageData();
  const world = createWorld(battleWorldOptions(newRun(37, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, condition: 'night' }));
  world.encounter.off = true;
  devFire(world);
  const layout = battleLayout(RESOLUTION, TILE);
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, layout, world);
  light.time = 'night';
  const [x0, y0] = [-104, Math.floor(viewY(world.behemoth.x) - 0.75 * layout.height) - 104];
  for (let i = 0; i < 120; i++) light.light(x0, y0, world, 1 / 60);
  const handed = light.last!.lights!;
  const keys = light.lastKeys.lights;
  const lamps = handed.filter((_, i) => keys[i]!.startsWith('lamp:'));
  const fires = handed.filter((_, i) => keys[i]!.startsWith('fire:'));
  const turret = lamps.reduce((a, b) => (b.reach > a.reach ? b : a));
  const inLamp = { x: turret.x + Math.sin(turret.spot!.bearing) * 70, y: turret.y - Math.cos(turret.spot!.bearing) * 70 };
  const big = fires.reduce((a, b) => (b.strength > a.strength ? b : a));
  const byFire = { x: big.x + big.reach * 0.35, y: big.y };
  return { world, lamps, fires, inLamp, byFire };
}

/**
 * A unit standing on level ground under a light that throws shadows, its middle `out` px to the
 * right of the light's foot: how far its shadow reaches past its own far edge, px, straight on
 * (where the ground's light is under nine tenths of what it is with nothing standing there), by
 * the CPU twin, the soft look.
 */
export function shadowPast(key: string, lamp: OpenLight, out: number, how: Lighting): number {
  const pic = pictureOf(key);
  const [w, h] = [96, 96];
  const [mx, my] = [Math.round(lamp.x + out), Math.round(lamp.y)];
  const x0 = mx - w / 2;
  const y0 = my - h / 2;
  const top = LIGHT.top;
  const level = new Float32Array(w * h);
  const [px, py] = [w / 2 - Math.floor(pic.w / 2), h / 2 - Math.floor(pic.h / 2)];
  for (let j = 0; j < pic.h; j++) for (let i = 0; i < pic.w; i++) level[(py + j) * w + px + i] = pic.height[j * pic.w + i]!;
  const run = (with_: boolean) => {
    const data = new Uint8Array(w * h);
    const fine = new Uint8Array(w * h);
    if (with_) {
      level.forEach((v, i) => {
        const l = (Math.min(v, top) / top) * 255;
        data[i] = Math.floor(l);
        fine[i] = Math.min(255, Math.round((l - Math.floor(l)) * 256));
      });
    }
    return lightHeights({ w, h, data, fine }, { area: { x: x0, y: y0, w, h }, top, sun: how.sun, lights: [{ ...lamp, shadows: true }], casters: 1, least: how.least, steps: LIGHT.steps, shadow: LIGHT.shadow }, 'soft');
  };
  const [lit, bare] = [run(true), run(false)];
  // The unit's far edge along the way (+x), then the ground past it.
  let edge = 0;
  for (let j = 0; j < pic.h; j++) for (let i = 0; i < pic.w; i++) if (pic.height[j * pic.w + i]! > 0) edge = Math.max(edge, px + i);
  let far = edge;
  for (let x = edge + 1; x < w; x++) {
    const o = ((h / 2) * w + x) * 4;
    if (lit[o]! < 0.9 * bare[o]!) far = x;
  }
  return far - edge;
}