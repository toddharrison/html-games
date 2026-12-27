import type Phaser from 'phaser';
import type { Box } from '../depotProfile/raster';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { shape } from '../oldPictures/placeholder';

/**
 * The amphibious kit's art (SPEC §5.5, §15 "The amphibious kit (Dec 26)"), on every hull on treads:
 * a float laid along the outer edge of each side's outermost tread pods (the outboard ones when
 * they're fitted), and a screw's housing over the rear end of each side's aftmost one. Small, in the
 * hull's own steel, so the hull reads as the same hull. Its old pictures are painted here and called
 * from each tracked hull's `textures`; its lit pictures are the `addons` family's
 * (render/lit/addons.ts), from the same shapes below.
 */

/**
 * Sizes, drawn for the top (−y) side as a tread pod's sheet is: a float is `proud` rows standing out
 * from the pod and a row of brackets over the pod's outer edge, `fore` px short of the pod's front and
 * `aft` of its rear; a screw's housing `w` along the hull and `h` across, 2 px behind the pod's rear
 * end and the rest over it, across its middle (to the whole pixel, toward the hull).
 */
export const KIT = { float: { proud: 3, fore: 2, aft: 4, strap: 6 }, screw: { w: 5, h: 7 } } as const;

/** A float's texture for a pod `podW` long: its key and its length. */
export function floatOf(podW: number): { key: string; w: number } {
  const w = podW - KIT.float.fore - KIT.float.aft;
  return { key: `am_float_${w}`, w };
}

export const SCREW_KEY = 'am_screw';

/** A float `w` long's rows: the body (rows 0..proud−1, its ends' outer corners off) and a bracket over the pod at each strap. */
export function floatInside(w: number): (x: number, y: number) => boolean {
  const { proud } = KIT.float;
  return (x, y) => (y < proud ? !(y === 0 && (x === 0 || x === w - 1)) : y === proud && strapAt(w, x));
}

/** A strap round the float (and its bracket over the pod) at this column. */
export function strapAt(w: number, x: number): boolean {
  return x > 1 && x < w - 2 && (x - 2) % KIT.float.strap === 0;
}

/** The screw's housing: its corners off. */
export function screwInside(x: number, y: number): boolean {
  const { w, h } = KIT.screw;
  return !((x === 0 || x === w - 1) && (y === 0 || y === h - 1));
}

/** The housing's mouth, seen from above between its two walls, and the screw's blades edge on across it. */
export const SCREW_MOUTH = { x: 1, y: 2, w: 3, h: 3, blade: 2 } as const;

/** Paints the kit's old pictures: a float for each pod length given, and the screw's housing. A length painted twice is the same picture. */
export function paintKit(scene: Phaser.Scene, podWidths: readonly number[]): void {
  for (const podW of podWidths) {
    const { key, w } = floatOf(podW);
    const h = KIT.float.proud + 1;
    canvasTexture(scene, key, w, h, (p) => {
      shape(p, w, h, floatInside(w), PAL.outline, (x, y) => (strapAt(w, x) ? PAL.steelDark : y === 1 ? PAL.steelHi : PAL.steel));
    });
  }
  const { w, h } = KIT.screw;
  const m = SCREW_MOUTH;
  canvasTexture(scene, SCREW_KEY, w, h, (p) => {
    shape(p, w, h, screwInside, PAL.outline, (_, y) => (y === 1 ? PAL.steelHi : PAL.steel));
    p.rect(m.x, m.y, m.w, m.h, PAL.steelDark);
    p.rect(m.blade, m.y, 1, m.h, PAL.steelHi);
  });
}

/** A tread pod as a hull's view places it: its centre (y signed by its side) and its texture's size. */
export interface KitPod {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The kit's images for a hull's outermost pods, by side (left, −y, first): a float along each pod's
 * outer edge, and the screw's housing over the rear of each side's aftmost pod. A bottom one is the
 * top one mirrored. Put them over the pods and under the hull, and in their side's flank plate so they
 * shake with the pods.
 */
export function kitImages(scene: Phaser.Scene, pods: readonly KitPod[]): [Phaser.GameObjects.Image[], Phaser.GameObjects.Image[]] {
  return ([-1, 1] as const).map((side) => {
    const mine = pods.filter((p) => Math.sign(p.y) === side);
    const floats = mine.map((p) => {
      const { key } = floatOf(p.w);
      const x = p.x + (KIT.float.aft - KIT.float.fore) / 2;
      // Its bracket row lies on the pod's outer row.
      const y = p.y + side * (p.h / 2 + (KIT.float.proud - 1) / 2);
      return scene.add.image(x, y, key).setFlipY(side > 0);
    });
    const aft = mine.reduce<KitPod | null>((a, p) => (!a || p.x - p.w / 2 < a.x - a.w / 2 ? p : a), null);
    const { w, h } = KIT.screw;
    const across = Math.floor(Math.abs(aft?.y ?? 0) - h / 2) + h / 2;
    const screw = aft ? [scene.add.image(aft.x - aft.w / 2 - 2 + w / 2, side * across, SCREW_KEY).setFlipY(side > 0)] : [];
    return [...floats, ...screw];
  }) as [Phaser.GameObjects.Image[], Phaser.GameObjects.Image[]];
}

/**
 * The kit on a hull's schematic: a float a unit wide just outside each side's outermost tread set,
 * its left at `left` and its right at `right`, from `y0` to 3 short of `y1`, and the screw's housing
 * a little wider at its rear, to `y1`.
 */
export function kitSchematic(left: number, right: number, y0: number, y1: number): Box[] {
  return [
    { x: left, y: y0, w: 1, h: y1 - 3 - y0 },
    { x: left - 1, y: y1 - 3, w: 2, h: 3 },
    { x: right, y: y0, w: 1, h: y1 - 3 - y0 },
    { x: right, y: y1 - 3, w: 2, h: 3 },
  ];
}
