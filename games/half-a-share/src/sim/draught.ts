// The draught (SPEC 8.4, 9.2): air moving between the adit's mouth and the breakthrough. It runs along the way
// between them (every open tile no more than `DRAUGHT.slack` steps off the shortest), shared by how wide the way is
// there, so it is strongest where the way narrows (a cart on the rails); away from that way it dies off a tile at a
// time, into the chamber and the side workings. Past the breakthrough, as far from it as the glow-worms need
// (`LEVEL.wormStill`, by the same measure the level uses), the air is still. Worked out once from the level, never
// changing it; the direction at each tile is toward the way out.

import { DRAUGHT } from '../content/flames.ts';
import { KINDS, LEVEL } from '../content/deep.ts';
import { distances, type Level, walkable } from './deep/level.ts';
import type { GameState } from './state.ts';

export interface DraughtMap {
  /** Per tile, 0 (still) to `DRAUGHT.most`. */
  strength: number[];
  /** Per tile, the step toward the way out (each -1, 0, or 1; both 0 in still air). */
  dx: number[];
  dy: number[];
}

/** The draught at a tile: which way the way out lies, and how strong (0: still air). */
export interface Draught {
  dx: number;
  dy: number;
  strength: number;
}

export function makeDraught(l: Level): DraughtMap {
  const n = l.w * l.h;
  const open = (i: number) => !KINDS[l.kind[i]!]!.opaque;
  const fromMouth = distances(l, [l.mouth], open);
  const fromBreak = distances(l, [l.breakthrough], open);
  const span = fromMouth[l.breakthrough.y * l.w + l.breakthrough.x]!;
  const on = (i: number) => fromMouth[i]! >= 0 && fromBreak[i]! >= 0 && fromMouth[i]! + fromBreak[i]! <= span + DRAUGHT.slack;
  // How wide the way is at each distance from the mouth: the tiles on it there that air and feet can pass.
  const width = new Array<number>(span + DRAUGHT.slack + 1).fill(0);
  for (let i = 0; i < n; i++) if (on(i) && walkable(l, i)) width[fromMouth[i]!]!++;
  const strength = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) if (on(i)) strength[i] = Math.min(DRAUGHT.most, Math.floor(DRAUGHT.flow / Math.max(1, width[fromMouth[i]!]!)));
  // Away from the way, it dies off a tile at a time (open tiles only; each pass reaches a tile further).
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < n; i++) {
      if (!open(i)) continue;
      const x = i % l.w;
      const y = (i - x) / l.w;
      let best = strength[i]!;
      if (x > 0) best = Math.max(best, strength[i - 1]! - DRAUGHT.fade);
      if (x < l.w - 1) best = Math.max(best, strength[i + 1]! - DRAUGHT.fade);
      if (y > 0) best = Math.max(best, strength[i - l.w]! - DRAUGHT.fade);
      if (y < l.h - 1) best = Math.max(best, strength[i + l.w]! - DRAUGHT.fade);
      if (best > strength[i]!) {
        strength[i] = best;
        changed = true;
      }
    }
  }
  const dx = new Array<number>(n).fill(0);
  const dy = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    // Still air: in the chamber, as far past the breakthrough as the glow-worms need.
    if (fromBreak[i]! >= LEVEL.wormStill && fromMouth[i]! >= span) strength[i] = 0;
    if (strength[i] === 0) continue;
    const x = i % l.w;
    const y = (i - x) / l.w;
    // Toward the way out: the open neighbour nearest the mouth (straight steps before diagonals).
    let best = fromMouth[i]!;
    for (const [ox, oy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const) {
      const nx = x + ox;
      const ny = y + oy;
      if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue;
      const d = fromMouth[ny * l.w + nx]!;
      if (d >= 0 && d < best) {
        best = d;
        dx[i] = ox;
        dy[i] = oy;
      }
    }
    // At the mouth itself, out of the hill.
    if (best === fromMouth[i] && i === l.mouth.y * l.w + l.mouth.x) dx[i] = -1;
  }
  return { strength, dx, dy };
}

/** The draught at (x, y). */
export function draughtAt(s: GameState, x: number, y: number): Draught {
  const i = y * s.level.w + x;
  return { dx: s.draught.dx[i]!, dy: s.draught.dy[i]!, strength: s.draught.strength[i]! };
}
