// Walking (SPEC 5.1, 5.2, 6.4): a step to one of the eight tiles round a body, never cutting a corner of rock; the
// way to a tile by core's `dijkstra` (a straight step costing 2, a diagonal 3, so ways run straight where they can);
// and standing orders played out a step a turn: go to a tile, or follow a body. An order ends on arriving, when
// there is no way, or when something stops it (a wound; a flame of theirs guttering or going out, sim/flames.ts; and
// later what else SPEC 5.2 lists). A creature on its feet that doesn't fly (a tapper) can't be stepped onto or
// squeezed past; one that flies (a snuff-moth) shares any tile and is in nobody's way.

import { dijkstra } from '@html-games/core';
import { COST, SQUEEZED } from '../content/body.ts';
import { CREATURES } from '../content/creatures.ts';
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

/** Is the ground there for a step from (x, y) by (dx, dy)? Ground that can be walked, and on a diagonal both sides open. */
export function ground(s: GameState, x: number, y: number, dx: number, dy: number): boolean {
  const l = s.level;
  const nx = x + dx;
  const ny = y + dy;
  if ((dx === 0 && dy === 0) || dx < -1 || dx > 1 || dy < -1 || dy > 1) return false;
  if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h || !walkable(l, ny * l.w + nx)) return false;
  if (dx !== 0 && dy !== 0) return walkable(l, y * l.w + nx) && walkable(l, ny * l.w + x);
  return true;
}

/** Can a body step from (x, y) by (dx, dy)? The ground is there, and no creature that doesn't fly stands on it. */
export function canStep(s: GameState, x: number, y: number, dx: number, dy: number): boolean {
  if (!ground(s, x, y, dx, dy)) return false;
  for (const c of s.creatures) {
    const o = s.bodies[c.body]!;
    if (!CREATURES[c.kind].flies && !o.down && !o.dead && o.x === x + dx && o.y === y + dy) return false;
  }
  return true;
}

/**
 * The tiles (indices) of the way from (x, y) to (tx, ty), or to the nearest tile `goal` accepts; null if none. `extra`,
 * if given, adds to the cost of stepping onto a tile (the party going round a body, or keeping to the wall).
 */
export function wayTo(s: GameState, x: number, y: number, goal: number | ((i: number) => boolean), extra?: (i: number) => number): number[] | null {
  const w = s.level.w;
  return dijkstra(w * s.level.h, y * w + x, goal, (i, step) => {
    const cx = i % w;
    const cy = (i - cx) / w;
    for (const [dx, dy] of DIRS) {
      if (!canStep(s, cx, cy, dx, dy)) continue;
      const j = (cy + dy) * w + cx + dx;
      step(j, (dx !== 0 && dy !== 0 ? 3 : 2) + (extra ? extra(j) : 0));
    }
  });
}

/** The standing body (not down, not dead) on a tile, other than `not`, or null. Bodies don't share a tile, but one that flies is over them all: never this. */
export function bodyAt(s: GameState, x: number, y: number, not: number): Body | null {
  for (const o of s.bodies) if (o.id !== not && !o.down && !o.dead && o.x === x && o.y === y && !flies(s, o)) return o;
  return null;
}

function flies(s: GameState, o: Body): boolean {
  for (const c of s.creatures) if (c.body === o.id) return CREATURES[c.kind].flies;
  return false;
}

/** The extra cost to `body` of stepping onto each tile: the tile of one it has only just changed places with. */
export function passCost(s: GameState, body: Body): (i: number) => number {
  const w = s.level.w;
  const shut = s.bodies.filter((o) => o.id !== body.id && !o.down && !o.dead && justTraded(s, body, o)).map((o) => o.y * w + o.x);
  return (i) => (shut.includes(i) ? SQUEEZED.around : 0);
}

/** Have these two only just changed places, whichever moved? */
function justTraded(s: GameState, a: Body, b: Body): boolean {
  const just = (x: Body, y: Body) => x.traded === y.id && s.turn - x.tradedAt < SQUEEZED.turns;
  return just(a, b) || just(b, a);
}

/** Turns a step takes this body: heavy, a leg wound, a crawl on a leg that can't walk. */
export function stepCost(s: GameState, body: Body, packing: number): number {
  if (!canWalk(body)) return COST.crawl;
  let n = heavy(s, body, packing) ? COST.stepHeavy : COST.step;
  if (worst(body, 'leftLeg') >= 2 || worst(body, 'rightLeg') >= 2) n += COST.slow;
  return n;
}

/**
 * Take one step by (dx, dy), if it can be taken: the body moves now, and the step's turns begin (times `pace`: the
 * party picking its way, sim/party.ts). A body standing there squeezes past: the two change places, at the cost of the
 * step to the one who moves, so nobody blocks a gallery for long. One moving by itself (the party) doesn't change
 * places back with someone it has just changed places with, for `SQUEEZED` turns (the step isn't taken); the
 * hireling always may. One lying down is stepped over.
 */
export function step(s: GameState, body: Body, dx: number, dy: number, packing: number, pace = 1): boolean {
  if (body.down || body.dead || body.rest > 0 || !canStep(s, body.x, body.y, dx, dy)) return false;
  const other = bodyAt(s, body.x + dx, body.y + dy, body.id);
  // One moving by itself doesn't step straight back into a trade; the hireling, played, always may (SPEC 7.9).
  if (other && body.id !== s.hireling.body && justTraded(s, body, other)) return false;
  if (other) {
    other.traded = body.id;
    body.traded = other.id;
    other.tradedAt = body.tradedAt = s.turn;
    other.px = other.x;
    other.py = other.y;
    other.x = body.x;
    other.y = body.y;
    other.moved = s.turn;
    other.stride = 1;
  }
  body.px = body.x;
  body.py = body.y;
  body.x += dx;
  body.y += dy;
  body.fx = dx;
  body.fy = dy;
  begin(body, stepCost(s, body, packing) * pace, heavy(s, body, packing));
  body.moved = s.turn;
  body.stride = body.rest;
  return true;
}

/** Play a body's standing order on by one step, or end it. */
export function playOrder(s: GameState, body: Body, packing: number): void {
  const o = body.order;
  // The light order isn't walked (sim/commands.ts `playLight`); following the party and standing are the party's (sim/party.ts).
  if (!o || (o.o !== 'goto' && o.o !== 'follow') || body.rest > 0 || body.down || body.dead) return;
  const w = s.level.w;
  let way: number[] | null;
  if (o.o === 'goto') {
    if (body.x === o.x && body.y === o.y) {
      body.order = null;
      return;
    }
    way = wayTo(s, body.x, body.y, o.y * w + o.x, passCost(s, body));
  } else {
    const t = s.bodies[o.body];
    if (!t || t.dead) {
      body.order = null;
      s.events.push({ kind: 'stopped', body: body.id });
      return;
    }
    // Keep a step behind: next to it is near enough.
    if (Math.abs(t.x - body.x) <= 1 && Math.abs(t.y - body.y) <= 1) return;
    way = wayTo(s, body.x, body.y, (i) => Math.abs((i % w) - t.x) <= 1 && Math.abs(Math.floor(i / w) - t.y) <= 1, passCost(s, body));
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
