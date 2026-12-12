// The benchtop's handling (ui/bench/arrange.ts, SPEC 10.1), with no DOM: pieces placed, turned, lifted out and put
// back; one that doesn't fit refused; digging in a bin; things only on a mount that suits them; conduit and things no
// more than a case takes; a change of case keeping what fits; and closing, refused while the case's own rules name
// anything, handing on exactly what is laid out. And what the slip says, which never names what an unknown does.

import { describe, expect, it } from 'vitest';
import { mountsOf, type Side } from '../src/content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS } from '../src/content/looks.ts';
import { TEXT } from '../src/content/text/index.ts';
import { closeProblems, flowOf } from '../src/sim/hook/flow.ts';
import { heldPieces } from '../src/sim/hook/pieces.ts';
import type { Piece } from '../src/sim/hook/types.ts';
import {
  binOf,
  closeCase,
  dig,
  dropAt,
  dropOnMount,
  layOut,
  liftAt,
  liftMount,
  newBench,
  putBack,
  setCase,
  takeConduit,
  takeFromBin,
  takeThing,
  thingLeft,
  tidy,
  topOf,
  turnAt,
  turnHand,
} from '../src/ui/bench/arrange.ts';
import { slipLines } from '../src/ui/bench/report.ts';
import { handDeal, rayBuild, testState } from './helpers.ts';

const A = CORE_LOOKS[0]!.id;
const M = MOD_LOOKS[0]!.id;
const MOUNTS = mountsOf('ray');
const mount = (side: Side, x: number, y: number) => MOUNTS.findIndex((m) => m.side === side && m.x === x && m.y === y);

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
    const b = newBench();
    takeThing(b, 'grip');
    expect(dropOnMount(b, mount('N', 1, 0))).toBe('back');
    expect(b.build.fitted).toEqual([]);
    takeThing(b, 'grip');
    expect(dropOnMount(b, mount('S', 1, 2))).toBe('fitted');
    takeThing(b, 'trigger');
    expect(dropOnMount(b, mount('S', 1, 2))).toBe('back');
    takeThing(b, 'pack');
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

  it('forgets a piece no longer held', () => {
    const { s, held } = dealt();
    const b = newBench();
    takeFromBin(b, held, A);
    const id = b.hand!.is === 'piece' ? b.hand!.piece : 0;
    dropAt(b, held, 0, 0);
    s.hook.pieces.find((p) => p.id === id)!.device = 1;
    tidy(b, heldPieces(s));
    expect(b.build.placed).toEqual([]);
  });
});

describe('the benchtop: closing', () => {
  it('is refused while the case’s rules name anything, and then hands on exactly what is laid out', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const full = rayBuild(s, A, [M]);
    const b = newBench();
    expect(closeCase(b, held)).toBeNull();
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
      takeThing(b, f.thing);
      expect(dropOnMount(b, f.mount)).toBe('fitted');
    }
    expect(closeProblems(b.build, held)).toEqual(['noTrigger']);
    expect(closeCase(b, held)).toBeNull();
    const t = full.fitted.find((x) => x.thing === 'trigger')!;
    takeThing(b, 'trigger');
    dropOnMount(b, t.mount);
    const sent = closeCase(b, held);
    expect(sent).toEqual(b.build);
    expect(sent).not.toBe(b.build);
    expect(closeProblems(sent!, held)).toEqual([]);
  });

  it('an arrangement laid out whole (the dev hook) is what closing hands on', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const full = rayBuild(s, A);
    const b = newBench();
    layOut(b, full);
    expect(closeCase(b, held)).toEqual(full);
  });
});

describe('the slip', () => {
  it('says what strikes, where the charge comes out, what it makes, and what is missing; never what anything does', () => {
    const { s } = dealt();
    const held = heldPieces(s);
    const build = rayBuild(s, A, [M]);
    const say = (b: typeof build) => slipLines(b, held, flowOf(b, held), closeProblems(b, held), s.hook.parts).join(' ');
    const ready = say(build);
    expect(ready).toContain(TEXT['bench.energy.galvanic']!);
    expect(ready).toContain('ray');
    const noTrigger = say({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'trigger') });
    expect(noTrigger).toContain(TEXT['bench.problem.noTrigger']!);
    for (const word of ['growth', 'shrink', 'amplify', 'amount', 'holds', 'reach', 'lasts', 'step', 'effect']) expect(ready.toLowerCase()).not.toContain(word);
  });
});
