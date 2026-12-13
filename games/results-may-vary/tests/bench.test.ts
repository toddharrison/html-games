// The benchtop's handling (ui/bench/arrange.ts, SPEC 10.1), with no DOM: pieces placed, turned, flipped, lifted out
// and put back; one that doesn't fit refused; digging in a bin (a piece's, the vials' by shape); things only on a mount
// that suits them; conduit and things no more than a case takes; a change of case keeping what fits, round all six;
// sources filled at the tools, or refused there, and kept with what they hold; a device opened again; and closing,
// refused while the case's own rules name anything, handing on exactly what is laid out and the fills made, putting
// away the fills alone. And what the slip says, which never names what an unknown does.

import { describe, expect, it } from 'vitest';
import { BENCH, CASE_IDS, FORMS, mountsOf, OUTSIDE, VIAL_SHAPES, type EnergyId, type Side } from '../src/content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS } from '../src/content/looks.ts';
import { TEXT } from '../src/content/text/index.ts';
import { closeProblems, flowOf } from '../src/sim/hook/flow.ts';
import { fillMeasures, sourcesOn, workTicks } from '../src/sim/hook/lines.ts';
import { heldPieces, turnedCells } from '../src/sim/hook/pieces.ts';
import { giveSource } from '../src/sim/hook/stores.ts';
import type { Build, Piece } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import {
  asSource,
  binOf,
  closeCase,
  conduitLeft,
  dig,
  digSource,
  dropAt,
  dropOnMount,
  dropOnTool,
  flipAt,
  flipHand,
  fullMakes,
  layOut,
  liftAt,
  liftMount,
  live,
  newBench,
  nextCase,
  openDevice,
  partsNeed,
  piecesFor,
  putAway,
  putBack,
  setCase,
  sourceBin,
  takeConduit,
  takeFromBin,
  takeFromTool,
  takeSource,
  takeThing,
  thingLeft,
  tidy,
  topOf,
  topSource,
  turnAt,
  turnHand,
  workOf,
  type Bench,
} from '../src/ui/bench/arrange.ts';
import { slipLines, sourceLines, workLine } from '../src/ui/bench/report.ts';
import { timeLeft } from '../src/ui/papers/pages.ts';
import { handDeal, madeDevice, rayBuild, testState } from './helpers.ts';

const A = CORE_LOOKS[0]!.id;
const M = MOD_LOOKS[0]!.id;
const MOUNTS = mountsOf('ray');
const mount = (side: Side, x: number, y: number) => MOUNTS.findIndex((m) => m.side === side && m.x === x && m.y === y);
/** The slip's cost for a new arrangement that needs no parts. */
const costFor = (s: GameState) => ({ need: 0, parts: s.hook.parts });
/** The source in the hand, as it is. */
const inHand = (b: Bench, s: GameState) => (b.hand?.is === 'thing' ? asSource(b, s.hook.sources, b.hand) : null);
/** A vial of this shape in the stores, holding this much of this energy (a test's shortcut: a run's vials are filled only at the tools). */
function vialOf(s: GameState, shape: keyof typeof VIAL_SHAPES, energy: EnergyId | null = null, level = 0): number {
  const v = giveSource(s, 'vial', shape);
  v.energy = energy;
  v.level = level;
  return v.id;
}

/** A state dealt by hand: two plain 1 by 1 pieces of each kind (helpers.ts `handDeal`), and a 1 by 2 core added. */
function dealt() {
  const s = testState();
  handDeal(s, ['growth', 'shrink'], ['amplify']);
  const bar: Piece = { id: s.hook.pieces.length + 1, kind: A, shape: 'bar2', fittings: [{ x: 1, y: 0, side: 'E', type: 'charge', dir: 'out' }], device: null, ruined: false };
  s.hook.pieces.push(bar);
  return { s, held: heldPieces(s), bar };
}

describe('the benchtop: placing and turning', () => {
  it('a piece from its bin goes into the case where it fits, and leaves the bin', () => {
    const { held } = dealt();
    const b = newBench();
    const top = topOf(b, held, A)!;
    expect(takeFromBin(b, held, A)).toBe(true);
    expect(binOf(b, held, A).map((p) => p.id)).not.toContain(top.id);
    expect(dropAt(b, held, 2, 1)).toBe('placed');
    expect(b.build.placed).toEqual([{ piece: top.id, x: 2, y: 1, r: 0 }]);
    expect(b.hand).toBeNull();
    expect(binOf(b, held, A).map((p) => p.id)).not.toContain(top.id);
  });

  it('a piece that does not fit is refused: off the case, or over another', () => {
    const { held, bar } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    expect(dropAt(b, held, 0, 0)).toBe('placed');
    // The 1 by 2 core, dug up, over the edge of the case and over the first piece: back to its bin each time.
    while (topOf(b, held, A)!.id !== bar.id) dig(b, held, A);
    takeFromBin(b, held, A);
    expect(dropAt(b, held, 6, 0)).toBe('back');
    expect(b.hand).toBeNull();
    takeFromBin(b, held, A);
    expect(dropAt(b, held, 0, 0)).toBe('back');
    expect(b.build.placed).toHaveLength(1);
    expect(binOf(b, held, A).map((p) => p.id)).toContain(bar.id);
  });

  it('turns the piece in the hand, and one in the case only where there is room', () => {
    const { held, bar } = dealt();
    const b = newBench();
    while (topOf(b, held, A)!.id !== bar.id) dig(b, held, A);
    takeFromBin(b, held, A);
    turnHand(b);
    expect(b.hand).toMatchObject({ is: 'piece', piece: bar.id, r: 1 });
    expect(dropAt(b, held, 0, 0)).toBe('placed');
    expect(b.build.placed[0]).toEqual({ piece: bar.id, x: 0, y: 0, r: 1 });
    // Turned again it lies along the top row: room for it.
    expect(turnAt(b, held, 0, 1)).toBe('turned');
    expect(b.build.placed[0]!.r).toBe(2);
    // Something in the way of the next turn: refused, unchanged.
    takeConduit(b, 'straight');
    expect(dropAt(b, held, 0, 1)).toBe('placed');
    expect(turnAt(b, held, 0, 0)).toBe('noRoom');
    expect(b.build.placed[0]!.r).toBe(2);
    // A length of conduit always turns.
    expect(turnAt(b, held, 0, 1)).toBe('turned');
    expect(b.build.laid[0]!.r).toBe(1);
  });

  it('lifted out and put back: refused where it was dropped, it goes home; dropped off the case, back to its bin', () => {
    const { held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    const id = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    dropAt(b, held, 3, 1);
    takeConduit(b, 'elbow');
    dropAt(b, held, 4, 1);
    expect(liftAt(b, held, 3, 1)).toBe(true);
    expect(b.build.placed).toEqual([]);
    expect(dropAt(b, held, 4, 1)).toBe('home');
    expect(b.build.placed).toEqual([{ piece: id, x: 3, y: 1, r: 0 }]);
    expect(liftAt(b, held, 3, 1)).toBe(true);
    expect(dropAt(b, held, 5, 2)).toBe('placed');
    expect(liftAt(b, held, 5, 2)).toBe(true);
    putBack(b);
    expect(b.build.placed).toEqual([]);
    expect(binOf(b, held, A).map((p) => p.id)).toContain(id);
    expect(liftAt(b, held, 4, 1)).toBe(true);
    expect(b.hand).toMatchObject({ is: 'conduit', conduit: 'elbow' });
    putBack(b);
    expect(b.build.laid).toEqual([]);
  });
});

describe('the benchtop: flipping', () => {
  it('F flips the piece in the hand left to right and V top to bottom; F twice is as before', () => {
    const { held, bar } = dealt();
    const b = newBench();
    while (topOf(b, held, A)!.id !== bar.id) dig(b, held, A);
    takeFromBin(b, held, A);
    flipHand(b, 'h');
    expect(b.hand).toMatchObject({ r: 0, flip: true });
    flipHand(b, 'h');
    expect(b.hand).toMatchObject({ r: 0, flip: false });
    flipHand(b, 'v');
    expect(b.hand).toMatchObject({ r: 2, flip: true });
    expect(dropAt(b, held, 0, 0)).toBe('placed');
    expect(b.build.placed).toEqual([{ piece: bar.id, x: 0, y: 0, r: 2, flip: true }]);
    // Conduit flips the same way.
    takeConduit(b, 'elbow');
    flipHand(b, 'h');
    dropAt(b, held, 3, 1);
    expect(b.build.laid).toEqual([{ conduit: 'elbow', x: 3, y: 1, r: 0, flip: true }]);
  });

  it('flips the one under the pointer in its own cells (where there is room: a piece’s cells are a rectangle, so a flip keeps them), and nothing where nothing is', () => {
    const { held, bar } = dealt();
    const b = newBench();
    while (topOf(b, held, A)!.id !== bar.id) dig(b, held, A);
    takeFromBin(b, held, A);
    turnHand(b);
    dropAt(b, held, 2, 0);
    const before = structuredClone(b.build.placed[0]!);
    const cells = (p: Build['placed'][number]) => turnedCells(bar.shape, p.r, p.flip === true).map(([x, y]) => [x + p.x, y + p.y].join()).sort();
    expect(flipAt(b, held, 2, 1, 'h')).toBe('flipped');
    expect(b.build.placed[0]).toMatchObject({ x: 2, y: 0, flip: true });
    expect(cells(b.build.placed[0]!)).toEqual(cells(before));
    expect(flipAt(b, held, 2, 0, 'h')).toBe('flipped');
    expect(b.build.placed[0]).toEqual(before);
    expect(flipAt(b, held, 2, 0, 'v')).toBe('flipped');
    expect(b.build.placed[0]!.flip).toBe(true);
    expect(cells(b.build.placed[0]!)).toEqual(cells(before));
    expect(flipAt(b, held, 2, 0, 'v')).toBe('flipped');
    expect(b.build.placed[0]).toEqual(before);
    expect(flipAt(b, held, 5, 2, 'h')).toBeNull();
  });
});

describe('the benchtop: digging', () => {
  it('brings up only held pieces of that kind, and never changes a piece in the case', () => {
    const { s, held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    dropAt(b, held, 0, 0);
    const inCase = structuredClone(b.build.placed);
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      dig(b, held, A);
      const top = topOf(b, held, A)!;
      seen.push(top.id);
      expect(top.kind).toBe(A);
      expect(top.device).toBeNull();
    }
    expect(b.build.placed).toEqual(inCase);
    expect(seen).not.toContain(inCase[0]!.piece);
    // Every held piece of the kind not in the case comes up, and nothing else.
    const others = held.filter((p) => p.kind === A && p.id !== inCase[0]!.piece).map((p) => p.id);
    expect([...new Set(seen)].sort()).toEqual(others.sort());
    // A piece put in a device is no longer held, and never comes up.
    const gone = s.hook.pieces.find((p) => p.id === others[0])!;
    gone.device = 9;
    const now = heldPieces(s);
    for (let i = 0; i < 4; i++) {
      dig(b, now, A);
      expect(topOf(b, now, A)!.id).not.toBe(gone.id);
    }
  });

  it('digging with a piece of the kind in the hand swaps it for the next', () => {
    const { held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    const first = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    expect(dig(b, held, A)).toBe('dug');
    const second = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    expect(second).not.toBe(first);
    expect(binOf(b, held, A).map((p) => p.id)).toContain(first);
    expect(held.find((p) => p.id === second)!.kind).toBe(A);
  });

  it('says when the bin has no other', () => {
    const { held } = dealt();
    const b = newBench();
    takeFromBin(b, held, M);
    dropAt(b, held, 0, 0);
    expect(dig(b, held, M)).toBe('last');
    takeFromBin(b, held, M);
    dropAt(b, held, 1, 0);
    expect(dig(b, held, M)).toBe('empty');
    expect(takeFromBin(b, held, M)).toBe(false);
  });
});

describe('the benchtop: the bench’s stock', () => {
  it('a thing goes only on a bare mount of a wall that suits it', () => {
    const { s } = dealt();
    const b = newBench();
    takeThing(b, 'grip');
    expect(dropOnMount(b, mount('N', 1, 0))).toBe('back');
    expect(b.build.fitted).toEqual([]);
    takeThing(b, 'grip');
    expect(dropOnMount(b, mount('S', 1, 2))).toBe('fitted');
    takeThing(b, 'trigger');
    expect(dropOnMount(b, mount('S', 1, 2))).toBe('back');
    expect(takeThing(b, 'pack')).toBe(false);
    takeSource(b, s.hook.sources, 'pack');
    expect(dropOnMount(b, mount('E', 6, 1))).toBe('back');
    takeThing(b, 'barrel');
    expect(dropOnMount(b, mount('E', 6, 1))).toBe('fitted');
    expect(b.build.fitted).toEqual([
      { mount: mount('S', 1, 2), thing: 'grip' },
      { mount: mount('E', 6, 1), thing: 'barrel' },
    ]);
    expect(liftMount(b, mount('S', 1, 2))).toBe(true);
    expect(b.hand).toMatchObject({ is: 'thing', thing: 'grip' });
    putBack(b);
    expect(b.build.fitted).toHaveLength(1);
  });

  it('no more conduit or things than a case takes', () => {
    const b = newBench();
    expect(thingLeft(b, 'grip')).toBe(1);
    takeThing(b, 'grip');
    dropOnMount(b, mount('S', 1, 2));
    expect(thingLeft(b, 'grip')).toBe(0);
    expect(takeThing(b, 'grip')).toBe(false);
    for (let x = 0; x < 4; x++) {
      expect(takeConduit(b, 'tee')).toBe(true);
      dropAt(b, [], x, 0);
    }
    expect(takeConduit(b, 'tee')).toBe(false);
  });

  it('another case keeps what fits in it, and puts the rest back', () => {
    const { held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    dropAt(b, held, 0, 0);
    takeFromBin(b, held, A);
    dropAt(b, held, 6, 2);
    takeThing(b, 'barrel');
    dropOnMount(b, mount('E', 6, 1));
    takeThing(b, 'grip');
    dropOnMount(b, mount('S', 1, 2));
    setCase(b, held, 'long');
    expect(b.build.case).toBe('long');
    expect(b.build.placed.map((p) => [p.x, p.y])).toEqual([[0, 0]]);
    const long = mountsOf('long');
    expect(b.build.fitted.map((f) => long[f.mount])).toEqual([
      { side: 'E', x: 8, y: 1 },
      { side: 'S', x: 1, y: 1 },
    ]);
  });

  it('another case goes round all six, keeping what fits; a piece across the yoke’s hole goes back', () => {
    const { held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    dropAt(b, held, 0, 1);
    const seen: string[] = [];
    for (let i = 0; i < CASE_IDS.length; i++) {
      nextCase(b, held);
      seen.push(b.build.case);
      expect(b.build.placed).toHaveLength(1);
    }
    expect(seen).toEqual([...CASE_IDS.slice(1), CASE_IDS[0]]);
    // In the box case, a piece where the yoke has its hole: it goes back to its bin.
    setCase(b, held, 'box');
    takeFromBin(b, held, A);
    const hole = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    expect(dropAt(b, held, 2, 1)).toBe('placed');
    setCase(b, held, 'yoke');
    expect(b.build.placed.map((p) => [p.x, p.y])).toEqual([[0, 1]]);
    expect(binOf(b, held, A).map((p) => p.id)).toContain(hole);
    // Nor can one be put there.
    takeFromBin(b, held, A);
    expect(dropAt(b, held, 3, 2)).toBe('back');
  });

  it('no more than 4 vials, 1 battery pack, and 4 of each copper connector a case', () => {
    const { s, held } = dealt();
    vialOf(s, 'bulb');
    const b = newBench();
    const wide = [mount('N', 1, 0), mount('N', 3, 0), mount('N', 5, 0), mount('S', 1, 2), mount('S', 3, 2)];
    for (const m of wide.slice(0, 4)) {
      takeSource(b, s.hook.sources, 'vial');
      expect(dropOnMount(b, m)).toBe('fitted');
    }
    expect(sourceBin(b, s.hook.sources, 'vial')).toHaveLength(1);
    takeSource(b, s.hook.sources, 'vial');
    expect(dropOnMount(b, wide[4]!)).toBe('back');
    expect(b.build.fitted.filter((f) => f.thing === 'vial')).toHaveLength(4);
    takeSource(b, s.hook.sources, 'pack');
    expect(dropOnMount(b, mount('W', 0, 1))).toBe('fitted');
    takeSource(b, s.hook.sources, 'pack');
    expect(dropOnMount(b, mount('S', 5, 2))).toBe('back');
    for (const c of ['crossover', 'double'] as const) {
      for (let x = 0; x < 4; x++) {
        expect(takeConduit(b, c)).toBe(true);
        expect(dropAt(b, held, x, c === 'crossover' ? 0 : 2)).toBe('placed');
      }
      expect(conduitLeft(b, c)).toBe(0);
      expect(takeConduit(b, c)).toBe(false);
    }
  });

  it('forgets a piece no longer held', () => {
    const { s, held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    const id = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    dropAt(b, held, 0, 0);
    s.hook.pieces.find((p) => p.id === id)!.device = 1;
    tidy(b, heldPieces(s), s.hook.sources);
    expect(b.build.placed).toEqual([]);
  });
});

describe('the benchtop: sources and the tools', () => {
  it('the vials’ bin is dug through by shape, and digging with a vial in the hand swaps it for the next', () => {
    const { s } = dealt();
    vialOf(s, 'phial');
    vialOf(s, 'bulb');
    const b = newBench();
    const shapes = () => sourceBin(b, s.hook.sources, 'vial').map((v) => v.shape);
    expect(shapes()).toEqual(['phial', 'phial', 'vial', 'bulb', 'bulb', 'thistle']);
    const seen: (string | null)[] = [topSource(b, s.hook.sources, 'vial')!.shape];
    for (let i = 0; i < 6; i++) {
      expect(digSource(b, s.hook.sources, 'vial')).toBe('dug');
      seen.push(topSource(b, s.hook.sources, 'vial')!.shape);
    }
    expect(seen).toEqual(['phial', 'phial', 'vial', 'bulb', 'bulb', 'thistle', 'phial']);
    takeSource(b, s.hook.sources, 'vial');
    const first = inHand(b, s)!.source;
    digSource(b, s.hook.sources, 'vial');
    expect(inHand(b, s)!.source).not.toBe(first);
    expect(sourceBin(b, s.hook.sources, 'vial').map((v) => v.id)).toContain(first);
  });

  it('a source dropped on a tool that takes it is filled to the top with its energy and waits there to be taken', () => {
    const { s } = dealt();
    const b = newBench();
    takeSource(b, s.hook.sources, 'vial', sourceBin(b, s.hook.sources, 'vial').find((v) => v.shape === 'thistle')!.id);
    const id = inHand(b, s)!.source!;
    expect(dropOnTool(b, s.hook.sources, 'bellows')).toBe('filled');
    expect(b.hand).toBeNull();
    expect(b.tools.bellows).toEqual({ thing: 'vial', source: id });
    expect(b.fills).toEqual([{ source: id, energy: 'pneuma' }]);
    expect(asSource(b, s.hook.sources, { thing: 'vial', source: id })).toMatchObject({ energy: 'pneuma', level: VIAL_SHAPES.thistle.holds });
    // The state is not touched: the fill is the page's until sent.
    expect(s.hook.sources.find((x) => x.id === id)!.level).toBe(0);
    expect(sourceBin(b, s.hook.sources, 'vial').map((v) => v.id)).not.toContain(id);
    // Something waits there already; taken, it is full.
    takeSource(b, s.hook.sources, 'vial');
    expect(dropOnTool(b, s.hook.sources, 'bellows')).toBe('busy');
    expect(takeFromTool(b, 'bellows')).toBe(true);
    expect(b.hand).toMatchObject({ is: 'thing', thing: 'vial', source: id });
    expect(dropOnTool(b, s.hook.sources, 'bellows')).toBe('full');
    // A pack at the dynamo.
    takeSource(b, s.hook.sources, 'pack');
    expect(dropOnTool(b, s.hook.sources, 'dynamo')).toBe('filled');
    expect(asSource(b, s.hook.sources, b.tools.dynamo!)!.level).toBe(OUTSIDE.pack.holds);
  });

  it('a tool refuses what it can’t fill: a pack or the grip anywhere but the dynamo, a vial at the dynamo, a vial holding another energy', () => {
    const { s } = dealt();
    const b = newBench();
    takeSource(b, s.hook.sources, 'pack');
    expect(dropOnTool(b, s.hook.sources, 'burner')).toBe('notThisTool');
    takeThing(b, 'grip');
    expect(dropOnTool(b, s.hook.sources, 'bellows')).toBe('notThisTool');
    takeSource(b, s.hook.sources, 'vial');
    expect(dropOnTool(b, s.hook.sources, 'dynamo')).toBe('notThisTool');
    const od = vialOf(s, 'vial', 'od', 2);
    takeSource(b, s.hook.sources, 'vial', od);
    expect(dropOnTool(b, s.hook.sources, 'burner')).toBe('holdsOther');
    // Refused, each goes back where it came from, and nothing was filled.
    expect(b.hand).toBeNull();
    expect(b.fills).toEqual([]);
    expect(b.tools).toEqual({});
    expect(sourceBin(b, s.hook.sources, 'vial').map((v) => v.id)).toContain(od);
    expect(thingLeft(b, 'grip')).toBe(1);
    // Lifted off a mount and refused, a source goes home.
    takeSource(b, s.hook.sources, 'vial', od);
    dropOnMount(b, mount('N', 1, 0));
    liftMount(b, mount('N', 1, 0));
    expect(dropOnTool(b, s.hook.sources, 'bellows')).toBe('holdsOther');
    expect(b.build.fitted).toEqual([{ mount: mount('N', 1, 0), thing: 'vial', source: od }]);
  });

  it('a source keeps its level on another mount and back on the shelf; the grip’s cell too, until it goes back to the stock, flat', () => {
    const { s } = dealt();
    const b = newBench();
    const od = vialOf(s, 'bulb', 'od', 5);
    takeSource(b, s.hook.sources, 'vial', od);
    dropOnMount(b, mount('N', 1, 0));
    liftMount(b, mount('N', 1, 0));
    expect(inHand(b, s)).toMatchObject({ energy: 'od', level: 5 });
    dropOnMount(b, mount('S', 3, 2));
    expect(sourcesOn(b.build, s.hook.sources)).toMatchObject([{ mount: mount('S', 3, 2), source: od, energy: 'od', level: 5 }]);
    liftMount(b, mount('S', 3, 2));
    putBack(b);
    expect(asSource(b, s.hook.sources, { thing: 'vial', source: od })).toMatchObject({ energy: 'od', level: 5 });
    // The grip: charged at the dynamo, it keeps its charge from mount to mount.
    takeThing(b, 'grip');
    expect(inHand(b, s)!.level).toBe(0);
    dropOnTool(b, s.hook.sources, 'dynamo');
    takeFromTool(b, 'dynamo');
    dropOnMount(b, mount('S', 1, 2));
    const grip = () => sourcesOn(live(b, s.hook.sources).build, s.hook.sources).find((x) => x.thing === 'grip');
    expect(grip()!.level).toBe(OUTSIDE.grip.holds);
    liftMount(b, mount('S', 1, 2));
    dropOnMount(b, mount('S', 5, 2));
    expect(grip()).toMatchObject({ mount: mount('S', 5, 2), level: OUTSIDE.grip.holds });
    liftMount(b, mount('S', 5, 2));
    putBack(b);
    expect(b.fills).toEqual([]);
    takeThing(b, 'grip');
    expect(inHand(b, s)!.level).toBe(0);
  });
});

describe('the benchtop: a device opened again', () => {
  /** Device 1 lying on the bench, built as `rayBuild` builds it, its pack drained to 3. */
  function opened() {
    const { s } = dealt();
    const d = madeDevice(s, { n: 1, core: A, mods: [], where: 'bench', at: null, dial: 1 });
    const pack = d.build.fitted.find((f) => f.thing === 'pack')!.source!;
    s.hook.sources[pack - 1]!.level = 3;
    const b = openDevice(d, s.hook.pieces, s.hook.sources);
    return { s, d, b, pack, held: piecesFor(b, s.hook.pieces) };
  }

  it('lays out its build as built, its pieces the bench’s to use, its sources at their levels', () => {
    const { s, d, b, pack, held } = opened();
    expect(b.build).toEqual(d.build);
    expect(b.device).toBe(1);
    for (const p of d.build.placed) expect(held.map((x) => x.id)).toContain(p.piece);
    expect(sourcesOn(live(b, s.hook.sources).build, s.hook.sources)).toMatchObject([
      { thing: 'grip', level: 0 },
      { thing: 'pack', source: pack, level: 3 },
    ]);
    // Its pack lifted off goes to the shelf keeping its level; its core lifted out, to its bin.
    liftMount(b, d.build.fitted.find((f) => f.thing === 'pack')!.mount);
    putBack(b);
    expect(sourceBin(b, s.hook.sources, 'pack').find((x) => x.id === pack)!.level).toBe(3);
    liftAt(b, held, 0, 1);
    putBack(b);
    expect(binOf(b, held, A).map((p) => p.id)).toContain(d.build.placed[0]!.piece);
  });

  it('closed with nothing changed and nothing filled sends nothing; put away, nothing', () => {
    const { s, b, held } = opened();
    expect(closeCase(b, held, s.hook.sources)).toBe('unchanged');
    // Lifted and put back where it was is no change.
    liftAt(b, held, 0, 1);
    dropAt(b, held, 0, 1);
    expect(closeCase(b, held, s.hook.sources)).toBe('unchanged');
    expect(putAway(b)).toBeNull();
  });

  it('closed changed sends one build with its number and the fills; the work is the things moved and the measures filled', () => {
    const { s, d, b, pack, held } = opened();
    const trigger = d.build.fitted.find((f) => f.thing === 'trigger')!;
    liftMount(b, trigger.mount);
    dropOnMount(b, mount('S', 5, 2));
    liftMount(b, d.build.fitted.find((f) => f.thing === 'pack')!.mount);
    dropOnTool(b, s.hook.sources, 'dynamo');
    takeFromTool(b, 'dynamo');
    dropOnMount(b, mount('W', 0, 1));
    const sent = closeCase(b, held, s.hook.sources);
    expect(sent).toEqual({ c: 'build', build: b.build, device: 1, fills: [{ source: pack, energy: 'galvanic' }] });
    expect(workOf(b, s.hook.sources)).toEqual({ ticks: BENCH.thingTicks + 5 * BENCH.fillTicks, things: 1, filled: 0, charged: 5 });
  });

  it('already cost what it makes with every source full: its pack drained flat, it needs no parts closed again', () => {
    const { s, b, pack, held } = opened();
    s.hook.sources[pack - 1]!.level = 0;
    expect(flowOf(b.build, held, s.hook.sources).makes.rays).toBe(0);
    expect(partsNeed(b, held, s.hook.sources)).toBe(0);
    const again = openDevice(s.hook.devices[0]!, s.hook.pieces, s.hook.sources);
    expect(again.paid).toBe(FORMS.ray.parts);
  });

  it('put away sends only the fills made, its own grip’s too, never the arrangement', () => {
    const { s, d, b, pack } = opened();
    for (const thing of ['pack', 'grip'] as const) {
      const at = d.build.fitted.find((f) => f.thing === thing)!.mount;
      liftMount(b, at);
      expect(dropOnTool(b, s.hook.sources, 'dynamo')).toBe('filled');
      takeFromTool(b, 'dynamo');
      dropOnMount(b, at);
    }
    expect(putAway(b)).toEqual({ c: 'fill', fills: [{ source: pack, energy: 'galvanic' }, { grip: true }], device: 1 });
  });
});

describe('the benchtop: closing', () => {
  it('is refused while the case’s rules name anything, and then hands on exactly what is laid out', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const full = rayBuild(s, A, [M]);
    const b = newBench();
    expect(closeCase(b, held, s.hook.sources)).toBeNull();
    // Laid out by hand, the trigger left off: refused.
    for (const p of full.placed) {
      const kind = held.find((x) => x.id === p.piece)!.kind;
      while (topOf(b, held, kind)!.id !== p.piece) dig(b, held, kind);
      takeFromBin(b, held, kind);
      expect(dropAt(b, held, p.x, p.y)).toBe('placed');
    }
    for (const c of full.laid) {
      takeConduit(b, c.conduit);
      expect(dropAt(b, held, c.x, c.y)).toBe('placed');
    }
    for (const f of full.fitted.filter((x) => x.thing !== 'trigger')) {
      if (f.source !== undefined) takeSource(b, s.hook.sources, 'pack', f.source);
      else takeThing(b, f.thing);
      expect(dropOnMount(b, f.mount)).toBe('fitted');
    }
    expect(closeProblems(b.build, held, s.hook.sources)).toEqual(['noTrigger']);
    expect(closeCase(b, held, s.hook.sources)).toBeNull();
    const t = full.fitted.find((x) => x.thing === 'trigger')!;
    takeThing(b, 'trigger');
    dropOnMount(b, t.mount);
    const sent = closeCase(b, held, s.hook.sources);
    expect(sent).toEqual({ c: 'build', build: b.build });
    if (sent === null || sent === 'unchanged') throw new Error('not closed');
    expect(sent.build).not.toBe(b.build);
    expect(closeProblems(sent.build, held, s.hook.sources)).toEqual([]);
  });

  it('costs what it would make with every source full, never what it makes at the levels now', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const build = rayBuild(s, A);
    s.hook.sources[build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!.level = 0;
    const b = newBench();
    layOut(b, build);
    expect(flowOf(build, held, s.hook.sources).makes.rays).toBe(0);
    expect(fullMakes(build, held, s.hook.sources)).toEqual({ rays: 1, emitters: 0 });
    expect(partsNeed(b, held, s.hook.sources)).toBe(FORMS.ray.parts);
  });

  it('an empty vial counts full of its line’s energy, as the sim costs it', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const build = rayBuild(s, A);
    const empty: Build = { ...build, fitted: build.fitted.map((f) => (f.thing === 'pack' ? { mount: f.mount, thing: 'vial', source: vialOf(s, 'vial') } : f)) };
    expect(flowOf(empty, held, s.hook.sources).makes.rays).toBe(0);
    expect(fullMakes(empty, held, s.hook.sources)).toEqual({ rays: 1, emitters: 0 });
  });

  it('an arrangement laid out whole (the dev hook) is what closing hands on', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const full = rayBuild(s, A);
    const b = newBench();
    layOut(b, full);
    expect(closeCase(b, held, s.hook.sources)).toEqual({ c: 'build', build: full });
  });

  it('a new arrangement closed sends its fills with it, the grip’s only while the grip is on the case; levels are never sent', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const b = newBench();
    layOut(b, rayBuild(s, A));
    const phial = vialOf(s, 'phial');
    takeSource(b, s.hook.sources, 'vial', phial);
    expect(dropOnTool(b, s.hook.sources, 'lodestone')).toBe('filled');
    const grip = b.build.fitted.find((f) => f.thing === 'grip')!;
    liftMount(b, grip.mount);
    expect(dropOnTool(b, s.hook.sources, 'dynamo')).toBe('filled');
    // The grip waits on the dynamo: the case wants it before it closes.
    expect(closeCase(b, held, s.hook.sources)).toBeNull();
    takeFromTool(b, 'dynamo');
    dropOnMount(b, grip.mount);
    const sent = closeCase(b, held, s.hook.sources);
    expect(sent).toMatchObject({ c: 'build', fills: [{ source: phial, energy: 'od' }, { grip: true }] });
    if (sent === null || sent === 'unchanged') throw new Error('not closed');
    expect(sent.device).toBeUndefined();
    expect(sent.build.fitted.some((f) => f.level !== undefined)).toBe(false);
    // Shown filled before it is sent.
    expect(sourcesOn(live(b, s.hook.sources).build, s.hook.sources).find((x) => x.thing === 'grip')!.level).toBe(OUTSIDE.grip.holds);
  });

  it('a new arrangement put away sends the fills made by themselves, and keeps its grip’s charge on the page', () => {
    const { s } = dealt();
    const b = newBench();
    expect(putAway(b)).toBeNull();
    layOut(b, rayBuild(s, A));
    const phial = vialOf(s, 'phial');
    takeSource(b, s.hook.sources, 'vial', phial);
    dropOnTool(b, s.hook.sources, 'burner');
    liftMount(b, b.build.fitted.find((f) => f.thing === 'grip')!.mount);
    dropOnTool(b, s.hook.sources, 'dynamo');
    const build = structuredClone(b.build);
    expect(putAway(b)).toEqual({ c: 'fill', fills: [{ source: phial, energy: 'caloric' }] });
    expect(b.build).toEqual(build);
    expect(b.fills).toEqual([{ grip: true }]);
    expect(putAway(b)).toBeNull();
  });
});

describe('the slip', () => {
  it('says what strikes, where the charge comes out, what it makes, and what is missing; never what anything does', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const build = rayBuild(s, A, [M]);
    const say = (b: typeof build) => slipLines(b, held, flowOf(b, held, s.hook.sources), closeProblems(b, held, s.hook.sources), costFor(s)).join(' ');
    const ready = say(build);
    expect(ready).toContain(TEXT['bench.energy.galvanic']!);
    expect(ready).toContain('ray');
    const noTrigger = say({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'trigger') });
    expect(noTrigger).toContain(TEXT['bench.problem.noTrigger']!);
    for (const word of ['growth', 'shrink', 'amplify', 'amount', 'holds', 'reach', 'lasts', 'step', 'effect']) expect(ready.toLowerCase()).not.toContain(word);
  });

  /**
   * A line of two inlets: a source on the ray's back mount into a tee, one way to a core piece's inlet of `energy`
   * beside it, the other to another's below.
   */
  function twoInlets(energy: EnergyId, source: (s: GameState) => number) {
    const { s } = dealt();
    const piece = (side: Side): Piece => ({
      id: s.hook.pieces.length + 1,
      kind: A,
      shape: 'one',
      fittings: [
        { x: 0, y: 0, side, type: energy, dir: 'in' },
        { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
      ],
      device: null,
      ruined: false,
    });
    const right = piece('W');
    s.hook.pieces.push(right);
    const below = piece('N');
    s.hook.pieces.push(below);
    const id = source(s);
    const thing = s.hook.sources[id - 1]!.thing;
    const build: Build = {
      case: 'ray',
      placed: [
        { piece: right.id, x: 1, y: 1, r: 0 },
        { piece: below.id, x: 0, y: 2, r: 0 },
      ],
      laid: [{ conduit: 'tee', x: 0, y: 1, r: 0 }],
      fitted: [{ mount: mount('W', 0, 1), thing, source: id }],
    };
    return sourceLines(build, s.hook.pieces, s.hook.sources, 1);
  }

  it('says what a line gives each inlet at dials 1 to 3 and the uses it holds at the dial', () => {
    const pack = (s: GameState) => {
      const p = giveSource(s, 'pack');
      p.level = OUTSIDE.pack.holds;
      return p.id;
    };
    expect(twoInlets('galvanic', pack)).toEqual(['The battery pack on the back gives each of 2 inlets 1 measure at dial 1, 2 at dial 2, 3 at dial 3: 4 uses at dial 1.']);
    expect(twoInlets('pneuma', (s) => vialOf(s, 'thistle', 'pneuma', 6))).toEqual(['The thistle tube of pneuma on the back gives each of 2 inlets 1 measure at every dial: 3 uses at dial 1.']);
    const { s } = dealt();
    const build = rayBuild(s, A);
    expect(sourceLines(build, s.hook.pieces, s.hook.sources, 2)).toEqual(['The battery pack on the back gives its inlet 1 measure at dial 1, 2 at dial 2, 3 at dial 3: 4 uses at dial 2.']);
  });

  it('names a line whose inlets get nothing, and a source that is empty', () => {
    expect(twoInlets('pneuma', (s) => vialOf(s, 'phial', 'pneuma', 4))).toEqual([
      'The phial of pneuma on the back gives each of 2 inlets nothing: what comes through, shared among them, is less than a measure each.',
    ]);
    expect(twoInlets('galvanic', (s) => giveSource(s, 'pack').id)).toEqual(['The battery pack on the back is empty and feeds nothing.']);
    // The grip's cell flat, where it feeds an inlet; a grip that is only a handle is not named.
    const { s } = dealt();
    const build = rayBuild(s, A);
    expect(sourceLines(build, s.hook.pieces, s.hook.sources, 1).join(' ')).not.toContain(TEXT['bench.src.grip']!);
  });

  it('its last line says what is missing to close, or that it may be', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const build = rayBuild(s, A);
    const said = (x: Build) => slipLines(x, held, flowOf(x, held, s.hook.sources), closeProblems(x, held, s.hook.sources), costFor(s)).at(-1);
    expect(said(build)).toBe(TEXT['bench.slip.ready']);
    expect(said({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'trigger') })).toContain(TEXT['bench.problem.noTrigger']!);
  });
});

describe('the sheet', () => {
  it('says the work once closed: the things put in, measures filled and charged, as the sim counts them', () => {
    const { s } = dealt();
    const b = newBench();
    layOut(b, rayBuild(s, A));
    takeSource(b, s.hook.sources, 'vial', vialOf(s, 'phial'));
    dropOnTool(b, s.hook.sources, 'lodestone');
    const grip = b.build.fitted.find((f) => f.thing === 'grip')!.mount;
    liftMount(b, grip);
    dropOnTool(b, s.hook.sources, 'dynamo');
    takeFromTool(b, 'dynamo');
    dropOnMount(b, grip);
    const work = workOf(b, s.hook.sources);
    const ticks = workTicks(null, b.build, fillMeasures(b.build, s.hook.sources, b.fills));
    expect(work).toEqual({ ticks, things: 11, filled: VIAL_SHAPES.phial.holds, charged: OUTSIDE.grip.holds });
    const line = workLine(work, false);
    expect(line).toContain(timeLeft(ticks));
    expect(line).toContain('11 things');
    expect(line).toContain(`${VIAL_SHAPES.phial.holds} measures filled`);
    expect(line).toContain(`${OUTSIDE.grip.holds} measures charged`);
  });

  it('the od tool is the cradle in game text, never the lodestone', () => {
    expect(TEXT['bench.tool.lodestone']).toBe('cradle');
    for (const [k, v] of Object.entries(TEXT)) if (k.startsWith('bench.')) expect(v.toLowerCase()).not.toContain('lodestone');
  });
});
