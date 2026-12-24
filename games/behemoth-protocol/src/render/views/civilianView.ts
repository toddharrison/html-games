import Phaser from 'phaser';
import type { Civilian } from '../../sim/civilians';
import { pose, type Interp } from '../interp';
import { CLUMP, frameName } from './tileFrames';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/** Just over the road and its parked cars (0.5), under every unit. */
const DEPTH = 0.6;

/**
 * Civilian cars under way (sim/civilians.ts): each is the parked car it was a moment ago, lifted
 * off its tile and turned to the way it's driving. Drawn from the terrain's own overlay sheet
 * (`sheet`: the battle's `clumps_<biome>_<look>`), so it's the same car in the same paint.
 */
export class CivilianViews {
  private readonly cars = new Map<number, Phaser.GameObjects.Image>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sheet: string,
  ) {}

  update(civilians: readonly Civilian[], ip: Interp): void {
    const live = new Set<number>();
    for (const c of civilians) {
      live.add(c.id);
      let img = this.cars.get(c.id);
      if (!img) {
        // The nose-up car: up the screen is up the field, the way heading 0 points.
        img = this.scene.add.image(0, 0, this.sheet, frameName.car(true, c.variant, 0)).setDepth(DEPTH);
        img.setDisplayOrigin(CLUMP / 2, CLUMP / 2);
        this.cars.set(c.id, img);
      }
      const at = pose(ip, c);
      img.setPosition(viewX(at.x, at.y), viewY(at.x)).setRotation(viewAngle(at.heading) + Math.PI / 2);
    }
    for (const [id, img] of this.cars) {
      if (live.has(id)) continue;
      img.destroy();
      this.cars.delete(id);
    }
  }
}
