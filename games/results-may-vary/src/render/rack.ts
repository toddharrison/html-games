// The device rack as drawn (SPEC 6.3, 7.4): a painted board over the workbench, sharing its two cells with what
// already hangs there (the lever over the bench, and in a lab 2 tall the lamp), which are drawn in front of it. Its
// six pegs go where a device hung on one keeps clear of them: in a cell of its own, two high and one low between; under
// the lamp or the lever, three on a brass rail along the cell's foot, below both (a device hung under one reaches sideways under the
// other). Numbered left to right across the screen (the sim's peg 1 is the leftmost). A device on a peg hangs by its
// case's top at the bench's scale (render/bodies/device.ts `hangFrom`).
// Read by the fixture's drawing (the pegs), the bodies' (the devices), and the pointer (render/overlay.ts).

import { RACK } from '../content/base.ts';
import type { Device } from '../sim/hook/types.ts';
import type { GameState } from '../sim/state.ts';
import type { Fixture } from '../sim/world.ts';
import { deviceShape, hangFrom, SCALE } from './bodies/device.ts';

type Pt = { x: number; y: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

/** What the lamp and the lever draw in their cell, cells from its top left (render/fixtures.ts): only there are they found under the pointer where they share the rack's cells. */
export const SHARED_DRAWN: Readonly<Record<'lamp' | 'lever', Box>> = {
  lamp: { x0: 0.3, y0: 0, x1: 0.7, y1: 0.66 },
  lever: { x0: 0.08, y0: 0.12, x1: 0.92, y1: 0.76 },
};

/** How far down its cell the brass rail runs under the lamp or the lever, its pegs on it: below what either draws. */
export const RAIL = 0.8;

/** Pegs in one of the rack's cells, cells from its top left: in a cell of its own, or on the rail where the lamp or the lever shares it. */
const CELL_PEGS: Readonly<Record<'free' | 'rail', readonly Pt[]>> = {
  free: [
    { x: 0.27, y: 0.1 },
    { x: 0.5, y: 0.52 },
    { x: 0.73, y: 0.1 },
  ],
  rail: [
    { x: 0.17, y: RAIL },
    { x: 0.5, y: RAIL },
    { x: 0.83, y: RAIL },
  ],
};

export function rackOf(s: GameState): Fixture | null {
  return s.fixtures.find((f) => f.kind === 'deviceRack') ?? null;
}

const covers = (f: Fixture, x: number, y: number) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h;

/** The lamp or the lever sharing the rack's cell (x, y), or null. */
export function sharing(s: GameState, x: number, y: number): Fixture | null {
  return s.fixtures.find((f) => (f.kind === 'lamp' || f.kind === 'lever') && covers(f, x, y)) ?? null;
}

/** The rack's pegs, cells from its top left, peg 1 first (`RACK.pegs` of them, left to right). */
export function pegsOf(s: GameState, rack: Fixture): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < rack.w; i++) {
    for (const p of CELL_PEGS[sharing(s, rack.x + i, rack.y) ? 'rail' : 'free']) out.push({ x: i + p.x, y: p.y });
  }
  return out.sort((a, b) => a.x - b.x || a.y - b.y).slice(0, RACK.pegs);
}

/** Where a device on the rack is drawn: its peg, and its case's middle, in cells; null if it isn't on the rack. */
export function hungAt(s: GameState, d: Device): { peg: Pt; middle: Pt } | null {
  const rack = rackOf(s);
  const p = rack && d.where === 'rack' && d.peg !== undefined ? pegsOf(s, rack)[d.peg - 1] : undefined;
  if (!rack || !p) return null;
  const peg = { x: rack.x + p.x, y: rack.y + p.y };
  const off = hangFrom(d.build, SCALE.bench);
  return { peg, middle: { x: peg.x + off.x, y: peg.y + off.y } };
}

/** The boxes a hung device is drawn in (its case, and each thing screwed on), in cells; none if it isn't on the rack. */
export function hungParts(s: GameState, d: Device): Box[] {
  const at = hungAt(s, d);
  if (!at) return [];
  return deviceShape(d.build, SCALE.bench, true).parts.map((b) => ({ x0: at.middle.x + b.x0, y0: at.middle.y + b.y0, x1: at.middle.x + b.x1, y1: at.middle.y + b.y1 }));
}

/** The devices on the rack in the order drawn (by peg: a later one over an earlier). */
export function hung(s: GameState): Device[] {
  return s.hook.devices.filter((d) => d.where === 'rack').sort((a, b) => a.peg! - b.peg!);
}
