import { describe, expect, it, vi } from 'vitest';
import { LightPilot } from '../../src/render/light/pilot';
import { BASE_FRAME, litPicture } from '../../src/render/lit';
import { bootTextures, hashOf, paintedTextures, type Tex } from './boot';

/**
 * The pictures still painted by hand, pinned (SPEC §11.5): every texture the boot paints itself
 * (render/oldPictures/placeholder.ts, a hull's `textures`), and none of the light pilot's. Two kinds
 * are old pictures kept on purpose: the sector map's icons and the boats (the patrol boat's and the
 * gunboat's, until their lit pictures are made); the rest are what the light leaves alone
 * (render/lit/exempt.ts, a family's `exempt`): the effects, the rounds, the marks, the stains on the
 * ground, the hull's glow, the drones' shadow, the Strider's footprint, and two empty heat masks.
 * The values were recorded before the old pictures were deleted (in tests/render/oldArt.test.ts,
 * as it was then), and each must stay as it was.
 *
 * They are drawn into tests/render/boot.ts's stand-in canvas, so these are the painters' pictures
 * (what they ask a canvas for), not a browser's bytes of them.
 */

// The painters are Phaser code; nothing here draws. `Textures.CanvasTexture` is for the pilot's own `instanceof`.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** A texture's size, its pixels, and its frames with their rectangles (`__BASE` aside). */
const pin = (tex: Tex, rgba: Uint8ClampedArray = tex.data) =>
  hashOf(`${tex.width}x${tex.height}`, rgba, [...tex.frames].filter(([name]) => name !== BASE_FRAME).map(([name, f]) => `${name}:${f.cutX},${f.cutY},${f.cutWidth},${f.cutHeight}`).join(' '));

/** Every texture the boot paints by hand: 52 of them. */
const PAINTED: Record<string, string> = {
  // The sector map’s icons, a sheet a biome: kept old pictures.
  mapicons_temperate: '39bbba7e',
  mapicons_arctic: '234cefa5',
  mapicons_industrial: '0787c376',
  mapicons_desert: '544d4359',
  mapicons_wasteland: '9f5745d3',
  // The hull’s glow, the drones’ shadow, the two empty heat masks, and the Strider’s footprint.
  bh_glow: 'c04d8551',
  drone_shadow: 'ef2c7529',
  bh_barrel_ballistic_heat: 'ffee7fb9',
  wpn_ballisticMissile_heat: '343ba2fd',
  st_foot: '76fd0bc6',
  // The patrol boat and the gunboat: kept old pictures.
  boat_body: 'df9564f5',
  boat_way: 'f89a208d',
  boat_wreck: '38f8965d',
  boat_wake_a: 'c427c1e3',
  boat_wake_b: '3c06876a',
  boat_turret: 'fe176f10',
  gunboat_body: '5745c99b',
  gunboat_way: '7d3e70fb',
  gunboat_wreck: 'b7c22042',
  gunboat_wake_a: 'a51f8bf6',
  gunboat_wake_b: '4200f976',
  gunboat_turret: 'ddcf98f2',
  // The effects, the rounds, the marks, and the stains on the ground.
  px: 'b22b58ba',
  px2: 'a25dcc26',
  px3: 'c41666ba',
  puff: 'e2b3abfa',
  shell: '2566b4e1',
  eshell: 'c2b4fbac',
  plasma: 'be9d4554',
  plasma_pool0: '7d7b4445',
  plasma_pool1: 'c90b0ca0',
  oil_spill0: '675d9bea',
  oil_spill1: '028d8816',
  bullet: '1ba684b8',
  rifleRound: '88d45575',
  missile: '867484a9',
  rocket: 'd4413e7d',
  ballistic: 'ade8ed51',
  heavyRocket: '5eb82b42',
  bfr: '2588aab1',
  canister: 'a3072683',
  swarmMissile: '712e5c70',
  emissile: 'ed468539',
  lock: '5224c79e',
  flash: '65918d2a',
  char: 'c8d88992',
  scorch: 'ffcc72ad',
  trackmark: 'b1c1a6ec',
  glint: '303bb13a',
  threat: '17d17052',
  reticle: 'c1defe5e',
  padCursor: '73dd67d5',
};

describe('the pictures still painted by hand, pinned', () => {
  const painted = paintedTextures();

  it('are these 52 textures, each what it was', () => {
    expect(Object.fromEntries([...painted].map(([key, tex]) => [key, pin(tex)]))).toEqual(PAINTED);
  });

  it('none has a lit picture, and the page keeps them as they are painted', () => {
    for (const key of painted.keys()) expect(litPicture(key), key).toBeUndefined();
    // The boot, the pilot's textures made after them: each painted one as it was, and given no copy for the screens outside the battle.
    const { made } = bootTextures(new LightPilot({} as HTMLCanvasElement, null));
    for (const key of painted.keys()) {
      expect(pin(made.get(key)!), key).toBe(PAINTED[key]);
      expect(made.has(`${key}~outside`), key).toBe(false);
    }
  });

  it('two heat masks are empty, at their sizes: a missile does not glow with heat', () => {
    for (const [key, size] of [['bh_barrel_ballistic_heat', [22, 10]], ['wpn_ballisticMissile_heat', [48, 10]]] as const) {
      const tex = painted.get(key)!;
      expect([tex.width, tex.height], key).toEqual(size);
      expect(tex.data.every((v) => v === 0), key).toBe(true);
    }
  });

  it('a changed pixel changes its pin', () => {
    const tex = painted.get('boat_body')!;
    expect(pin(tex, tex.data.slice())).toBe(PAINTED.boat_body);
    const touched = tex.data.slice();
    touched[0]! ^= 1;
    expect(pin(tex, touched)).not.toBe(PAINTED.boat_body);
  });
});
