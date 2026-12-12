// A small hand-built state for unit tests, independent of island and base generation, kept valid for the whole
// build (later packets add their own helpers in their own test files, not here). Dealt and started through
// dealLaws and startHook, so its deal and stock are the real ones once the hook is built.
//
// 40 by 16 cells of basalt (rows 14 and 15 are below the sea line), two levels joined by a ladder:
//
//   rows 2-4, upper level, x 2-20:  quarters (bed) x 2-12 | stores (cabinet) x 13-20
//   column 10, rows 4-11: the ladder, up a shaft from the lower level's floor to the upper's
//   rows 9-11, lower level, x 2-28:  lab (workbench, rat rack with 6 rats, console) x 2-16 | wall x 17 with the
//     viewing window | the test chamber, 3 by 2 open cells, x 18-20 rows 10-11, walled above | its door x 21 |
//     the pen x 22-28 with the boar
//
// Bodies stand in row 4 (upper) or row 11 (lower). The scientist (body 0) starts in the lab.

import { CELL } from '../src/content/cells.ts';
import type { FixtureKind } from '../src/content/fixtures.ts';
import type { RoomKind } from '../src/content/rooms.ts';
import { makeBody, type Body } from '../src/sim/body.ts';
import { newClock } from '../src/sim/clock.ts';
import { startHook } from '../src/sim/hook/index.ts';
import { emptyHook, emptyKnown } from '../src/sim/hook/types.ts';
import { dealLaws } from '../src/sim/laws.ts';
import { streamsFor } from '../src/sim/rng.ts';
import { newScientist } from '../src/sim/scientist.ts';
import type { GameState } from '../src/sim/state.ts';
import type { Fixture, Room, World } from '../src/sim/world.ts';

const W = 40;
const H = 16;

/** The ids in the hand-built state. */
export const IDS = {
  scientist: 0,
  rats: [1, 2, 3, 4, 5, 6],
  boar: 7,
  room: { lab: 0, chamber: 1, pen: 2, quarters: 3, stores: 4 },
  fixture: { workbench: 0, ratRack: 1, console: 2, window: 3, door: 4, scale: 5, ladder: 6, bed: 7, cabinet: 8 },
} as const;

/** The rows bodies stand in, on each level. */
export const UPPER = 4;
export const LOWER = 11;

function world(): World {
  const cells = new Array<number>(W * H).fill(CELL.basalt);
  const open = (x0: number, x1: number, y0: number, y1: number, k: number = CELL.air) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * W + x] = k;
  };
  open(2, 20, 2, 4); // upper level
  open(2, 28, 9, 11); // lower level
  open(10, 10, 5, 8); // the ladder's shaft
  open(17, 17, 9, 11, CELL.wall); // the chamber's west wall (the window is in it)
  open(18, 21, 9, 9, CELL.wall); // its top wall, over the chamber and its door
  const surface: number[] = [];
  for (let x = 0; x < W; x++) surface.push(0);
  return {
    w: W,
    h: H,
    seaRow: 14,
    cells,
    rev: 0,
    // Not generated: a stand-in site, for anything that reads one.
    site: { tube: { x: 2, y: 9, w: 27, h: 3 }, cave: { x: 22, y: 9, w: 7, h: 3 }, surface, vent: 20, magma: { cx: 20, cy: 15, rx: 4, ry: 1 }, wind: 1 },
  };
}

/** The hand-built state, dealt and started on `seed`. */
export function testState(seed = 'test'): GameState {
  const room = (id: number, kind: RoomKind, x: number, y: number, w: number, h: number): Room => ({ id, kind, x, y, w, h, lit: true });
  const rooms: Room[] = [
    room(0, 'lab', 2, 9, 15, 3),
    room(1, 'chamber', 18, 10, 3, 2),
    room(2, 'pen', 22, 9, 7, 3),
    room(3, 'quarters', 2, 2, 11, 3),
    room(4, 'stores', 13, 2, 8, 3),
  ];
  const fix = (id: number, kind: FixtureKind, x: number, y: number, w: number, h: number, inRoom: number | null, use: { x: number; y: number } | null): Fixture => ({ id, kind, x, y, w, h, room: inRoom, use });
  const fixtures: Fixture[] = [
    fix(0, 'workbench', 3, LOWER, 2, 1, 0, { x: 3, y: LOWER }),
    fix(1, 'ratRack', 13, 10, 1, 2, 0, null),
    fix(2, 'console', 16, LOWER, 1, 1, 0, { x: 16, y: LOWER }),
    fix(3, 'window', 17, 10, 1, 1, 1, null),
    fix(4, 'door', 21, 10, 1, 2, 1, null),
    fix(5, 'scale', 19, LOWER, 1, 1, 1, null),
    fix(6, 'ladder', 10, UPPER, 1, LOWER - UPPER + 1, null, null),
    fix(7, 'bed', 3, UPPER, 2, 1, 3, { x: 3, y: UPPER }),
    fix(8, 'cabinet', 14, UPPER, 1, 1, 4, null),
  ];
  const bodies: Body[] = [makeBody(0, 'human', 0, 5, LOWER, 'free')];
  for (let n = 1; n <= 6; n++) bodies.push(makeBody(n, 'rat', n, 13, LOWER, 'rack'));
  // The boar is 2 cells long: centred on the line between the pen's first two columns.
  const boar = makeBody(7, 'boar', 1, 22, LOWER, 'pen');
  boar.x += 500;
  bodies.push(boar);

  const rng = streamsFor(seed);
  const s: GameState = {
    setup: { seed, applicant: 'Test Applicant' },
    applicant: 'Test Applicant',
    tick: 0,
    clock: newClock(),
    rng,
    world: world(),
    rooms,
    fixtures,
    bodies,
    scientist: newScientist(0),
    hook: emptyHook(),
    laws: dealLaws(seed, rng),
    known: emptyKnown(),
    incidentAt: 0,
    noises: [],
    ending: null,
  };
  startHook(s);
  return s;
}
