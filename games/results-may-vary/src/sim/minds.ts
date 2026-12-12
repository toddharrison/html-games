// A mind of its own (SPEC 8.5, 16.1): what a body nobody drives does when it is out in the base. That is a loose
// body, and the scientist's own body while another mind holds it (SPEC 7.7: it acts as that mind would). Kept
// bodies (the rack, the pen, the chamber) pace (sim/walk.ts), and the body the player drives does what it is told.
//
// By its temper *(provisional, SPEC 8.5's bands with no food or hiding place built)*:
// - It strikes back at the body that last struck at it, whatever its temper.
// - Temper 7+ goes for the nearest stranger it notices, and strikes one that is down again (it kills).
// - Temper 3 or less runs from the nearest stranger it notices that is standing.
// - Otherwise, and with nothing noticed, it wanders (sim/walk.ts `roam`).
// - Broken (SPEC 16.1), it runs from what struck it; only a faster body goes after it.
// - Bolting, for a game hour after it broke out of the chamber (`Body.boltUntil`; SPEC 11.8, provisional): it runs
//   from the nearest body it notices, whatever its temper, and strikes only back at what strikes it.
// - A foe of temper 6 or less that is down is stood over, not struck.
// A stranger is any other body out in the base (free or loose), not dead. It notices one on its floor (feet within
// 2 rows) within sight × 2 or smell cells, whichever is more, with no rock between them along the higher floor's
// row *(provisional, SPEC 16.2 in part: rooms lit, no hearing)*. It reaches one whose box touches its own.

import { FIGHTS } from '../content/fights.ts';
import { boxOf, type Body } from './body.ts';
import { harmState, lying } from './harm.ts';
import type { GameState } from './state.ts';
import { doorStuckAt, isSolid } from './world.ts';

/** Moved by its own mind: out in the base (free or loose) and not the body the player drives. */
export function ownMind(s: GameState, b: Body): boolean {
  return b.id !== s.scientist.body && (b.place === 'loose' || b.place === 'free');
}

/** Bolting from a breakout (see the header)? */
function bolting(s: GameState, b: Body): boolean {
  return b.boltUntil !== null && s.tick < b.boltUntil;
}

/** Out in the base and alive: a body another may notice, go for, or run from. */
function stranger(b: Body): boolean {
  return (b.place === 'loose' || b.place === 'free') && harmState(b) !== 'dead';
}

/** The box's span in mm: [x0, x1) across, [y0, y1) down. */
function span(b: Body): { x0: number; x1: number; y0: number; y1: number } {
  const box = boxOf(b.species, b.mass);
  const hw = box.shares ? 250 : box.w * 500;
  const h = box.shares ? 1 : box.h;
  return { x0: b.x - hw, x1: b.x + hw, y0: b.y - h * 1000, y1: b.y };
}

/** Do two bodies' boxes touch (meet at an edge or a corner, or overlap)? */
function touching(a: Body, b: Body): boolean {
  const p = span(a);
  const q = span(b);
  return Math.max(p.x0, q.x0) <= Math.min(p.x1, q.x1) && Math.max(p.y0, q.y0) <= Math.min(p.y1, q.y1);
}

/** Does `a` notice `b` (see the header)? */
function notices(s: GameState, a: Body, b: Body): boolean {
  const ra = Math.floor((a.y - 1) / 1000);
  const rb = Math.floor((b.y - 1) / 1000);
  if (Math.abs(ra - rb) > FIGHTS.floorRows) return false;
  const range = Math.max(a.sight * FIGHTS.sightCells, a.smell);
  const ca = Math.floor(a.x / 1000);
  const cb = Math.floor(b.x / 1000);
  if (Math.abs(ca - cb) > range) return false;
  const row = Math.min(ra, rb);
  for (let c = Math.min(ca, cb) + 1; c < Math.max(ca, cb); c++) if (isSolid(s.world, c, row) || doorStuckAt(s, c, row)) return false;
  return true;
}

/**
 * The foe `b` goes for (`reach` false: among those it notices) or strikes (`reach` true: among those it touches):
 * the body that last struck at it, else the nearest, ties to the lower id. Null if none, or if it is broken, down,
 * asleep, or held fast.
 */
export function foeOf(s: GameState, b: Body, reach: boolean): Body | null {
  if (b.fight.broken || lying(b) || b.asleep || b.heldFast) return null;
  // Bolting, it strikes only back, as a body of low temper does.
  const killer = b.temper >= FIGHTS.killerTemper && !bolting(s, b);
  let best: Body | null = null;
  for (const o of s.bodies) {
    if (o === b || !stranger(o)) continue;
    const last = o.id === b.fight.struckBy;
    if (!last && !killer) continue;
    if (lying(o) && !killer) continue;
    if (o.fight.broken && b.speed <= o.speed) continue;
    if (!(reach ? touching(b, o) : notices(s, b, o))) continue;
    if (last) return o;
    if (!best || Math.abs(o.x - b.x) < Math.abs(best.x - b.x)) best = o;
  }
  return best;
}

/** Which way is toward `o` from `b`; the way it faces if they are level. */
function toward(b: Body, o: Body): -1 | 1 {
  if (o.x === b.x) return b.facing;
  return o.x > b.x ? 1 : -1;
}

function away(b: Body, o: Body): -1 | 1 {
  return toward(b, o) === 1 ? -1 : 1;
}

/**
 * What a body with a mind of its own does this tick (see the header): walk (`go`) or stand facing `dir`; null to
 * wander.
 */
export function intent(s: GameState, b: Body): { dir: -1 | 1; go: boolean } | null {
  if (b.fight.broken) {
    const from = b.fight.struckBy === null ? null : s.bodies[b.fight.struckBy]!;
    return from && stranger(from) ? { dir: away(b, from), go: true } : null;
  }
  const bolt = bolting(s, b);
  const foe = bolt ? null : foeOf(s, b, false);
  if (foe) {
    return { dir: toward(b, foe), go: !touching(b, foe) };
  }
  const last = b.fight.struckBy === null ? null : s.bodies[b.fight.struckBy]!;
  if (!bolt && last && harmState(last) === 'down' && touching(b, last)) return { dir: toward(b, last), go: false };
  if (b.temper > FIGHTS.fleeTemper && !bolt) return null;
  let near: Body | null = null;
  for (const o of s.bodies) {
    if (o === b || !stranger(o) || (lying(o) && !bolt) || !notices(s, b, o)) continue;
    if (!near || Math.abs(o.x - b.x) < Math.abs(near.x - b.x)) near = o;
  }
  return near ? { dir: away(b, near), go: true } : null;
}
