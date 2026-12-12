// The benchtop's arrangement (SPEC 10.1), with no DOM: the case chosen, the pieces placed and turned, the conduit laid,
// the things screwed on, what is in the hand, and how far each bin has been dug. The page's until the case is closed:
// nothing here reaches the sim, and closing hands on the whole arrangement for one `build` command. Whether it may
// close is the case's own rules (sim/hook/flow.ts `closeProblems`), never a copy of them here.
//
// `held` is always the pieces in the stores (sim/hook/pieces.ts `heldPieces`); a bin is the held pieces of a kind not
// in the case or the hand, in id order, and its top is the one digging has come to. A piece taken from a bin, or
// lifted out of the case, is in the hand until dropped: in the case where it fits, else home where it was lifted from,
// else back in its bin. A thing goes only on a bare mount of a wall it suits; conduit and things no more than one case
// takes (content/bench.ts `CONDUIT`, `OUTSIDE`).

import { CASES, CONDUIT, mountsOf, OUTSIDE, type CaseId, type ConduitId, type Mount, type OutsideId, type Turn } from '../../content/bench.ts';
import { closeProblems } from '../../sim/hook/flow.ts';
import { turnedCells } from '../../sim/hook/pieces.ts';
import type { Build, Piece } from '../../sim/hook/types.ts';

/** Where a piece or a length of conduit lay before it was lifted. */
interface Spot {
  x: number;
  y: number;
  r: Turn;
}

/** What is in the hand. */
export type Held =
  | { is: 'piece'; piece: number; r: Turn; home: Spot | null }
  | { is: 'conduit'; conduit: ConduitId; r: Turn; home: Spot | null }
  | { is: 'thing'; thing: OutsideId };

export interface Bench {
  build: Build;
  hand: Held | null;
  /** How far each bin has been dug, by kind. */
  dug: Record<string, number>;
}

export function newBench(caseId: CaseId = 'ray'): Bench {
  return { build: { case: caseId, placed: [], laid: [], fitted: [] }, hand: null, dug: {} };
}

const pieceOf = (held: readonly Piece[], id: number) => held.find((p) => p.id === id);
const turn = (r: Turn): Turn => ((r + 1) % 4) as Turn;

/** The pieces of a kind lying in its bin: held, not in the case, not in the hand. */
export function binOf(b: Bench, held: readonly Piece[], kind: string): Piece[] {
  return held.filter((p) => p.kind === kind && !b.build.placed.some((q) => q.piece === p.id) && !(b.hand?.is === 'piece' && b.hand.piece === p.id));
}

/** The piece on top of a kind's bin, or null if it is empty. */
export function topOf(b: Bench, held: readonly Piece[], kind: string): Piece | null {
  const bin = binOf(b, held, kind);
  return bin.length ? bin[(b.dug[kind] ?? 0) % bin.length]! : null;
}

/**
 * Dig in a kind's bin for another piece. With a piece of the kind in the hand, it goes back and the next comes out;
 * else the next comes to the top. `last`: there is no other; `empty`: there is none.
 */
export function dig(b: Bench, held: readonly Piece[], kind: string): 'dug' | 'last' | 'empty' {
  const bin = binOf(b, held, kind);
  const h = b.hand;
  if (h?.is === 'piece' && pieceOf(held, h.piece)?.kind === kind) {
    if (!bin.length) return 'last';
    b.hand = { is: 'piece', piece: (bin.find((p) => p.id > h.piece) ?? bin[0]!).id, r: 0, home: null };
    return 'dug';
  }
  if (bin.length < 2) return bin.length ? 'last' : 'empty';
  b.dug[kind] = ((b.dug[kind] ?? 0) + 1) % bin.length;
  return 'dug';
}

/** How many more lengths of a conduit, or of a thing, the case would take (the hand's counted as used). */
export function conduitLeft(b: Bench, c: ConduitId): number {
  return CONDUIT[c].most - b.build.laid.filter((x) => x.conduit === c).length - (b.hand?.is === 'conduit' && b.hand.conduit === c ? 1 : 0);
}
export function thingLeft(b: Bench, t: OutsideId): number {
  return OUTSIDE[t].most - b.build.fitted.filter((x) => x.thing === t).length - (b.hand?.is === 'thing' && b.hand.thing === t ? 1 : 0);
}

/** Take the top piece of a kind's bin into the hand. */
export function takeFromBin(b: Bench, held: readonly Piece[], kind: string): boolean {
  const top = b.hand ? null : topOf(b, held, kind);
  if (!top) return false;
  b.hand = { is: 'piece', piece: top.id, r: 0, home: null };
  return true;
}

export function takeConduit(b: Bench, c: ConduitId): boolean {
  if (b.hand || conduitLeft(b, c) < 1) return false;
  b.hand = { is: 'conduit', conduit: c, r: 0, home: null };
  return true;
}

export function takeThing(b: Bench, t: OutsideId): boolean {
  if (b.hand || thingLeft(b, t) < 1) return false;
  b.hand = { is: 'thing', thing: t };
  return true;
}

/** The cells a piece or a length of conduit takes, turned `r`, at (x, y). */
function cellsAt(held: readonly Piece[], what: { piece: number } | { conduit: ConduitId }, x: number, y: number, r: Turn): [number, number][] {
  if ('conduit' in what) return [[x, y]];
  const p = pieceOf(held, what.piece);
  return p ? turnedCells(p.shape, r).map(([a, c]) => [a + x, c + y]) : [];
}

/** What lies in the case at a cell: the index of a placed piece or of a length of conduit laid. */
type At = { placed: number } | { laid: number };
const same = (a: At, c: At) => ('placed' in a ? 'placed' in c && a.placed === c.placed : 'laid' in c && a.laid === c.laid);

function at(b: Bench, held: readonly Piece[], x: number, y: number): At | null {
  const placed = b.build.placed.findIndex((p) => cellsAt(held, p, p.x, p.y, p.r).some(([a, c]) => a === x && c === y));
  if (placed >= 0) return { placed };
  const laid = b.build.laid.findIndex((c) => c.x === x && c.y === y);
  return laid >= 0 ? { laid } : null;
}

/** Do these cells lie in the case, clear of everything but what is at `skip`? */
function clear(b: Bench, held: readonly Piece[], cells: [number, number][], skip: At | null = null): boolean {
  const { w, h } = CASES[b.build.case];
  return (
    cells.length > 0 &&
    cells.every(([x, y]) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const there = at(b, held, x, y);
      return !there || (skip !== null && same(there, skip));
    })
  );
}

/** What is at a cell of the case, if anything: for the screen to name and draw. */
export function pieceAt(b: Bench, held: readonly Piece[], x: number, y: number): Build['placed'][number] | Build['laid'][number] | null {
  const there = at(b, held, x, y);
  return there === null ? null : 'placed' in there ? b.build.placed[there.placed]! : b.build.laid[there.laid]!;
}

/** Lift what is at a cell of the case into the hand (it remembers where it lay). */
export function liftAt(b: Bench, held: readonly Piece[], x: number, y: number): boolean {
  const there = b.hand ? null : at(b, held, x, y);
  if (!there) return false;
  if ('placed' in there) {
    const [p] = b.build.placed.splice(there.placed, 1);
    b.hand = { is: 'piece', piece: p!.piece, r: p!.r, home: { x: p!.x, y: p!.y, r: p!.r } };
  } else {
    const [c] = b.build.laid.splice(there.laid, 1);
    b.hand = { is: 'conduit', conduit: c!.conduit, r: c!.r, home: { x: c!.x, y: c!.y, r: c!.r } };
  }
  return true;
}

/** Lift the thing on a mount into the hand. */
export function liftMount(b: Bench, mount: number): boolean {
  const i = b.hand ? -1 : b.build.fitted.findIndex((f) => f.mount === mount);
  if (i < 0) return false;
  const [f] = b.build.fitted.splice(i, 1);
  b.hand = { is: 'thing', thing: f!.thing };
  return true;
}

/** Turn what is in the hand a quarter clockwise (a thing screwed on doesn't turn). */
export function turnHand(b: Bench): void {
  if (b.hand && b.hand.is !== 'thing') b.hand.r = turn(b.hand.r);
}

/** Turn what is at a cell of the case a quarter clockwise, where there is room for it turned. */
export function turnAt(b: Bench, held: readonly Piece[], x: number, y: number): 'turned' | 'noRoom' | null {
  const there = at(b, held, x, y);
  if (!there) return null;
  const p = 'placed' in there ? b.build.placed[there.placed]! : b.build.laid[there.laid]!;
  const r = turn(p.r);
  if (!clear(b, held, cellsAt(held, p, p.x, p.y, r), there)) return 'noRoom';
  p.r = r;
  return 'turned';
}

/**
 * Drop the piece or conduit in the hand with its turned cells' top left at (x, y) in the case. Where it fits it is
 * placed; else it goes home if it was lifted from the case, else back to its bin or the bench's stock.
 */
export function dropAt(b: Bench, held: readonly Piece[], x: number, y: number): 'placed' | 'home' | 'back' {
  const h = b.hand;
  if (!h || h.is === 'thing') return 'back';
  b.hand = null;
  const put = (s: Spot) => {
    if (h.is === 'piece') b.build.placed.push({ piece: h.piece, x: s.x, y: s.y, r: s.r });
    else b.build.laid.push({ conduit: h.conduit, x: s.x, y: s.y, r: s.r });
  };
  if (clear(b, held, cellsAt(held, h, x, y, h.r))) {
    put({ x, y, r: h.r });
    return 'placed';
  }
  if (h.home) {
    put(h.home);
    return 'home';
  }
  return 'back';
}

/** Would what is in the hand fit with its turned cells' top left at (x, y)? */
export function handFits(b: Bench, held: readonly Piece[], x: number, y: number): boolean {
  const h = b.hand;
  return !!h && h.is !== 'thing' && clear(b, held, cellsAt(held, h, x, y, h.r));
}

/** May this thing go on this mount: a bare one, of a wall it suits? */
export function suits(b: Bench, mount: number, thing: OutsideId): boolean {
  const m = mountsOf(b.build.case)[mount];
  return !!m && (OUTSIDE[thing].walls as readonly string[]).includes(m.side) && !b.build.fitted.some((f) => f.mount === mount);
}

/** Drop the thing in the hand on a mount: screwed on if it suits, else back to the bench's stock. */
export function dropOnMount(b: Bench, mount: number): 'fitted' | 'back' {
  const h = b.hand;
  if (!h || h.is !== 'thing') return 'back';
  b.hand = null;
  if (!suits(b, mount, h.thing)) return 'back';
  b.build.fitted.push({ mount, thing: h.thing });
  return 'fitted';
}

/** What is in the hand goes back to its bin or the bench's stock. */
export function putBack(b: Bench): void {
  b.hand = null;
}

/** The same mount on another case: the same wall, and the same column (top, bottom) or row (front); the back's one. */
function sameMount(a: Mount, c: Mount): boolean {
  return a.side === c.side && (a.side === 'W' || (a.side === 'E' ? a.y === c.y : a.x === c.x));
}

/** Change the case: what still fits in it stays where it was, the rest goes back. */
export function setCase(b: Bench, held: readonly Piece[], caseId: CaseId): void {
  const was = mountsOf(b.build.case);
  const now = mountsOf(caseId);
  const old = b.build;
  b.build = { case: caseId, placed: [], laid: [], fitted: [] };
  for (const p of old.placed) if (clear(b, held, cellsAt(held, p, p.x, p.y, p.r))) b.build.placed.push(p);
  for (const c of old.laid) if (clear(b, held, [[c.x, c.y]])) b.build.laid.push(c);
  for (const f of old.fitted) {
    const i = now.findIndex((m) => sameMount(was[f.mount]!, m));
    if (i >= 0) b.build.fitted.push({ mount: i, thing: f.thing });
  }
}

/** Forget pieces no longer held (put in a device, or ruined, since the bench was last out). */
export function tidy(b: Bench, held: readonly Piece[]): void {
  b.build.placed = b.build.placed.filter((p) => pieceOf(held, p.piece));
  if (b.hand?.is === 'piece' && !pieceOf(held, b.hand.piece)) b.hand = null;
}

/** Lay a whole arrangement out on the bench, as it is given (the dev hook). */
export function layOut(b: Bench, build: Build): void {
  b.build = structuredClone(build);
  b.hand = null;
}

/** The arrangement to send, a copy of what is laid out, if the case may be closed; else null. */
export function closeCase(b: Bench, held: readonly Piece[]): Build | null {
  return closeProblems(b.build, held).length ? null : structuredClone(b.build);
}
