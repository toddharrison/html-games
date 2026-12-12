// The cell grid and what stands in it (SPEC 5.1, 6.2, 6.3, 7.2). Cells are `content/cells.ts` codes in a plain
// array, row by row from the top: cell (x, y) is `cells[y * w + x]`, x west to east, y downward. `rev` counts
// every change to a cell, so anything worked out from the cells (drawn tiles, paths) is kept by it.
//
// Outside the grid: above the sea line it reads as air, at the sea line and below as basalt. So a body can't walk
// off the edge into rock, and nothing below the sea leaks out of the grid.
//
// Bodies (sim/body.ts) are placed in millimetres, a cell 1,000: x is the body's centre, y the bottom of the cell
// its feet are in, so a body standing with its feet in row r has y = (r + 1) * 1,000.
//
// A ladder is a fixture one cell wide covering a column of cells from the lower floor's standing cell up to the
// upper floor's; a body on a ladder cell is held by it. A door, the bulkhead, and the hatch stand in open cells and
// block no body, unless one is `stuck` (jammed shut): then its cells are as solid to every body, walking
// (sim/walk.ts) and finding a way (sim/path.ts).

import { CELL, solidKind } from '../content/cells.ts';
import type { FixtureKind } from '../content/fixtures.ts';
import type { RoomKind } from '../content/rooms.ts';
import type { Site } from './island/site.ts';
import type { GameState } from './state.ts';

export interface World {
  w: number;
  h: number;
  /** The row of the sea's surface (SPEC 5.1): rows above it are sky and island. */
  seaRow: number;
  /** Cell kinds, `y * w + x`. */
  cells: number[];
  /** Bumped by every cell change. */
  rev: number;
  /** What generation left for the base to stand on (sim/island/site.ts). */
  site: Site;
}

/** A room: its open interior, in cells. */
export interface Room {
  id: number;
  kind: RoomKind;
  x: number;
  y: number;
  w: number;
  h: number;
  lit: boolean;
}

/** A fixture: the cells it covers, the room it is in, and the cell the scientist stands in to use it. */
export interface Fixture {
  id: number;
  kind: FixtureKind;
  x: number;
  y: number;
  w: number;
  h: number;
  room: number | null;
  use: { x: number; y: number } | null;
  /** A door jammed shut: no body passes its cells. Absent on a door that opens. */
  stuck?: true;
}

export function cellIndex(world: World, x: number, y: number): number {
  return y * world.w + x;
}

export function inGrid(world: World, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.w && y < world.h;
}

/** The kind at a cell; outside the grid, air above the sea line and basalt from it down. */
export function kindAt(world: World, x: number, y: number): number {
  if (!inGrid(world, x, y)) return y < world.seaRow ? CELL.air : CELL.basalt;
  return world.cells[cellIndex(world, x, y)]!;
}

/** Set a cell's kind (bumping `rev`). Outside the grid, nothing changes. */
export function setCell(world: World, x: number, y: number, kind: number): void {
  if (!inGrid(world, x, y)) return;
  const i = cellIndex(world, x, y);
  if (world.cells[i] === kind) return;
  world.cells[i] = kind;
  world.rev++;
}

export function isSolid(world: World, x: number, y: number): boolean {
  return solidKind(kindAt(world, x, y));
}

function covers(f: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean {
  return x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h;
}

/**
 * The fixture with this id, or null. An id is a fixture's for good: it is never its place in the list (a wall
 * that breaks takes its fixtures out of the list, and the rest keep theirs), so look one up here, never by index.
 */
export function fixtureBy(s: { fixtures: Fixture[] }, id: number | null): Fixture | null {
  if (id === null) return null;
  return s.fixtures.find((f) => f.id === id) ?? null;
}

/** The fixture covering a cell (the lowest id if more than one), or null. */
export function fixtureAt(s: GameState, x: number, y: number): Fixture | null {
  for (const f of s.fixtures) if (covers(f, x, y)) return f;
  return null;
}

/** The ladder covering a cell, or null. */
export function ladderAt(s: GameState, x: number, y: number): Fixture | null {
  for (const f of s.fixtures) if (f.kind === 'ladder' && covers(f, x, y)) return f;
  return null;
}

/** Is a cell one of a door jammed shut? */
export function doorStuckAt(s: GameState, x: number, y: number): boolean {
  for (const f of s.fixtures) if (f.stuck && covers(f, x, y)) return true;
  return false;
}

/** The room whose interior holds a cell, or null. */
export function roomAt(s: GameState, x: number, y: number): Room | null {
  for (const r of s.rooms) if (covers(r, x, y)) return r;
  return null;
}

/**
 * May a body `h` cells tall stand with its feet in cell (x, y)? That cell and the `h - 1` above it are air, and
 * either the cell below is solid or (x, y) is on a ladder.
 */
export function standable(s: GameState, x: number, y: number, h: number): boolean {
  for (let i = 0; i < h; i++) if (kindAt(s.world, x, y - i) !== CELL.air) return false;
  return isSolid(s.world, x, y + 1) || ladderAt(s, x, y) !== null;
}
