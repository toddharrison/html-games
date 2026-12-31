import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { LightPilot } from '../../src/render/light/pilot';
import { LOOKS } from '../../src/render/looks';
import { bootTextures, hashOf } from './boot';

/**
 * Every texture the boot makes, and both terrain sheets of every biome and look, laid out as they
 * were before the old pictures were deleted (light stage 3, section 12): each texture's key and
 * size, and each frame's name and rectangle (`__BASE` the whole), as one hash for the boot's and
 * one for each sheet. The values were recorded from the tree before the deletion
 * (the section's record, `node record.mjs before`), less the laser tower's old column and painted
 * shadow (`laser_column`, `laser_shadow`), which went with it, and the font (`font_pixel`, the
 * boot's last texture, made by render/text/pixelFont.ts and not here). The pixels are pinned elsewhere: the
 * lit pictures by their families' tests, the ones still painted by hand in tests/render/keptPictures.test.ts.
 */

// The boot's painters and the pilot are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * The boot's textures (and their copies for the screens outside the battle): 882 of them, with 1275 frames counting each
 * one's `__BASE` (828 and 1221, '9f38aac9', before the laser car's three pictures, Dec 29, 2026; 834 and 1227, 'ad301193',
 * before each drone bay was drawn at every count of drones from two to six, a key each and its wreck's, Dec 30, 2026).
 */
const BOOT = '8debf30f';

/** Both terrain sheets of every biome and look. */
const SHEETS: Record<string, string> = {
  clumps_arctic_deepSnow: '106a66b7',
  clumps_arctic_thaw: 'd54d26d2',
  clumps_arctic_windswept: '819a536f',
  clumps_desert_hamada: 'd0cedd73',
  clumps_desert_paleSand: '22361053',
  clumps_desert_redSand: 'cc76d598',
  clumps_industrial_chemical: 'd2ebee0b',
  clumps_industrial_cinders: 'c32ea139',
  clumps_industrial_rust: 'a1bd49d1',
  clumps_temperate_autumn: '9143ab3d',
  clumps_temperate_spring: '9a1c38ba',
  clumps_temperate_summer: '44c0af7a',
  clumps_wasteland_ash: '43a437db',
  clumps_wasteland_rustDust: 'c98e6f19',
  clumps_wasteland_toxic: 'baf2b4e4',
  tiles_arctic_deepSnow: 'd99a2d22',
  tiles_arctic_thaw: 'ed3e5fe7',
  tiles_arctic_windswept: '3b9c579a',
  tiles_desert_hamada: '22db281f',
  tiles_desert_paleSand: 'd4dc719f',
  tiles_desert_redSand: 'd54a07ce',
  tiles_industrial_chemical: 'd337d466',
  tiles_industrial_cinders: '903a1b50',
  tiles_industrial_rust: '882ba6a8',
  tiles_temperate_autumn: '22a9a987',
  tiles_temperate_spring: 'fc9344a6',
  tiles_temperate_summer: '8fc45dd6',
  tiles_wasteland_ash: 'a893d911',
  tiles_wasteland_rustDust: 'c450243f',
  tiles_wasteland_toxic: '0d0b7332',
};

/** A texture's and its frames' lines, as the record writes them. */
function layout(tex: { key: string; width: number; height: number; frames: ReadonlyMap<string, { cutX: number; cutY: number; cutWidth: number; cutHeight: number }> }): string[] {
  return [`tex ${tex.key} ${tex.width}x${tex.height}`, ...[...tex.frames].map(([name, f]) => `frame ${tex.key}#${name} ${f.cutX},${f.cutY} ${f.cutWidth}x${f.cutHeight}`)];
}

describe('the boot and the terrain sheets, laid out as before', { timeout: 60_000 }, () => {
  const looks = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => [biome, look] as const));
  const { made } = bootTextures(new LightPilot({} as HTMLCanvasElement, null), looks);
  const sheet = (key: string) => /^(tiles|clumps)_/.test(key);

  it('every boot texture has the key, size, frames, and rectangles it had', () => {
    const boot = [...made.values()].filter((tex) => !sheet(tex.key));
    const lines = boot.flatMap(layout);
    expect([boot.length, lines.length - boot.length]).toEqual([882, 1275]);
    expect(hashOf(lines.sort().join('\n'))).toBe(BOOT);
  });

  it('both terrain sheets of every biome and look have the size, frames, and rectangles they had', () => {
    const got = Object.fromEntries([...made.values()].filter((tex) => sheet(tex.key)).map((tex) => [tex.key, hashOf(layout(tex).sort().join('\n'))]));
    expect(got).toEqual(SHEETS);
  });

  it('a moved frame changes the pin', () => {
    const tex = made.get('bh_tread')!;
    const moved = new Map([...tex.frames].map(([name, f]) => [name, name === '1' ? { ...f, cutY: f.cutY + 1 } : f]));
    expect(hashOf(layout({ ...tex, key: tex.key, width: tex.width, height: tex.height, frames: moved }).join())).not.toBe(hashOf(layout(tex).join()));
  });
});
