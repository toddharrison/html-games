// The starting base (SPEC 6.8): carved into the world's cells, with its rooms, fixtures, and bodies (ids from 0 in
// that order; body 0 is the scientist). It reads only the world and relies only on its site's guarantees
// (sim/island/site.ts), never the laws or any stream. Open cells are air, built walls `wall`; nothing else changes.
//
// The rule (provisional: a placeholder for SPEC 6.8's "where the spans hold" on the real geology). Measured along the
// tube from its end nearer the sea cave (u = 0) inward, with the widths in content/base.ts:
//
//   tube:   hatch room | (bare tube) | quarters | lab | wall+window | CHAMBER 3x2 | wall+door | vestibule
//   rock:   one row, the tube's floor
//   lower:  shaft room | stores | head | vats | power   . . . rock . . .   pen (under the chamber) | gate | foot
//
// The lower level sits in the 8 rows of rock the site guarantees under the tube's floor, out to 10 columns past
// its ends: it is the only rock the site promises beside the tube. The hatch room holds two ladders: up a shaft to
// the surface, and down to the head of the lower level. The passage to the dock goes down a ladder from the shaft
// room at the lower level's outer end to the sea cave's water line, then along to a bulkhead beside the cave.
// The chamber, the vestibule beyond its door, the foot of the ladder below that, and the pen are a sealed run of
// their own: subjects are loaded at the console, and the scientist does not walk in.
//
// The device rack hangs on the lab's wall over the workbench, in the two cells above it, sharing them with the lever
// (and in a lab 2 tall the lamp) that hang there: it is the last fixture, so the ones before it keep their ids.

import { BASE } from '../content/base.ts';
import { CELL } from '../content/cells.ts';
import type { FixtureKind } from '../content/fixtures.ts';
import type { RoomKind } from '../content/rooms.ts';
import { makeBody, type Body } from './body.ts';
import { kindAt, setCell, type Fixture, type Room, type World } from './world.ts';

export function placeBase(world: World): { rooms: Room[]; fixtures: Fixture[]; bodies: Body[] } {
  const { tube: t, cave, surface } = world.site;
  const T = t.y; // the tube's top row
  const F = t.y + t.h - 1; // the row bodies stand in, in the tube
  const up = F - 1; // the row wall fittings hang in
  const H0 = F + 2; // the lower level's top row, under one row of rock
  const LF = F + 1 + BASE.lower.h; // the row bodies stand in, on the lower level
  const water = cave.y + cave.h; // the sea cave's water line
  const QF = water - 1; // the row the dock's things float in, and the passage's floor
  const mouthEast = kindAt(world, cave.x + cave.w, water) === CELL.sea;
  const landward = mouthEast ? cave.x : cave.x + cave.w - 1;

  // u runs inward from the tube's end nearer the cave; X(u) is its column.
  const caveEast = 2 * landward >= 2 * t.x + t.w - 1;
  const end = caveEast ? t.x + t.w - 1 : t.x;
  const X = (u: number) => (caveEast ? end - u : end + u);
  const left = (u: number, n: number) => Math.min(X(u), X(u + n - 1));
  const w = t.w;

  const rooms: Room[] = [];
  const fixtures: Fixture[] = [];
  const carve = (x: number, y: number, cw: number, ch: number, kind: number) => {
    for (let yy = y; yy < y + ch; yy++) for (let xx = x; xx < x + cw; xx++) setCell(world, xx, yy, kind);
  };
  const roomAtX = (kind: RoomKind, x: number, y: number, rw: number, rh: number, lit = true) => {
    carve(x, y, rw, rh, CELL.air);
    rooms.push({ id: rooms.length, kind, x, y, w: rw, h: rh, lit });
    return rooms.length - 1;
  };
  const room = (kind: RoomKind, u: number, y: number, rw: number, rh: number, lit = true) => roomAtX(kind, left(u, rw), y, rw, rh, lit);
  const fixAtX = (kind: FixtureKind, x: number, y: number, fw: number, fh: number, inRoom: number | null, use: number | null = null) => {
    fixtures.push({ id: fixtures.length, kind, x, y, w: fw, h: fh, room: inRoom, use: use === null ? null : { x: use, y: F } });
  };
  const fix = (kind: FixtureKind, u: number, y: number, fw: number, fh: number, inRoom: number | null, useU: number | null = null) =>
    fixAtX(kind, left(u, fw), y, fw, fh, inRoom, useU === null ? null : X(useU));
  /** A built wall across a level at u, with a door in its lowest two cells when `door` is set. */
  const wallAt = (u: number, y0: number, y1: number, door: number | null) => {
    carve(X(u), y0, 1, y1 - y0 + 1, CELL.wall);
    if (door === null) return;
    carve(X(u), y1 - 1, 1, 2, CELL.air);
    fix('door', u, y1 - 1, 1, 2, door);
  };

  // The tube's widths: the lab and the quarters grow with it to their caps; what is left stays bare tube.
  const extra = w - 20;
  const Q = Math.min(BASE.tube.quarters.max, BASE.tube.quarters.min + Math.floor(extra / 2));
  const L = Math.min(BASE.tube.lab.max, BASE.tube.lab.min + extra - Math.floor(extra / 2));
  const bare = w - 9 - Q - L;
  const q0 = BASE.tube.hatch + bare;
  const l0 = q0 + Q;
  const l1 = w - 8; // the lab's last column, against the chamber's window wall
  const cu = w - 6; // the chamber's first column
  const V = Math.min(BASE.lower.vats.max, w - 16);
  const P = Math.min(BASE.lower.power.max, w - 13 - V);

  // Rooms, in id order.
  const lab = room('lab', l0, T, L, t.h);
  const chamber = room('chamber', cu, F - 1, BASE.chamber.w, BASE.chamber.h);
  const pen = room('pen', w - 8, H0, BASE.lower.pen, BASE.lower.h);
  const quarters = room('quarters', q0, T, Q, t.h);
  const stores = room('stores', -1 - BASE.lower.stores, H0, BASE.lower.stores, BASE.lower.h);
  const vats = room('vats', 3, H0, V, BASE.lower.h);
  const power = room('power', 4 + V, H0, P, BASE.lower.h);
  const hatch = room('hatch', 0, T, BASE.tube.hatch, t.h, false);
  const bareTube = bare > 0 ? room('passage', BASE.tube.hatch, T, bare, t.h) : null;
  const head = room('passage', 0, H0, 2, BASE.lower.h);
  const vestibule = room('passage', w - 2, T, BASE.tube.vestibule, t.h);
  const foot = room('passage', w - 2, H0, 2, BASE.lower.h);
  const su = -2 - BASE.lower.stores - BASE.lower.shaft; // the shaft room's outer column
  const shaftRoom = room('passage', su, H0, BASE.lower.shaft, BASE.lower.h);
  // The passage along the water line, from the foot of its shaft to the bulkhead beside the cave. The shaft goes
  // down from the shaft room's outer column; where the cave lies under the lower level instead (nearer than that
  // column, and so deeper than the rock the site promises under the tube), from the head's, or failing that from a
  // free column of the vat room: always on the cave's landward side, at least two columns short of the bulkhead.
  // A passage at the water line that would cut the lower level's floor only happens with the cave beyond the shaft
  // room, so it stays there.
  const xb = mouthEast ? cave.x - 1 : cave.x + cave.w;
  const inward = mouthEast ? -1 : 1; // from the cave toward the land
  const deep = QF - 1 >= LF + 2;
  const xs = [X(su), X(0), X(4)].find((x, i) => (i === 0 || deep) && (x - xb) * inward >= 2) ?? X(su);
  const step = xb >= xs ? 1 : -1;
  const tunnel = roomAtX('passage', Math.min(xs + step, xb), QF - 1, Math.abs(xb - xs), 2);
  const dock = roomAtX('dock', cave.x, cave.y, cave.w, cave.h, false);

  // Built walls, and the doors in them.
  wallAt(w - 7, T, F, null); // the chamber's window wall
  wallAt(w - 3, T, F, chamber); // its door wall
  if (t.h > BASE.chamber.h) carve(left(cu, 3), T, 3, t.h - BASE.chamber.h, CELL.wall); // its ceiling
  carve(X(w - 3), H0, 1, 1, CELL.wall); // the pen's gate wall, over the gate
  carve(X(w - 3), H0 + 1, 1, 2, CELL.air);
  fix('penGate', w - 3, H0 + 1, 1, 2, pen);
  wallAt(2, H0, LF, vats);
  wallAt(3 + V, H0, LF, power);
  wallAt(-1, H0, LF, stores);
  wallAt(-2 - BASE.lower.stores, H0, LF, shaftRoom);

  // The lab, from its window wall back: console, rat rack, workbench, splicing bench, freezer, spaced as it widens.
  const spare = L - 7;
  const wb = l1 - 3 - (spare >= 1 ? 1 : 0);
  const sp = wb - 2 - (spare >= 2 ? 1 : 0);
  fix('console', l1, F, 1, 1, lab, l1);
  fix('ratRack', l1 - 1, F - 1, 1, 2, lab);
  fix('workbench', wb, F, 2, 1, lab, wb);
  fix('splicer', sp, F, 2, 1, lab);
  fix('freezer', l0, F - 1, 1, 2, lab);
  fix('window', w - 7, F - 1, 1, 1, chamber);
  fix('lever', sp, up, 1, 1, lab);
  fix('lever', sp + 1, up, 1, 1, lab);
  fix('lever', wb + 1, up, 1, 1, lab);
  fix('intercom', l1, up, 1, 1, lab);
  fix('lamp', wb, T, 1, 1, lab);

  // The chamber.
  fix('scale', cu + 1, F, 1, 1, chamber);
  fix('lamp', cu + 1, F - 1, 1, 1, chamber);

  // The quarters: the bed by the hatch end, the desk by the lab, the chalkboard and the sign on the wall.
  fix('bed', q0, F, 2, 1, quarters, q0);
  fix('desk', q0 + Q - 1, F, 1, 1, quarters);
  fix('chalkboard', q0 + Q - 3, up, 2, 1, quarters);
  fix('sign', q0 + Q - 1, up, 1, 1, quarters);
  fix('lamp', q0, T, 1, 1, quarters);
  if (bareTube !== null) fix('lamp', BASE.tube.hatch + (bare >> 1), T, 1, 1, bareTube);

  // The hatch room: the hatch at the top of a shaft cut up to the surface, its ladder from the tube's floor to the
  // cell above it; and a ladder down through the floor to the lower level's head.
  const hx = X(0);
  const top = surface[hx]!;
  carve(hx, top, 1, T - top, CELL.air);
  fix('hatch', 0, top, 1, 1, hatch);
  fix('ladder', 0, top - 1, 1, F - top + 2, hatch);
  carve(X(1), F + 1, 1, 1, CELL.air);
  fix('ladder', 1, F, 1, LF - F + 1, hatch);

  // The vestibule beyond the chamber's door, and its ladder down to the foot by the pen's gate.
  fix('lamp', w - 2, T, 1, 1, vestibule);
  carve(X(w - 1), F + 1, 1, 1, CELL.air);
  fix('ladder', w - 1, F, 1, LF - F + 1, vestibule);
  fix('lamp', w - 2, H0, 1, 1, foot);

  // The pen.
  fix('trough', w - 8, LF, 1, 1, pen);
  fix('intercom', w - 7, H0 + 1, 1, 1, pen);
  fix('lamp', w - 6, H0, 1, 1, pen);

  // The lower level.
  fix('lamp', 0, H0, 1, 1, head);
  fix('vatSmall', 3, H0 + 1, 1, 2, vats);
  fix('vatLarge', 1 + V, H0, 2, 3, vats);
  fix('lamp', 3, H0, 1, 1, vats);
  fix('fuseBoard', 4 + V, H0 + 1, 1, 1, power);
  fix('burner', 5 + V, H0 + 1, 2, 2, power);
  fix('lamp', 4 + V, H0, 1, 1, power);
  const s0 = -1 - BASE.lower.stores; // the stores' outer column
  fix('coldStore', s0, H0 + 1, 1, 2, stores);
  fix('partsRack', s0 + 1, H0, 1, 3, stores);
  fix('cabinet', s0 + 3, H0 + 1, 1, 2, stores);
  fix('lamp', s0 + 2, H0, 1, 1, stores);
  fix('lamp', su + 1, H0, 1, 1, shaftRoom);

  // The passage down: a ladder from the lower level's floor to the water line's.
  if (QF !== LF) {
    const lo = Math.min(LF, QF);
    const hi = Math.max(LF, QF);
    carve(xs, lo - 1, 1, hi - lo + 2, CELL.air);
    fixAtX('ladder', xs, lo, 1, hi - lo + 1, xs === X(su) ? shaftRoom : xs === X(0) ? head : vats);
  }
  fixAtX('bulkhead', xb, QF - 1, 1, 2, tunnel);
  if (xs + step !== xb) fixAtX('lamp', xs + step, QF - 1, 1, 1, tunnel);

  // The dock, from the cave's landward end to its mouth: the mooring and the launch, the fish trap, the turbine.
  const c = (k: number) => landward + (mouthEast ? k : -k);
  const launch = cave.w >= 6 ? 3 : 2;
  fixAtX('mooring', c(0), QF, 1, 1, dock);
  fixAtX('launch', Math.min(c(1), c(launch)), QF, launch, 1, dock);
  fixAtX('fishTrap', c(cave.w - 2), QF, 1, 1, dock);
  fixAtX('turbine', c(cave.w - 1), QF - 1, 1, 2, dock);

  // The device rack: the two wall cells straight over the workbench, added after every other fixture so theirs keep
  // their ids. It shares them with what already hangs there (the lever over the bench; in a lab 2 tall, the lamp too),
  // the one place fixtures overlap besides the hatch over its ladder: in the lab 7 wide and 2 tall no cell is free.
  fix('deviceRack', wb, up, 2, 1, lab);

  // The bodies: the scientist in the lab beside the workbench, six rats in the rack, the boar in the pen (centred on two cells).
  const bodies: Body[] = [makeBody(0, 'human', 0, X(wb - 1), F, 'free')];
  for (let n = 1; n <= 6; n++) bodies.push(makeBody(bodies.length, 'rat', n, X(l1 - 1), F, 'rack'));
  const boar = makeBody(bodies.length, 'boar', 1, left(w - 6, 2), LF, 'pen');
  boar.x += 500;
  bodies.push(boar);
  return { rooms, fixtures, bodies };
}
