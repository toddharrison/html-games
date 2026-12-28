import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { battleLayout, RESOLUTION } from '../../src/config';
import type { ChassisId } from '../../src/content/chassis';
import type { ArmorKind } from '../../src/content/upgrades';
import { LightPilot } from '../../src/render/light/pilot';
import { outsideKey, setLightQuality, startLight } from '../../src/render/light/lightSwitch';
import { BASE_FRAME, litOverlays, makeLitSet, type LitPicture, type LitSet } from '../../src/render/lit';
import { armorKeys, armorSet } from '../../src/render/lit/armor';
import { bootTextures as boot0, hashOf } from '../render/boot';
import { setOnce } from '../../src/render/lit/once';
import { TILE } from '../../src/render/views/tileFrames';
import { devArmorKind } from '../../src/sim/dev';
import { newRun } from '../../src/sim/run';
import { createWorld, type World } from '../../src/sim/world';

/** The battle hull's plates in its armor's look, live (render/light/pilot.ts `LightPilot.dress`; SPEC §5.7 "Seen on the hull"). */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** Every texture the boot makes (tests/render/boot.ts), as a battle has them before the light's pictures go in, and a frame of one as Phaser's. */
function bootTextures(pilot: LightPilot) {
  const t = boot0(pilot);
  return { ...t, frame: (key: string, name: string) => t.made.get(key)!.get(name) as unknown as Phaser.Textures.Frame };
}

const pilots: Partial<Record<'lit' | 'dark', LightPilot>> = {};
let sets: { lit: LitSet; once: LitSet } | null = null;
/** The boot set and its once-lit set, as the pilot makes them. */
const boot = () => (sets ??= (() => {
  const lit = makeLitSet();
  return { lit, once: setOnce(lit, litOverlays()) };
})());

/** A page started at `quality` with a real pilot (a stand-in light layer where the light is worked), its boot textures in and swapped as BootScene leaves them. */
async function page(quality: 'full' | 'low' | 'off') {
  const which = quality === 'off' ? 'dark' : 'lit';
  const pilot = (pilots[which] ??= new LightPilot({} as HTMLCanvasElement, quality === 'off' ? null : ({ render: () => {} } as never)));
  await startLight(quality, async () => ({ makeLight: () => pilot }));
  const textures = bootTextures(pilot);
  pilot.swap(textures.manager);
  return { pilot, ...textures };
}

function world(chassis: ChassisId, kind?: ArmorKind): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, chassis).behemoth, recipe: { biome: 'temperate', approach: null } });
  if (kind) w.behemoth.upgrades.armorFit = { gen: 1, kind };
  return w;
}

/** Anything asked of it gives it back; a number of it is 0 (the light's own drawing, which nothing here looks at). */
const anything: unknown = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything });
/** `o`, and anything it has not got. */
const withAnything = <T extends object>(o: T): T => new Proxy(o, { get: (t, key) => (key in t ? t[key as keyof T] : anything) });

/** A battle set up as TopDownBattleScene sets one up: the swap, then the battle's light from the pilot. A scene with nothing in it. */
function battle(p: Awaited<ReturnType<typeof page>>, w: World) {
  p.pilot.swap(p.manager);
  const scene = withAnything({ textures: withAnything(p.manager), cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } }) as unknown as Phaser.Scene;
  return p.pilot.battle(scene, battleLayout(RESOLUTION, TILE), w);
}

const bytes = (pic: LitPicture) => hashOf(pic.rgba);

/** What a hull's plate and wear textures hold, and the heights standing there: in `kind` (composite when undefined), lit where the light is worked or lit once. */
function holds(p: Awaited<ReturnType<typeof page>>, chassis: ChassisId, kind: ArmorKind | undefined, worked: boolean): void {
  const pictures = kind ? armorSet(chassis, kind) : boot();
  for (const key of armorKeys(chassis)) {
    for (const [name, pic] of pictures.lit.get(key)!) {
      const shown = worked ? pic : pictures.once.get(key)!.get(name)!;
      expect(p.pixels(key, name), `${key}#${name} in ${kind ?? 'composite'}`).toBe(bytes(shown));
      expect(p.pilot.heightsOf(p.frame(key, name))?.pic.height, `${key}#${name}'s heights`).toEqual(pic.height);
      // The copy for the screens outside the battle stays composite's, lit once.
      const outside = outsideKey(p.manager, key);
      if (outside !== key) expect(p.pixels(outside, name), `${outside}#${name}`).toBe(bytes(boot().once.get(key)!.get(name)!));
    }
  }
}

describe('the battle hull’s plates in its armor’s look', () => {
  it('a battle starts in its hull’s kind at full, low, and off; composite starts as today', async () => {
    for (const quality of ['full', 'low', 'off'] as const) {
      for (const kind of ['faceHardened', 'reactive', 'ablative', undefined] as const) {
        const p = await page(quality);
        battle(p, world('class2', kind));
        holds(p, 'class2', kind, quality !== 'off');
      }
    }
  }, 60_000);

  it('the dev console’s Armor row changes the live hull’s plates within a frame, and composite puts composite’s bytes back', async () => {
    for (const quality of ['full', 'off'] as const) {
      const p = await page(quality);
      const w = world('class2');
      const light = battle(p, w);
      holds(p, 'class2', undefined, quality !== 'off');
      for (const kind of ['reactive', 'ablative', 'faceHardened'] as const) {
        devArmorKind(w, kind);
        light.update(0, w);
        holds(p, 'class2', kind, quality !== 'off');
      }
      devArmorKind(w, null);
      light.update(0, w);
      holds(p, 'class2', undefined, quality !== 'off');
    }
  }, 60_000);

  it('the quality lever keeps the kind, both ways', async () => {
    const p = await page('full');
    battle(p, world('class2', 'reactive'));
    holds(p, 'class2', 'reactive', true);
    expect(setLightQuality('off', p.manager)).toBe('off');
    holds(p, 'class2', 'reactive', false);
    expect(setLightQuality('low', p.manager)).toBe('low');
    holds(p, 'class2', 'reactive', true);
  }, 60_000);

  it('a battle after one in a kind never shows it: another hull, or composite (the attract battle), puts composite back', async () => {
    const p = await page('full');
    battle(p, world('class2', 'reactive'));
    battle(p, world('lance', 'ablative'));
    holds(p, 'class2', undefined, true);
    holds(p, 'lance', 'ablative', true);
    battle(p, world('class2'));
    holds(p, 'lance', undefined, true);
    holds(p, 'class2', undefined, true);
  }, 60_000);

  it('the side zones go with the plates: the pods, legs, skirts, and flank rows show the kind, live, and the Carrier on the Class II’s pods shows its own', async () => {
    const SIDE: [ChassisId, string, string][] = [['class2', 'bh_tread', '0'], ['class2', 'bh_wear_side', '3'], ['dreadnought', 'dn_tread_outer', '1'], ['lance', 'ln_tread', '2'], ['strider', 'st_leg', '0'], ['strider', 'st_hull', BASE_FRAME], ['skimmer', 'sk_skirt', '4'], ['skimmer', 'sk_wear_flank', '2']];
    const p = await page('full');
    for (const [chassis, key, name] of SIDE) {
      const w = world(chassis);
      const light = battle(p, w);
      expect(p.pixels(key, name), `${key}#${name} composite`).toBe(bytes(boot().lit.get(key)!.get(name)!));
      devArmorKind(w, 'ablative');
      light.update(0, w);
      const dressed = armorSet(chassis, 'ablative').lit.get(key)!.get(name)!;
      expect(p.pixels(key, name), `${key}#${name} ablative`).toBe(bytes(dressed));
      expect(bytes(dressed), `${key}#${name}`).not.toBe(bytes(boot().lit.get(key)!.get(name)!));
    }
    battle(p, world('class2', 'reactive'));
    battle(p, world('carrier', 'faceHardened'));
    expect(p.pixels('bh_tread', '0')).toBe(bytes(armorSet('carrier', 'faceHardened').lit.get('bh_tread')!.get('0')!));
    battle(p, world('strider'));
    expect(p.pixels('bh_tread', '0')).toBe(bytes(boot().lit.get('bh_tread')!.get('0')!));
  }, 60_000);

  it('every hull’s plates take every kind', async () => {
    const p = await page('full');
    for (const chassis of ['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier'] as const) {
      for (const kind of ['faceHardened', 'reactive', 'ablative'] as const) {
        battle(p, world(chassis, kind));
        holds(p, chassis, kind, true);
      }
    }
  }, 60_000);
});
