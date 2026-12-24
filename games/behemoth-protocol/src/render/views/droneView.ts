import Phaser from 'phaser';
import type { BehemothState } from '../../sim/behemoth';
import { droneKind } from '../../sim/drones';
import type { Drone } from '../../sim/entities';
import type { Effects } from '../effects/effects';
import { pose, type Interp } from '../interp';
import { AIR_DEPTH } from './jumpView';
import { lightPilot, lightQuality } from '../light/lightSwitch';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/** Shadow offset (game px, screen space): the drone flies above whatever it's over. */
const SHADOW = { x: 2, y: 3 };
/** Sparks per second at the pod while a drone is patching it. */
const SPARK_RATE = 8;
/**
 * Where a drone is drawn under the light: over troops in the air (`AIR_DEPTH`), so a hunter is seen
 * over a jump trooper, and under the light (5.75), so it is lit and throws its own shadow.
 */
const LIT_DEPTH = AIR_DEPTH + 0.02;
/** Each kind's sheet (`makeTrailer`): one machine, its light and trim telling them apart. */
const SHEET = { drones: 'drone', sentinels: 'drone_sentinel', hunters: 'drone_hunter' } as const;

/**
 * The drones, from the trailer's bays or the hull's deck bays (SPEC §5.5 "Drone bays"): a small rotor sprite each, with a shadow below; a
 * repair drone sparks at the tread pod while it works. Views come and go with the sim's drones
 * (launched, docked, lost). Under the light (SPEC §11.5) a drone is drawn under it, lit, and its
 * picture says how high it flies, so the light throws its shadow and the painted one is drawn only at
 * quality off, where no light is worked.
 */
export class DroneViews {
  private readonly views = new Map<number, { body: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image }>();

  constructor(private readonly scene: Phaser.Scene) {}

  update(b: BehemothState, drones: readonly Drone[], ip: Interp, dt: number, time: number, fx: Effects): void {
    const live = new Set<number>();
    for (const d of drones) {
      if (!d.alive) continue;
      live.add(d.id);
      let v = this.views.get(d.id);
      if (!v) {
        const lit = lightPilot() !== null;
        v = {
          // Its painted shadow is shown only where the light is not worked (at off): the light throws its own.
          shadow: this.scene.add.image(0, 0, 'drone_shadow').setDepth(5.2).setAlpha(0.45),
          body: this.scene.add.sprite(0, 0, SHEET[droneKind(b, d) as keyof typeof SHEET] ?? 'drone', 0).setDepth(lit ? LIT_DEPTH : 7),
        };
        this.views.set(d.id, v);
      }
      const at = pose(ip, d);
      const x = viewX(at.x, at.y);
      const y = viewY(at.x);
      // Rotors flicker; each drone a little out of step with the others.
      v.body.setPosition(x, y).setRotation(viewAngle(at.heading)).setFrame(Math.floor(time * 24 + d.id) % 2);
      v.shadow.setPosition(Math.round(x + SHADOW.x), Math.round(y + SHADOW.y)).setVisible(lightQuality() === 'off');
      if (d.working && Math.random() < SPARK_RATE * dt) fx.sparks(at.x + (Math.random() - 0.5) * 6, at.y + (Math.random() - 0.5) * 6);
    }
    for (const [id, v] of this.views) {
      if (live.has(id)) continue;
      v.body.destroy();
      v.shadow.destroy();
      this.views.delete(id);
    }
  }
}
