import Phaser from 'phaser';
import { LIGHT } from '../../content/tuning';
import { viewX, viewY } from '../../viewTransform';
import type { SearchLamps } from './searchLamps';

/** Over the light, as the Monolith's running lamps are (render/views/monolithView.ts). */
const LENS_DEPTH = 5.9;
/** The lens's middle, and its rim, cool white. */
const LENS = 0xf0f6ff;

/**
 * Where each searchlight's beam comes from (SPEC §11.5 *Searchlights*; docs/features/12-searchlights.md
 * "Searchlights"): a small bright lens of a few pixels at the lamp's place, a 2×2 core of near white
 * in a dimmer rim of the beam's own colour, drawn over the light as the Monolith's running lamps
 * are, lit at its beam's eased strength (the place the battle's light gives the beam, times a
 * Monolith lamp's level as it dies: none where the light hands it none, so none at off, with the
 * lever off, or under the Monolith) and out with it. No mast, housing, or glow: the lens is the lamp. A wall's is drawn
 * whether or not the night shows the gun under it.
 */
export class SearchlightView {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    private readonly search: SearchLamps,
  ) {
    this.g = scene.add.graphics().setDepth(LENS_DEPTH).setBlendMode(Phaser.BlendModes.ADD);
  }

  /**
   * Draws the lenses: the Monolith's on its crest behind its prow as drawn (`prow`, the sim's x
   * interpolated; null with no Monolith), a wall's at its lamp; each at `shown`, the place the
   * battle's light gave its beam last frame (0 to 1), a Monolith's times its level.
   */
  update(prow: number | null, shown: (key: string) => number): void {
    const g = this.g.clear();
    const [r, gr, b] = LIGHT.search.color.map((c) => Math.round(c * 255));
    const rim = (r! << 16) | (gr! << 8) | b!;
    for (const l of this.search.lamps) {
      const k = (l.on === 'mono' ? l.level : 1) * shown(l.key);
      if (k <= 0) continue;
      const x = Math.round(viewX(l.x, l.y));
      const y = Math.round(l.on === 'mono' && prow !== null ? viewY(prow) + LIGHT.search.mono.back : viewY(l.x));
      g.fillStyle(rim, 0.4 * k).fillRect(x - 2, y - 2, 4, 4);
      g.fillStyle(LENS, k).fillRect(x - 1, y - 1, 2, 2);
    }
  }
}
