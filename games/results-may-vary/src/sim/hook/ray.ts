// The ray from the hand (SPEC 7.4, 10.6) and what a device does to the base (SPEC 10.4's "On the base" column,
// 10.7 step 9).
//
// The line: from the cell at the hand (the feet's column, a row up for a body two or more cells tall: head height),
// straight toward any cell, stepped cell by cell by Bresenham's rule and carried on past it the same way (a `Ray`).
// A barrel's beam reaches 8 cells, and 2 more for each fed inlet that raises the reach (counted as the larger of the
// steps across and down; sim/hook/trial.ts), and stops at the first body (the lowest id where several share a cell;
// never the one firing, nor one in hand), solid cell, water cell, or door jammed shut; a pointed target ends it at
// that cell. A door is struck where the beam stops at a jammed one, or where it ends at a pointed cell a door stands
// in. The aim (`aimAt`): the cell pointed at, which may be as far as a use is seen (12 cells: the beam goes toward
// it and stops where its reach ends, so what a device reaches is found by trying); else the nearest body in front
// on the scientist's floor within a ray's 8 cells; else the cell in front at head height.
//
// A dish's field (SPEC 10.6): every body, cell, and door within 2 cells of it, counted along rows and columns (and 1
// more for each fed inlet that raises the reach), through walls; never the dish's own cell. Each cell in the field
// is struck once, as a beam from the dish would strike it at one step, so nothing past the field changes; the steps
// that landed are only how long a passing change holds.
//
// On the base (k steps; cells read nothing, SPEC 10.7):
//   growth  the struck cell's stuff fills open cells back along the line toward the hand, one a step;
//   shrink  takes away a solid cell a step along the line from the struck one on, leaving air and no spoil, until the
//           line comes out into the open;
//   wither  crumbles a solid cell a step along the line from the struck one on to rubble (spoil), until the open;
//   mend    sets a cell a step along the line, from the struck one on, back to what the island made (sim/made.ts);
//   set     the struck cell, if air or water, held solid for 20 minutes a step: a kind of its own, `heldAir` or
//           `heldSea` (content/cells.ts), solid to walk on and to the beam, named "air, held solid" on hover.
// A cell a body stands in, or one a fixture other than a door stands in, is never changed (SPEC 10.7 step 9: the
// fixtures' own harm, burning, freezing, shorting, breaking, needs heat, power, and repair, not built). A door (the
// door, the bulkhead, the hatch: they block nobody unless jammed) swells shut (growth) or freezes shut (freeze), and
// shrinks to a gap (shrink), rots open (wither), or is made whole (mend): each of the last three frees a jammed door.
// Everything else does nothing to a cell or a door yet (content/principles.ts says why). A change that passes (set; a
// frozen door; growth, shrink, wither, or mend faded) is kept in `hook.cells` and undone when it ends, never into a
// cell a body now stands in. Every cell changed is listed, with its tick, in `hook.changed` for an hour.

import { CELL, CELL_KINDS, solidKind } from '../../content/cells.ts';
import { HOOK } from '../../content/hook.ts';
import { PRINCIPLES } from '../../content/principles.ts';
import { boxOf, feetCell, type Body } from '../body.ts';
import { lying } from '../harm.ts';
import { madeCells } from '../made.ts';
import type { GameState } from '../state.ts';
import { cellIndex, fixtureAt, inGrid, kindAt, setCell, type Fixture } from '../world.ts';
import { driven } from './held.ts';
import type { Aim, CellEffect, Landing, Phrase, Ray } from './types.ts';

const DOOR_KINDS: readonly string[] = ['door', 'bulkhead', 'hatch'];

/** The cell `i` steps along a ray (0 is where it starts). */
export function rayCell(r: Ray, i: number): { x: number; y: number } {
  const ax = Math.abs(r.dx);
  const ay = Math.abs(r.dy);
  const sx = Math.sign(r.dx);
  const sy = Math.sign(r.dy);
  let x = r.x;
  let y = r.y;
  let err = ax - ay;
  for (let k = 0; k < i; k++) {
    const e2 = 2 * err;
    if (e2 > -ay) {
      err -= ay;
      x += sx;
    }
    if (e2 < ax) {
      err += ax;
      y += sy;
    }
  }
  return { x, y };
}

/** Does a body's box cover cell (x, y)? */
export function covers(b: Body, x: number, y: number): boolean {
  const box = boxOf(b.species, b.mass);
  const row = Math.floor((b.y - 1) / 1000);
  if (box.shares) return Math.floor(b.x / 1000) === x && row === y;
  const c0 = Math.floor((b.x - box.w * 500) / 1000);
  const c1 = Math.floor((b.x + box.w * 500 - 1) / 1000);
  return x >= c0 && x <= c1 && y <= row && y > row - box.h;
}

/** How many cells a body is from cell (x, y), counted along rows and columns to the nearest cell its box covers. */
export function cellsFrom(b: Body, x: number, y: number): number {
  const box = boxOf(b.species, b.mass);
  const row = Math.floor((b.y - 1) / 1000);
  const c0 = box.shares ? Math.floor(b.x / 1000) : Math.floor((b.x - box.w * 500) / 1000);
  const c1 = box.shares ? c0 : Math.floor((b.x + box.w * 500 - 1) / 1000);
  const top = box.shares ? row : row - box.h + 1;
  return Math.max(0, c0 - x, x - c1) + Math.max(0, top - y, y - row);
}

/** The cells of a dish's field but its own, in the grid: rows from the top, each from the west. */
function fieldCells(s: GameState, f: { x: number; y: number; reach: number }): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let dy = -f.reach; dy <= f.reach; dy++) {
    const across = f.reach - Math.abs(dy);
    for (let dx = -across; dx <= across; dx++) if ((dx !== 0 || dy !== 0) && inGrid(s.world, f.x + dx, f.y + dy)) out.push({ x: f.x + dx, y: f.y + dy });
  }
  return out;
}

/** The lowest-id body standing in a cell, but these and any in hand; null if none. */
function bodyIn(s: GameState, x: number, y: number, except: number | null): Body | null {
  return s.bodies.find((b) => b.id !== except && b.place !== 'carried' && covers(b, x, y)) ?? null;
}

function doorIn(s: GameState, x: number, y: number): Fixture | null {
  return s.fixtures.find((f) => DOOR_KINDS.includes(f.kind) && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h) ?? null;
}

/** Does the beam stop in this cell's stuff: solid, or water? */
function stops(s: GameState, x: number, y: number): boolean {
  const k = kindAt(s.world, x, y);
  return solidKind(k) || k === CELL.sea;
}

/** The cell at the driven body's hand: its feet's column, a row up for a body two or more cells tall. */
export function handCell(s: GameState): { x: number; y: number } {
  const me = driven(s);
  const feet = feetCell(me);
  return { x: feet.x, y: feet.y - (boxOf(me.species, me.mass).h > 1 ? 1 : 0) };
}

/** Where a beam stopped: the cell and its step along the ray, and the body or door struck there (neither: the cell). */
export interface Hit {
  x: number;
  y: number;
  i: number;
  body: number | null;
  door: number | null;
}

/** The beam along a ray, up to `len` cells, from the hand of body `from`: where it stops. */
export function trace(s: GameState, ray: Ray, len: number, from: number): Hit {
  for (let i = 1; ; i++) {
    const c = rayCell(ray, i);
    const b = bodyIn(s, c.x, c.y, from);
    if (b) return { ...c, i, body: b.id, door: null };
    if (stops(s, c.x, c.y)) return { ...c, i, body: null, door: null };
    const door = doorIn(s, c.x, c.y);
    if (door && (door.stuck || i >= len)) return { ...c, i, body: null, door: door.id };
    if (i >= len) return { ...c, i, body: null, door: null };
  }
}

/** The aim of a use from the hand (see the header), or null if a pointed cell is out of reach. */
export function aimAt(s: GameState, at: { x: number; y: number } | 'self' | undefined): Aim | null {
  if (at === 'self') return { self: true };
  const o = handCell(s);
  if (at) {
    if (!Number.isInteger(at.x) || !Number.isInteger(at.y) || !inGrid(s.world, at.x, at.y)) return null;
    const ray = { x: o.x, y: o.y, dx: at.x - o.x, dy: at.y - o.y };
    const len = Math.max(Math.abs(ray.dx), Math.abs(ray.dy));
    return len === 0 || len > HOOK.seeReach ? null : { ray, len };
  }
  const me = driven(s);
  const feet = feetCell(me);
  const ahead = s.bodies
    .filter((b) => b.id !== me.id && b.place !== 'carried')
    .map((b) => ({ b, c: feetCell(b) }))
    .filter(({ c }) => c.y === feet.y && (c.x - feet.x) * me.facing > 0 && Math.abs(c.x - feet.x) <= HOOK.rayReach)
    .sort((p, q) => Math.abs(p.c.x - feet.x) - Math.abs(q.c.x - feet.x) || p.b.id - q.b.id);
  for (const { c } of ahead) {
    const ray = { x: o.x, y: o.y, dx: c.x - o.x, dy: c.y - o.y };
    const len = Math.max(Math.abs(ray.dx), Math.abs(ray.dy));
    if (trace(s, ray, len, me.id).body !== null) return { ray, len };
  }
  return { ray: { x: o.x, y: o.y, dx: me.facing, dy: 0 }, len: 1 };
}

/**
 * Does the scientist see this cell (SPEC 11.6): awake and not down, within 12 cells of the eye (the hand's cell),
 * with nothing solid or jammed shut between?
 */
export function seesCell(s: GameState, x: number, y: number): boolean {
  const me = driven(s);
  if (s.clock.asleep || lying(me)) return false;
  const o = handCell(s);
  const ray = { x: o.x, y: o.y, dx: x - o.x, dy: y - o.y };
  const len = Math.max(Math.abs(ray.dx), Math.abs(ray.dy));
  if (len > HOOK.seeReach) return false;
  for (let i = 1; i < len; i++) {
    const c = rayCell(ray, i);
    if (solidKind(kindAt(s.world, c.x, c.y)) || doorIn(s, c.x, c.y)?.stuck) return false;
  }
  return true;
}

/** Does the scientist see this body: their own, or one whose feet are in a cell they see? */
export function sees(s: GameState, b: Body): boolean {
  if (b.id === s.scientist.body) {
    return !s.clock.asleep && !lying(b);
  }
  const c = feetCell(b);
  return seesCell(s, c.x, c.y);
}

/** A cell's stuff in words ("basalt", "open air"). */
function stuff(kind: number): Phrase {
  if (kind === CELL.air) return { key: 'hook.cell.air' };
  if (kind === CELL.sea) return { key: 'island.sea' };
  return { key: `island.rock.${CELL_KINDS[kind]}` };
}

/** What a beam struck, for a trial's line: "the basalt", "the door". */
export function struck(s: GameState, hit: Hit): Phrase {
  const door = s.fixtures.find((f) => f.id === hit.door);
  return door ? { key: `hook.at.${door.kind}` } : { key: 'hook.at.cell', slots: { kind: stuff(kindAt(s.world, hit.x, hit.y)) } };
}

/** A cell set to a kind, listed as changed. */
function change(s: GameState, x: number, y: number, kind: number, log: CellEffect['cells']): void {
  log.push({ x, y, was: kindAt(s.world, x, y), now: kind });
  setCell(s.world, x, y, kind);
  s.hook.changed.push({ x, y, tick: s.tick });
}

/** May a cell be changed: in the grid, no body standing in it, no fixture in it? */
function free(s: GameState, x: number, y: number): boolean {
  return inGrid(s.world, x, y) && !bodyIn(s, x, y, null) && !fixtureAt(s, x, y);
}

/** What a door does at this principle: jams shut, comes free, or nothing. */
const DOOR_EFFECT: Partial<Record<string, { stuck: boolean; key: string }>> = {
  growth: { stuck: true, key: 'hook.door.swelled' },
  freeze: { stuck: true, key: 'hook.door.froze' },
  shrink: { stuck: false, key: 'hook.door.shrank' },
  wither: { stuck: false, key: 'hook.door.rotted' },
  mend: { stuck: false, key: 'hook.door.mended' },
};

/** A door struck: it jams or comes free, a passing change kept to undo. What was seen of it, or null if nothing changed. */
function strikeDoor(s: GameState, l: Landing, f: Fixture, until: number): Phrase | null {
  const eff = DOOR_EFFECT[l.principle];
  if (!eff || !!f.stuck === eff.stuck) return null;
  if (!l.lasting) s.hook.cells.push({ trial: l.trial, until, cells: [], door: { id: f.id, stuck: !!f.stuck } });
  if (eff.stuck) f.stuck = true;
  else delete f.stuck;
  s.hook.changed.push({ x: f.x, y: f.y + f.h - 1, tick: s.tick });
  return { key: eff.key, slots: { door: { key: `hook.door.${f.kind}` } } };
}

/** A cell struck, `hit` steps along a ray: what the principle changes there and along the line at `k` steps (see the header), logged. */
function strike(s: GameState, l: Landing, ray: Ray, hit: number, log: CellEffect['cells']): void {
  const k = l.steps;
  const at = rayCell(ray, hit);
  const kind = kindAt(s.world, at.x, at.y);
  const from = log.length;
  switch (l.principle) {
    case 'growth':
      if (!solidKind(kind)) break;
      for (let i = hit - 1; i >= 1 && log.length - from < k; i--) {
        const c = rayCell(ray, i);
        if (kindAt(s.world, c.x, c.y) !== CELL.air || !free(s, c.x, c.y)) break;
        change(s, c.x, c.y, kind, log);
      }
      break;
    case 'shrink':
    case 'wither':
      for (let i = hit; i < hit + k; i++) {
        const c = rayCell(ray, i);
        const was = kindAt(s.world, c.x, c.y);
        if (!solidKind(was) || !free(s, c.x, c.y)) break;
        const now = l.principle === 'shrink' ? CELL.air : CELL.rubble;
        if (was !== now) change(s, c.x, c.y, now, log);
      }
      break;
    case 'mend': {
      const made = madeCells(s.setup.seed);
      for (let i = hit; i < hit + k; i++) {
        const c = rayCell(ray, i);
        if (!free(s, c.x, c.y)) continue;
        const want = made[cellIndex(s.world, c.x, c.y)]!;
        if (kindAt(s.world, c.x, c.y) !== want) change(s, c.x, c.y, want, log);
      }
      break;
    }
    case 'set':
      if ((kind === CELL.air || kind === CELL.sea) && free(s, at.x, at.y)) change(s, at.x, at.y, kind === CELL.air ? CELL.heldAir : CELL.heldSea, log);
      break;
    default:
      break;
  }
}

/**
 * A landing on the base (see the header): the cell or the door a beam struck, or every cell and door in a dish's
 * field. They change, a passing change is kept to undo, and what was seen of it is returned as phrases of the line
 * ("nothing was seen to change" if nothing did).
 */
export function landCells(s: GameState, l: Landing): Phrase[] {
  const def = PRINCIPLES[l.principle];
  const until = s.tick + ((def.lasting ? HOOK.fadeStepTicks : def.stepTicks) + (l.hold ?? 0)) * l.steps;
  const none: Phrase[] = [{ key: 'hook.cells.none' }];
  if (l.steps <= 0 || !def.built) return none;
  const log: CellEffect['cells'] = [];
  const phrases: Phrase[] = [];
  if (l.field) {
    const doors: Fixture[] = [];
    for (const c of fieldCells(s, l.field)) {
      const door = doorIn(s, c.x, c.y);
      if (door && !doors.includes(door)) doors.push(door);
      if (!door) strike(s, { ...l, steps: 1 }, { x: l.field.x, y: l.field.y, dx: c.x - l.field.x, dy: c.y - l.field.y }, Math.max(Math.abs(c.x - l.field.x), Math.abs(c.y - l.field.y)), log);
    }
    if (log.length > 0) phrases.push({ key: `hook.field.${l.principle}`, slots: { n: log.length } });
    for (const door of doors) {
      const seen = strikeDoor(s, l, door, until);
      if (seen) phrases.push(seen);
    }
  } else if (l.cells) {
    if (l.cells.door !== null) {
      const door = s.fixtures.find((x) => x.id === l.cells!.door);
      const seen = door && strikeDoor(s, l, door, until);
      if (seen) phrases.push(seen);
    } else {
      const at = rayCell(l.cells.ray, l.cells.hit);
      const kind = kindAt(s.world, at.x, at.y);
      strike(s, l, l.cells.ray, l.cells.hit, log);
      if (log.length > 0) phrases.push({ key: `hook.cells.${l.principle}`, slots: { kind: stuff(kind), n: log.length } });
    }
  }
  if (log.length > 0 && !l.lasting) s.hook.cells.push({ trial: l.trial, until, cells: log, door: null });
  return phrases.length > 0 ? phrases : none;
}

/** Passing changes to the base come to their end: cells go back (never into a body), doors as they were. */
export function endCells(s: GameState): CellEffect[] {
  const due = s.hook.cells.filter((e) => e.until <= s.tick);
  if (!due.length) return due;
  s.hook.cells = s.hook.cells.filter((e) => e.until > s.tick);
  for (const e of due) {
    for (const c of e.cells) {
      if (kindAt(s.world, c.x, c.y) !== c.now || bodyIn(s, c.x, c.y, null)) continue;
      setCell(s.world, c.x, c.y, c.was);
      s.hook.changed.push({ x: c.x, y: c.y, tick: s.tick });
    }
    const f = e.door && s.fixtures.find((x) => x.id === e.door!.id);
    if (f && e.door) {
      if (e.door.stuck) f.stuck = true;
      else delete f.stuck;
      s.hook.changed.push({ x: f.x, y: f.y + f.h - 1, tick: s.tick });
    }
  }
  return due;
}
