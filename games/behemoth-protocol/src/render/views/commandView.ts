import type Phaser from 'phaser';
import { commandedBy, commanders } from '../../sim/command';
import type { Enemy } from '../../sim/entities';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { hex, PAL } from '../palette';
import { revealed } from '../reveal';
import { viewX, viewY } from '../../viewTransform';

/**
 * The command jeep's work as drawn (SPEC §7.13; the jeep itself is `makeCommandJeep` in
 * render/oldPictures/placeholder.ts, its mast's lamp blinking): while a jeep commands, a faint dotted ring on the ground
 * at its radius, its dots creeping round, so the player sees its reach and can follow it back to the
 * jeep; and over each unit it commands, a small chevron, so what it does is plain. Both go out the
 * moment it stops commanding (killed, stunned, gone). Over the jeep itself, for as long as it lives,
 * a mark of the same family and a higher rank: two chevrons stacked under a pip (the user, Dec 20,
 * 2026: "the command jeep should show a similar symbol over it, but higher rank than the single
 * chevron").
 *
 * Pale straw, which nothing else on the field uses: not the radar's green trace, the launchers' amber
 * lock, the laser tower's red and magenta, the jammer's cyan, point defense's white, or plasma's
 * violet. Every pixel has a dark one under it to the lower right, so it reads on snow and sand as on
 * grass and rock. A unit hidden in cover shows no chevron, and a hidden jeep no rank and no ring: the
 * mark must not give it away. Each mark is as strong as its unit is drawn (render/reveal.ts), so by
 * night it comes and goes with a unit the dark hid.
 */

/**
 * The ring's numbers (game px): a dot every `spacing` round it, `alpha` faint, its shadow `shadow` of
 * that; the dots creep round at `creep` px a second. The chevron sits `lift` px above the unit's top
 * edge (its radius), at `markAlpha`; the jeep's rank stands on the same line.
 */
export const COMMAND_LOOK = { spacing: 5, alpha: 0.5, shadow: 0.5, creep: 6, lift: 3, markAlpha: 1 };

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

/** The ring's dots round (x, y) at radius `r` (screen px) at `time` (s): whole pixels, a dot every `COMMAND_LOOK.spacing`, creeping round. */
export function ringDots(x: number, y: number, r: number, time: number): { x: number; y: number }[] {
  const n = Math.max(8, Math.round((2 * Math.PI * r) / COMMAND_LOOK.spacing));
  const turn = (time * COMMAND_LOOK.creep) / r;
  const dots: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    dots.push({ x: Math.round(x + Math.cos(a) * r), y: Math.round(y + Math.sin(a) * r) });
  }
  return dots;
}

/** Every commanding jeep's ring, the chevron over each unit it commands, and every living jeep's rank. */
export class CommandView {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(COMMAND_DEPTH);
  }

  update(w: World, ip: Interp, time: number): void {
    const g = this.g;
    g.clear();
    const jeeps = commanders(w);
    const dark = hex(PAL.outline);
    const dot = (x: number, y: number, a: number) => {
      g.fillStyle(dark, a * COMMAND_LOOK.shadow).fillRect(x + 1, y + 1, 1, 1);
      g.fillStyle(COLOR, a).fillRect(x, y, 1, 1);
    };
    for (const j of jeeps) {
      const shown = revealed(j);
      if (shown <= 0) continue;
      const p = pose(ip, j);
      for (const d of ringDots(viewX(p.x, p.y), viewY(p.x), j.def.command!.radius, time)) dot(d.x, d.y, COMMAND_LOOK.alpha * shown);
    }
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
