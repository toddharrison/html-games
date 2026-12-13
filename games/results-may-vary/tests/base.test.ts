// The starting base (SPEC 6.2, 6.8): every room and fixture placed, at least its least size; the chamber exactly
// 3 by 2, which a 100 kg boar fits and a 350 kg one does not; the pen beside it and the rack near it; the device rack
// on the wall over the workbench, the last fixture, overlapping only the lamp and the lever there; two levels joined
// by ladders; the working fixtures reachable; the bodies at the start; the same placement for the same
// island, whatever the deal. Checked on the island as generated over 25 seeds, and on hand-made islands that meet
// the site's guarantees and little more, across the tube's widths and heights and the cave on either side.

import { describe, expect, it } from 'vitest';
import { BASE, LEAST } from '../src/content/base.ts';
import { CELL, solidKind } from '../src/content/cells.ts';
import { FIXTURE_KINDS, USABLE, type FixtureKind } from '../src/content/fixtures.ts';
import { ROOM_KINDS, type RoomKind } from '../src/content/rooms.ts';
import { TEXT } from '../src/content/text/index.ts';
import { placeBase } from '../src/sim/base.ts';
import { boxOf } from '../src/sim/body.ts';
import { makeIsland } from '../src/sim/island/index.ts';
import { dealLaws } from '../src/sim/laws.ts';
import { newGame } from '../src/sim/newGame.ts';
import { PINS } from '../src/tools/pins.ts';
import { hashValue } from '@html-games/core';
import { streamsFor } from '../src/sim/rng.ts';
import type { GameState } from '../src/sim/state.ts';
import { kindAt, ladderAt, standable, type Room, type World } from '../src/sim/world.ts';

const SEEDS = Array.from({ length: 25 }, (_, i) => `base-${i + 1}`);

/** What the checks need of a state: the world and what the base placed in it. */
type Placed = Pick<GameState, 'world' | 'rooms' | 'fixtures' | 'bodies'>;

const asState = (p: Placed) => p as GameState;
const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const one = (p: Placed, kind: RoomKind) => {
  const found = p.rooms.filter((r) => r.kind === kind);
  expect(found.length, kind).toBe(1);
  return found[0]!;
};
const fixturesOf = (p: Placed, kind: FixtureKind) => p.fixtures.filter((f) => f.kind === kind);

/** Every cell a body 2 tall can reach from the scientist's start, walking floors and climbing ladders. */
function reach(p: Placed): Set<string> {
  const s = asState(p);
  const start = { x: Math.floor(p.bodies[0]!.x / 1000), y: p.bodies[0]!.y / 1000 - 1 };
  const seen = new Set<string>([`${start.x},${start.y}`]);
  const todo = [start];
  while (todo.length > 0) {
    const c = todo.pop()!;
    const next = [
      { x: c.x - 1, y: c.y },
      { x: c.x + 1, y: c.y },
    ];
    if (ladderAt(s, c.x, c.y)) for (const dy of [-1, 1]) if (ladderAt(s, c.x, c.y + dy)) next.push({ x: c.x, y: c.y + dy });
    for (const n of next) {
      const key = `${n.x},${n.y}`;
      if (seen.has(key) || !standable(s, n.x, n.y, 2)) continue;
      seen.add(key);
      todo.push(n);
    }
  }
  return seen;
}

/** Every rule the base keeps, on one placement over the island it was carved from. */
function checkBase(p: Placed, island: World): void {
  // Every room kind, each at least its least size and open inside; none overlap.
  for (const kind of ROOM_KINDS) expect(p.rooms.some((r) => r.kind === kind), kind).toBe(true);
  for (const r of p.rooms) {
    const least = LEAST[r.kind];
    if (least) expect(r.w >= least.w && r.h >= least.h, `${r.kind} ${r.w}x${r.h}`).toBe(true);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) expect(kindAt(p.world, x, y), `${r.kind} at ${x},${y}`).toBe(CELL.air);
    for (const o of p.rooms) if (o.id < r.id) expect(o.x + o.w <= r.x || r.x + r.w <= o.x || o.y + o.h <= r.y || r.y + r.h <= o.y, `${o.kind} ${o.id} and ${r.kind} ${r.id}`).toBe(true);
    if (r.kind === 'passage') expect(r.h).toBeGreaterThanOrEqual(2);
  }
  const chamber = one(p, 'chamber');
  const pen = one(p, 'pen');
  expect([chamber.w, chamber.h]).toEqual([BASE.chamber.w, BASE.chamber.h]);
  const boar = boxOf('boar', 100_000);
  expect(pen.w * pen.h).toBeGreaterThanOrEqual(4 * boar.w * boar.h);

  // Every fixture kind but the fan; the fittings SPEC 6.8 counts; each fixture in its room's cells or a wall.
  for (const kind of FIXTURE_KINDS) if (kind !== 'fan') expect(fixturesOf(p, kind).length, kind).toBeGreaterThan(0);
  const lab = one(p, 'lab');
  expect(fixturesOf(p, 'lever').filter((f) => f.room === lab.id).length).toBe(3);
  expect(fixturesOf(p, 'intercom').map((f) => f.room).sort()).toEqual([lab.id, pen.id].sort());
  for (const r of p.rooms) {
    const lamps = fixturesOf(p, 'lamp').filter((f) => f.room === r.id).length;
    const dark = r.kind === 'dock' || r.kind === 'hatch';
    expect(r.lit, r.kind).toBe(!dark);
    expect(lamps, `lamps in ${r.kind} ${r.id}`).toBe(dark ? 0 : 1);
  }
  for (const f of p.fixtures) {
    // Every fixture stands in open cells, but the window, which is set in the chamber's wall.
    for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) expect(kindAt(p.world, x, y), `${f.kind} ${f.id} at ${x},${y}`).toBe(f.kind === 'window' ? CELL.wall : CELL.air);
    for (const o of p.fixtures) {
      // The two overlaps: the hatch over its ladder, and the device rack over the lamp and the lever over the workbench.
      if (o.id >= f.id || (o.kind === 'hatch' && f.kind === 'ladder') || (f.kind === 'deviceRack' && (o.kind === 'lamp' || o.kind === 'lever'))) continue;
      expect(o.x + o.w <= f.x || f.x + f.w <= o.x || o.y + o.h <= f.y || f.y + f.h <= o.y, `${o.kind} ${o.id} and ${f.kind} ${f.id}`).toBe(true);
    }
  }
  // The device rack: one, the last fixture, the two cells straight over the workbench, in the lab; what it overlaps
  // hangs over the workbench too.
  const racks = fixturesOf(p, 'deviceRack');
  expect(racks.length).toBe(1);
  const devRack = racks[0]!;
  const [bench] = fixturesOf(p, 'workbench');
  expect(devRack.id).toBe(Math.max(...p.fixtures.map((f) => f.id)));
  expect([devRack.x, devRack.y, devRack.w, devRack.h, devRack.room, devRack.use]).toEqual([bench!.x, bench!.y - 1, 2, 1, lab.id, null]);
  for (const o of p.fixtures) {
    if (o === devRack || o.x + o.w <= devRack.x || devRack.x + devRack.w <= o.x || o.y + o.h <= devRack.y || devRack.y + devRack.h <= o.y) continue;
    expect(['lamp', 'lever'], `${o.kind} ${o.id} under the device rack`).toContain(o.kind);
    expect(o.x >= bench!.x && o.x + o.w <= bench!.x + bench!.w, `${o.kind} ${o.id} over the workbench`).toBe(true);
  }

  // The chamber's window and door are in its walls; the console's use cell is outside, beside the window.
  const [window] = fixturesOf(p, 'window');
  const [console_] = fixturesOf(p, 'console');
  expect(kindAt(p.world, window!.x, window!.y)).toBe(CELL.wall);
  expect(window!.y).toBeGreaterThanOrEqual(chamber.y);
  expect(window!.x === chamber.x - 1 || window!.x === chamber.x + chamber.w).toBe(true);
  expect(inside(chamber, console_!.use!.x, console_!.use!.y)).toBe(false);
  expect(Math.abs(console_!.use!.x - window!.x)).toBe(1);
  expect(fixturesOf(p, 'door').some((d) => d.room === chamber.id && (d.x === chamber.x - 1 || d.x === chamber.x + chamber.w))).toBe(true);
  // Nothing open beside the chamber but its door: every other cell round it is rock or wall.
  for (let y = chamber.y - 1; y <= chamber.y + chamber.h; y++) {
    for (let x = chamber.x - 1; x <= chamber.x + chamber.w; x++) {
      if (inside(chamber, x, y)) continue;
      const door = fixturesOf(p, 'door').some((d) => inside(d, x, y));
      if (!door) expect(solidKind(kindAt(p.world, x, y)), `round the chamber at ${x},${y}`).toBe(true);
    }
  }

  // The pen beside the chamber (one cell of rock or wall between, facing each other); the rack near its centre.
  const facing = (a: Room, b: Room) =>
    (b.y === a.y + a.h + 1 && a.x < b.x + b.w && b.x < a.x + a.w) || (b.x === a.x + a.w + 1 && a.y < b.y + b.h && b.y < a.y + a.h);
  expect(facing(chamber, pen) || facing(pen, chamber), 'the pen is beside the chamber').toBe(true);
  const [rack] = fixturesOf(p, 'ratRack');
  const dx = 2 * rack!.x + 1 - (2 * chamber.x + chamber.w);
  const dy = 2 * (rack!.y + rack!.h - 1) + 1 - (2 * chamber.y + chamber.h);
  expect(dx * dx + dy * dy, 'the rack within 10 cells of the chamber').toBeLessThanOrEqual(400);

  // Ladders: each a column joining two floors, at least two of them climbable from the start.
  const reached = reach(p);
  const ladders = fixturesOf(p, 'ladder');
  for (const l of ladders) {
    expect(l.w).toBe(1);
    expect(standable(asState(p), l.x, l.y, 2) && standable(asState(p), l.x, l.y + l.h - 1, 2), `ladder ${l.id} ends`).toBe(true);
    expect(solidKind(kindAt(p.world, l.x, l.y + l.h)), `ladder ${l.id} stands on a floor`).toBe(true);
  }
  expect(ladders.filter((l) => reached.has(`${l.x},${l.y}`) && reached.has(`${l.x},${l.y + l.h - 1}`)).length).toBeGreaterThanOrEqual(2);
  // The hatch's ladder tops out on the surface, and the scientist can climb to it.
  const [hatch] = fixturesOf(p, 'hatch');
  const up = ladders.find((l) => inside(l, hatch!.x, hatch!.y))!;
  expect(up.y).toBe(hatch!.y - 1);
  expect(hatch!.y).toBe(island.site.surface[hatch!.x]);
  expect(reached.has(`${up.x},${up.y}`)).toBe(true);
  // Every working fixture's use cell is standable and reachable.
  for (const f of p.fixtures) {
    if (!USABLE.includes(f.kind)) {
      expect(f.use, f.kind).toBeNull();
      continue;
    }
    expect(standable(asState(p), f.use!.x, f.use!.y, 2), `${f.kind} use cell`).toBe(true);
    expect(reached.has(`${f.use!.x},${f.use!.y}`), `${f.kind} reachable`).toBe(true);
  }

  // The bodies: the scientist in the lab, six rats at the rack, the boar standing in the pen.
  const [sci, ...rest] = p.bodies;
  expect(p.bodies.map((b) => b.id)).toEqual(p.bodies.map((_, i) => i));
  expect(sci).toMatchObject({ species: 'human', num: 0, place: 'free' });
  expect(inside(lab, Math.floor(sci!.x / 1000), sci!.y / 1000 - 1)).toBe(true);
  const rats = rest.filter((b) => b.species === 'rat');
  expect(rats.map((b) => b.num)).toEqual([1, 2, 3, 4, 5, 6]);
  for (const r of rats) expect([r.place, Math.floor(r.x / 1000), r.y / 1000 - 1]).toEqual(['rack', rack!.x, rack!.y + rack!.h - 1]);
  const animals = rest.filter((b) => b.species === 'boar');
  expect(animals.length).toBe(1);
  expect(rest.length).toBe(7);
  const b = animals[0]!;
  expect([b.place, b.num, b.mass]).toEqual(['pen', 1, 100_000]);
  const feet = b.y / 1000 - 1;
  expect(feet).toBe(pen.y + pen.h - 1);
  expect(b.x - (boar.w * 1000) / 2 >= pen.x * 1000 && b.x + (boar.w * 1000) / 2 <= (pen.x + pen.w) * 1000).toBe(true);

  // Carving made cells air or wall, and nothing else.
  for (let i = 0; i < island.cells.length; i++) {
    if (p.world.cells[i] !== island.cells[i]) expect([CELL.air, CELL.wall], `cell ${i % island.w},${Math.floor(i / island.w)}`).toContain(p.world.cells[i]);
  }
}

describe('names (SPEC 19.4)', () => {
  it('every fixture kind and room kind has its name in the text table', () => {
    for (const kind of FIXTURE_KINDS) expect(TEXT[`base.fixture.${kind}`], kind).toBeTruthy();
    for (const kind of ROOM_KINDS) expect(TEXT[`base.room.${kind}`], kind).toBeTruthy();
  });
});

describe('the chamber holds the boar as made, and not one grown to 350 kg (SPEC 11.8)', () => {
  it('by its box', () => {
    const fits = (mass: number) => {
      const b = boxOf('boar', mass);
      return b.w <= BASE.chamber.w && b.h <= BASE.chamber.h;
    };
    expect(fits(100_000)).toBe(true);
    expect(fits(350_000)).toBe(false);
  });
});

describe('the starting base on the island as generated', () => {
  for (const seed of SEEDS) {
    it(seed, () => {
      const s = newGame({ seed, applicant: '' });
      checkBase(s, makeIsland(seed, streamsFor(seed)));
    });
  }

  it('is the same for the same seed, and for the same island whatever the deal', () => {
    const a = newGame({ seed: 'base-1', applicant: '' });
    const b = newGame({ seed: 'base-1', applicant: '' });
    expect([b.rooms, b.fixtures, b.bodies, b.world.cells]).toEqual([a.rooms, a.fixtures, a.bodies, a.world.cells]);
    // The same island, with the deal's stream rolled first by another seed's deal: the same base.
    const rng = streamsFor('base-1');
    const world = makeIsland('base-1', rng);
    dealLaws('another deal', rng);
    expect(placeBase(world)).toEqual({ rooms: a.rooms, fixtures: a.fixtures, bodies: a.bodies });
  });
});

/**
 * A plain island that keeps the site's guarantees: land with a flat top, a sea cliff with the cave at its foot on
 * the cave's side, the tube in the land. Built with the cave to the east and mirrored for the west.
 */
function siteWorld(o: { tw: number; th: number; above: number; cover: number; gap: number; cw: number; ch: number; west: boolean }): World {
  const W = 192;
  const H = 108;
  const SEA = 52;
  const tube = { x: 60, y: SEA - o.above - o.th, w: o.tw, h: o.th };
  const cave = { x: tube.x + o.tw - 1 + o.gap, y: SEA - o.ch, w: o.cw, h: o.ch };
  const cliff = cave.x + cave.w;
  const top = tube.y - o.cover;
  let cells: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const land = x < cliff ? y >= top : y >= 90;
      cells.push(land ? (y % 7 === 0 ? CELL.ash : CELL.basalt) : y >= SEA ? CELL.sea : CELL.air);
    }
  }
  const open = (r: { x: number; y: number; w: number; h: number }) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells[y * W + x] = CELL.air;
  };
  open(tube);
  open(cave);
  const flip = (r: { x: number; y: number; w: number; h: number }) => ({ ...r, x: W - r.x - r.w });
  if (o.west) cells = cells.map((_, i) => cells[Math.floor(i / W) * W + (W - 1 - (i % W))]!);
  const surface: number[] = [];
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H - 1 && !solidKind(cells[y * W + x]!)) y++;
    surface.push(y);
  }
  return {
    w: W,
    h: H,
    seaRow: SEA,
    cells,
    rev: 0,
    site: { tube: o.west ? flip(tube) : tube, cave: o.west ? flip(cave) : cave, surface, vent: 96, magma: { cx: 96, cy: 96, rx: 20, ry: 6 }, wind: 1 },
  };
}

describe('the device rack on every pin\'s base (SPEC 6.3, 6.8)', () => {
  // The fixtures each pin's base had before the rack was added (hashed): the rack goes after them, theirs unchanged.
  const BEFORE: Record<string, string> = {
    'scale-13': '8444803b',
    'eye-4': '1433cd3c',
    'temper-1': 'd12f1da8',
    'swap-3': '63317e63',
    'harm-1': '3150bd6e',
    'mend-12': '03710b42',
    'still-4': '6351fe05',
    'amplify-1': 'bebdee08',
    'damp-1': '20a2b317',
    'watched-2': '04e02808',
    'notebook-1': '85c98a03',
    'cells-5': 'b862c4ac',
    'boar-2': 'd53921ff',
    'rat-4': 'c6868476',
    'stoop-3': 'fb0e12fd',
    'emitter-1': '8ae485ac',
    'reopened-1': 'b93983bd',
    'copper-1': 'b683b473',
  };
  for (const seed of Object.values(PINS)) {
    it(`${seed}: placed over the workbench, overlapping only its lamp and lever, the fixtures before it keeping their ids`, () => {
      const s = newGame({ seed, applicant: '' });
      checkBase(s, makeIsland(seed, streamsFor(seed)));
      const rack = s.fixtures.at(-1)!;
      expect(rack.kind).toBe('deviceRack');
      expect(hashValue(s.fixtures.slice(0, -1))).toBe(BEFORE[seed]);
    });
  }
});

describe("the starting base on hand-made islands that keep the site's guarantees", () => {
  const TW = [20, 21, 22, 23, 24, 25, 27, 30, 34, 40];
  const cases = Array.from({ length: 40 }, (_, i) => ({
    tw: TW[i % TW.length]!,
    th: 2 + (i % 2),
    above: [4, 6, 9, 13][i % 4]!,
    cover: [3, 8, 25][i % 3]!,
    gap: [11, 18, 30][(i >> 1) % 3]!,
    cw: [5, 6, 9][(i >> 2) % 3]!,
    ch: 3 + ((i >> 3) % 2),
    west: i % 5 < 2,
  }));
  // A high tube with the cave close under the rock beneath it: within the 10 columns past its end.
  for (let i = 0; i < 8; i++) cases.push({ tw: TW[(i * 3) % TW.length]!, th: 2 + (i % 2), above: 13 + (i % 3), cover: [3, 12][i % 2]!, gap: [2, 4, 6, 9][i % 4]!, cw: [5, 7][i % 2]!, ch: 3, west: i % 3 === 0 });
  for (const c of cases) {
    it(`tube ${c.tw}x${c.th}, floor ${c.above} over the sea, ${c.cover} under the surface; cave ${c.cw}x${c.ch} ${c.gap} ${c.west ? 'west' : 'east'}`, () => {
      const island = siteWorld(c);
      const world = { ...island, cells: [...island.cells] };
      checkBase({ world, ...placeBase(world) }, island);
    });
  }
});
