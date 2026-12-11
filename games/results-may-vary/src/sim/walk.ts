// Bodies moving (SPEC 7.2, 8.2, 18.4): walking, climbing, falling, and penned or loose animals pacing. The
// scientist's own driving (keys, a walk to a place) is sim/scientist.ts, on these same steps; this file's tick
// moves everything else and makes every unheld body fall.
//
// A body's box (sim/body.ts `boxOf`) is `w` cells wide and `h` tall, centred on `x`, standing on `y`. A body that
// shares a cell (a rat) is half a cell wide. A body one cell wide stands on the cell under its centre alone, so a
// gap one cell wide is never walked over (no jumping, ever); a wider body stands on any cell under it. Only a
// species that climbs (the human) is held by a ladder or climbs one.
//
// Rates *(tuning)*: walking 100 mm a tick at speed 4, 25 mm more or less a point of speed, never under 25;
// ladders 50 mm a tick; falling 250 mm a tick. Nothing walks, climbs, or falls into a solid cell; the grid's sides
// count as solid.

import { nextInt } from '@html-games/core';
import { SPECIES } from '../content/species.ts';
import { boxOf, type Body } from './body.ts';
import type { GameState } from './state.ts';
import { isSolid, ladderAt, roomAt, type Fixture, type Room } from './world.ts';

/** Millimetres a tick on a ladder. */
export const LADDER_RATE = 50;
/** Millimetres a tick falling *(tuning)*: 5 cells a second at 1×, so a fall is seen. */
const FALL_RATE = 250;

/** Millimetres a tick walking at a speed (SPEC 7.2). */
export function walkRate(speed: number): number {
  return Math.max(25, 100 + 25 * (speed - 4));
}

export function climbs(b: Body): boolean {
  return SPECIES[b.species].climbs;
}

/** Half the body's width in mm, and its height in cells. */
function extent(b: Body): { hw: number; h: number; w: number } {
  const box = boxOf(b.species, b.mass);
  return box.shares ? { hw: 250, h: 1, w: 1 } : { hw: box.w * 500, h: box.h, w: box.w };
}

/** The columns a body centred on `x` covers. */
function columns(x: number, hw: number): { c0: number; c1: number } {
  return { c0: Math.floor((x - hw) / 1000), c1: Math.floor((x + hw - 1) / 1000) };
}

/** Is any cell a body's box would cover at (x, y) solid, or off the grid's sides? */
function blocked(s: GameState, b: Body, x: number, y: number): boolean {
  const { hw, h } = extent(b);
  const { c0, c1 } = columns(x, hw);
  if (c0 < 0 || c1 >= s.world.w) return true;
  const r0 = Math.floor((y - h * 1000) / 1000);
  const r1 = Math.floor((y - 1) / 1000);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (isSolid(s.world, c, r)) return true;
  return false;
}

/** The ladder holding a climbing body at its centre and feet, or null. */
export function ladderHolding(s: GameState, b: Body): Fixture | null {
  if (!climbs(b)) return null;
  return ladderAt(s, Math.floor(b.x / 1000), Math.floor((b.y - 1) / 1000));
}

/** Is a body held up at (x, its y): on a ladder, or standing on a solid cell (see the header for which)? */
export function supported(s: GameState, b: Body, x = b.x): boolean {
  if (climbs(b) && ladderAt(s, Math.floor(x / 1000), Math.floor((b.y - 1) / 1000))) return true;
  if (b.y % 1000 !== 0) return false;
  const below = b.y / 1000;
  const { hw, w } = extent(b);
  if (w === 1) return isSolid(s.world, Math.floor(x / 1000), below);
  const { c0, c1 } = columns(x, hw);
  for (let c = c0; c <= c1; c++) if (isSolid(s.world, c, below)) return true;
  return false;
}

/**
 * Walk up to `dist` mm (`dir` west -1 or east 1), stopping flush against anything solid. Turns the body to face
 * `dir`. Returns the mm moved.
 */
export function walkStep(s: GameState, b: Body, dir: -1 | 1, dist: number): number {
  b.facing = dir;
  const { hw } = extent(b);
  let x = b.x + dir * dist;
  if (blocked(s, b, x, b.y)) {
    // A step is under a cell, so only the leading column is new: stop with the body's edge on it.
    const { c0, c1 } = columns(x, hw);
    x = dir === 1 ? c1 * 1000 - hw : (c0 + 1) * 1000 + hw;
    if (dir * (x - b.x) <= 0 || blocked(s, b, x, b.y)) return 0;
  }
  const moved = dir * (x - b.x);
  b.x = x;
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
  const y = Math.max(top, Math.min(bottom, b.y + dir * LADDER_RATE));
  const x = lad.x * 1000 + 500;
  if (y === b.y || blocked(s, b, x, y)) return false;
  b.x = x;
  b.y = y;
  return true;
}

/** Fall one tick, landing on the first solid cell under any of the body's columns, or caught by a ladder. */
function fall(s: GameState, b: Body): void {
  const { hw, w } = extent(b);
  // A body one cell wide drops clear of the edge it stepped off.
  if (w === 1) b.x = Math.floor(b.x / 1000) * 1000 + 500;
  const { c0, c1 } = columns(b.x, hw);
  const col = Math.floor(b.x / 1000);
  const to = b.y + FALL_RATE;
  for (let edge = (Math.floor(b.y / 1000) + 1) * 1000; edge <= to; edge += 1000) {
    const row = edge / 1000;
    let lands = climbs(b) && ladderAt(s, col, row - 1) !== null;
    for (let c = c0; c <= c1 && !lands; c++) lands = isSolid(s.world, c, row);
    if (lands) {
      b.y = edge;
      b.motion = 'still';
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

/** May a pacing or wandering body step to `x`: clear, on a floor (no drop), and a penned one inside its room? */
function mayStep(s: GameState, b: Body, x: number): boolean {
  if (blocked(s, b, x, b.y) || !supported(s, b, x)) return false;
  if (b.place === 'loose') return true;
  const r = pacingRoom(s, b);
  if (!r) return false;
  const { c0, c1 } = columns(x, extent(b).hw);
  return c0 >= r.x && c1 < r.x + r.w;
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
  const x = b.x + b.facing * walkRate(b.speed);
  if (mayStep(s, b, x)) b.x = x;
  else b.facing = b.facing === 1 ? -1 : 1;
}

/** Every body but the scientist's driving: falls for all, pacing and wandering for the kept and the loose. */
export function tickBodies(s: GameState): void {
  for (const b of s.bodies) {
    // Asleep, held fast, or in the rat rack: still, whatever happens.
    if (b.asleep || b.heldFast || b.place === 'rack') continue;
    if (!supported(s, b)) {
      fall(s, b);
      continue;
    }
    if (b.motion === 'fall') b.motion = 'still';
    if (b.place === 'pen' || b.place === 'chamber' || b.place === 'loose') roam(s, b);
  }
}
