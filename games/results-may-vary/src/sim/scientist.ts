// The scientist (SPEC 7): the body the player drives, what is in hand, and the station being worked.
//
// Who is who (SPEC 7.7): the scientist's own body is always body 0. `body` is the body the player drives, the one
// holding the scientist's mind: body 0, unless swapped. Swapped with body A: A's `mind` is 0, body 0's `mind` is
// A's id, `body` is A's id, and the two have exchanged wits, temper, and nerve. Nothing else changes in a swap.
//
// Driving (SPEC 7.2, 18.4): a held key is `move` or `climb` until `stop`; a click is `goto`, a walk by the shortest
// way (sim/path.ts), and a held key cancels it. `use` works the usable fixture whose use cell the scientist stands
// in (SPEC 19.3's "in front": the one given, or the lowest id standing there). The workbench and the console set
// `at`, cleared the moment the scientist moves; the bed puts the scientist to sleep until 06:00 (sim/clock.ts).
// Asleep, every command here is refused. A refused command changes nothing: each is checked, then applied.
//
// The driven body's own abilities (SPEC 7.7, 8.3): it walks and steps at its pace, climbs ladders only if its
// species does (one cell wide, where the shaft fits it: SPEC 7.1, 8.3), crawls a gap one cell lower than it, and
// works a fixture (`use`) only with hands. Grown past a cell wide, shrunk under a cell tall, too tall to fit at the
// station, or badly hurt, it works no station (the workbench, the console); down or dead, or once the run has
// ended, every command here is refused. Shut in the rack, carried, or held fast, it doesn't walk.

import { USABLE } from '../content/fixtures.ts';
import { SPECIES } from '../content/species.ts';
import { boxOf, feetCell, oneCellWide, type Body } from './body.ts';
import type { Command } from './commands.ts';
import { harmState, lying } from './harm.ts';
import { findPath } from './path.ts';
import type { GameState } from './state.ts';
import { climbPace, climbStep, climbs, fitsAt, ladderHolding, supported, walkPace, walkStep } from './walk.ts';
import { fixtureBy, isSolid, type Fixture } from './world.ts';

/** The one thing in hand: a device by its number, or a small body by its id. */
export type Hand = { kind: 'device'; n: number } | { kind: 'body'; id: number };

export interface ScientistState {
  /** The id of the body the player drives: the one holding the scientist's mind (see the header). */
  body: number;
  /** What is in hand, or null. */
  hand: Hand | null;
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

/** The number of the device in hand; null with an empty hand or a body in it. */
export function deviceInHand(sc: ScientistState): number | null {
  return sc.hand?.kind === 'device' ? sc.hand.n : null;
}

function bodyOf(s: GameState): Body {
  return s.bodies[s.scientist.body]!;
}

/** The fixture to use: the one given, or the lowest-id usable one whose use cell the scientist stands in. */
function useTarget(s: GameState, fixture: number | undefined): Fixture | null {
  const b = bodyOf(s);
  const here = feetCell(b);
  const ok = (f: Fixture | null): f is Fixture => !!f && USABLE.includes(f.kind) && !!f.use && f.use.x === here.x && f.use.y === here.y;
  if (fixture !== undefined) {
    const f = fixtureBy(s, fixture);
    return ok(f) ? f : null;
  }
  return s.fixtures.find(ok) ?? null;
}

/**
 * May the driven body work this fixture: with hands; and a station (workbench, console) only one cell wide and at
 * least two tall (not grown wider, nor shrunk under a cell tall), fitting at its use cell (crawling if it must),
 * and not badly hurt (SPEC 7.1, 7.7)?
 */
function mayWork(s: GameState, b: Body, f: Fixture): boolean {
  if (SPECIES[b.species].plan !== 'upright') return false;
  if (f.kind === 'bed') return true;
  if (!oneCellWide(b) || boxOf(b.species, b.mass).h < 2 || !f.use) return false;
  return fitsAt(s, b, f.use.x * 1000 + 500, (f.use.y + 1) * 1000) && harmState(b) !== 'badly';
}

/** Use a fixture, or refuse: standing at its use cell, able to work it, and not already working there. */
function useFixture(s: GameState, fixture: number | undefined): boolean {
  const b = bodyOf(s);
  // Standing, not falling and not between rows.
  if (b.y % 1000 !== 0 || !supported(s, b)) return false;
  const f = useTarget(s, fixture);
  if (!f || s.scientist.at === f.id || !mayWork(s, b, f)) return false;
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
  if (s.clock.asleep || s.ending) return false;
  const sc = s.scientist;
  const b = bodyOf(s);
  if (lying(b)) return false;
  const shut = b.place === 'rack' || b.place === 'carried' || b.heldFast;
  switch (cmd.c) {
    case 'move':
    case 'climb': {
      if (shut || (cmd.dir !== -1 && cmd.dir !== 1)) return false;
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
      if (shut || !Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return false;
      if (cmd.use !== undefined) {
        const f = fixtureBy(s, cmd.use);
        if (!f || !USABLE.includes(f.kind) || !f.use || f.use.x !== cmd.x || f.use.y !== cmd.y || !mayWork(s, b, f)) return false;
      }
      if (!supported(s, b)) return false;
      const box = boxOf(b.species, b.mass);
      const upright = SPECIES[b.species].plan === 'upright';
      const path = findPath(s, feetCell(b), { x: cmd.x, y: cmd.y }, { h: box.h, climbs: climbs(b), speed: b.speed, crawls: upright });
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

/**
 * One tick of walking a path: toward the next cell, rows first on a ladder; a step up or down a ledge is walked
 * (sim/walk.ts takes it in stride). False if the way is shut.
 */
function followPath(s: GameState, b: Body, path: number[]): boolean {
  const w = s.world.w;
  const next = path[0]!;
  const nx = next % w;
  const ny = (next - nx) / w;
  const tx = nx * 1000 + 500;
  const ty = (ny + 1) * 1000;
  const col = Math.floor(b.x / 1000);
  const step = nx !== col && b.y % 1000 === 0;
  if (b.y !== ty && !step) {
    // On a ladder: step onto its column if this is the column, then climb toward the row.
    const lad = ladderHolding(s, b);
    if (!lad) return false;
    if (col === nx) b.x = tx;
    const rate = climbPace(b);
    b.y = b.y < ty ? Math.min(ty, b.y + rate) : Math.max(ty, b.y - rate);
    b.motion = 'climb';
  } else if (b.x !== tx) {
    const dir = tx > b.x ? 1 : -1;
    const moved = walkStep(s, b, dir, Math.min(walkPace(s, b), Math.abs(tx - b.x)));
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
  if (lying(b) || s.ending) return;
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
    if (walkStep(s, b, sc.drive.dir, walkPace(s, b)) > 0) b.motion = 'walk';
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
