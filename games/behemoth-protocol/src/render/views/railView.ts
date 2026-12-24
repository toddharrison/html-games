import Phaser from 'phaser';
import type { BattleLayout } from '../../config';
import type { WeaponDef } from '../../content/weapons';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { makeWake, paintWake, splatWake, WAKE_LOOKS, wakeDone, wakeTable, type Wake } from '../effects/railWake';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/**
 * The railgun's and coilgun's shots (SPEC §6, the railgun's "Its look"): no line. A flash at the
 * muzzle, redrawn every frame on the barrel as it's drawn (as `LaserView` pins a beam), so it rides
 * the hull and turret; and the wake (`render/effects/railWake.ts`), a pale cloud along the slug's path that stays
 * on the ground where it was made as the Behemoth drives on. All the wakes share one canvas the
 * size of the field column, redrawn every frame while a snap is showing (so it's gone on time),
 * otherwise `RATE` times a second, and left where it was drawn between redraws.
 */

/** Game px of canvas past each side of the column, above the screen, and below it. */
const PAD_X = 8;
const PAD_TOP = 16;
const PAD_BOTTOM = 24;
const RATE = 30;
/** Over the ground, enemy units, and the smoke (4.2); under the Behemoth and its trailer (4.5, 5). */
const WAKE_DEPTH = 4.25;
/** The flash: seconds each of its two frames shows, and its scale (railgun, coilgun). */
const FLASH = { rail: { frame: 0.05, scale: 1 }, coil: { frame: 0.033, scale: 0.7 } };

interface Flash {
  img: Phaser.GameObjects.Image;
  look: (typeof FLASH)['rail'];
  age: number;
}

export class RailView {
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly image: Phaser.GameObjects.Image;
  private readonly data: ImageData;
  private readonly pixels: Uint32Array;
  private readonly field: Uint16Array;
  private readonly table = wakeTable();
  private readonly wakes: Wake[] = [];
  private readonly flashes = new Map<string, Flash>();
  private acc = 0;
  private shown = false;

  constructor(
    private readonly scene: Phaser.Scene,
    layout: BattleLayout,
  ) {
    const w = layout.fieldW + PAD_X * 2;
    const h = layout.height + PAD_TOP + PAD_BOTTOM;
    if (scene.textures.exists('rail_wake')) scene.textures.remove('rail_wake');
    this.tex = scene.textures.createCanvas('rail_wake', w, h)!;
    this.data = new ImageData(w, h);
    this.pixels = new Uint32Array(this.data.data.buffer);
    this.field = new Uint16Array(w * h);
    this.image = scene.add.image(0, 0, 'rail_wake').setOrigin(0, 0).setDepth(WAKE_DEPTH).setVisible(false);
    // The flash, drawn facing +x from the muzzle (its left edge, middle row): a white crack out of
    // the rails, a pale flare off their ends, then a smaller second frame as it dies.
    canvasTexture(scene, 'rail_flash0', 12, 9, (p) => {
      p.rect(1, 1, 2, 7, PAL.steelGlint);
      p.rect(0, 2, 4, 5, PAL.glowHot);
      p.rect(0, 3, 7, 3, PAL.glowHot);
      p.rect(0, 4, 12, 1, PAL.white);
      p.rect(0, 3, 3, 3, PAL.white);
    });
    canvasTexture(scene, 'rail_flash1', 12, 9, (p) => {
      p.rect(1, 3, 1, 3, PAL.steelGlint);
      p.rect(0, 4, 6, 1, PAL.glowHot);
      p.px(0, 4, PAL.white);
    });
  }

  /** A slug left `slot`'s muzzle: the flash, pinned to it until it dies. */
  flash(slot: string, weapon: WeaponDef): void {
    const look = weapon.size === 'L' ? FLASH.rail : FLASH.coil;
    this.flashes.get(slot)?.img.destroy();
    const img = this.scene.add.image(0, 0, 'rail_flash0').setOrigin(0, 0.5).setScale(look.scale).setDepth(7).setVisible(false);
    this.flashes.set(slot, { img, look, age: 0 });
  }

  /** The slug's path, muzzle (x0, y0) to where it stopped (x1, y1), sim coordinates: its wake. */
  wake(weapon: WeaponDef, x0: number, y0: number, x1: number, y1: number): void {
    const look = weapon.size === 'L' ? WAKE_LOOKS.rail : WAKE_LOOKS.coil;
    this.wakes.push(makeWake(viewX(x0, y0), viewY(x0), viewX(x1, y1), viewY(x1), look));
  }

  /** Once a frame: flashes onto their barrels as drawn (`muzzle`: null once the mount is gone), and the wakes redrawn when due. */
  update(dt: number, muzzle: (slot: string) => { x: number; y: number; angle: number } | null, cam: Phaser.Cameras.Scene2D.Camera): void {
    for (const [slot, f] of this.flashes) {
      f.age += dt;
      const m = muzzle(slot);
      if (f.age >= f.look.frame * 2 || !m) {
        f.img.destroy();
        this.flashes.delete(slot);
        continue;
      }
      f.img
        .setTexture(f.age < f.look.frame ? 'rail_flash0' : 'rail_flash1')
        .setPosition(viewX(m.x, m.y), viewY(m.x))
        .setRotation(viewAngle(m.angle))
        .setVisible(true);
    }

    for (const w of this.wakes) w.age += dt;
    for (let i = this.wakes.length - 1; i >= 0; i--) if (wakeDone(this.wakes[i]!)) this.wakes.splice(i, 1);
    if (this.wakes.length === 0) {
      if (this.shown) this.image.setVisible((this.shown = false));
      return;
    }
    this.acc += dt;
    // A snap is erased on the frame after its last.
    if (this.acc < 1 / RATE && !this.wakes.some((w) => w.frames <= w.look.snapFrames)) return;
    this.acc = 0;
    const ox = -PAD_X;
    const oy = Math.floor(cam.scrollY) - PAD_TOP;
    this.field.fill(0);
    for (const w of this.wakes) {
      splatWake(w, this.field, this.tex.width, this.tex.height, ox, oy);
      w.frames++;
    }
    paintWake(this.field, this.pixels, this.table);
    this.tex.getContext().putImageData(this.data, 0, 0);
    this.tex.refresh();
    this.image.setPosition(ox, oy).setVisible((this.shown = true));
  }
}
