// The pencil at the yard's drawing table (SPEC 8.12): the list of changes she has drawn on her plan, a step at
// a time with undo and redo, and what differs between the plan she has and the plan drawn, for the marks on the
// sheet. Pure: the screen is ui/table/. The yard's rules and its estimate are sim/refit.ts.

import { REFIT } from '../content/refit.ts';
import type { FixtureData, RoomData } from '../content/ships/format.ts';
import { fixtureCells, nodeAt, type Plan, type Problem } from './deck.ts';
import { planOf } from './plans.ts';
import { drawRefit } from './refit.ts';
import type { GameState, Node, RefitChange } from './state.ts';

/** The pencilled list (`now`, what the command `refit` would be given) and its steps to undo and redo. */
export interface Pencil {
  now: RefitChange[];
  past: RefitChange[][];
  future: RefitChange[][];
}

/** What differs between the plan she has and the plan drawn: what the sheet marks in pencil. */
export interface Changed {
  /** Tiles whose kind differs: a bulkhead put up or cut out, a door hung or taken off. */
  tiles: Node[];
  /** Fittings of the drawn plan that are new, moved, or turned, by id. */
  fixtures: string[];
  /** Where a fitting stood before it was moved or taken out: its squares on the plan she has. */
  ghosts: { id: string; deck: number; cells: { x: number; y: number }[] }[];
  /** Rooms of the drawn plan that are new or redrawn, by id. */
  rooms: string[];
}

export function pencil(changes: readonly RefitChange[] = []): Pencil {
  return { now: [...changes], past: [], future: [] };
}

/**
 * `more` drawn after the list, as one step to undo. Refused (the pencil unchanged, and the yard's first reason)
 * if the yard won't draw every change of it, or the sheet is full.
 */
export function draw(p: Pencil, s: GameState, more: readonly RefitChange[]): { pencil: Pencil; refused: Problem | null } {
  const before = planOf(s);
  const candidate = [...p.now, ...more];
  if (candidate.length > REFIT.most) return { pencil: p, refused: { rule: 'refit.most', ...before.start } };
  const drawn = drawRefit(s.ship.plan, s.ship.decks, candidate, before);
  if (drawn.problems.length > 0) return { pencil: p, refused: drawn.problems[0]! };
  // Nothing on the drawing changed: no step to undo.
  if (JSON.stringify(drawn.decks) === JSON.stringify(drawRefit(s.ship.plan, s.ship.decks, p.now, before).decks)) return { pencil: p, refused: null };
  return { pencil: { now: candidate, past: [...p.past, p.now], future: [] }, refused: null };
}

/** Everything rubbed out, as one step to undo. */
export function rubOut(p: Pencil): Pencil {
  return p.now.length === 0 ? p : { now: [], past: [...p.past, p.now], future: [] };
}

export function undo(p: Pencil): Pencil {
  const prev = p.past[p.past.length - 1];
  return prev ? { now: prev, past: p.past.slice(0, -1), future: [p.now, ...p.future] } : p;
}

export function redo(p: Pencil): Pencil {
  const next = p.future[0];
  return next ? { now: next, past: [...p.past, p.now], future: p.future.slice(1) } : p;
}

const placed = (f: FixtureData): string => JSON.stringify([f.deck, f.x, f.y, f.shape, f.use]);
const drawnAs = (r: RoomData): string => JSON.stringify([r.kind, r.deck, r.x, r.y, r.w, r.h]);

export function changed(before: Plan, after: Plan): Changed {
  const tiles: Node[] = [];
  before.tiles.forEach((t, i) => {
    if (t !== after.tiles[i]) tiles.push(nodeAt(before, i));
  });
  const same = (f: FixtureData, others: readonly FixtureData[]): boolean => {
    const o = others.find((x) => x.id === f.id);
    return o !== undefined && placed(o) === placed(f);
  };
  const fixtures = after.fixtures.filter((f) => !same(f, before.fixtures)).map((f) => f.id);
  const ghosts = before.fixtures
    .filter((f) => !same(f, after.fixtures))
    .map((f) => ({ id: f.id, deck: f.deck, cells: fixtureCells(f).map(({ x, y }) => ({ x, y })) }));
  const rooms = after.rooms
    .filter((r) => {
      const o = before.rooms.find((x) => x.id === r.id);
      return o === undefined || drawnAs(o) !== drawnAs(r);
    })
    .map((r) => r.id);
  return { tiles, fixtures, ghosts, rooms };
}
