import type { Sun } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import { spread } from './flameField';
import type { LitSky } from '../light/lightSwitch';

/**
 * Smoke's shade on what is under it (SPEC §11.5 "Smoke"; render/effects/flameLayer.ts draws it), render-only and pure: how
 * deep it is under the battle's sky, how much of it smoke of a thickness gives, and where it falls. The smoke field's
 * thickness (render/effects/flameField.ts `HeatField.thickness`) is all it reads, so the same smoke gives the same shade.
 */

/**
 * How much of the light thick smoke takes off what is under it, at its thickest, under `sky`: `LIGHT.smoke.shade` of
 * it by day, the moon's share of that by night (its strength over the noon sun's), and never so much that anything
 * under it falls below the least light: the least any surface takes is its sky (in a shadow, turned away) or the
 * least light, the more of the two, in each channel, and the shade leaves at least the least light of that.
 */
export function shadeDepth(sky: LitSky): number {
  const { sun, least } = sky;
  const share = Math.min(1, sun.strength / LIGHT.sun.noon.strength);
  const floor = Math.min(...sun.sky.map((c) => Math.max(c, least)));
  return Math.max(0, Math.min(LIGHT.smoke.shade * share, 1 - least / floor));
}

/** How much of the shade smoke of `thickness` (0 to 255, as `HeatField.thickness` gives it) gives: none under `LIGHT.smoke.wisp`, all of it from `thick`, eased between. */
export function shadeOf(thickness: number): number {
  const { wisp, thick } = LIGHT.smoke;
  const t = Math.max(0, Math.min(1, (thickness - wisp) / Math.max(1, thick - wisp)));
  return t * t * (3 - 2 * t);
}

/** Where the shade falls from the smoke over it, in whole game pixels across and down the screen: away from `sun`, as from smoke `LIGHT.smoke.lean` px up (at most three times that, when the sun is low). */
export function shadeLean(sun: Sun): { x: number; y: number } {
  if (sun.elevation <= 0) return { x: 0, y: 0 };
  const d = Math.min(3, 1 / Math.tan(sun.elevation)) * LIGHT.smoke.lean;
  return { x: Math.round(-Math.sin(sun.bearing) * d), y: Math.round(Math.cos(sun.bearing) * d) };
}

/**
 * The shade as a picture (`out`, RGBA, `gw` × `gh`) from the smoke's thickness block by block (`HeatField.thickness`):
 * black, as opaque as the shade is deep (`depth`) where the smoke about it is thick, and blurred twice over the blocks
 * round each one, so its edge eases off over a few blocks and never a hard one. Gives whether any of it shades.
 */
export function paintShade(thickness: Uint8Array, gw: number, gh: number, depth: number, out: Uint8ClampedArray): boolean {
  // The rows any smoke is in, and the blurs' reach past them.
  let [r0, r1] = [gh, -1];
  for (let i = 0; i < thickness.length; i++) {
    if (thickness[i] === 0) continue;
    r0 = Math.min(r0, Math.floor(i / gw));
    r1 = Math.floor(i / gw);
  }
  // How thick it is about each block (a puff's own middle is no thick smoke), then the shade that gives, softened twice.
  const b = new Uint8Array(thickness.length);
  spread(thickness, b, gw, gh, r0 - 2, r1 + 2);
  const a = Uint8Array.from(b, (t) => Math.round(255 * depth * shadeOf(t)));
  spread(a, b, gw, gh, r0 - 4, r1 + 4);
  spread(b, a, gw, gh, r0 - 6, r1 + 6);
  let any = false;
  for (let i = 0; i < a.length; i++) {
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 0;
    out[i * 4 + 3] = a[i]!;
    any ||= a[i]! > 0;
  }
  return any;
}
