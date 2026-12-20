import type Phaser from 'phaser';
import { commandedBy, commanders } from '../sim/command';
import type { World } from '../sim/world';
import { pose, type Interp } from './interp';
import { hex, PAL } from './palette';
import { viewX, viewY } from '../viewTransform';

/**
 * The command jeep's work as drawn (SPEC §7.13; the jeep itself is `makeCommandJeep` in
 * placeholder.ts, its mast's lamp blinking): while a jeep commands, a faint dotted ring on the ground
 * at its radius, its dots creeping round, so the player sees its reach and can follow it back to the
 * jeep; and over each unit it commands, a small chevron, so what it does is plain. Both go out the
 * moment it stops commanding (killed, stunned, gone).
 *
 * Pale straw, which nothing else on the field uses: not the radar's green trace, the launchers' amber
 * lock, the laser tower's red and magenta, the jammer's cyan, point defense's white, or plasma's
 * violet. Every pixel has a dark one under it to the lower right, so it reads on snow and sand as on
 * grass and rock. A unit hidden in cover shows no chevron: the mark must not give it away.
 */

/**
 * The ring's numbers (game px): a dot every `spacing` round it, `alpha` faint, its shadow `shadow` of
 * that; the dots creep round at `creep` px a second. The chevron sits `lift` px above the unit's top
 * edge (its radius), at `markAlpha`.
 */
export const COMMAND_LOOK = { spacing: 5, alpha: 0.5, shadow: 0.5, creep: 6, lift: 3, markAlpha: 1 };

/** Over the night's and a storm's veil (5.8, its rain 5.9), as the radar's trace, so it reads in the dark; under rounds in flight (6) and the lock marks (6.3). */
export const COMMAND_DEPTH = 5.95;

const COLOR = 0xefe08a;

/** The chevron's pixels, from its point: a small "^" five wide and three high. */
const CHEVRON = [
  [0, 0],
  [-1, 1],
  [1, 1],
  [-2, 2],
  [2, 2],
] as const;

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

/** Every commanding jeep's ring, and the chevron over each unit it commands. */
export class CommandView {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(COMMAND_DEPTH);
  }

  update(w: World, ip: Interp, time: number): void {
    const g = this.g;
    g.clear();
    const jeeps = commanders(w);
    if (jeeps.length === 0) return;
    const dark = hex(PAL.outline);
    const dot = (x: number, y: number, a: number) => {
      g.fillStyle(dark, a * COMMAND_LOOK.shadow).fillRect(x + 1, y + 1, 1, 1);
      g.fillStyle(COLOR, a).fillRect(x, y, 1, 1);
    };
    for (const j of jeeps) {
      const p = pose(ip, j);
      for (const d of ringDots(viewX(p.x, p.y), viewY(p.x), j.def.command!.radius, time)) dot(d.x, d.y, COMMAND_LOOK.alpha);
    }
    for (const e of w.enemies) {
      if (e.hidden || !commandedBy(jeeps, e)) continue;
      const p = pose(ip, e);
      const x = Math.round(viewX(p.x, p.y));
      const y = Math.round(viewY(p.x) - e.def.radius - COMMAND_LOOK.lift - 3);
      for (const [dx, dy] of CHEVRON) dot(x + dx, y + dy, COMMAND_LOOK.markAlpha);
    }
  }
}
