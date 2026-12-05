// Orbits (SPEC 5.11.1, M5L): every body goes round its star, a moon round its world, and a place on a body goes
// with it; a station at a beacon or in open space, and the beacons, hold still. A body's year is by its
// distance (the square of the year as the cube of the distance), in whole numbers from a sine table (SPEC
// 17.3). Positions are written into the sector each day (`Body.x/y`, `Place.x/y`), so the map and every route
// follow without knowing; the hours between ports (`Sector.distances`) are reckoned again every few days.
// No dice: where a body is on a day follows from where it was when the run opened.

import { MOTION } from '../content/sky.ts';
import { DAY } from '../content/tuning.ts';
import { dist, isqrt } from './math.ts';
import { hoursBetween } from './sector/geography.ts';
import type { Sector } from './sector/types.ts';
import type { GameState } from './state.ts';

/** sin of whole degrees 0-90, times 10,000. */
const SIN = [
  0, 175, 349, 523, 698, 872, 1045, 1219, 1392, 1564, 1736, 1908, 2079, 2250, 2419, 2588, 2756, 2924, 3090, 3256, 3420, 3584, 3746,
  3907, 4067, 4226, 4384, 4540, 4695, 4848, 5000, 5150, 5299, 5446, 5592, 5736, 5878, 6018, 6157, 6293, 6428, 6561, 6691, 6820, 6947,
  7071, 7193, 7314, 7431, 7547, 7660, 7771, 7880, 7986, 8090, 8192, 8290, 8387, 8480, 8572, 8660, 8746, 8829, 8910, 8988, 9063, 9135,
  9205, 9272, 9336, 9397, 9455, 9511, 9563, 9613, 9659, 9703, 9744, 9781, 9816, 9848, 9877, 9903, 9925, 9945, 9962, 9976, 9986, 9994,
  9998, 10000,
];
/** A full turn, in tenths of a degree. */
export const TURN = 3600;

/** sin of an angle in tenths of a degree, times 10,000: the table, with a straight line between its degrees. */
export function sin10(a: number): number {
  const t = ((a % TURN) + TURN) % TURN;
  const q = t % 1800;
  const up = q <= 900 ? q : 1800 - q;
  const d = Math.floor(up / 10);
  const v = SIN[d]! + Math.floor(((SIN[Math.min(90, d + 1)]! - SIN[d]!) * (up - d * 10)) / 10);
  return t < 1800 ? v : 0 - v;
}

export const cos10 = (a: number) => sin10(a + 900);

/** The angle of a point from the middle, tenths of a degree: the one whose direction lies closest along it. */
export function angleOf(x: number, y: number): number {
  if (x === 0 && y === 0) return 0;
  let best = 0;
  let most = -Infinity;
  for (let a = 0; a < TURN; a += 5) {
    const along = x * cos10(a) + y * sin10(a);
    if (along > most) {
      most = along;
      best = a;
    }
  }
  return best;
}

const round = (n: number) => Math.floor((n + 5000) / 10000);

/** A body's orbit as the run opened: its distance, its angle then, its year in days (0: it holds still), and what the table rounds away. */
export interface Orbit {
  r: number;
  a0: number;
  period: number;
  ex: number;
  ey: number;
}

/** A body's year by its distance from what it goes round, days (SPEC 5.11.1). */
export function yearOf(r: number, moon: boolean): number {
  if (r <= 0) return 0;
  return moon ? Math.max(MOTION.moonLeast, Math.floor((r * isqrt(r)) / MOTION.moonK)) : Math.max(MOTION.least, Math.floor((r * isqrt(r)) / MOTION.k));
}

/** The orbits of a sector as it stands today, and each place's offset from its body. Called once, as the run opens. */
export function setOrbits(s: GameState): void {
  const sec = s.sector;
  const bodies: Orbit[] = sec.bodies.map((b) => {
    const p = b.parent >= 0 ? sec.bodies[b.parent]! : null;
    const x = b.x - (p ? p.x : 0);
    const y = b.y - (p ? p.y : 0);
    const r = dist(0, 0, x, y);
    const a0 = angleOf(x, y);
    return { r, a0, period: yearOf(r, !!p), ex: x - round(r * cos10(a0)), ey: y - round(r * sin10(a0)) };
  });
  s.orbits = { day0: Math.floor(s.time / DAY), bodies, places: [] };
  offsets(s);
  sec.approaches = portApproaches(sec);
}

/** A place on a body keeps its offset from it; one in open space or at a beacon has none. Places founded in play get theirs here. */
function offsets(s: GameState): void {
  const sec = s.sector;
  for (let id = s.orbits.places.length; id < sec.places.length; id++) {
    const p = sec.places[id]!;
    const b = p.body >= 0 ? sec.bodies[p.body]! : null;
    s.orbits.places.push(b ? { dx: p.x - b.x, dy: p.y - b.y } : null);
  }
}

/** Where a body is, `days` after the run opened. */
export function bodyAt(s: GameState, id: number, days: number): { x: number; y: number } {
  const b = s.sector.bodies[id]!;
  const o = s.orbits.bodies[id];
  if (!o) return { x: b.x, y: b.y };
  const a = o.period > 0 ? o.a0 + Math.floor((TURN * days) / o.period) : o.a0;
  const at = { x: round(o.r * cos10(a)) + o.ex, y: round(o.r * sin10(a)) + o.ey };
  if (b.parent < 0) return at;
  const p = bodyAt(s, b.parent, days);
  return { x: p.x + at.x, y: p.y + at.y };
}

/** Where a place is, `days` after the run opened: with its body, or where it has always been. */
export function placeAt(s: GameState, id: number, days: number): { x: number; y: number } {
  const p = s.sector.places[id]!;
  const off = s.orbits.places[id];
  if (!off || p.body < 0) return { x: p.x, y: p.y };
  const b = bodyAt(s, p.body, days);
  return { x: b.x + off.dx, y: b.y + off.dy };
}

/** The hours between every pair of ports in one system, as they lie today (SPEC 5.1): ghosts too (6.9.9). */
export function portDistances(sec: Sector): Sector['distances'] {
  const out: Sector['distances'] = [];
  const ports = sec.ports.map((x) => sec.places[x.place]!).sort((a, b) => a.id - b.id);
  for (let i = 0; i < ports.length; i++) {
    for (let j = i + 1; j < ports.length; j++) {
      const a = ports[i]!;
      const b = ports[j]!;
      if (a.system === b.system) out.push({ a: a.id, b: b.id, hours: hoursBetween(a.x, a.y, b.x, b.y) });
    }
  }
  return out;
}

/** The hours from every port to every beacon of its system, as they lie today (`Sector.approaches`). */
export function portApproaches(sec: Sector): NonNullable<Sector['approaches']> {
  const out: NonNullable<Sector['approaches']> = [];
  for (const port of [...sec.ports].sort((a, b) => a.place - b.place)) {
    const p = sec.places[port.place]!;
    for (const b of sec.systems[p.system]!.beacons) out.push({ place: p.id, lane: b.lane, hours: hoursBetween(p.x, p.y, b.x, b.y) });
  }
  return out;
}

/** The hours between ports and out to the beacons, reckoned again: routes are worked out from these. */
export function reckonHours(sec: Sector): void {
  sec.distances = portDistances(sec);
  sec.approaches = portApproaches(sec);
}

/** A day of the sky's motion: every body and the places on them where they are today; the hours reckoned again every `MOTION.every` days. */
export function orbitDay(s: GameState): void {
  const sec = s.sector;
  offsets(s);
  const days = Math.floor(s.time / DAY) - s.orbits.day0;
  for (const b of sec.bodies) Object.assign(b, bodyAt(s, b.id, days));
  for (const p of sec.places) Object.assign(p, placeAt(s, p.id, days));
  if (days % MOTION.every === 0) reckonHours(sec);
}

/** When two ports of one system are next nearest (SPEC 5.11.1): in how many days, and the hours then; null if they don't move against each other. */
export function nearest(s: GameState, a: number, b: number): { days: number; hours: number; now: number } | null {
  const sec = s.sector;
  const pa = sec.places[a]!;
  const pb = sec.places[b]!;
  if (pa.system !== pb.system || a === b) return null;
  const today = Math.floor(s.time / DAY) - s.orbits.day0;
  const now = hoursBetween(pa.x, pa.y, pb.x, pb.y);
  let best = { days: 0, hours: now, now };
  for (let d = MOTION.every; d <= MOTION.lookAhead; d += MOTION.every) {
    const x = placeAt(s, a, today + d);
    const y = placeAt(s, b, today + d);
    const hours = hoursBetween(x.x, x.y, y.x, y.y);
    if (hours < best.hours) best = { days: d, hours, now };
  }
  return best.days > 0 ? best : null;
}
