// A small hand-built state for unit tests, independent of island and base generation, kept valid for the whole
// build (later packets add their own helpers in their own test files, not here). Dealt and started through
// dealLaws and startHook, so its deal and stock are the real ones once the hook is built. `handDeal` and
// `rayBuild` are the hook tests' own deal and the plainest ray built from it, shared because every file that builds
// a device needs both; `heldPack` a battery pack from the stores, charged, for a build's feed.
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

import { mountsOf, OUTSIDE, VIAL_SHAPE_IDS } from '../src/content/bench.ts';
import { CELL } from '../src/content/cells.ts';
import { HOOK } from '../src/content/hook.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import type { ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLE_IDS, PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import type { FixtureKind } from '../src/content/fixtures.ts';
import type { RoomKind } from '../src/content/rooms.ts';
import { makeBody, type Body } from '../src/sim/body.ts';
import { newClock } from '../src/sim/clock.ts';
import { meet, startHook } from '../src/sim/hook/index.ts';
import { heldCount, heldPieces, heldSources } from '../src/sim/hook/pieces.ts';
import { giveSource } from '../src/sim/hook/stores.ts';
import { flowOf } from '../src/sim/hook/flow.ts';
import { emptyHook, emptyKnown, type Build, type Device, type Piece } from '../src/sim/hook/types.ts';
import { dealLaws, type DealtPairing } from '../src/sim/laws.ts';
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

/**
 * Deal these principles and modifiers to the first looks, and stock two plain pieces of each kind, a glass vial of each
 * shape and three battery packs (all empty), with 40 parts.
 * Every core kind takes galvanic current (raising the amount) and pneuma (raising how long it holds); every pairing is
 * the first built principle neither core carries. A plain core piece is 1 by 1, its charge out east, a galvanic
 * inlet west, and a charge inlet north; a plain modifier piece is 1 by 1, its charge in west and out east.
 */
export function handDeal(s: GameState, cores: PrincipleId[], mods: ModifierId[] = []): void {
  const dealt = cores.map((principle, i) => ({ look: CORE_LOOKS[i]!.id, principle, hum: HUMS[i]!, smell: CORE_SMELLS[PRINCIPLES[principle].group][0]! }));
  const other = (a: PrincipleId, b: PrincipleId) => PRINCIPLE_IDS.find((p) => PRINCIPLES[p].built && p !== a && p !== b)!;
  const pairings: DealtPairing[] = [];
  for (const a of dealt) for (const b of dealt) pairings.push({ how: 'drive', a: a.look, b: b.look, principle: other(a.principle, b.principle) });
  for (const a of dealt) for (const b of dealt) if (a.look <= b.look) pairings.push({ how: 'join', a: a.look, b: b.look, principle: other(a.principle, b.principle) });
  s.laws = {
    cores: dealt,
    mods: mods.map((modifier, i) => ({ look: MOD_LOOKS[i]!.id, modifier, smell: MOD_SMELLS[i]! })),
    feeds: dealt.flatMap((c) => [
      { look: c.look, energy: 'galvanic' as const, raises: 'amount' as const },
      { look: c.look, energy: 'pneuma' as const, raises: 'holds' as const },
    ]),
    pairings,
    flaws: [],
  };
  s.hook = emptyHook();
  s.known = emptyKnown();
  s.hook.parts = HOOK.startParts;
  for (const kind of [...s.laws.cores.map((c) => c.look), ...s.laws.mods.map((m) => m.look)]) {
    for (let i = 0; i < 2; i++) s.hook.pieces.push(plainPiece(s.hook.pieces.length + 1, kind, s.laws.cores.some((c) => c.look === kind)));
    meet(s, kind);
  }
  for (const shape of VIAL_SHAPE_IDS) giveSource(s, 'vial', shape);
  for (let i = 0; i < HOOK.startPacks; i++) giveSource(s, 'pack');
}

/**
 * A battery pack in the stores, charged to the top here as if at the dynamo (a test's shortcut: a run's sources are
 * filled only at the tools), one given first if none is free: its id.
 */
export function heldPack(s: GameState): number {
  const pack = heldSources(s, 'pack')[0] ?? giveSource(s, 'pack');
  pack.level = OUTSIDE.pack.holds;
  return pack.id;
}

/** A plain piece (see `handDeal`). */
export function plainPiece(id: number, kind: string, core: boolean): Piece {
  const fittings: Piece['fittings'] = core
    ? [
        { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
        { x: 0, y: 0, side: 'W', type: 'galvanic', dir: 'in' },
        { x: 0, y: 0, side: 'N', type: 'charge', dir: 'in' },
      ]
    : [
        { x: 0, y: 0, side: 'W', type: 'charge', dir: 'in' },
        { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
      ];
  return { id, kind, shape: 'one', fittings, device: null, ruined: false };
}

/**
 * The plainest ray of these kinds from plain pieces held (`handDeal`), in a ray's case: the core at the back of the
 * middle row fed by a battery pack on the back wall (`heldPack`, charged), the modifiers after it in a row, conduit on
 * to a barrel on the front; a grip and a trigger underneath. A piece, a length of conduit, or a thing: 11 in all,
 * whatever the modifiers.
 */
export function rayBuild(s: GameState, core: string, mods: string[] = []): Build {
  const used: number[] = [];
  const take = (kind: string) => {
    const p = heldPieces(s, kind).find((x) => !used.includes(x.id))!;
    used.push(p.id);
    return p.id;
  };
  const m = mountsOf('ray');
  const at = (side: string, x: number, y: number) => m.findIndex((q) => q.side === side && q.x === x && q.y === y);
  const placed: Build['placed'] = [{ piece: take(core), x: 0, y: 1, r: 0 }, ...mods.map((k, i) => ({ piece: take(k), x: 1 + i, y: 1, r: 0 as const }))];
  const laid: Build['laid'] = [];
  for (let x = 1 + mods.length; x < 7; x++) laid.push({ conduit: 'straight', x, y: 1, r: 0 });
  return {
    case: 'ray',
    placed,
    laid,
    fitted: [
      { mount: at('W', 0, 1), thing: 'pack', source: heldPack(s) },
      { mount: at('E', 6, 1), thing: 'barrel' },
      { mount: at('S', 1, 2), thing: 'grip' },
      { mount: at('S', 3, 2), thing: 'trigger' },
    ],
  };
}

/**
 * A device put straight into the state (not built at the bench), as a test that is about something else needs one:
 * built as `rayBuild` would build it, of pieces from the stores, plain pieces given first for any kind short there.
 */
export function madeDevice(s: GameState, d: Omit<Device, 'build' | 'ends' | 'on'>): Device {
  const kinds = [d.core, ...d.mods];
  for (const k of kinds) {
    while (heldCount(s, k) < kinds.filter((x) => x === k).length) s.hook.pieces.push(plainPiece(s.hook.pieces.length + 1, k, s.laws.cores.some((c) => c.look === k)));
  }
  const build = rayBuild(s, d.core, d.mods);
  for (const p of build.placed) s.hook.pieces.find((x) => x.id === p.piece)!.device = d.n;
  for (const f of build.fitted) if (f.source !== undefined) s.hook.sources[f.source - 1]!.device = d.n;
  const device: Device = { ...d, build, ends: flowOf(build, s.hook.pieces, s.hook.sources).ends, on: false };
  s.hook.devices.push(device);
  return device;
}
