// The device rack (SPEC 6.3, 7.4, Q74): six pegs on the wall over the workbench. A device set down at the bench, or
// made, opened again, or filled there, is hung on the first free peg when its work is done; it keeps its peg until
// taken down; with every peg taken it lies on the bench. One on the rack is taken up, opened again, and taken apart
// from the workbench as one lying there is (the work on it done on the bench). It goes through the save. The pointer
// finds a hung device only within its drawn shape, and the lamp and lever sharing the rack's cells only within theirs.
// On the hand-built state with a rack hung over its workbench, and on pin mend-12's base (its lab 7 by 2, every cell
// taken: the rack over the lamp and the lever).

import { describe, expect, it } from 'vitest';
import { mountsOf, OUTSIDE } from '../src/content/bench.ts';
import { RACK } from '../src/content/base.ts';
import { hungAt, hungParts, pegsOf, rackOf, SHARED_DRAWN } from '../src/render/rack.ts';
import { pointing, thingAt } from '../src/render/overlay.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import type { Device } from '../src/sim/hook/types.ts';
import { newGame } from '../src/sim/newGame.ts';
import { readSave, writeSave } from '../src/sim/save.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { PINS } from '../src/tools/pins.ts';
import { hoverName } from '../src/ui/hover.ts';
import { handDeal, IDS, madeDevice, rayBuild, testState } from './helpers.ts';

const F = IDS.fixture;

/** The hand-built state with a growth core and an amplifier dealt, a rack over its workbench, the scientist at the bench. */
function atBench(): { s: GameState; g: string } {
  const s = testState();
  handDeal(s, ['growth'], ['amplify']);
  const wb = s.fixtures[F.workbench]!;
  s.fixtures.push({ id: s.fixtures.length, kind: 'deviceRack', x: wb.x, y: wb.y - 1, w: 2, h: 1, room: wb.room, use: null });
  s.scientist.at = F.workbench;
  return { s, g: s.laws.cores[0]!.look };
}

function send(s: GameState, cmd: Command): void {
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
}

function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s)).toBe(before);
}

/** Work at the bench until it is done. */
function work(s: GameState): void {
  for (let i = 0; s.hook.bench && i < 10_000; i++) {
    tickHook(s);
    s.tick++;
  }
  expect(s.hook.bench).toBeNull();
}

/** Device n in the scientist's hand, put straight into the state. */
function inHand(s: GameState, n: number, core: string): Device {
  const d = madeDevice(s, { n, core, mods: [], where: 'hand', at: null, dial: 1 });
  s.known.devices.push({ n, parts: [], trials: [], flaws: [] });
  s.scientist.hand = { kind: 'device', n };
  return d;
}

const where = (s: GameState) => s.hook.devices.map((d) => [d.n, d.where, d.peg ?? null]);

describe('devices set down at the bench hang on the rack', () => {
  it('on the first free peg, each keeping its peg when another is taken down; the seventh lies on the bench', () => {
    const { s, g } = atBench();
    for (let n = 1; n <= 3; n++) {
      inHand(s, n, g);
      send(s, { c: 'putdown' });
      expect(s.scientist.hand).toBeNull();
    }
    expect(where(s)).toEqual([
      [1, 'rack', 1],
      [2, 'rack', 2],
      [3, 'rack', 3],
    ]);
    // Device 2 taken down: its peg is bare, the others stay where they hang.
    send(s, { c: 'pickup', device: 2 });
    expect(where(s)).toEqual([
      [1, 'rack', 1],
      [2, 'hand', null],
      [3, 'rack', 3],
    ]);
    // Set down again, it takes the first free peg: its own.
    send(s, { c: 'putdown' });
    expect(s.hook.devices[1]).toMatchObject({ where: 'rack', peg: 2 });
    for (let n = 4; n <= RACK.pegs + 1; n++) {
      inHand(s, n, g);
      send(s, { c: 'putdown' });
    }
    expect(where(s).slice(3)).toEqual([
      [4, 'rack', 4],
      [5, 'rack', 5],
      [6, 'rack', 6],
      [7, 'bench', null],
    ]);
    // A peg freed: the device lying on the bench stays there; the next set down takes the peg.
    send(s, { c: 'pickup', device: 3 });
    expect(s.hook.devices[6]).toMatchObject({ where: 'bench' });
    send(s, { c: 'putdown' });
    expect(s.hook.devices[2]).toMatchObject({ where: 'rack', peg: 3 });
  });

  it('with no rack (a base without one), a device set down lies on the bench', () => {
    const s = testState();
    handDeal(s, ['growth']);
    s.scientist.at = F.workbench;
    inHand(s, 1, s.laws.cores[0]!.look);
    send(s, { c: 'putdown' });
    expect(where(s)).toEqual([[1, 'bench', null]]);
  });
});

describe('a device finished at the bench is hung when its work is done', () => {
  it('made: it lies on the bench through the fever, then hangs', () => {
    const { s, g } = atBench();
    send(s, { c: 'build', build: rayBuild(s, g, [s.laws.mods[0]!.look]) });
    tickHook(s);
    expect(s.hook.devices).toEqual([]);
    work(s);
    expect(where(s)).toEqual([[1, 'rack', 1]]);
  });

  it('opened again: off its peg onto the bench while the work goes on, hung on the first free peg when done', () => {
    const { s, g } = atBench();
    inHand(s, 1, g);
    send(s, { c: 'putdown' });
    inHand(s, 2, g);
    send(s, { c: 'putdown' });
    const d = s.hook.devices[0]!;
    // The trigger moved to another mount on the case's bottom.
    const M = mountsOf('ray');
    const to = M.findIndex((m) => m.side === 'S' && m.x === 5 && m.y === 2);
    const change = { ...d.build, fitted: d.build.fitted.map((f) => (f.thing === 'trigger' ? { ...f, mount: to } : f)) };
    send(s, { c: 'build', build: change, device: 1 });
    expect(where(s)).toEqual([
      [1, 'bench', null],
      [2, 'rack', 2],
    ]);
    refused(s, { c: 'pickup', device: 1 }); // the bench is working on it
    work(s);
    expect(where(s)[0]).toEqual([1, 'rack', 1]);
  });

  it('filled: off its peg onto the bench while the measures go in, hung when done', () => {
    const { s, g } = atBench();
    const d = inHand(s, 1, g);
    send(s, { c: 'putdown' });
    const pack = s.hook.sources[d.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!;
    pack.level = OUTSIDE.pack.holds - 2;
    send(s, { c: 'fill', fills: [{ source: pack.id, energy: 'galvanic' }], device: 1 });
    expect(where(s)).toEqual([[1, 'bench', null]]);
    work(s);
    expect(pack.level).toBe(OUTSIDE.pack.holds);
    expect(where(s)).toEqual([[1, 'rack', 1]]);
  });
});

describe('a device on the rack is reached from the workbench', () => {
  it('taken up, opened again, and taken apart standing there; not from away', () => {
    const { s, g } = atBench();
    for (let n = 1; n <= 3; n++) {
      inHand(s, n, g);
      send(s, { c: 'putdown' });
    }
    s.scientist.at = null;
    refused(s, { c: 'pickup', device: 1 });
    refused(s, { c: 'dismantle', device: 1 });
    s.scientist.at = F.workbench;
    // Taken up into the empty hand; refused with the hand full.
    send(s, { c: 'pickup', device: 1 });
    expect(s.scientist.hand).toEqual({ kind: 'device', n: 1 });
    refused(s, { c: 'pickup', device: 2 });
    send(s, { c: 'putdown' });
    // Taken apart: onto the bench for the hour, its pieces and sources back to the stores, its peg bare.
    const pieces = s.hook.devices[1]!.build.placed.map((p) => p.piece);
    send(s, { c: 'dismantle', device: 2 });
    expect(s.hook.devices[1]).toMatchObject({ where: 'bench' });
    expect(s.hook.devices[1]!.peg).toBeUndefined();
    work(s);
    expect(where(s)).toEqual([
      [1, 'rack', 1],
      [2, 'apart', null],
      [3, 'rack', 3],
    ]);
    for (const id of pieces) expect(s.hook.pieces[id - 1]!.device).toBeNull();
    // Opened again from its peg (the build command with its number): accepted, onto the bench for the work.
    const d3 = s.hook.devices[2]!;
    const M = mountsOf('ray');
    const to = M.findIndex((m) => m.side === 'S' && m.x === 5 && m.y === 2);
    send(s, { c: 'build', build: { ...d3.build, fitted: d3.build.fitted.map((f) => (f.thing === 'trigger' ? { ...f, mount: to } : f)) }, device: 3 });
    expect(d3.where).toBe('bench');
    work(s);
    expect(d3).toMatchObject({ where: 'rack', peg: 2 });
  });
});

describe('the rack through the save', () => {
  it('each device keeps its peg, and a loaded run is the same run', () => {
    // The seed's own deal (the save leaves the dealt kinds out: the seed deals them again).
    const s = newGame({ seed: PINS.mendCore, applicant: 'Test' });
    const g = s.laws.cores[0]!.look;
    s.scientist.at = s.fixtures.find((f) => f.kind === 'workbench')!.id;
    for (let n = 1; n <= 3; n++) {
      inHand(s, n, g);
      expect(applyCommand(s, { c: 'putdown' })).toBe(true);
    }
    expect(applyCommand(s, { c: 'pickup', device: 2 })).toBe(true);
    const loaded = readSave(writeSave(s, [], {}, 'test'));
    if (!loaded.ok) throw new Error(loaded.key);
    expect(loaded.state).toEqual(s);
    expect(where(loaded.state)).toEqual([
      [1, 'rack', 1],
      [2, 'hand', null],
      [3, 'rack', 3],
    ]);
  });
});

describe('the pointer and the rack (SPEC 19.3)', () => {
  /** Pin mend-12's base: the lab 7 by 2, the rack over the lamp and the lever; six devices hung, the scientist at the bench. */
  function mend(): GameState {
    const s = newGame({ seed: PINS.mendCore, applicant: 'Test' });
    handDeal(s, ['growth']);
    const g = s.laws.cores[0]!.look;
    s.scientist.at = s.fixtures.find((f) => f.kind === 'workbench')!.id;
    for (let n = 1; n <= RACK.pegs; n++) {
      inHand(s, n, g);
      expect(applyCommand(s, { c: 'putdown' })).toBe(true);
    }
    return s;
  }

  it('finds a hung device only within its drawn shape: its case and the things screwed on, not the box round them', () => {
    const s = mend();
    for (const d of s.hook.devices) {
      const parts = hungParts(s, d);
      expect(parts.length).toBe(1 + d.build.fitted.length);
      // The middle of its case: the device (no later one drawn over it there).
      const c = hungAt(s, d)!.middle;
      const t = thingAt(s, c.x, c.y);
      expect('device' in t && t.device.n, `Device ${d.n}`).toBe(d.n);
    }
    // Over the barrel's mouth end, just above it: inside the box round the whole device, outside what is drawn.
    const last = s.hook.devices.at(-1)!;
    const parts = hungParts(s, last);
    const barrel = parts.reduce((a, b) => (b.x1 > a.x1 ? b : a));
    const x = barrel.x1 - 0.01;
    const y = barrel.y0 - 0.02;
    const box = { y0: Math.min(...parts.map((b) => b.y0)), y1: Math.max(...parts.map((b) => b.y1)) };
    expect(y > box.y0 && y < box.y1).toBe(true);
    const t = thingAt(s, x, y);
    expect('device' in t && t.device.n === last.n).toBe(false);
  });

  it('a hung device is taken up by a click standing at the workbench with the hand empty, the bench’s own rule', () => {
    const s = mend();
    const d = s.hook.devices[0]!;
    const c = hungAt(s, d)!.middle;
    expect(pointing(s, c.x, c.y)).toEqual({ act: 'pickup', device: d.n });
    expect(hoverName(s, c.x, c.y)).toBe(`Device ${d.n}`);
    s.scientist.at = null;
    expect(pointing(s, c.x, c.y)).toBeNull();
    expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(false);
  });

  it('the lamp and the lever sharing its cells are found only within what they draw; the rest of the cell is the rack', () => {
    const s = mend();
    const rack = rackOf(s)!;
    for (let i = 0; i < rack.w; i++) {
      const o = s.fixtures.find((f) => (f.kind === 'lamp' || f.kind === 'lever') && f.x === rack.x + i && f.y === rack.y)!;
      expect(o, `what shares cell ${i}`).toBeTruthy();
      const b = SHARED_DRAWN[o.kind as 'lamp' | 'lever'];
      const mid = thingAt(s, o.x + (b.x0 + b.x1) / 2, o.y + (b.y0 + b.y1) / 2);
      expect('fixture' in mid && mid.fixture.id).toBe(o.id);
      // The cell's top corner, outside what it draws: the bare board.
      const bare = thingAt(s, o.x + 0.02, o.y + 0.02);
      expect('fixture' in bare && bare.fixture.kind).toBe('deviceRack');
      expect(hoverName(s, o.x + 0.02, o.y + 0.02)).toBe('a device rack');
    }
  });

  it('places its pegs clear of the lamp and the lever: no hung device drawn over what they draw', () => {
    for (const seed of [PINS.mendCore, PINS.eyeCore, PINS.harmCore]) {
      const s = newGame({ seed, applicant: 'Test' });
      handDeal(s, ['growth']);
      const g = s.laws.cores[0]!.look;
      s.scientist.at = s.fixtures.find((f) => f.kind === 'workbench')!.id;
      for (let n = 1; n <= RACK.pegs; n++) {
        inHand(s, n, g);
        expect(applyCommand(s, { c: 'putdown' })).toBe(true);
      }
      const rack = rackOf(s)!;
      expect(pegsOf(s, rack)).toHaveLength(RACK.pegs);
      for (const o of s.fixtures.filter((f) => (f.kind === 'lamp' || f.kind === 'lever') && f.y === rack.y && f.x >= rack.x && f.x < rack.x + rack.w)) {
        const b = SHARED_DRAWN[o.kind as 'lamp' | 'lever'];
        for (const d of s.hook.devices) {
          for (const p of hungParts(s, d)) {
            const over = p.x0 < o.x + b.x1 && p.x1 > o.x + b.x0 && p.y0 < o.y + b.y1 && p.y1 > o.y + b.y0;
            expect(over, `${seed}: Device ${d.n} over the ${o.kind}`).toBe(false);
          }
        }
      }
    }
  });
});
