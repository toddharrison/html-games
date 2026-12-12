// Bodies moving (SPEC 7.2, 7.7, 8.2, 8.3, 18.4): walking, steps, climbing, falling, kept animals pacing, and loose
// ones going where their minds take them (sim/minds.ts). The scientist's own driving (keys, a walk to a place) is
// sim/scientist.ts, on these same steps; this file's tick moves everything else and makes every unheld body fall.
//
// A body's box (sim/body.ts `boxOf`) is `w` cells wide and `h` tall, centred on `x`, standing on `y`. A body that
// shares a cell (a rat) is half a cell wide. A body one cell wide stands on the cell under its centre alone, so a
// gap one cell wide is never walked over (no jumping, ever); a wider body stands on any cell under it. Only a
// species that climbs (the human) is held by a ladder or climbs one, and not while down.
//
// Steps (SPEC 7.2, 8.3): a body walks up or down a ledge of up to its box's height less one in stride, where it
// fits on top (the scientist one cell; a body one cell tall none). A one-cell-wide body taking a step is set on the
// new column, as a fall sets it, since it stands on the cell under its centre.
//
// Crawling (SPEC 8.3): an upright body more than a cell tall goes where a gap one cell lower than it leaves room,
// crawling at a quarter pace (`Body.crawl`); two cells too low, it doesn't fit. A climber takes a ladder
// one cell wide, and only where the shaft fits its whole height between the ladder's standing places (SPEC 7.1).
//
// Rates *(tuning)*: walking 100 mm a tick at speed 4, 25 mm more or less a point of speed, never under 25;
// ladders 50 mm a tick; falling 250 mm a tick. Hurt walks at three-quarters; badly hurt walks and climbs at half
// (SPEC 7.7, for every body). Nothing walks, climbs, or falls into a solid cell; the grid's sides count as solid,
// and so do the cells of a door jammed shut (sim/world.ts `doorStuckAt`). A fall of more than 2 cells harms
// (`content/harm.ts` `FALLS`).

import { nextInt } from '@html-games/core';
import { FALLS, PACE } from '../content/harm.ts';
import { SPECIES } from '../content/species.ts';
import { boxOf, oneCellWide, type Body } from './body.ts';
import { harmState, hurt, lying } from './harm.ts';
import { intent, ownMind } from './minds.ts';
import type { GameState } from './state.ts';
import { doorStuckAt, isSolid, ladderAt, roomAt, type Fixture, type Room } from './world.ts';

/** Millimetres a tick on a ladder. */
export const LADDER_RATE = 50;
/** Millimetres a tick falling *(tuning)*: 5 cells a second at 1×, so a fall is seen. */
const FALL_RATE = 250;

/** Millimetres a tick walking at a speed (SPEC 7.2). */
export function walkRate(speed: number): number {
  return Math.max(25, 100 + 25 * (speed - 4));
}

/** Millimetres a tick this body walks where it is: its speed's rate, slowed by harm (SPEC 7.7) and by crawling. */
export function walkPace(s: GameState, b: Body): number {
  const st = harmState(b);
  const pct = st === 'hurt' ? PACE.hurtWalk : st === 'badly' ? PACE.badlyWalk : 100;
  const pace = Math.floor((walkRate(b.speed) * pct) / 100);
  return crawling(s, b, b.x, b.y) ? Math.floor((pace * PACE.crawl) / 100) : pace;
}

/** Millimetres a tick this body climbs a ladder: half, badly hurt (SPEC 7.7). */
export function climbPace(b: Body): number {
  return harmState(b) === 'badly' ? Math.floor((LADDER_RATE * PACE.badlyClimb) / 100) : LADDER_RATE;
}

/** Does it climb ladders: a species that climbs, one cell wide and not sharing a cell (SPEC 7.1, 8.3)? */
export function climbs(b: Body): boolean {
  return SPECIES[b.species].climbs && oneCellWide(b);
}

/** Is a ladder any hold to this body: a climber, not down or dead? */
function grips(b: Body): boolean {
  return climbs(b) && !lying(b);
}

/**
 * Half the body's width in mm, its height in cells, and `low`, the height it needs: an upright body more than a cell
 * tall crawls a gap one cell lower than it (SPEC 8.3).
 */
function extent(b: Body): { hw: number; h: number; w: number; low: number } {
  const box = boxOf(b.species, b.mass);
  if (box.shares) return { hw: 250, h: 1, w: 1, low: 1 };
  const low = box.h > 1 && SPECIES[b.species].plan === 'upright' ? box.h - 1 : box.h;
  return { hw: box.w * 500, h: box.h, w: box.w, low };
}

/** Is any cell of `rows` rows up from feet at y, across a body's columns at x, solid, a stuck door's, or off the grid's sides? */
function hits(s: GameState, b: Body, x: number, y: number, rows: number): boolean {
  const { c0, c1 } = columns(x, extent(b).hw);
  if (c0 < 0 || c1 >= s.world.w) return true;
  const r0 = Math.floor((y - rows * 1000) / 1000);
  const r1 = Math.floor((y - 1) / 1000);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (isSolid(s.world, c, r) || doorStuckAt(s, c, r)) return true;
  return false;
}

/** Is a body at (x, y) crawling: its whole height doesn't fit there, though the height it needs does? */
function crawling(s: GameState, b: Body, x: number, y: number): boolean {
  const { h, low } = extent(b);
  return low < h && hits(s, b, x, y, h);
}

/** The columns a body centred on `x` covers. */
function columns(x: number, hw: number): { c0: number; c1: number } {
  return { c0: Math.floor((x - hw) / 1000), c1: Math.floor((x + hw - 1) / 1000) };
}

/** Is the room a body needs at (x, y) (crawling, for an upright body) solid, a stuck door's, or off the grid's sides? */
function blocked(s: GameState, b: Body, x: number, y: number): boolean {
  return hits(s, b, x, y, extent(b).low);
}

/** Does the body fit at (x, y), crawling if it must? */
export function fitsAt(s: GameState, b: Body, x: number, y: number): boolean {
  return !blocked(s, b, x, y);
}

/** The ladder holding a climbing body at its centre and feet, or null. */
export function ladderHolding(s: GameState, b: Body): Fixture | null {
  if (!grips(b)) return null;
  return ladderAt(s, Math.floor(b.x / 1000), Math.floor((b.y - 1) / 1000));
}

/** Is a body held up at (x, y), its own by default: on a ladder, or standing on a solid cell (see the header for which)? */
export function supported(s: GameState, b: Body, x = b.x, y = b.y): boolean {
  if (grips(b) && ladderAt(s, Math.floor(x / 1000), Math.floor((y - 1) / 1000))) return true;
  return onFloor(s, b, x, y);
}

/** Is a body at (x, y) standing on a solid cell, not only held by a ladder? */
function onFloor(s: GameState, b: Body, x: number, y: number): boolean {
  if (y % 1000 !== 0) return false;
  const below = y / 1000;
  const { hw, w } = extent(b);
  if (w === 1) return isSolid(s.world, Math.floor(x / 1000), below);
  const { c0, c1 } = columns(x, hw);
  for (let c = c0; c <= c1; c++) if (isSolid(s.world, c, below)) return true;
  return false;
}

/** The step a body takes in stride, in cells: its box's height less one (SPEC 8.3). */
function stepOf(b: Body): number {
  return extent(b).h - 1;
}

/**
 * Where a body walking `dir` by up to `dist` mm ends, without moving it: along the level, flush against what stops
 * it; up a ledge of up to its step where it fits on top; or down one of up to its step where the floor it walks
 * onto is that much lower. Steps are taken only standing on a floor, never from a ladder.
 */
function stride(s: GameState, b: Body, dir: -1 | 1, dist: number): { x: number; y: number } {
  const { hw, w } = extent(b);
  const up = onFloor(s, b, b.x, b.y) ? stepOf(b) : 0;
  let x = b.x + dir * dist;
  const y = b.y;
  if (blocked(s, b, x, y)) {
    const { c0, c1 } = columns(x, hw);
    for (let k = 1; k <= up; k++) {
      // A one-cell-wide body goes onto the ledge's column: it stands on the cell under its centre.
      const col = dir === 1 ? c1 : c0;
      const sx = w > 1 ? x : dir === 1 ? Math.max(x, col * 1000) : Math.min(x, col * 1000 + 999);
      const sy = y - k * 1000;
      if (!blocked(s, b, sx, sy) && supported(s, b, sx, sy)) return { x: sx, y: sy };
    }
    // A step is under a cell, so only the leading column is new: stop with the body's edge on it.
    x = dir === 1 ? c1 * 1000 - hw : (c0 + 1) * 1000 + hw;
    if (dir * (x - b.x) <= 0 || blocked(s, b, x, y)) return { x: b.x, y };
  }
  if (!supported(s, b, x, y)) {
    for (let k = 1; k <= up; k++) {
      const sx = w > 1 ? x : Math.floor(x / 1000) * 1000 + 500;
      const sy = y + k * 1000;
      if (!blocked(s, b, sx, sy) && supported(s, b, sx, sy)) return { x: sx, y: sy };
    }
  }
  return { x, y };
}

/**
 * Walk up to `dist` mm (`dir` west -1 or east 1), stopping flush against anything solid, stepping up or down a
 * ledge in stride. Turns the body to face `dir`. Returns the mm moved across.
 */
export function walkStep(s: GameState, b: Body, dir: -1 | 1, dist: number): number {
  b.facing = dir;
  const to = stride(s, b, dir, dist);
  const moved = Math.abs(to.x - b.x);
  b.x = to.x;
  b.y = to.y;
  return moved;
}

/**
 * Climb the ladder at the body's centre and feet one tick (`dir` up -1, down 1), stepping onto its column. Up to
 * the ladder's top standing place, down to its bottom one. Returns false if there is no ladder or no room.
 */
export function climbStep(s: GameState, b: Body, dir: -1 | 1): boolean {
  const lad = ladderHolding(s, b);
  if (!lad) return false;
  const top = (lad.y + 1) * 1000;
  const bottom = (lad.y + lad.h) * 1000;
  const y = Math.max(top, Math.min(bottom, b.y + dir * climbPace(b)));
  const x = lad.x * 1000 + 500;
  // On the rungs its whole height must fit the shaft; at either standing place it may stoop, as on any floor.
  const rows = y === top || y === bottom ? extent(b).low : extent(b).h;
  if (y === b.y || hits(s, b, x, y, rows)) return false;
  b.x = x;
  b.y = y;
  return true;
}

/**
 * Fall one tick, landing on the first solid cell under any of the body's columns, or caught by a ladder. Landing
 * after more than 2 cells harms a body over 1 kg (SPEC 8.3).
 */
function fall(s: GameState, b: Body): void {
  const { hw, w } = extent(b);
  b.fallFrom ??= b.y;
  // A body one cell wide drops clear of the edge it stepped off.
  if (w === 1) b.x = Math.floor(b.x / 1000) * 1000 + 500;
  const { c0, c1 } = columns(b.x, hw);
  const col = Math.floor(b.x / 1000);
  const to = b.y + FALL_RATE;
  for (let edge = (Math.floor(b.y / 1000) + 1) * 1000; edge <= to; edge += 1000) {
    const row = edge / 1000;
    let lands = grips(b) && ladderAt(s, col, row - 1) !== null;
    for (let c = c0; c <= c1 && !lands; c++) lands = isSolid(s.world, c, row);
    if (lands) {
      b.y = edge;
      b.motion = lying(b) ? 'down' : 'still';
      const cells = Math.floor((edge - b.fallFrom) / 1000);
      b.fallFrom = null;
      if (cells > FALLS.freeCells && b.mass > FALLS.minMass) hurt(s, b, (cells - FALLS.freeCells) * (FALLS.perCell + Math.floor(b.mass / FALLS.perMass)), 'fall');
      return;
    }
  }
  b.y = to;
  b.motion = 'fall';
}

/** The room a penned body paces in: the room of its place's kind its feet are in. */
function pacingRoom(s: GameState, b: Body): Room | null {
  const r = roomAt(s, Math.floor(b.x / 1000), Math.floor((b.y - 1) / 1000));
  return r && r.kind === b.place ? r : null;
}

/**
 * Take one stride of its own (`dir`, at its pace) if it lands on a floor (never a drop) and, for a penned body,
 * inside its room. Faces `dir` either way; true if it moved.
 */
function wander(s: GameState, b: Body, dir: -1 | 1): boolean {
  b.facing = dir;
  const to = stride(s, b, dir, walkPace(s, b));
  if (to.x === b.x || !supported(s, b, to.x, to.y)) return false;
  if (b.place === 'pen' || b.place === 'chamber') {
    const r = pacingRoom(s, b);
    const { c0, c1 } = columns(to.x, extent(b).hw);
    if (!r || c0 < r.x || c1 >= r.x + r.w) return false;
  }
  b.x = to.x;
  b.y = to.y;
  return true;
}

/**
 * Pace (in the pen or the chamber) or wander (loose), rolling only `roam`: one roll a tick. Standing, 2 in 64 it
 * turns and 3 in 64 it sets off; walking, 2 in 64 it stops and 1 in 64 it turns, and it turns at a wall, a drop,
 * or its room's side *(tuning)*.
 */
function roam(s: GameState, b: Body): void {
  const r = nextInt(s.rng.roam, 64);
  if (b.motion !== 'walk') {
    if (r < 2) b.facing = b.facing === 1 ? -1 : 1;
    else if (r < 5) b.motion = 'walk';
    else b.motion = 'still';
    return;
  }
  if (r < 2) {
    b.motion = 'still';
    return;
  }
  if (r < 3) b.facing = b.facing === 1 ? -1 : 1;
  if (!wander(s, b, b.facing)) b.facing = b.facing === 1 ? -1 : 1;
}

/**
 * Every body but the one the player drives: falls for all; pacing for the kept; for one with a mind of its own
 * (sim/minds.ts), running, going for a foe, standing over one, or wandering. Down or dead, it only falls.
 */
export function tickBodies(s: GameState): void {
  for (const b of s.bodies) {
    // Asleep, held fast, in the rat rack, or carried in the hand: still, whatever happens.
    if (b.asleep || b.heldFast || b.place === 'rack' || b.place === 'carried') continue;
    if (!supported(s, b)) {
      fall(s, b);
      continue;
    }
    if (b.motion === 'fall') b.motion = lying(b) ? 'down' : 'still';
    if (lying(b) || b.id === s.scientist.body) continue;
    if (b.place === 'pen' || b.place === 'chamber') roam(s, b);
    else if (ownMind(s, b)) {
      const want = intent(s, b);
      if (!want) roam(s, b);
      else if (want.go && wander(s, b, want.dir)) b.motion = 'walk';
      else {
        b.facing = want.dir;
        b.motion = 'still';
      }
    }
  }
}

/**
 * Every body's `crawl`, read where it stands and at the size it is, last in the tick (sim/step.ts) so a body grown
 * or moved this tick, or standing at a station, reads true while its whole height doesn't fit where it is.
 */
export function tickPosture(s: GameState): void {
  for (const b of s.bodies) b.crawl = crawling(s, b, b.x, b.y);
}
