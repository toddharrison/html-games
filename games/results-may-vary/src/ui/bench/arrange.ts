// The benchtop's arrangement (SPEC 10.1), with no DOM: the case chosen, the pieces placed (turned and flipped), the
// conduit laid, the things screwed on, what is in the hand, how far each bin has been dug, what waits on each tool,
// and the fills made there. The page's until it is sent: closing hands on the whole arrangement and its fills for one
// `build` command, putting it away the fills alone for one `fill`. Whether it may close is the case's own rules
// (sim/hook/flow.ts `closeProblems`), never a copy of them here; what a tool takes is lines.ts `toolTakes`.
//
// `held` is always the pieces the bench may use: those in the stores (sim/hook/pieces.ts `heldPieces`), and a device
// opened again's own (`piecesFor`). A bin is the held pieces of a kind not in the case or the hand, in id order, and
// its top is the one digging has come to. A piece taken from a bin, or lifted out of the case, is in the hand until
// dropped: in the case where it fits, else home where it was lifted from, else back in its bin. Sources (vials, battery
// packs) lie in bins of their own the same way, each kept with what it holds; the grip, the trigger, barrels, and the
// dish are the bench's stock. A thing goes only on a bare mount of a wall it suits; conduit and things no more than
// one case takes (content/bench.ts `CONDUIT`, `OUTSIDE`).
//
// Fills: a source dropped on a tool that takes it is filled to the top there and waits on the tool. Until sent, a fill
// is the page's, shown by applying the fills (`live`) to what is drawn, flowed, and said. The grip's cell keeps its
// level wherever it goes on the bench (its entry's, the hand's, or the tool's `level`, as it came; charged when the
// fills hold `{ grip: true }`), and is flat again when it goes back to the stock.

import { BENCH, CASE_IDS, CONDUIT, inCase, mountsOf, OUTSIDE, TOOLS, VIAL_SHAPE_IDS, type CaseId, type ConduitId, type Mount, type OutsideId, type ToolId, type Turn } from '../../content/bench.ts';
import type { Command } from '../../sim/commands.ts';
import { closeProblems, partsFor } from '../../sim/hook/flow.ts';
import { applyFills, fillMeasures, makesFull, sameBuild, toolTakes, workTicks } from '../../sim/hook/lines.ts';
import { fittedSource, flipped, turnedCells, type FittedSource } from '../../sim/hook/pieces.ts';
import type { Build, Device, Fill, Piece, Source } from '../../sim/hook/types.ts';

/** Where a piece or a length of conduit lay before it was lifted. */
interface Spot {
  x: number;
  y: number;
  r: Turn;
  flip: boolean;
}

/** A source on the bench: a vial or a pack by its id, or the grip with its cell's level as it came (absent: flat). */
type SourceThing = { thing: 'vial' | 'pack'; source: number } | { thing: 'grip'; level?: number };

/** What is in the hand; a thing remembers the mount it was lifted from. */
export type Held =
  | { is: 'piece'; piece: number; r: Turn; flip: boolean; home: Spot | null }
  | { is: 'conduit'; conduit: ConduitId; r: Turn; flip: boolean; home: Spot | null }
  | { is: 'thing'; thing: OutsideId; source?: number; level?: number; home: number | null };

export interface Bench {
  build: Build;
  hand: Held | null;
  /** How far each bin has been dug, by kind (a source's bin by `source:vial`, `source:pack`). */
  dug: Record<string, number>;
  /** The fills made at the tools and not yet sent, in order. */
  fills: Fill[];
  /** What waits on each tool, filled. */
  tools: Partial<Record<ToolId, SourceThing>>;
  /** The device opened again, its build as it was, and the parts it already cost; null, null, 0 for a new one. */
  device: number | null;
  was: Build | null;
  paid: number;
}

export function newBench(caseId: CaseId = 'ray'): Bench {
  return { build: { case: caseId, placed: [], laid: [], fitted: [] }, hand: null, dug: {}, fills: [], tools: {}, device: null, was: null, paid: 0 };
}

export { makesFull as fullMakes };

/** A device opened again: laid out as it was built, lid off; what it already cost is what it makes with every source full. */
export function openDevice(d: Device, pieces: readonly Piece[], sources: readonly Source[]): Bench {
  return { ...newBench(d.build.case), build: structuredClone(d.build), device: d.n, was: structuredClone(d.build), paid: partsFor(makesFull(d.build, pieces, sources)) };
}

/** The pieces this bench may use, by id: those in the stores, and the opened device's own. */
export function piecesFor(b: Bench, pieces: readonly Piece[]): Piece[] {
  return pieces.filter((p) => !p.ruined && (p.device === null || (b.device !== null && p.device === b.device)));
}

const free = (b: Bench, x: Source) => x.device === null || (b.device !== null && x.device === b.device);
const pieceOf = (held: readonly Piece[], id: number) => held.find((p) => p.id === id);
const turn = (r: Turn): Turn => ((r + 1) % 4) as Turn;
const isGripFill = (f: Fill) => 'grip' in f;

/** The build and every source as they would be with the fills made (copies): what the bench draws, flows, and says. */
export function live(b: Bench, sources: readonly Source[]): { build: Build; sources: Source[] } {
  return applyFills(b.build, sources, b.fills);
}

/** A source in the hand or on a tool as it is now, fills made counted; null for what is not a source. */
export function asSource(b: Bench, sources: readonly Source[], w: { thing: OutsideId; source?: number; level?: number }): FittedSource | null {
  if (w.thing === 'grip') return fittedSource({ mount: 0, thing: 'grip', level: b.fills.some(isGripFill) ? OUTSIDE.grip.holds : (w.level ?? 0) }, []);
  if (w.source === undefined) return null;
  return fittedSource({ mount: 0, thing: w.thing, source: w.source }, live(b, sources).sources);
}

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
    b.hand = { is: 'piece', piece: (bin.find((p) => p.id > h.piece) ?? bin[0]!).id, r: 0, flip: false, home: null };
    return 'dug';
  }
  if (bin.length < 2) return bin.length ? 'last' : 'empty';
  b.dug[kind] = ((b.dug[kind] ?? 0) + 1) % bin.length;
  return 'dug';
}

/** Where a source is on the bench, if not in its bin: fitted, in the hand, or on a tool. */
const outOfBin = (b: Bench, id: number) =>
  b.build.fitted.some((f) => f.source === id) || (b.hand?.is === 'thing' && b.hand.source === id) || Object.values(b.tools).some((w) => 'source' in w && w.source === id);

/** The vials or the packs lying in their bin: free, not fitted, not in the hand or on a tool; vials by shape, then id. */
export function sourceBin(b: Bench, sources: readonly Source[], thing: 'vial' | 'pack'): Source[] {
  return sources.filter((x) => x.thing === thing && free(b, x) && !outOfBin(b, x.id)).sort(binOrder);
}

/** A bin's order: by shape (a vial's, in `VIAL_SHAPE_IDS` order), then id. */
const binOrder = (x: Source, y: Source) => (x.shape ? VIAL_SHAPE_IDS.indexOf(x.shape) : 0) - (y.shape ? VIAL_SHAPE_IDS.indexOf(y.shape) : 0) || x.id - y.id;

/** The source on top of its bin, or null if it is empty. */
export function topSource(b: Bench, sources: readonly Source[], thing: 'vial' | 'pack'): Source | null {
  const bin = sourceBin(b, sources, thing);
  return bin.length ? bin[(b.dug[`source:${thing}`] ?? 0) % bin.length]! : null;
}

/** Dig in the vials' or the packs' bin, as `dig` does in a piece's: the vials come up shape by shape. */
export function digSource(b: Bench, sources: readonly Source[], thing: 'vial' | 'pack'): 'dug' | 'last' | 'empty' {
  const bin = sourceBin(b, sources, thing);
  const h = b.hand;
  if (h?.is === 'thing' && h.thing === thing && h.source !== undefined) {
    if (!bin.length) return 'last';
    const next = bin.find((x) => binOrder(x, sources.find((y) => y.id === h.source)!) > 0) ?? bin[0]!;
    b.hand = { is: 'thing', thing, source: next.id, home: null };
    return 'dug';
  }
  if (bin.length < 2) return bin.length ? 'last' : 'empty';
  const k = `source:${thing}`;
  b.dug[k] = ((b.dug[k] ?? 0) + 1) % bin.length;
  return 'dug';
}

/** How many more lengths of a conduit, or of a thing, the case would take (the hand's and the tools' counted as used). */
export function conduitLeft(b: Bench, c: ConduitId): number {
  return CONDUIT[c].most - b.build.laid.filter((x) => x.conduit === c).length - (b.hand?.is === 'conduit' && b.hand.conduit === c ? 1 : 0);
}
export function thingLeft(b: Bench, t: OutsideId): number {
  const onTools = Object.values(b.tools).filter((w) => w.thing === t).length;
  return OUTSIDE[t].most - b.build.fitted.filter((x) => x.thing === t).length - (b.hand?.is === 'thing' && b.hand.thing === t ? 1 : 0) - onTools;
}

/** Take the top piece of a kind's bin into the hand. */
export function takeFromBin(b: Bench, held: readonly Piece[], kind: string): boolean {
  const top = b.hand ? null : topOf(b, held, kind);
  if (!top) return false;
  b.hand = { is: 'piece', piece: top.id, r: 0, flip: false, home: null };
  return true;
}

export function takeConduit(b: Bench, c: ConduitId): boolean {
  if (b.hand || conduitLeft(b, c) < 1) return false;
  b.hand = { is: 'conduit', conduit: c, r: 0, flip: false, home: null };
  return true;
}

/** Take one of the bench's stock (the grip, its cell flat; the trigger; a barrel; the dish). Sources come from their bins. */
export function takeThing(b: Bench, t: OutsideId): boolean {
  if (b.hand || OUTSIDE[t].source || thingLeft(b, t) < 1) return false;
  b.hand = { is: 'thing', thing: t, home: null };
  return true;
}

/** Take the top vial or pack of its bin into the hand, or the one named by `id` if it lies there. */
export function takeSource(b: Bench, sources: readonly Source[], thing: 'vial' | 'pack', id?: number): boolean {
  const bin = sourceBin(b, sources, thing);
  const src = b.hand ? null : id === undefined ? topSource(b, sources, thing) : bin.find((x) => x.id === id);
  if (!src) return false;
  b.hand = { is: 'thing', thing, source: src.id, home: null };
  return true;
}

/** The cells a piece or a length of conduit takes, flipped and turned, at (x, y). */
function cellsAt(held: readonly Piece[], what: { piece: number } | { conduit: ConduitId }, x: number, y: number, r: Turn, flip: boolean): [number, number][] {
  if ('conduit' in what) return [[x, y]];
  const p = pieceOf(held, what.piece);
  return p ? turnedCells(p.shape, r, flip).map(([a, c]) => [a + x, c + y]) : [];
}
const cellsOf = (held: readonly Piece[], p: Build['placed'][number] | Build['laid'][number]) => cellsAt(held, p, p.x, p.y, p.r, p.flip === true);

/** What lies in the case at a cell: the index of a placed piece or of a length of conduit laid. */
type At = { placed: number } | { laid: number };
const same = (a: At, c: At) => ('placed' in a ? 'placed' in c && a.placed === c.placed : 'laid' in c && a.laid === c.laid);

function at(b: Bench, held: readonly Piece[], x: number, y: number): At | null {
  const placed = b.build.placed.findIndex((p) => cellsOf(held, p).some(([a, c]) => a === x && c === y));
  if (placed >= 0) return { placed };
  const laid = b.build.laid.findIndex((c) => c.x === x && c.y === y);
  return laid >= 0 ? { laid } : null;
}

/** Do these cells lie in the case (its own cells, never a hole), clear of everything but what is at `skip`? */
function clear(b: Bench, held: readonly Piece[], cells: [number, number][], skip: At | null = null): boolean {
  return (
    cells.length > 0 &&
    cells.every(([x, y]) => {
      if (!inCase(b.build.case, x, y)) return false;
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
    const home = { x: p!.x, y: p!.y, r: p!.r, flip: p!.flip === true };
    b.hand = { is: 'piece', piece: p!.piece, r: home.r, flip: home.flip, home };
  } else {
    const [c] = b.build.laid.splice(there.laid, 1);
    const home = { x: c!.x, y: c!.y, r: c!.r, flip: c!.flip === true };
    b.hand = { is: 'conduit', conduit: c!.conduit, r: home.r, flip: home.flip, home };
  }
  return true;
}

/** Lift the thing on a mount into the hand, with its source or its cell's level; it remembers the mount. */
export function liftMount(b: Bench, mount: number): boolean {
  const i = b.hand ? -1 : b.build.fitted.findIndex((f) => f.mount === mount);
  if (i < 0) return false;
  const [f] = b.build.fitted.splice(i, 1);
  b.hand = { is: 'thing', thing: f!.thing, home: mount, ...(f!.source !== undefined && { source: f!.source }), ...(f!.level !== undefined && { level: f!.level }) };
  return true;
}

/** Turn what is in the hand a quarter clockwise (a thing screwed on doesn't turn). */
export function turnHand(b: Bench): void {
  if (b.hand && b.hand.is !== 'thing') b.hand.r = turn(b.hand.r);
}

/** Flip what is in the hand: left to right (`h`, F) or top to bottom (`v`, V). */
export function flipHand(b: Bench, axis: 'h' | 'v'): void {
  if (b.hand && b.hand.is !== 'thing') Object.assign(b.hand, flipped(b.hand.r, b.hand.flip, axis));
}

/** Set a placement's turn and flip (`flip` left out when not). */
function place(p: Build['placed'][number] | Build['laid'][number], r: Turn, flip: boolean): void {
  p.r = r;
  if (flip) p.flip = true;
  else delete p.flip;
}

/** Turn what is at a cell of the case a quarter clockwise, where there is room for it turned. */
export function turnAt(b: Bench, held: readonly Piece[], x: number, y: number): 'turned' | 'noRoom' | null {
  const there = at(b, held, x, y);
  if (!there) return null;
  const p = 'placed' in there ? b.build.placed[there.placed]! : b.build.laid[there.laid]!;
  const r = turn(p.r);
  if (!clear(b, held, cellsAt(held, p, p.x, p.y, r, p.flip === true), there)) return 'noRoom';
  place(p, r, p.flip === true);
  return 'turned';
}

/** Flip what is at a cell of the case (as `flipHand`), where there is room for it flipped. */
export function flipAt(b: Bench, held: readonly Piece[], x: number, y: number, axis: 'h' | 'v'): 'flipped' | 'noRoom' | null {
  const there = at(b, held, x, y);
  if (!there) return null;
  const p = 'placed' in there ? b.build.placed[there.placed]! : b.build.laid[there.laid]!;
  const f = flipped(p.r, p.flip === true, axis);
  if (!clear(b, held, cellsAt(held, p, p.x, p.y, f.r, f.flip), there)) return 'noRoom';
  place(p, f.r, f.flip);
  return 'flipped';
}

/**
 * Drop the piece or conduit in the hand with its placed cells' top left at (x, y) in the case. Where it fits it is
 * placed; else it goes home if it was lifted from the case, else back to its bin or the bench's stock.
 */
export function dropAt(b: Bench, held: readonly Piece[], x: number, y: number): 'placed' | 'home' | 'back' {
  const h = b.hand;
  if (!h || h.is === 'thing') return 'back';
  b.hand = null;
  const put = (s: Spot) => {
    const at = { x: s.x, y: s.y, r: s.r, ...(s.flip && { flip: true as const }) };
    if (h.is === 'piece') b.build.placed.push({ piece: h.piece, ...at });
    else b.build.laid.push({ conduit: h.conduit, ...at });
  };
  if (clear(b, held, cellsAt(held, h, x, y, h.r, h.flip))) {
    put({ x, y, r: h.r, flip: h.flip });
    return 'placed';
  }
  if (h.home) {
    put(h.home);
    return 'home';
  }
  return 'back';
}

/** Would what is in the hand fit with its placed cells' top left at (x, y)? */
export function handFits(b: Bench, held: readonly Piece[], x: number, y: number): boolean {
  const h = b.hand;
  return !!h && h.is !== 'thing' && clear(b, held, cellsAt(held, h, x, y, h.r, h.flip));
}

/** Is the case full of these things (as many fitted as one case takes)? */
export function caseFull(b: Bench, thing: OutsideId): boolean {
  return b.build.fitted.filter((f) => f.thing === thing).length >= OUTSIDE[thing].most;
}

/** May this thing go on this mount: a bare one, of a wall it suits, with room in the case for another of it? */
export function suits(b: Bench, mount: number, thing: OutsideId): boolean {
  const m = mountsOf(b.build.case)[mount];
  return !!m && (OUTSIDE[thing].walls as readonly string[]).includes(m.side) && !b.build.fitted.some((f) => f.mount === mount) && !caseFull(b, thing);
}

/** Screw the thing in the hand onto a mount (no check), with its source or its cell's level. */
function fit(b: Bench, h: Extract<Held, { is: 'thing' }>, mount: number): void {
  b.build.fitted.push({ mount, thing: h.thing, ...(h.source !== undefined && { source: h.source }), ...(h.level !== undefined && { level: h.level }) });
}

/** The thing in the hand goes home to its mount if it was lifted from one and may go there still, else back. */
function returnThing(b: Bench): 'home' | 'back' {
  const h = b.hand;
  if (h?.is === 'thing' && h.home !== null && suits(b, h.home, h.thing)) {
    b.hand = null;
    fit(b, h, h.home);
    return 'home';
  }
  putBack(b);
  return 'back';
}

/** Drop the thing in the hand on a mount: screwed on if it suits, else home to the mount it came from, else back. */
export function dropOnMount(b: Bench, mount: number): 'fitted' | 'home' | 'back' {
  const h = b.hand;
  if (!h || h.is !== 'thing') return 'back';
  if (!suits(b, mount, h.thing)) return returnThing(b);
  b.hand = null;
  fit(b, h, mount);
  return 'fitted';
}

/**
 * Drop the thing in the hand on a tool. A vial or a pack, or the grip, that the tool takes is filled to the top there
 * (the fill made, kept until sent) and waits on the tool; else it is refused (`toolTakes`'s reason, `busy` if
 * something waits there already, `notThisTool` for what is not a source) and goes home or back as a missed mount's
 * thing does.
 */
export function dropOnTool(b: Bench, sources: readonly Source[], tool: ToolId): 'filled' | 'notThisTool' | 'holdsOther' | 'full' | 'busy' {
  const h = b.hand;
  if (!h || h.is !== 'thing') return 'notThisTool';
  const thing = h.thing;
  const why = b.tools[tool] ? 'busy' : thing === 'vial' || thing === 'pack' || thing === 'grip' ? toolTakes(tool, thing, asSource(b, sources, h)) : 'notThisTool';
  if (why !== 'ok') {
    returnThing(b);
    return why;
  }
  b.hand = null;
  if (thing === 'grip') {
    b.tools[tool] = { thing, ...(h.level !== undefined && { level: h.level }) };
    b.fills.push({ grip: true });
  } else {
    b.tools[tool] = { thing: thing as 'vial' | 'pack', source: h.source! };
    b.fills.push({ source: h.source!, energy: TOOLS[tool].energy });
  }
  return 'filled';
}

/** Take what waits on a tool into the hand. */
export function takeFromTool(b: Bench, tool: ToolId): boolean {
  const w = b.tools[tool];
  if (b.hand || !w) return false;
  delete b.tools[tool];
  b.hand = { is: 'thing', thing: w.thing, home: null, ...('source' in w ? { source: w.source } : w.level !== undefined && { level: w.level }) };
  return true;
}

/** What is in the hand goes back to its bin or the bench's stock: a source keeping what it holds, the grip's cell flat. */
export function putBack(b: Bench): void {
  if (b.hand?.is === 'thing' && b.hand.thing === 'grip') b.fills = b.fills.filter((f) => !isGripFill(f));
  b.hand = null;
}

/** The same mount on another case: the same wall, and the same column (top, bottom) or row (front); the back's one. */
function sameMount(a: Mount, c: Mount): boolean {
  return a.side === c.side && (a.side === 'W' || (a.side === 'E' ? a.y === c.y : a.x === c.x));
}

/** Change the case: what still fits in it (its own cells) stays where it was, the rest goes back. */
export function setCase(b: Bench, held: readonly Piece[], caseId: CaseId): void {
  const was = mountsOf(b.build.case);
  const now = mountsOf(caseId);
  const old = b.build;
  b.build = { case: caseId, placed: [], laid: [], fitted: [] };
  for (const p of old.placed) if (clear(b, held, cellsOf(held, p))) b.build.placed.push(p);
  for (const c of old.laid) if (clear(b, held, [[c.x, c.y]])) b.build.laid.push(c);
  for (const f of old.fitted) {
    const i = now.findIndex((m, j) => sameMount(was[f.mount]!, m) && !b.build.fitted.some((g) => g.mount === j));
    if (i >= 0) b.build.fitted.push({ ...f, mount: i });
    else if (f.thing === 'grip') b.fills = b.fills.filter((x) => !isGripFill(x));
  }
}

/** ANOTHER CASE: the next of the six (`CASE_IDS`, round again after the last), keeping what fits. */
export function nextCase(b: Bench, held: readonly Piece[]): void {
  setCase(b, held, CASE_IDS[(CASE_IDS.indexOf(b.build.case) + 1) % CASE_IDS.length]!);
}

/** Forget pieces and sources no longer the bench's (put in a device, or ruined, since the bench was last out), and their fills. */
export function tidy(b: Bench, held: readonly Piece[], sources: readonly Source[]): void {
  const gone = (id: number | undefined) => id !== undefined && !sources.some((x) => x.id === id && free(b, x));
  b.build.placed = b.build.placed.filter((p) => pieceOf(held, p.piece));
  b.build.fitted = b.build.fitted.filter((f) => !gone(f.source));
  for (const [t, w] of Object.entries(b.tools)) if ('source' in w && gone(w.source)) delete b.tools[t as ToolId];
  b.fills = b.fills.filter((f) => 'grip' in f || !gone(f.source));
  if ((b.hand?.is === 'piece' && !pieceOf(held, b.hand.piece)) || (b.hand?.is === 'thing' && gone(b.hand.source))) b.hand = null;
}

/** Lay a whole arrangement out on the bench, as it is given (the dev hook). */
export function layOut(b: Bench, build: Build): void {
  b.build = structuredClone(build);
  b.hand = null;
}

/** The parts closing would spend: what it makes with every source full costs, less what an opened device already paid (never a refund). */
export function partsNeed(b: Bench, held: readonly Piece[], sources: readonly Source[]): number {
  const now = live(b, sources);
  return Math.max(0, partsFor(makesFull(now.build, held, now.sources)) - b.paid);
}

/** The fills closing sends: every source's made here, and the grip's cell's if the grip is on the case. */
const closingFills = (b: Bench) => b.fills.filter((f) => !isGripFill(f) || b.build.fitted.some((x) => x.thing === 'grip'));

/** The bench's work once closed, from what is laid out and filled: ticks, how many things added or moved, measures filled (vials) and charged (packs, the grip's cell). */
export function workOf(b: Bench, sources: readonly Source[]): { ticks: number; things: number; filled: number; charged: number } {
  const fills = closingFills(b);
  const filled = fillMeasures(b.build, sources, fills.filter((f) => 'source' in f && sources[f.source - 1]?.thing === 'vial'));
  const charged = fillMeasures(b.build, sources, fills) - filled;
  return { ticks: workTicks(b.was, b.build, filled + charged), things: workTicks(b.was, b.build, 0) / BENCH.thingTicks, filled, charged };
}

/**
 * Closing: the `build` to send (exactly what is laid out, levels left off, with the fills made and, for a device opened
 * again, its number), if the case may be closed with the fills made; `unchanged` for an opened device with nothing
 * changed and nothing filled (nothing is sent); else null.
 */
export function closeCase(b: Bench, held: readonly Piece[], sources: readonly Source[]): Extract<Command, { c: 'build' }> | 'unchanged' | null {
  const fills = closingFills(b);
  if (b.was && !fills.length && sameBuild(b.was, b.build)) return 'unchanged';
  const now = live(b, sources);
  if (closeProblems(now.build, held, now.sources).length) return null;
  const build: Build = { ...structuredClone(b.build), fitted: b.build.fitted.map(({ level: _level, ...f }) => f) };
  return { c: 'build', build, ...(b.device !== null && { device: b.device }), ...(fills.length > 0 && { fills: structuredClone(fills) }) };
}

/**
 * Putting it away: the `fill` to send (the fills made, by themselves; never the arrangement), or null if none. A new
 * arrangement keeps its grip's charge on the page (the grip is not a component, so it goes with the build when the
 * case is closed); an opened device's grip fill charges the device's own grip, if it has one not full.
 */
export function putAway(b: Bench): Extract<Command, { c: 'fill' }> | null {
  if (b.hand) putBack(b);
  const fills = b.fills.filter((f) => !isGripFill(f));
  const grip = b.was?.fitted.find((f) => f.thing === 'grip');
  if (b.device !== null && grip && (grip.level ?? 0) < OUTSIDE.grip.holds && b.fills.some(isGripFill)) fills.push({ grip: true });
  b.fills = b.fills.filter(isGripFill);
  return fills.length ? { c: 'fill', fills, ...(b.device !== null && { device: b.device }) } : null;
}
