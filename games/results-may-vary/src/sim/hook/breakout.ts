// A test gone wrong (SPEC 11.8, its first row only): whenever a landing or an ending changes a chamber subject's
// box past the chamber's interior, it breaks out through the weaker of the chamber's side walls (the one with fewer
// solid cells between the chamber and open space; a wall holding a door or a gate is never the weaker; west on a
// tie). A body in the pen that outgrows it breaks out of the pen the same way (SPEC 8.8; sim/hook/kept.ts). The
// wall's cells at the chamber's rows open, the bottom one left as rubble where it fell, and a fixture standing in
// them (the viewing window) goes with the wall; the subject stands loose outside, bolting for a game hour
// (`Body.boltUntil`, sim/minds.ts); the clock drops to 1×;
// `incidentAt` is now; the breakout is heard; the notebook gets the incident's line.

import { CELL } from '../../content/cells.ts';
import { FIGHTS } from '../../content/fights.ts';
import { boxOf, type Body } from '../body.ts';
import { noise } from '../noise.ts';
import type { GameState } from '../state.ts';
import { isSolid, setCell, standable, type Room } from '../world.ts';
import { who, writeLine } from './notebook.ts';
import { chamberRoom } from './stations.ts';

/** Does a body's box fit a room's open interior? */
export function fitsIn(room: Room, b: Body): boolean {
  const box = boxOf(b.species, b.mass);
  return box.shares || (box.w <= room.w && box.h <= room.h);
}

/** Does a body's box fit the chamber's open interior? */
export function fits(s: GameState, b: Body): boolean {
  const room = chamberRoom(s);
  return room === null || fitsIn(room, b);
}

const GATES: readonly string[] = ['door', 'penGate', 'bulkhead', 'hatch'];

/** Solid cells straight out from a room on one side, at each of its rows (a side with a door or gate counts as never weaker). */
function sideRuns(s: GameState, room: Room, x0: number, dir: -1 | 1): number[] | null {
  const runs: number[] = [];
  for (let y = room.y; y < room.y + room.h; y++) {
    if (s.fixtures.some((f) => GATES.includes(f.kind) && x0 >= f.x && x0 < f.x + f.w && y >= f.y && y < f.y + f.h)) return null;
    let n = 0;
    while (n < 8 && isSolid(s.world, x0 + dir * n, y)) n++;
    runs.push(n);
  }
  return runs;
}

/**
 * A fixture standing in a wall cell the breakout opened goes with the wall (the viewing window). A station (a
 * fixture with a use cell) stays. The fixtures left keep their ids.
 */
function goWithTheWall(s: GameState, broken: { x: number; y: number }[]): void {
  s.fixtures = s.fixtures.filter((f) => f.use !== null || !broken.some((c) => c.x >= f.x && c.x < f.x + f.w && c.y >= f.y && c.y < f.y + f.h));
}

/**
 * The chamber's subject has changed size. One that no longer fits breaks out; one that still fits is stood clear
 * of the walls (it paces, so a wider box may have grown into one, and a box the chamber's whole width fits in
 * one place only).
 */
export function resized(s: GameState, b: Body, massBefore: number, trial: number | null): void {
  const room = chamberRoom(s);
  if (!room) return;
  if (!fits(s, b)) {
    breakOut(s, b, massBefore, trial);
    return;
  }
  const box = boxOf(b.species, b.mass);
  if (box.shares) return;
  const lo = room.x * 1000 + box.w * 500;
  const hi = (room.x + room.w) * 1000 - box.w * 500;
  b.x = Math.min(Math.max(b.x, lo), hi);
}

/** A body whose box no longer fits the room it is in (the chamber, or the pen) breaks out (see the header). */
export function breakOut(s: GameState, b: Body, massBefore: number, trial: number | null, room: Room | null = chamberRoom(s)): void {
  if (!room || fitsIn(room, b)) return;
  const west = sideRuns(s, room, room.x - 1, -1);
  const east = sideRuns(s, room, room.x + room.w, 1);
  const thick = (r: number[] | null) => (r === null ? Infinity : Math.max(...r));
  const dir: -1 | 1 = thick(east) < thick(west) ? 1 : -1;
  const runs = (dir === 1 ? east : west) ?? (dir === 1 ? west : east) ?? [0];
  const x0 = dir === 1 ? room.x + room.w : room.x - 1;
  const bottom = room.y + room.h - 1;
  const broken: { x: number; y: number }[] = [];
  for (let y = room.y; y <= bottom; y++) {
    const run = runs[y - room.y] ?? 0;
    for (let i = 0; i < run; i++) {
      setCell(s.world, x0 + dir * i, y, y === bottom ? CELL.rubble : CELL.air);
      broken.push({ x: x0 + dir * i, y });
    }
  }
  goWithTheWall(s, broken);
  // It stands outside, just past the breach, on the first cell it can stand on.
  const box = boxOf(b.species, b.mass);
  const out = x0 + dir * Math.max(...runs);
  let x = out;
  for (let i = 0; i <= 10; i++) {
    if (standable(s, out + dir * i, bottom, box.h)) {
      x = out + dir * i;
      break;
    }
  }
  b.x = x * 1000 + 500 + dir * (box.w - 1) * 500;
  b.y = (bottom + 1) * 1000;
  b.facing = dir;
  b.motion = 'still';
  b.place = 'loose';
  b.boltUntil = s.tick + FIGHTS.boltTicks;

  s.clock.speed = 1;
  s.clock.alarmAt = s.tick;
  s.incidentAt = s.tick;
  noise(s, { kind: 'breakout', x: b.x, y: b.y, body: b.id });
  if (room.kind === 'pen') {
    writeLine(s, trial, [
      { key: dir === 1 ? 'hook.incident.pen.east' : 'hook.incident.pen.west', slots: { who: who(b) } },
      { key: 'hook.incident.pen.loose', slots: { who: who(b) } },
    ]);
    return;
  }
  const c = s.hook.chamber;
  c.subject = null;
  c.home = null;
  c.trial = null;
  c.keptUntil = null;
  c.job = null;
  const pct = Math.floor(((b.mass * 100) / massBefore + 25) / 50) * 50;
  writeLine(s, trial, [
    { key: dir === 1 ? 'hook.incident.east' : 'hook.incident.west', slots: { who: who(b), pct } },
    { key: 'hook.incident.loose', slots: { who: who(b) } },
  ]);
}
