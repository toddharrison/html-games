// The scientist (SPEC 7): the body the player drives, what is in hand, and the station being worked.
//
// Driving (SPEC 7.2, 18.4): a held key is `move` or `climb` until `stop`; a click is `goto`, a walk by the shortest
// way (sim/path.ts), and a held key cancels it. `use` works the usable fixture whose use cell the scientist stands
// in (SPEC 19.3's "in front": the one given, or the lowest id standing there). The workbench and the console set
// `at`, cleared the moment the scientist moves; the bed puts the scientist to sleep until 06:00 (sim/clock.ts).
// Asleep, every command here is refused. A refused command changes nothing: each is checked, then applied.

import { USABLE } from '../content/fixtures.ts';
import { boxOf, feetCell, type Body } from './body.ts';
import type { Command } from './commands.ts';
import { findPath } from './path.ts';
import type { GameState } from './state.ts';
import { climbStep, climbs, LADDER_RATE, ladderHolding, supported, walkRate, walkStep } from './walk.ts';
import { isSolid, type Fixture } from './world.ts';

export interface ScientistState {
  /** The scientist's body id. */
  body: number;
  /** The id of the device in hand, or null. */
  hand: number | null;
  /** The id of the fixture the scientist is working at, or null. */
  at: number | null;
  /** The key held: walking west or east, or climbing up or down; null when none is. */
  drive: { c: 'move' | 'climb'; dir: -1 | 1 } | null;
  /** A walk under way: the cells still to reach (`y * w + x`), and the fixture to use on arrival. */
  walk: { path: number[]; use: number | null } | null;
}

/** The scientist's state at a run's start, driving body `body`. */
export function newScientist(body: number): ScientistState {
  return { body, hand: null, at: null, drive: null, walk: null };
}

function bodyOf(s: GameState): Body {
  return s.bodies[s.scientist.body]!;
}

/** The fixture to use: the one given, or the lowest-id usable one whose use cell the scientist stands in. */
function useTarget(s: GameState, fixture: number | undefined): Fixture | null {
  const b = bodyOf(s);
  const here = feetCell(b);
  const ok = (f: Fixture | undefined): f is Fixture => !!f && USABLE.includes(f.kind) && !!f.use && f.use.x === here.x && f.use.y === here.y;
  if (fixture !== undefined) {
    const f = s.fixtures[fixture];
    return f && f.id === fixture && ok(f) ? f : null;
  }
  return s.fixtures.find(ok) ?? null;
}

/** Use a fixture, or refuse: standing at its use cell, and not already working there. */
function useFixture(s: GameState, fixture: number | undefined): boolean {
  const b = bodyOf(s);
  // Standing, not falling and not between rows.
  if (b.y % 1000 !== 0 || !supported(s, b)) return false;
  const f = useTarget(s, fixture);
  if (!f || s.scientist.at === f.id) return false;
  b.x = f.use!.x * 1000 + 500;
  s.scientist.drive = null;
  s.scientist.walk = null;
  if (f.kind === 'bed') {
    s.scientist.at = null;
    s.clock.asleep = true;
    b.asleep = true;
    b.motion = 'sleep';
  } else {
    s.scientist.at = f.id;
    b.motion = 'still';
  }
  return true;
}

/** Apply `move`, `climb`, `stop`, `goto`, or `use`. True if it applied; a refused command changes nothing. */
export function applyScientist(s: GameState, cmd: Command): boolean {
  if (s.clock.asleep) return false;
  const sc = s.scientist;
  const b = bodyOf(s);
  switch (cmd.c) {
    case 'move':
    case 'climb': {
      if (cmd.dir !== -1 && cmd.dir !== 1) return false;
      if (cmd.c === 'climb' && !climbs(b)) return false;
      if (sc.drive && sc.drive.c === cmd.c && sc.drive.dir === cmd.dir) return false;
      sc.drive = { c: cmd.c, dir: cmd.dir };
      sc.walk = null;
      return true;
    }
    case 'stop':
      if (!sc.drive) return false;
      sc.drive = null;
      return true;
    case 'goto': {
      if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return false;
      if (cmd.use !== undefined) {
        const f = s.fixtures[cmd.use];
        if (!f || f.id !== cmd.use || !USABLE.includes(f.kind) || !f.use || f.use.x !== cmd.x || f.use.y !== cmd.y) return false;
      }
      if (!supported(s, b)) return false;
      const box = boxOf(b.species, b.mass);
      const path = findPath(s, feetCell(b), { x: cmd.x, y: cmd.y }, { h: box.h, climbs: climbs(b), speed: b.speed });
      if (!path) return false;
      if (path.length === 0) {
        if (cmd.use !== undefined) return useFixture(s, cmd.use);
        if (!sc.drive && !sc.walk) return false;
        sc.drive = null;
        sc.walk = null;
        return true;
      }
      sc.drive = null;
      sc.walk = { path, use: cmd.use ?? null };
      return true;
    }
    case 'use':
      return useFixture(s, cmd.fixture);
    default:
      return false;
  }
}

/** One tick of walking a path: toward the next cell, rows first on a ladder. False if the way is shut. */
function followPath(s: GameState, b: Body, path: number[]): boolean {
  const w = s.world.w;
  const next = path[0]!;
  const nx = next % w;
  const ny = (next - nx) / w;
  const tx = nx * 1000 + 500;
  const ty = (ny + 1) * 1000;
  if (b.y !== ty) {
    // On a ladder: step onto its column if this is the column, then climb toward the row.
    const lad = ladderHolding(s, b);
    if (!lad) return false;
    if (Math.floor(b.x / 1000) === nx) b.x = tx;
    b.y = b.y < ty ? Math.min(ty, b.y + LADDER_RATE) : Math.max(ty, b.y - LADDER_RATE);
    b.motion = 'climb';
  } else if (b.x !== tx) {
    const dir = tx > b.x ? 1 : -1;
    const moved = walkStep(s, b, dir, Math.min(walkRate(b.speed), Math.abs(tx - b.x)));
    if (moved === 0) return false;
    b.motion = 'walk';
  }
  if (b.x === tx && b.y === ty) path.shift();
  return true;
}

export function tickScientist(s: GameState): void {
  const sc = s.scientist;
  const b = bodyOf(s);
  if (s.clock.asleep) {
    b.motion = 'sleep';
    return;
  }
  // Falling (sim/walk.ts drops the body): the walk and the work are broken off.
  if (!supported(s, b)) {
    sc.walk = null;
    sc.at = null;
    return;
  }
  const x0 = b.x;
  const y0 = b.y;
  // Held by a ladder off any floor, the body is on the rungs even at rest.
  const onFloor = b.y % 1000 === 0 && isSolid(s.world, Math.floor(b.x / 1000), b.y / 1000);
  b.motion = onFloor ? 'still' : 'climb';
  if (sc.drive?.c === 'move') {
    if (walkStep(s, b, sc.drive.dir, walkRate(b.speed)) > 0) b.motion = 'walk';
  } else if (sc.drive?.c === 'climb') {
    if (climbStep(s, b, sc.drive.dir)) b.motion = 'climb';
  } else if (sc.walk) {
    if (!followPath(s, b, sc.walk.path)) sc.walk = null;
  }
  if (b.x !== x0 || b.y !== y0) sc.at = null;
  if (sc.walk && sc.walk.path.length === 0) {
    const use = sc.walk.use;
    sc.walk = null;
    if (use !== null) useFixture(s, use);
  }
}
