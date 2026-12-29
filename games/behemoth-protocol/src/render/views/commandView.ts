import type Phaser from 'phaser';
import { commandedBy, commanders } from '../../sim/command';
import type { Enemy } from '../../sim/entities';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { hex, PAL } from '../palette';
import { revealed } from '../reveal';
import { viewX, viewY } from '../../viewTransform';

/**
 * The command jeep's work as drawn (SPEC §7.13; the jeep itself is in
 * render/lit/enemies.ts, its mast's lamp blinking): over each unit it commands, a small chevron, so
 * what it does is plain. It goes out the moment the jeep stops commanding (killed, stunned, gone).
 * No ring on the ground at its radius (the user, Dec 28, 2026: "i think we should remove the mark on
 * the ground for the command jeep too"). Over the jeep itself, for as long as it lives,
 * a mark of the same family and a higher rank: two chevrons stacked under a pip (the user, Dec 20,
 * 2026: "the command jeep should show a similar symbol over it, but higher rank than the single
 * chevron").
 *
 * Pale straw, which nothing else on the field uses: not the radar's green trace, the launchers' amber
 * lock, the laser tower's red and magenta, the jammer's cyan, point defense's white, or plasma's
 * violet. Every pixel has a dark one under it to the lower right, so it reads on snow and sand as on
 * grass and rock. A unit hidden in cover shows no chevron, and a hidden jeep no rank: the
 * mark must not give it away. Each mark is as strong as its unit is drawn (render/reveal.ts), so by
 * night it comes and goes with a unit the dark hid.
 */

/**
 * The marks' numbers (game px): the chevron sits `lift` px above the unit's top edge (its radius), at
 * `markAlpha`, each pixel's dark one `shadow` of that; the jeep's rank stands on the same line.
 */
export const COMMAND_LOOK = { shadow: 0.5, lift: 3, markAlpha: 1 };

/** Over the night's and a storm's veil (5.8, its rain 5.9), as the radar's trace, so it reads in the dark; under rounds in flight (6) and the lock marks (6.3). */
export const COMMAND_DEPTH = 5.95;

const COLOR = 0xefe08a;

/** The chevron's pixels, from its point: a small "^" five wide and three high. */
export const CHEVRON: readonly (readonly [number, number])[] = [
  [0, 0],
  [-1, 1],
  [1, 1],
  [-2, 2],
  [2, 2],
];

/**
 * The jeep's rank, from its pip: the pip, a clear row, and two chevrons one under the other, the
 * lower one's point under the upper one's feet (nested closer, the dark pixel under each pixel fills
 * the gaps and the two read as one chequered wedge). Five wide and eight high.
 */
export const RANK: readonly (readonly [number, number])[] = [[0, 0], ...[2, 5].flatMap((top) => CHEVRON.map(([dx, dy]) => [dx, top + dy] as const))];
const RANK_HEIGHT = 8;

/** The jeeps that show their rank: every one alive, commanding or not (a stunned one too), but one the sim hides (by night, once it has faded out). */
export function ranked(enemies: readonly Enemy[]): Enemy[] {
  return enemies.filter((e) => e.def.command && e.alive && revealed(e) > 0);
}

/** The chevron over each unit a jeep commands, and every living jeep's rank. */
export class CommandView {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(COMMAND_DEPTH);
  }

  update(w: World, ip: Interp): void {
    const g = this.g;
    g.clear();
    const jeeps = commanders(w);
    const dark = hex(PAL.outline);
    const dot = (x: number, y: number, a: number) => {
      g.fillStyle(dark, a * COMMAND_LOOK.shadow).fillRect(x + 1, y + 1, 1, 1);
      g.fillStyle(COLOR, a).fillRect(x, y, 1, 1);
    };
    // A mark `high` px tall over a unit, its foot on the line `lift` px above the unit's top edge.
    const mark = (e: Enemy, pixels: readonly (readonly [number, number])[], high: number) => {
      const p = pose(ip, e);
      const x = Math.round(viewX(p.x, p.y));
      const y = Math.round(viewY(p.x) - e.def.radius - COMMAND_LOOK.lift - high);
      for (const [dx, dy] of pixels) dot(x + dx, y + dy, COMMAND_LOOK.markAlpha * revealed(e));
    };
    for (const e of w.enemies) if (revealed(e) > 0 && commandedBy(jeeps, e)) mark(e, CHEVRON, 3);
    for (const j of ranked(w.enemies)) mark(j, RANK, RANK_HEIGHT);
  }
}
