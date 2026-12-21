import type Phaser from 'phaser';
import type { Quality } from '../config';
import type { LightPilot } from './light/pilot';

/**
 * The page's light (SPEC §11.5; render/light/pilot.ts): the pilot, and the quality the page is at.
 * main.ts starts it before the game is made (`startLight`). At full and low there is a pilot: a
 * battle is drawn in the lit pictures under the light. At off, asked for or because the browser
 * has no WebGL2, there is none, and every view draws as the game did before the light; what must
 * draw differently under the light asks here.
 */
let pilot: LightPilot | null = null;
let worked: Exclude<Quality, 'off'> = 'full';

/**
 * The page's light at `asked` (`qualityFromUrl`): at full or low the pilot's code is fetched
 * (`load`) and made; where it can't be (no WebGL2: `makeLight` gives null) the page is at off,
 * with no error. At off nothing is fetched.
 */
export async function startLight(asked: Quality, load: () => Promise<{ makeLight(): LightPilot | null }>): Promise<void> {
  pilot = asked === 'off' ? null : (await load()).makeLight();
  if (asked !== 'off') worked = asked;
}

/** The pilot for this page, or null at off: whether a battle draws the lit pictures. */
export function lightPilot(): LightPilot | null {
  return pilot;
}

/** The quality the page is at now: off without a pilot (asked for, or no WebGL2), else full or low as asked or as the dev console last set it. */
export function lightQuality(): Quality {
  return pilot ? worked : 'off';
}

/** The dev console's lever, between full and low, live; with no pilot (at off) it does nothing. */
export function setLightQuality(quality: Exclude<Quality, 'off'>): void {
  worked = quality;
}

/** What a boot texture's copy for the screens outside the battle is named: its key and this. */
const OUTSIDE = '~outside';

/**
 * The screens outside the battle keep pictures of their own: before the light's pictures take
 * the boot textures `keys` (BootScene, the pilot's `bootKeys`), each is copied as it is, frames
 * and all, under its key and `OUTSIDE`, once. A lit picture with no light on it reads flat, and the
 * title's attract battle holds the lit ones under the same keys while the service record is open.
 */
export function keepOutside(textures: Phaser.Textures.TextureManager, keys: readonly string[]): void {
  for (const key of keys) {
    if (!textures.exists(key) || textures.exists(key + OUTSIDE)) continue;
    const tex = textures.get(key);
    const source = tex.getSourceImage() as HTMLCanvasElement;
    const copy = textures.createCanvas(key + OUTSIDE, source.width, source.height)!;
    copy.getContext().drawImage(source, 0, 0);
    for (const name of tex.getFrameNames()) {
      const f = tex.get(name);
      copy.add(name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
    }
    copy.refresh();
  }
}

/** The texture a screen outside the battle (the service record) draws for the boot texture `key`: the copy `keepOutside` made, or, where there is none (at off, or a texture the light leaves alone), the key itself. */
export function outsideKey(textures: Phaser.Textures.TextureManager, key: string): string {
  return textures.exists(key + OUTSIDE) ? key + OUTSIDE : key;
}
