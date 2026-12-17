// Walking (SPEC 5.1, 5.2, 6.4): a step to one of the eight tiles round a body, never cutting a corner of rock; the
// way to a tile by core's `dijkstra` (a straight step costing 2, a diagonal 3, so ways run straight where they can);
// and standing orders played out a step a turn: go to a tile, or follow a body. An order ends on arriving, when
// there is no way, or when something stops it (a wound; a flame of theirs guttering or going out, sim/flames.ts; and
// later what else SPEC 5.2 lists).

import { dijkstra } from '@html-games/core';
import { COST } from '../content/body.ts';
import { walkable } from './deep/level.ts';
import { begin, type Body, canWalk, heavy, worst } from './body.ts';
import type { GameState } from './state.ts';

const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Can a body step from (x, y) by (dx, dy)? Onto ground that can be walked, and on a diagonal both sides open. */
export function canStep(s: GameState, x: number, y: number, dx: number, dy: number): boolean {
  const l = s.level;
  const nx = x + dx;
  const ny = y + dy;
  if ((dx === 0 && dy === 0) || dx < -1 || dx > 1 || dy < -1 || dy > 1) return false;
  if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h || !walkable(l, ny * l.w + nx)) return false;
  if (dx !== 0 && dy !== 0) return walkable(l, y * l.w + nx) && walkable(l, ny * l.w + x);
  return true;
}

/** The tiles (indices) of the way from (x, y) to (tx, ty), or to the nearest tile `goal` accepts; null if none. */
export function wayTo(s: GameState, x: number, y: number, goal: number | ((i: number) => boolean)): number[] | null {
  const w = s.level.w;
  return dijkstra(w * s.level.h, y * w + x, goal, (i, step) => {
    const cx = i % w;
    const cy = (i - cx) / w;
    for (const [dx, dy] of DIRS) if (canStep(s, cx, cy, dx, dy)) step((cy + dy) * w + cx + dx, dx !== 0 && dy !== 0 ? 3 : 2);
  });
}

/** Turns a step takes this body: heavy, a leg wound, a crawl on a leg that can't walk. */
export function stepCost(s: GameState, body: Body, packing: number): number {
  if (!canWalk(body)) return COST.crawl;
  let n = heavy(s, body, packing) ? COST.stepHeavy : COST.step;
  if (worst(body, 'leftLeg') >= 2 || worst(body, 'rightLeg') >= 2) n += COST.slow;
  return n;
}

/** Take one step by (dx, dy), if it can be taken: the body moves now, and the step's turns begin. */
export function step(s: GameState, body: Body, dx: number, dy: number, packing: number): boolean {
  if (body.down || body.dead || body.rest > 0 || !canStep(s, body.x, body.y, dx, dy)) return false;
  body.px = body.x;
  body.py = body.y;
  body.x += dx;
  body.y += dy;
  body.fx = dx;
  body.fy = dy;
  begin(body, stepCost(s, body, packing), heavy(s, body, packing));
  body.moved = s.turn;
  body.stride = body.rest;
  return true;
}

/** Play a body's standing order on by one step, or end it. */
export function playOrder(s: GameState, body: Body, packing: number): void {
  const o = body.order;
  // The light order isn't walked (sim/commands.ts `playLight`).
  if (!o || o.o === 'light' || body.rest > 0 || body.down || body.dead) return;
  const w = s.level.w;
  let way: number[] | null;
  if (o.o === 'goto') {
    if (body.x === o.x && body.y === o.y) {
      body.order = null;
      return;
    }
    way = wayTo(s, body.x, body.y, o.y * w + o.x);
  } else {
    const t = s.bodies[o.body];
    if (!t || t.dead) {
      body.order = null;
      s.events.push({ kind: 'stopped', body: body.id });
      return;
    }
    // Keep a step behind: next to it is near enough.
    if (Math.abs(t.x - body.x) <= 1 && Math.abs(t.y - body.y) <= 1) return;
    way = wayTo(s, body.x, body.y, (i) => Math.abs((i % w) - t.x) <= 1 && Math.abs(Math.floor(i / w) - t.y) <= 1);
  }
  const next = way?.[0];
  if (next === undefined) {
    body.order = null;
    s.events.push({ kind: 'stopped', body: body.id });
    return;
  }
  step(s, body, (next % w) - body.x, Math.floor(next / w) - body.y, packing);
  // There: the order is done with the step, and no turn is spent finding that out.
  if (o.o === 'goto' && body.x === o.x && body.y === o.y) body.order = null;
}
