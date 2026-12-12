// Where bodies are kept (SPEC 8.8, "A rack holds only what shares a cell"; 11.8). A body that no longer fits where
// it is kept is out of it, checked every tick whatever changed it (a kin landing, an echo, an effect wearing off):
// - a body in a rat rack that no longer shares a cell stands loose on the floor beside the rack, with a line;
// - a body in the pen that outgrows it breaks out of the pen as a chamber subject breaks out of the chamber
//   (sim/hook/breakout.ts).
// A chamber subject released goes back to its rack only if it still shares a cell, else to the pen if the pen can
// take it (it fits the pen, and the pen has the width left beside the bodies in it); else it fits nowhere and stays
// in the chamber until it is changed or let out loose through the chamber's door (`letOut`, sim/hook/chamber.ts).
// Nothing here reads the laws: the console sheet asks it where a subject would go.

import { boxOf, feetCell, type Body } from '../body.ts';
import { harmState } from '../harm.ts';
import type { GameState } from '../state.ts';
import { standable, type Fixture, type Room } from '../world.ts';
import { breakOut, fitsIn } from './breakout.ts';
import { who, writeLine } from './notebook.ts';
import { chamberRoom } from './stations.ts';

type Spot = { place: Body['place']; x: number; y: number };

function penRoom(s: GameState): Room | null {
  return s.rooms.find((r) => r.kind === 'pen') ?? null;
}

/** Can the pen take this body: it fits the pen, and the pen has its width left beside the other bodies in it? */
function penTakes(s: GameState, b: Body): boolean {
  const pen = penRoom(s);
  if (!pen || !fitsIn(pen, b)) return false;
  const used = s.bodies.filter((x) => x.place === 'pen' && x.id !== b.id).reduce((n, x) => n + boxOf(x.species, x.mass).w, 0);
  return used + boxOf(b.species, b.mass).w <= pen.w;
}

/** A body's centre `x` (mm) held inside a room, by its box's width. */
function inside(room: Room, b: Body, x: number): number {
  const w = boxOf(b.species, b.mass).w;
  return Math.min(Math.max(x, room.x * 1000 + w * 500), (room.x + room.w) * 1000 - w * 500);
}

/** Where the chamber's subject goes when released, from where it came: its rack, the pen, or nowhere (null). */
export function releaseTo(s: GameState): Spot | null {
  const c = s.hook.chamber;
  const b = s.bodies.find((x) => x.id === c.subject);
  const home = c.home;
  if (!b || !home) return null;
  if (home.place === 'rack' && boxOf(b.species, b.mass).shares) return home;
  const pen = penRoom(s);
  if (!pen || !penTakes(s, b)) return null;
  const x = home.place === 'pen' ? home.x : pen.x * 1000 + (pen.w >> 1) * 1000 + 500;
  return { place: 'pen', x: inside(pen, b, x), y: (pen.y + pen.h) * 1000 };
}

/** Is a box of this body standable with its near edge in column `x`, reaching `dir` from there? */
function roomFor(s: GameState, b: Body, x: number, y: number, dir: -1 | 1): boolean {
  const box = boxOf(b.species, b.mass);
  for (let i = 0; i < box.w; i++) if (!standable(s, x + dir * i, y, box.h)) return false;
  return true;
}

/** The first place a body can stand on a row, going `dir` from column `x0`, within 10 cells: its centre in mm. */
function standOut(s: GameState, b: Body, x0: number, y: number, dir: -1 | 1): number | null {
  const w = boxOf(b.species, b.mass).w;
  for (let i = 0; i <= 10; i++) {
    const x = x0 + dir * i;
    if (roomFor(s, b, x, y, dir)) return x * 1000 + 500 + dir * (w - 1) * 500;
  }
  return null;
}

/** The chamber's door: a door in its side wall at its rows. */
function chamberDoor(s: GameState, room: Room): Fixture | null {
  return s.fixtures.find((f) => f.kind === 'door' && (f.x === room.x - 1 || f.x === room.x + room.w) && f.y < room.y + room.h && f.y + f.h > room.y) ?? null;
}

/**
 * Where the subject would stand let out through the chamber's door: the first place past the door it can stand,
 * facing away. Null if there is no door, it is jammed, or there is no room out there.
 */
export function letOutTo(s: GameState): { x: number; y: number; facing: -1 | 1 } | null {
  const room = chamberRoom(s);
  const b = s.bodies.find((x) => x.id === s.hook.chamber.subject);
  if (!room || !b) return null;
  const door = chamberDoor(s, room);
  if (!door || door.stuck) return null;
  const dir: -1 | 1 = door.x < room.x ? -1 : 1;
  const bottom = room.y + room.h - 1;
  const x = standOut(s, b, door.x + dir, bottom, dir);
  return x === null ? null : { x, y: (bottom + 1) * 1000, facing: dir };
}

/** A body out of its rack stands on the floor beside it: the nearest cell either side (east first) it can stand in. */
function besideRack(s: GameState, b: Body): void {
  const at = feetCell(b);
  const rack = s.fixtures.find((f) => f.kind === 'ratRack' && at.x >= f.x && at.x < f.x + f.w && at.y >= f.y && at.y < f.y + f.h);
  const floor = rack ? rack.y + rack.h - 1 : at.y;
  const east = standOut(s, b, (rack ? rack.x + rack.w : at.x + 1), floor, 1);
  const west = standOut(s, b, (rack ? rack.x - 1 : at.x - 1), floor, -1);
  const dx = (x: number | null) => (x === null ? Infinity : Math.abs(x - b.x));
  const x = dx(east) <= dx(west) ? east : west;
  if (x !== null) b.x = x;
  b.y = (floor + 1) * 1000;
  b.place = 'loose';
  const st = harmState(b);
  b.motion = st === 'down' || st === 'dead' ? 'down' : 'still';
  writeLine(s, null, [{ key: 'hook.kept.rack', slots: { who: who(b) } }]);
}

/** A tick: every body kept where it no longer fits is out of it (see the header). */
export function tickKept(s: GameState): void {
  const pen = penRoom(s);
  for (const b of s.bodies) {
    if (b.place === 'rack' && !boxOf(b.species, b.mass).shares) besideRack(s, b);
    else if (b.place === 'pen' && pen && !fitsIn(pen, b)) breakOut(s, b, b.mass, null, pen);
  }
}
