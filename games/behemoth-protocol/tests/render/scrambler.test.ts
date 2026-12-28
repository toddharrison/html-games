import { afterEach, describe, expect, it, vi } from 'vitest';
import { LightPilot } from '../../src/render/light/pilot';
import { outsideKey, startLight } from '../../src/render/light/lightSwitch';
import { BASE_FRAME, litOverlays, litPicture, makeLitSet, type LitPicture } from '../../src/render/lit';
import { bootTextures, hashOf, paintedTextures } from './boot';
import { setOnce } from '../../src/render/lit/once';
import { ENEMY_ART, LASER_LIGHT, RADAR } from '../../src/render/oldPictures/placeholder';
import { PAL } from '../../src/render/palette';
import { hexOf, opaque, top } from './lit/support';

/**
 * The scrambler's pictures (SPEC §7.15; render/lit/vehicles.ts `scramblerBody`, `scramblerMast`):
 * lit pictures only (never painted by hand), a light truck at the radar's size with a short mast
 * of two crossed bars, a magenta lamp at each tip; its wreck burnt out with no mast; and textures
 * under their keys at every quality, with copies for the screens outside the battle, made by the
 * light pilot (render/light/pilot.ts `unmade`, `swap`).
 */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const ART = ENEMY_ART.scrambler;
const pic = (key: string): LitPicture => litPicture(key)!;
/** The colour at a pixel, `#rrggbb`. */
const colourAt = (p: LitPicture, x: number, y: number) => `#${[0, 1, 2].map((c) => p.rgba[(y * p.w + x) * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;

describe("the scrambler's pictures", () => {
  it('are lit pictures under the keys its art names, the truck and its wreck at the radar truck’s size, its mast square and turned about its middle; none is painted by hand', () => {
    expect([ART.body, ART.wreck, ART.turret?.key]).toEqual(['scrambler_body', 'scrambler_wreck', 'scrambler_mast']);
    for (const key of [ART.body, ART.wreck!]) expect([pic(key).w, pic(key).h], key).toEqual([RADAR.body.w, RADAR.body.h]);
    const mast = pic('scrambler_mast');
    expect([mast.w, mast.h]).toEqual([ART.turret!.w, ART.turret!.w]);
    expect(ART.turret!.pivotX).toBe(mast.w / 2);
    for (const key of ['scrambler_body', 'scrambler_wreck', 'scrambler_mast']) expect(paintedTextures().has(key), key).toBe(false);
  });

  it("are plainly not the radar's (no dish, no jammer's radome) nor a gun truck's: the mast the same turned a quarter, no barrel to one side", () => {
    expect(ART.turret!.key).not.toBe(ENEMY_ART.mobileRadar.turret!.key);
    // The radar's radome is concrete; the scrambler's bed carries none.
    expect(hexOf(pic('scrambler_body')).colors.get(PAL.concreteDark) ?? 0).toBe(0);
    const mast = pic('scrambler_mast');
    const n = mast.w;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        // (x, y) turned a quarter about the middle.
        const [qx, qy] = [n - 1 - y, x];
        expect(colourAt(mast, qx, qy), `${x},${y}`).toBe(colourAt(mast, x, y));
        expect(mast.height[qy * n + qx]).toBe(mast.height[y * n + x]);
      }
    }
    // No wider than the truck: it stands over it.
    expect(n).toBeLessThanOrEqual(RADAR.body.h);
  });

  it("carry a lamp at each of the bars' four tips in the scrambler's magenta, the only magenta on it, and not the laser's or plasma's", () => {
    const mast = pic('scrambler_mast');
    const c = (mast.w - 1) / 2;
    for (const [x, y] of [[0, c], [mast.w - 1, c], [c, 0], [c, mast.w - 1]]) expect(colourAt(mast, x!, y!)).toBe(PAL.scrambler);
    expect(hexOf(mast).colors.get(PAL.scrambler)).toBe(4);
    for (const key of ['scrambler_mast', 'scrambler_body']) for (const not of [LASER_LIGHT, PAL.plasma]) expect(hexOf(pic(key)).colors.has(not), `${key} ${not}`).toBe(false);
  });

  it('stand the mast over the truck, and the wreck burnt out and lower, no lamp on it', () => {
    const [body, mast, wreck] = [pic(ART.body), pic('scrambler_mast'), pic(ART.wreck!)];
    // Every pixel of the mast, facing ahead on its pivot at the truck's middle, over the truck under it.
    for (const i of opaque(mast)) {
      const bx = Math.floor(body.w / 2 - ART.turret!.pivotX + (i % mast.w) + 0.5);
      const by = Math.floor(body.h / 2 - mast.h / 2 + Math.floor(i / mast.w) + 0.5);
      expect(mast.height[i]!, `${i}`).toBeGreaterThan(body.height[by * body.w + bx]!);
    }
    expect(top(wreck)).toBeLessThan(top(body));
    expect(hexOf(wreck).colors.get(PAL.ember) ?? 0).toBeGreaterThan(0);
    expect(hexOf(wreck).colors.has(PAL.scrambler)).toBe(false);
    expect(hexOf(wreck).colors.has(PAL.enemy)).toBe(false);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("the scrambler's textures", () => {
  it('are made under its keys at full, low, and off, with copies for the screens outside the battle: the lit pictures in battle where the light is worked, lit once at off and outside', async () => {
    const lit = makeLitSet();
    const once = setOnce(lit, litOverlays());
    const pilots = { worked: new LightPilot({} as HTMLCanvasElement, { render: () => {} } as never), off: new LightPilot({} as HTMLCanvasElement, null) };
    for (const quality of ['full', 'low', 'off'] as const) {
      const pilot = quality === 'off' ? pilots.off : pilots.worked;
      await startLight(quality, async () => ({ makeLight: () => pilot }));
      // As the boot does it (BootScene): the painted textures, the lit pictures' (the scrambler's among them), the copies, the pictures.
      const { manager, made } = bootTextures(pilot);
      pilot.swap(manager);
      for (const key of ['scrambler_body', 'scrambler_wreck', 'scrambler_mast']) {
        expect(outsideKey(manager, key), `${quality} ${key}`).toBe(`${key}~outside`);
        const want = (quality === 'off' ? once : lit).get(key)!.get(BASE_FRAME)!;
        expect(hashOf(made.get(key)!.data), `${quality} ${key} in battle`).toBe(hashOf(want.rgba));
        expect(hashOf(made.get(`${key}~outside`)!.data), `${quality} ${key} outside`).toBe(hashOf(once.get(key)!.get(BASE_FRAME)!.rgba));
      }
      // Said again (the dev console's lever): nothing made twice.
      const count = made.size;
      pilot.swap(manager);
      expect(made.size).toBe(count);
    }
  }, 60_000);
});
