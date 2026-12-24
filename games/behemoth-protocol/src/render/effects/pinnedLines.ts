import Phaser from 'phaser';
import { BOLT, boltAlpha, boltLegs, makeJags, PD_LINE, type Pt } from './bolt';
import type { Effects } from './effects';
import type { DrawnBeam } from '../light/drawn';
import { hex, PAL } from '../palette';
import { viewX, viewY } from '../../viewTransform';

/**
 * Lightning and point-defense laser lines, redrawn every frame from where whatever fired them is
 * drawn that frame (as `LaserView` pins a beam), so they don't hang in the air as the hull drives on
 * or a turret swings. `root` gives that point (sim coordinates), or null once it's gone: the line then
 * keeps the last one it had. A bolt from the sky has no root.
 */

type Root = () => Pt | null;

interface Bolt {
  /** Its name, for its light; none for a bolt from the sky (which this light never takes). */
  key: string | null;
  points: readonly Pt[];
  heavy: boolean;
  jags: number[][];
  reshaped: boolean;
  root: Root;
  last: Pt;
  age: number;
}

interface PdLine {
  key: string;
  end: Pt;
  root: Root;
  last: Pt;
  age: number;
}

/** Lines drawn, widest first: width (game px), color, alpha. */
const BOLT_LINES = {
  heavy: [
    [3, PAL.glowDim, 0.7],
    [1, PAL.white, 1],
  ],
  light: [[1, PAL.glow, 1]],
} as const;

export class PinnedLines {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly bolts: Bolt[] = [];
  private readonly lines: PdLine[] = [];
  private made = 0;
  /**
   * The point-defense lines and the arc weapons' bolts drawn this frame, from what fired them as
   * drawn, at the strength drawn (sim coordinates): what the light reads (render/light/drawn.ts).
   * A bolt as its straight legs, never its random jags; a bolt from the sky is not among them.
   */
  readonly drawn: DrawnBeam[] = [];

  constructor(
    scene: Phaser.Scene,
    private readonly fx: Effects,
  ) {
    this.g = scene.add.graphics().setDepth(7.5).setBlendMode(Phaser.BlendModes.ADD);
  }

  /**
   * Lightning through `points` (muzzle first): a jagged bolt between each pair, a white core in a
   * cyan glow (`heavy`) or a thin cyan one, reshaped once mid-flash for flicker; a crackle at each strike.
   * With no `root`, a bolt from the sky.
   */
  bolt(points: readonly Pt[], heavy: boolean, hit: boolean, root?: Root): void {
    this.bolts.push({ key: root ? `arc:${this.made++}` : null, points, heavy, jags: makeJags(points, heavy), reshaped: false, root: root ?? (() => null), last: points[0]!, age: 0 });
    if (hit) this.fx.arcSparks(points.slice(1), heavy);
  }

  /** A point-defense laser's shot at a round at `end`: a brief bright line, and a burst there on a hit. */
  pdLine(end: Pt, hit: boolean, root: Root, start: Pt): void {
    this.lines.push({ key: `pd:${this.made++}`, end, root, last: start, age: 0 });
    if (hit) this.fx.airburstAt(end.x, end.y);
  }

  /** Once a frame: redraws every live line from its root as drawn now. */
  update(dt: number): void {
    const g = this.g;
    g.clear();
    this.drawn.length = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      b.age += dt;
      const strength = boltAlpha(b.age, b.heavy);
      if (strength === null) {
        this.bolts.splice(i, 1);
        continue;
      }
      if (!b.reshaped && b.age >= BOLT.reshape) {
        b.jags = makeJags(b.points, b.heavy);
        b.reshaped = true;
      }
      b.last = b.root() ?? b.last;
      const legs = boltLegs(b.points, b.last, b.jags);
      if (b.key) {
        for (let k = 1; k < b.points.length; k++) {
          const [p, q] = [k === 1 ? b.last : b.points[k - 1]!, b.points[k]!];
          this.drawn.push({ key: `${b.key}:${k}`, kind: b.heavy ? 'arc' : 'tesla', x0: p.x, y0: p.y, x1: q.x, y1: q.y, strength });
        }
      }
      for (const [width, color, alpha] of BOLT_LINES[b.heavy ? 'heavy' : 'light']) {
        g.lineStyle(width, hex(color), alpha * strength);
        for (const path of legs) {
          g.beginPath();
          g.moveTo(viewX(path[0]!.x, path[0]!.y), viewY(path[0]!.x));
          for (const p of path.slice(1)) g.lineTo(viewX(p.x, p.y), viewY(p.x));
          g.strokePath();
        }
      }
    }
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      l.age += dt;
      if (l.age >= PD_LINE) {
        this.lines.splice(i, 1);
        continue;
      }
      l.last = l.root() ?? l.last;
      this.drawn.push({ key: l.key, kind: 'pd', x0: l.last.x, y0: l.last.y, x1: l.end.x, y1: l.end.y, strength: 1 });
      g.lineStyle(1, hex(PAL.glowHot), 1);
      g.lineBetween(viewX(l.last.x, l.last.y), viewY(l.last.x), viewX(l.end.x, l.end.y), viewY(l.end.x));
    }
  }
}
