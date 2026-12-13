// What is drawn over everything (SPEC 19.3): the hovered thing outlined, a mark where the scientist is walking
// to, and, while the scientist's mind is in another body (a swap, SPEC 7.7), a ring round that body, a few screen
// pixels at least so it is found at any zoom. `thingAt` says what the pointer is over, for the outline, the hover name (ui/hover.ts), and what a click means
// (platform/app.ts): a body (not an unseen one), else a device hung on the device rack (within its drawn shape: its
// case and each thing screwed on), else a device lying on the floor, else a fixture, else a room, else the cell itself.
// The rack shares its cells with the lamp and the lever over the workbench: each is found only within what it draws
// there (render/rack.ts `SHARED_DRAWN`), the rest of the cell is the rack. The pointer is a point in cells, not a cell: a body is found only within its drawn figure's box
// (render/bodies.ts, render/bodies/size.ts), never the whole cells the sim gives it, so a grown body doesn't take
// the clicks meant for what is drawn round it. `pointing` says what a click there does with the hand (SPEC 19.3, 7.4), and `cageAt` which cage's
// tag the pointer is over (SPEC 8.1, 19.5).
//
// The rack's rats are drawn in its cages, not where their bodies stand, so the pointer finds the rack, never a rat in
// it; a body in hand is part of the scientist. With a device in hand, a thing a click would fire at is marked with
// corner brackets instead of the outline: within the ray's reach, and nothing about what the device does.

import { HOOK } from '../content/hook.ts';
import { CELL, solidKind } from '../content/cells.ts';
import { boxOf, feetCell, type Body } from '../sim/body.ts';
import { drawnSize } from './bodies/size.ts';
import { harmState } from '../sim/harm.ts';
import type { Device } from '../sim/hook/types.ts';
import type { GameState } from '../sim/state.ts';
import { fixtureAt, kindAt, roomAt, type Fixture, type Room } from '../sim/world.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { hung, hungParts, rackOf, SHARED_DRAWN } from './rack.ts';

type Thing = { body: Body } | { device: Device } | { fixture: Fixture } | { room: Room } | { cell: number };

/** A cage with a tag: the rat rack (by its fixture), the pen, or the test chamber's subject (SPEC 19.5 row 5). */
export type Cage = { kind: 'rack'; fixture: number } | { kind: 'pen' } | { kind: 'chamber' };

/** What a click on a cell does with the hand (null: what it did before, a station or a walk). */
type Pointing =
  | { act: 'fire'; at: { x: number; y: number } | 'self' }
  | { act: 'take'; device?: number; body?: number }
  | { act: 'pickup'; device: number }
  | { act: 'exchange'; device: number }
  | { act: 'drop' }
  | { act: 'tag'; cage: Cage };

/** The fixtures a ray can be pointed at: the doors (SPEC 10.7). */
const DOORS: readonly string[] = ['door', 'bulkhead', 'hatch'];

/** A standing person's drawn figure, each side of the feet, as a part of its height (render/bodies/human.ts). */
const HUMAN_HALF = 0.2;
/** A person lying (asleep or down) is drawn this part of their height tall. */
const LYING_TALL = 0.26;

/**
 * A body's drawn figure's box in cells, where it stands: left, top, width, height. A four-legged body: its drawn
 * length about the feet, its drawn height up from them. A person: a fifth of the height each side; lying, their
 * height along the floor toward the way they face.
 */
function drawnRect(b: Body): { x: number; y: number; w: number; h: number } {
  const size = drawnSize(b.species, b.mass);
  const x = b.x / 1000;
  const y = b.y / 1000;
  if (b.species !== 'human') return { x: x - size.len / 2, y: y - size.h, w: size.len, h: size.h };
  if (b.asleep || b.motion === 'sleep' || b.motion === 'down') {
    const h = size.h * LYING_TALL;
    return { x: b.facing > 0 ? x : x - size.h, y: y - h, w: size.h, h };
  }
  const half = size.h * HUMAN_HALF;
  return { x: x - half, y: y - size.h, w: half * 2, h: size.h };
}

/** A hung device's drawn shape as one box, in cells: left, top, width, height. */
function hungRect(s: GameState, d: Device): { x: number; y: number; w: number; h: number } {
  const parts = hungParts(s, d);
  const x0 = Math.min(...parts.map((b) => b.x0));
  const y0 = Math.min(...parts.map((b) => b.y0));
  return { x: x0, y: y0, w: Math.max(...parts.map((b) => b.x1)) - x0, h: Math.max(...parts.map((b) => b.y1)) - y0 };
}

/** What is at the point (x, y) in cells (fractional). Bodies drawn last (the highest id) come first; then the rack's devices, the last drawn first. */
export function thingAt(s: GameState, x: number, y: number): Thing {
  for (let i = s.bodies.length - 1; i >= 0; i--) {
    const b = s.bodies[i]!;
    if (b.unseen || b.place === 'rack' || b.place === 'carried') continue;
    const r = drawnRect(b);
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return { body: b };
  }
  for (const d of hung(s).reverse()) if (hungParts(s, d).some((b) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1)) return { device: d };
  const fx = x;
  const fy = y;
  x = Math.floor(x);
  y = Math.floor(y);
  const d = s.hook.devices.find((v) => v.where === 'floor' && v.at?.x === x && v.at.y === y);
  if (d) return { device: d };
  const f = fixtureAt(s, x, y);
  const rack = rackOf(s);
  if (f && rack && (f.kind === 'lamp' || f.kind === 'lever') && x >= rack.x && x < rack.x + rack.w && y === rack.y) {
    const b = SHARED_DRAWN[f.kind];
    const inside = fx - x >= b.x0 && fx - x < b.x1 && fy - y >= b.y0 && fy - y < b.y1;
    return { fixture: inside ? f : rack };
  }
  if (f) return { fixture: f };
  const room = roomAt(s, x, y);
  if (room) return { room };
  return { cell: kindAt(s.world, x, y) };
}

/** The cage a thing is, or holds: the rack, a body in the pen (or the pen itself), the chamber's subject. */
export function cageOf(s: GameState, t: Thing): Cage | null {
  if ('fixture' in t && t.fixture.kind === 'ratRack') return { kind: 'rack', fixture: t.fixture.id };
  if ('room' in t && t.room.kind === 'pen') return s.bodies.some((b) => b.place === 'pen') ? { kind: 'pen' } : null;
  if (!('body' in t)) return null;
  if (t.body.place === 'rack') {
    const x = Math.floor(t.body.x / 1000);
    const rack = s.fixtures.find((f) => f.kind === 'ratRack' && x >= f.x && x < f.x + f.w);
    return rack ? { kind: 'rack', fixture: rack.id } : null;
  }
  if (t.body.place === 'pen') return { kind: 'pen' };
  if (t.body.place === 'chamber' && s.hook.chamber.subject === t.body.id) return { kind: 'chamber' };
  return null;
}

/** The cage whose tag the pointer at the point (x, y) is over, or null. */
export function cageAt(s: GameState, x: number, y: number): Cage | null {
  return cageOf(s, thingAt(s, x, y));
}

/** The bodies a cage holds, in id order. */
export function caged(s: GameState, cage: Cage): Body[] {
  if (cage.kind === 'chamber') return s.bodies.filter((b) => b.id === s.hook.chamber.subject && b.place === 'chamber');
  if (cage.kind === 'pen') return s.bodies.filter((b) => b.place === 'pen');
  const f = s.fixtures.find((x) => x.id === cage.fixture);
  return f ? s.bodies.filter((b) => b.place === 'rack' && Math.floor(b.x / 1000) >= f.x && Math.floor(b.x / 1000) < f.x + f.w) : [];
}

/** Where a cage is on the grid, in cells: the rack's box, the pen's room, the subject's box. */
export function cageRect(s: GameState, cage: Cage): { x: number; y: number; w: number; h: number } | null {
  if (cage.kind === 'rack') return s.fixtures.find((f) => f.id === cage.fixture) ?? null;
  if (cage.kind === 'pen') return s.rooms.find((r) => r.kind === 'pen') ?? null;
  const b = caged(s, cage)[0];
  return b ? drawnRect(b) : null;
}

/** Is cell (x, y) in the hands' reach: the feet's cell or the one in front, on the same row (sim/hook/hand.ts)? */
function inReach(s: GameState, x: number, y: number): boolean {
  const me = s.bodies[s.scientist.body]!;
  const feet = feetCell(me);
  return y === feet.y && (x === feet.x || x === feet.x + me.facing);
}

/** A body the hands may take up (sim/hook/hand.ts's rule): small, in reach, kept or else lying, asleep, or held. */
function takeable(s: GameState, b: Body): boolean {
  if (b.id === s.scientist.body || b.mass > HOOK.carryMax) return false;
  const st = harmState(b);
  const held = b.asleep || b.heldFast || st === 'down' || st === 'dead';
  if (!(b.place === 'rack' || b.place === 'pen' || (b.place === 'loose' && held))) return false;
  const c = feetCell(b);
  return inReach(s, c.x, c.y);
}

/**
 * Can the carried ray be pointed at cell (x, y): as far from the hand's cell as a use is seen, and not the hand's own
 * (sim/hook/ray.ts `aimAt`)? How far its beam then goes is the device's own, and is not said here.
 */
function inRayReach(s: GameState, x: number, y: number): boolean {
  const me = s.bodies[s.scientist.body]!;
  const feet = feetCell(me);
  const hy = feet.y - (boxOf(me.species, me.mass).h > 1 ? 1 : 0);
  const len = Math.max(Math.abs(x - feet.x), Math.abs(y - hy));
  return len > 0 && len <= HOOK.seeReach;
}

/**
 * What a click at the point (x, y) in cells does with the hand, or null. A device on the rack is taken up (`pickup`,
 * sim/hook/bench.ts `pickUp`'s rule) by a click on it with the hand empty, standing at the workbench; anything else
 * there is the workbench's. With a device in hand: on the scientist, fired at themself; on a device lying in reach, the two exchanged; on a body, a door, or a solid or water cell near enough to
 * point at, fired at it; a device with no barrel (an emitter) is never fired. With a body in hand, a click on the scientist sets it down. With the hand empty: a device
 * lying in reach (or at the feet, under the scientist) or a body that may be taken is taken up, and a click on the
 * rat rack in reach takes the lowest-numbered rat in it. Otherwise a cage shows its tag.
 */
export function pointing(s: GameState, px: number, py: number): Pointing | null {
  const t = thingAt(s, px, py);
  const x = Math.floor(px);
  const y = Math.floor(py);
  const hand = s.scientist.hand;
  const device = hand?.kind === 'device';
  const fires = hand?.kind === 'device' && !!s.hook.devices.find((d) => d.n === hand.n)?.ends.some((e) => e.thing === 'barrel');
  if ('body' in t && t.body.id === s.scientist.body) {
    if (device) return fires ? { act: 'fire', at: 'self' } : null;
    if (hand) return { act: 'drop' };
    const feet = feetCell(t.body);
    const d = s.hook.devices.find((v) => v.where === 'floor' && v.at?.x === feet.x && v.at.y === feet.y);
    return d ? { act: 'take', device: d.n } : null;
  }
  if ('device' in t && t.device.where === 'rack') {
    const atBench = s.fixtures.find((f) => f.id === s.scientist.at)?.kind === 'workbench';
    return atBench && !hand && s.hook.bench?.device !== t.device.n ? { act: 'pickup', device: t.device.n } : null;
  }
  if ('device' in t) {
    if (!inReach(s, x, y)) return null;
    if (!hand) return { act: 'take', device: t.device.n };
    return device ? { act: 'exchange', device: t.device.n } : null;
  }
  if (!hand && 'body' in t && takeable(s, t.body)) return { act: 'take', body: t.body.id };
  const cage = cageOf(s, t);
  if (!hand && cage?.kind === 'rack') {
    const rat = caged(s, cage).find((b) => takeable(s, b));
    if (rat) return { act: 'take', body: rat.id };
  }
  const aimable = 'body' in t || ('fixture' in t && DOORS.includes(t.fixture.kind)) || ('cell' in t && (solidKind(t.cell) || t.cell === CELL.sea));
  if (fires && aimable && inRayReach(s, x, y)) return { act: 'fire', at: { x, y } };
  return cage ? { act: 'tag', cage } : null;
}

export function drawOverlay(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const px = view.ppc;
  ctx.lineWidth = 1;

  // The walk's goal: a small chevron over the floor of the cell being walked to.
  const walk = s.scientist.walk;
  if (walk && walk.path.length > 0) {
    const goal = walk.path[walk.path.length - 1]!;
    const gx = goal % s.world.w;
    const gy = (goal - gx) / s.world.w;
    const a = cellToScreen(view, screen, gx + 0.5, gy + 1);
    const r = Math.max(3, px * 0.25);
    ctx.strokeStyle = 'rgba(255, 236, 190, 0.9)';
    ctx.beginPath();
    ctx.moveTo(a.x - r, a.y - r * 1.6);
    ctx.lineTo(a.x, a.y - r * 0.6);
    ctx.lineTo(a.x + r, a.y - r * 1.6);
    ctx.stroke();
  }

  // The body the player drives, when it isn't the scientist's own: a ring round it, drawn dark then light so it
  // shows on sky and rock alike, and never smaller than a few pixels (a caption over the body leaves its sides).
  if (s.scientist.body !== 0) {
    const r = drawnRect(s.bodies[s.scientist.body]!);
    const a = cellToScreen(view, screen, r.x + r.w / 2, r.y + r.h / 2);
    const rx = Math.max(10, (r.w * px) / 2 + 5);
    const ry = Math.max(7, (r.h * px) / 2 + 4);
    for (const [colour, width] of [['rgba(20, 16, 10, 0.85)', 3.5], ['rgba(255, 236, 190, 0.95)', 1.5]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }

  if (!frame.hover) return;
  const t = thingAt(s, frame.hover.x, frame.hover.y);
  const rect = 'body' in t ? drawnRect(t.body) : 'device' in t && t.device.where === 'rack' ? hungRect(s, t.device) : 'fixture' in t ? t.fixture : { x: Math.floor(frame.hover.x), y: Math.floor(frame.hover.y), w: 1, h: 1 };
  const a = cellToScreen(view, screen, rect.x, rect.y);
  const x = Math.round(a.x) + 0.5;
  const y = Math.round(a.y) + 0.5;
  const w = Math.max(1, Math.round(rect.w * px) - 1);
  const h = Math.max(1, Math.round(rect.h * px) - 1);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  if (pointing(s, frame.hover.x, frame.hover.y)?.act !== 'fire') {
    ctx.strokeRect(x, y, w, h);
    return;
  }
  // Within the ray's reach: corner brackets, a little outside the thing.
  const g = Math.max(2, Math.round(px * 0.12));
  const k = Math.max(4, Math.round(Math.min(w, h) * 0.3));
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [
    [x - g, y - g, 1, 1],
    [x + w + g, y - g, -1, 1],
    [x - g, y + h + g, 1, -1],
    [x + w + g, y + h + g, -1, -1],
  ] as const) {
    ctx.moveTo(cx + dx * k, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * k);
  }
  ctx.stroke();
}
