// The router (SPEC 10.1): an arrangement found by search, for the bot and the scenes, so they build through the same
// `build` command as the bench, with the fills that top up its sources. Reads no laws (nor does anything it imports).
// Imitates proto/case-check.mjs: the first core put at each place and turn in turn; from each inlet wanted, conduit
// laid to a bare mount that suits a source of its energy (a free vial from the stores already holding that energy,
// else an empty one; for galvanic current a free battery pack, else the grip: one source a line); then the charge carried on, piece by piece, each put at a place and turn its charge inlet can
// be reached from the outlets before it (the first few such tried before going back): the modifiers in its way, and
// a second core it drives (fed as wanted); then the ends. For a join the second core goes anywhere it can be fed, and
// its charge (through its own modifiers) is brought into the first charge's way to the ends, the length of conduit
// it meets there swapped for a tee. More ends after the first: from another outlet of the last piece, else a tee in
// the way to the first end. Then a grip (for a barrel) and a trigger on bottom mounts nothing meets. The first
// arrangement that closes, feeds exactly what was wanted, and carries exactly the charges wanted to every end is the
// one.
//
// Cases: ray, long, and box in turn, or the one asked (any of the six). No flips and no copper: brass, as laid.
//
// Walls: in each case the search is made first with every end on the front wall (a device held and mounted the right
// way up), then with ends anywhere. Conduit goes by the shortest way to the mount it chooses, and a mount is chosen by
// its wall first: an end the front, a source the bottom or the back (a thing on the top runs up under the bench's
// slip), any other only where none of those can be reached.

import { BENCH, CASES, CONDUIT, inCase, mountsOf, OUTSIDE, SIDES, type CaseId, type ConduitId, type EnergyId, type OutsideId, type Side, type Turn } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import { closeProblems, flowOf } from './flow.ts';
import { applyFills } from './lines.ts';
import { conduitFittings, fullOf, OPP, STEP, turnedCells, turnedFittings } from './pieces.ts';
import type { Build, Charge, Fill, Fitting, Piece, Source } from './types.ts';

/**
 * What to build. `cores`: one, or two with `how` (the first drives the second, or the two are joined at the ends),
 * each fed one inlet for each energy listed (a driven core may be fed nothing). `mods`: the modifier kinds in a
 * charge's way, in order: the charge of the core `on` names (an index into `cores`; by default the last): for a drive,
 * 0 puts them between the two cores, 1 between the driven core and the ends; for a join, on that core's way to where
 * the two meet. `barrels` (by default 1, or 0 with a dish) and a `dish`: the ends, every one carrying the same
 * charges. `case`: the one case to try (any of the six), else ray, long, box in turn.
 */
export interface Want {
  cores: { kind: string; feeds: EnergyId[] }[];
  how?: 'drive' | 'join';
  mods?: string[];
  on?: number;
  barrels?: number;
  dish?: boolean;
  case?: CaseId;
}

const TURNS: readonly Turn[] = [0, 1, 2, 3];
/** How many places a piece reached by the charge is tried at before the search gives up on the pieces before it. */
const TRIES = 3;
/** How many places a joined core is tried at, fed, before the search gives up on the first core's place. */
const JOIN_TRIES = 12;
/** The things that give each energy, in the order tried. */
const SOURCES: Readonly<Record<EnergyId, readonly ('vial' | 'pack' | 'grip')[]>> = { galvanic: ['pack', 'grip'], pneuma: ['vial'], caloric: ['vial'], od: ['vial'] };
/** The cases searched when none is asked: the three rectangles (their measurements hold as they were). */
const SEARCHED: readonly CaseId[] = ['ray', 'long', 'box'];

/** An arrangement found: the build to send, and the fills that top up every source it feeds from. */
export interface Arranged {
  build: Build;
  fills: Fill[];
}

/**
 * An arrangement under way: the cells taken, what is placed, laid, and fitted, the core pieces in the order placed,
 * and the sources fitted to feed (the source's id, null for the grip, and the energy it is to give).
 */
interface Plan {
  busy: Record<string, true>;
  placed: Build['placed'];
  laid: Build['laid'];
  fitted: Build['fitted'];
  cores: number[];
  feeds: { source: number | null; energy: EnergyId }[];
}
type Spot = { x: number; y: number; side: Side };
type Cell = { x: number; y: number };

const copy = (p: Plan): Plan => ({ busy: { ...p.busy }, placed: [...p.placed], laid: [...p.laid], fitted: [...p.fitted], cores: [...p.cores], feeds: [...p.feeds] });
const cell = (x: number, y: number) => `${x},${y}`;
const outsOf = (fits: Fitting[]) => fits.filter((f) => f.type === 'charge' && f.dir === 'out');
const inletsOf = (fits: Fitting[]) => fits.filter((f) => f.type === 'charge' && f.dir === 'in');
/** One of each piece that differs in shape or fittings: the same search on two alike would find the same. */
const unlike = (pieces: Piece[]) => pieces.filter((p, i) => pieces.findIndex((q) => q.shape === p.shape && JSON.stringify(q.fittings) === JSON.stringify(p.fittings)) === i);

/**
 * An arrangement of `pieces` that does what `want` asks, fed from free sources among `sources` (those in no device),
 * with the fills that top each one up (the grip's cell is charged when it feeds); or null.
 */
export function arrange(pieces: readonly Piece[], want: Want, sources: readonly Source[]): Arranged | null {
  const n = want.cores.length;
  if (n < 1 || n > BENCH.maxCores || (n === 2) !== (want.how !== undefined)) return null;
  const barrels = want.barrels ?? (want.dish ? 0 : 1);
  if (barrels < 0 || barrels > OUTSIDE.barrel.most || barrels + (want.dish ? 1 : 0) === 0) return null;
  if (want.on !== undefined && (want.on < 0 || want.on >= n)) return null;
  const free = sources.filter((x) => x.device === null);
  for (const c of want.case ? [want.case] : SEARCHED) {
    const b = arrangeIn(c, pieces, free, want, barrels, true) ?? arrangeIn(c, pieces, free, want, barrels, false);
    if (b) return b;
  }
  return null;
}

/** A ray of this core kind and these modifier kinds, fed one energy (the first a held piece of the kind takes, else the next), or null. */
export function rayOf(pieces: readonly Piece[], core: string, mods: string[], sources: readonly Source[]): Arranged | null {
  const energies: EnergyId[] = [];
  for (const p of pieces) if (p.kind === core) for (const f of p.fittings) if (f.dir === 'in' && f.type !== 'charge' && !energies.includes(f.type)) energies.push(f.type);
  for (const e of energies) {
    const b = arrange(pieces, { cores: [{ kind: core, feeds: [e] }], mods }, sources);
    if (b) return b;
  }
  return null;
}

/** An arrangement in one case; `front`: every end on the front wall. `free`: the sources in the stores. */
function arrangeIn(caseId: CaseId, pieces: readonly Piece[], free: readonly Source[], want: Want, barrels: number, front: boolean): Arranged | null {
  const { w, h } = CASES[caseId];
  const mounts = mountsOf(caseId);
  const inside = (x: number, y: number) => inCase(caseId, x, y);
  const S = mounts.flatMap((m, i) => (m.side === 'S' ? [i] : []));
  const [A, B] = want.cores as [Want['cores'][number], Want['cores'][number] | undefined];
  const mods = want.mods ?? [];
  const on = want.on ?? want.cores.length - 1;
  const modsA = on === 0 ? mods : [];
  const modsB = on === 1 ? mods : [];
  const first: OutsideId = barrels > 0 ? 'barrel' : 'dish';
  const more: OutsideId[] = [...Array.from({ length: Math.max(0, barrels - 1) }, () => 'barrel' as const), ...(barrels > 0 && want.dish ? ['dish' as const] : [])];
  const gripped = barrels > 0;

  /** Put a piece in the plan at (x, y) turned r; its fittings in case cells, or null if it doesn't fit. */
  function put(plan: Plan, piece: Piece, x: number, y: number, r: Turn): Fitting[] | null {
    const cells = turnedCells(piece.shape, r).map(([a, b]) => [a + x, b + y] as const);
    if (cells.some(([a, b]) => !inside(a, b) || plan.busy[cell(a, b)])) return null;
    for (const [a, b] of cells) plan.busy[cell(a, b)] = true;
    plan.placed.push({ piece: piece.id, x, y, r });
    if (isCoreLook(piece.kind)) plan.cores.push(piece.id);
    return turnedFittings(piece, r).map((f) => ({ ...f, x: f.x + x, y: f.y + y }));
  }

  /** Does anything in the plan meet a mount's place (a fitting or a conduit opening there)? */
  function quiet(plan: Plan, i: number): boolean {
    const m = mounts[i]!;
    for (const p of plan.placed) {
      const piece = pieces.find((x) => x.id === p.piece)!;
      if (turnedFittings(piece, p.r).some((f) => f.x + p.x === m.x && f.y + p.y === m.y && f.side === m.side)) return false;
    }
    return !plan.laid.some((c) => c.x === m.x && c.y === m.y && conduitFittings(c.conduit, c.r).includes(m.side));
  }

  /** Mounts a thing may go on now: bare, on a wall it suits, under its limit, leaving bottom mounts for a grip and a trigger. */
  function mountsFor(plan: Plan, thing: OutsideId): number[] {
    if (plan.fitted.filter((f) => f.thing === thing).length >= OUTSIDE[thing].most) return [];
    const has = (t: OutsideId) => plan.fitted.some((f) => f.thing === t) || thing === t;
    const need = (gripped && !has('grip') ? 1 : 0) + (has('trigger') ? 0 : 1);
    const bareS = S.filter((i) => !plan.fitted.some((f) => f.mount === i)).length;
    return mounts.flatMap((m, i) => {
      if (plan.fitted.some((f) => f.mount === i) || !(OUTSIDE[thing].walls as readonly Side[]).includes(m.side) || (front && OUTSIDE[thing].end && m.side !== 'E')) return [];
      if (m.side === 'S' && thing !== 'grip' && thing !== 'trigger' && bareS - 1 < need) return [];
      return [i];
    });
  }

  /** How much a mount's wall suits a thing: lower is better (see the header). */
  function rank(thing: OutsideId, i: number): number {
    const side = mounts[i]!.side;
    if (OUTSIDE[thing].end) return side === 'E' ? 0 : 1;
    return side === 'N' ? 1 : 0;
  }

  /**
   * The shortest path of free cells from the cell `from` faces, to each cell where `stop(x, y, entry)` gives a way
   * out (the side, and how good a goal it is: lower is better). The best goal, nearest among the best, with the path
   * as cells with the side each is entered by and left by; null if none can be reached.
   */
  function search(plan: Plan, from: Spot, stop: (x: number, y: number, entry: Side) => { side: Side; rank: number; mount: number | null } | null) {
    const x0 = from.x + STEP[from.side][0];
    const y0 = from.y + STEP[from.side][1];
    if (!inside(x0, y0) || plan.busy[cell(x0, y0)]) return null;
    const prev: Record<string, string | null> = { [cell(x0, y0)]: null };
    const entry: Record<string, Side> = { [cell(x0, y0)]: OPP[from.side] };
    const queue: [number, number][] = [[x0, y0]];
    let best: { x: number; y: number; side: Side; rank: number; mount: number | null } | null = null;
    for (let q = 0; q < queue.length; q++) {
      const [x, y] = queue[q]!;
      const g = stop(x, y, entry[cell(x, y)]!);
      if (g && (!best || g.rank < best.rank)) best = { x, y, ...g };
      if (best?.rank === 0) break;
      for (const side of SIDES) {
        const nx = x + STEP[side][0];
        const ny = y + STEP[side][1];
        const k = cell(nx, ny);
        if (!inside(nx, ny) || plan.busy[k] || k in prev) continue;
        prev[k] = cell(x, y);
        entry[k] = OPP[side];
        queue.push([nx, ny]);
      }
    }
    if (!best) return null;
    const path: Cell[] = [];
    for (let at: string | null = cell(best.x, best.y); at; at = prev[at]!) {
      const [x, y] = at.split(',').map(Number) as [number, number];
      path.push({ x, y });
    }
    path.reverse();
    const sides = path.map(({ x, y }, i) => {
      const next = path[i + 1];
      const out: Side = next ? SIDES.find((side) => x + STEP[side][0] === next.x && y + STEP[side][1] === next.y)! : best.side;
      return { x, y, a: entry[cell(x, y)]!, z: out };
    });
    return { goal: best, path: sides };
  }

  /** Lay conduit along a path (straight or elbow at each cell), within the case's limits; the cells laid, or null. */
  function lay(plan: Plan, path: { x: number; y: number; a: Side; z: Side }[]): Cell[] | null {
    const lengths = path.map(({ x, y, a, z }) => {
      const conduit: ConduitId = a === OPP[z] ? 'straight' : 'elbow';
      const r = TURNS.find((t) => {
        const o = conduitFittings(conduit, t);
        return o.includes(a) && o.includes(z);
      })!;
      return { conduit, x, y, r };
    });
    for (const id of ['straight', 'elbow'] as const) if (plan.laid.filter((c) => c.conduit === id).length + lengths.filter((c) => c.conduit === id).length > CONDUIT[id].most) return null;
    for (const c of lengths) {
      plan.busy[cell(c.x, c.y)] = true;
      plan.laid.push(c);
    }
    return lengths.map(({ x, y }) => ({ x, y }));
  }

  /**
   * Conduit from `from` to the best mount among `ends` (see `rank`), `thing` screwed on it (a vial or a pack with its
   * `source`); true, the plan grown, and the cells laid in `trunk` (none if `from` sits at the mount itself), if it
   * can be done.
   */
  function toMount(plan: Plan, from: Spot, thing: OutsideId, trunk: Cell[] = [], source?: number): boolean {
    const fit = (mount: number) => plan.fitted.push(source === undefined ? { mount, thing } : { mount, thing, source });
    const ends = mountsFor(plan, thing);
    const direct = ends.filter((j) => mounts[j]!.x === from.x && mounts[j]!.y === from.y && mounts[j]!.side === from.side);
    const found = search(plan, from, (x, y, entry) => {
      let g: { side: Side; rank: number; mount: number } | null = null;
      for (const j of ends) {
        const m = mounts[j]!;
        if (m.x !== x || m.y !== y || m.side === entry) continue;
        const r = rank(thing, j);
        if (!g || r < g.rank) g = { side: m.side, rank: r, mount: j };
      }
      return g;
    });
    // Met at the mount itself, unless a better wall can be reached.
    if (direct.length && (!found || rank(thing, direct[0]!) <= found.goal.rank)) {
      fit(direct[0]!);
      return true;
    }
    if (!found) return false;
    const laid = lay(plan, found.path);
    if (!laid) return false;
    fit(found.goal.mount!);
    trunk.push(...laid);
    return true;
  }

  /** Conduit from `from` to meet the fitting `to` (facing it); true, and the plan grown, if it can be done. */
  function toFitting(plan: Plan, from: Spot, to: Spot): boolean {
    if (from.x + STEP[from.side][0] === to.x && from.y + STEP[from.side][1] === to.y && to.side === OPP[from.side]) return true;
    const tx = to.x + STEP[to.side][0];
    const ty = to.y + STEP[to.side][1];
    const found = search(plan, from, (x, y, entry) => (x === tx && y === ty && OPP[to.side] !== entry ? { side: OPP[to.side], rank: 0, mount: null } : null));
    return !!found && lay(plan, found.path) !== null;
  }

  /** A tee's turn opening on all of these sides, or null. */
  const teeTurn = (sides: Side[]) => TURNS.find((t) => sides.every((x) => conduitFittings('tee', t).includes(x))) ?? null;

  /** The length of conduit laid at a cell swapped for a tee also opening on `side`; false (nothing changed) if no tee can, or the case holds no more. */
  function tee(plan: Plan, at: Cell, side: Side): boolean {
    const i = plan.laid.findIndex((c) => c.x === at.x && c.y === at.y);
    const c = plan.laid[i];
    if (!c || c.conduit === 'tee' || plan.laid.filter((x) => x.conduit === 'tee').length >= CONDUIT.tee.most) return false;
    const r = teeTurn([...conduitFittings(c.conduit, c.r), side]);
    if (r === null) return false;
    plan.laid[i] = { conduit: 'tee', x: c.x, y: c.y, r };
    return true;
  }

  /** The charge from `outs` brought into one of the `trunk` cells, by a tee there; true, and the plan grown, if it can be done. */
  function intoTrunk(plan: Plan, outs: Fitting[], trunk: Cell[]): boolean {
    const isTrunk = (x: number, y: number) => trunk.some((c) => c.x === x && c.y === y);
    for (const o of outs) {
      const nx = o.x + STEP[o.side][0];
      const ny = o.y + STEP[o.side][1];
      if (isTrunk(nx, ny)) {
        if (!tee(plan, { x: nx, y: ny }, OPP[o.side])) continue;
        return true;
      }
      const tried = copy(plan);
      const found = search(tried, o, (x, y, entry) => {
        for (const side of SIDES) {
          const tx = x + STEP[side][0];
          const ty = y + STEP[side][1];
          if (side === entry || !isTrunk(tx, ty)) continue;
          const c = tried.laid.find((l) => l.x === tx && l.y === ty)!;
          if (c.conduit !== 'tee' && teeTurn([...conduitFittings(c.conduit, c.r), OPP[side]]) !== null) return { side, rank: 0, mount: null };
        }
        return null;
      });
      if (!found || !lay(tried, found.path)) continue;
      const last = found.path.at(-1)!;
      if (!tee(tried, { x: last.x + STEP[last.z][0], y: last.y + STEP[last.z][1] }, OPP[last.z])) continue;
      Object.assign(plan, tried);
      return true;
    }
    return false;
  }

  /**
   * A free source of this thing for this energy, not yet in the plan: a vial already holding the energy, else an empty
   * one; a pack, one holding something first. Undefined for the grip (bench stock); null if there is none.
   */
  function sourceFor(plan: Plan, thing: 'vial' | 'pack' | 'grip', energy: EnergyId): number | undefined | null {
    if (thing === 'grip') return undefined;
    const left = free.filter((x) => x.thing === thing && !plan.fitted.some((f) => f.source === x.id));
    const pick = left.find((x) => x.level > 0 && x.energy === energy) ?? left.find((x) => x.level === 0 || thing === 'pack');
    return pick ? pick.id : null;
  }

  /** Each wanted inlet fed from a source on a mount. */
  function feed(plan: Plan, fits: Fitting[], feeds: EnergyId[]): boolean {
    const used: Fitting[] = [];
    for (const energy of feeds) {
      let done = false;
      for (const f of fits.filter((x) => x.dir === 'in' && x.type === energy && !used.includes(x))) {
        for (const thing of SOURCES[energy]) {
          const source = sourceFor(plan, thing, energy);
          if (source === null) continue;
          const tried = copy(plan);
          if (toMount(tried, f, thing, [], source)) {
            tried.feeds.push({ source: source ?? null, energy });
            Object.assign(plan, tried);
            used.push(f);
            done = true;
            break;
          }
        }
        if (done) break;
      }
      if (!done) return false;
    }
    return true;
  }

  /** The charges each end must carry, by core piece: what the flow must show for the build to be the one wanted. */
  function wanted(cores: number[]): unknown {
    const [a, b] = cores;
    const bare = (piece: number, ms: string[], by: unknown = null) => ({ piece, by, mods: ms });
    if (!B) return [bare(a!, mods)];
    if (want.how === 'drive') return [bare(b!, modsB, bare(a!, modsA))];
    return [bare(a!, modsA), bare(b!, modsB)];
  }
  const shape = (c: Charge): unknown => ({ piece: c.piece, by: c.by && shape(c.by), mods: c.mods });

  /**
   * A grip (for a barrel) and a trigger on quiet bottom mounts; the build, with the fills topping up every source it
   * feeds from, if it does exactly what was wanted once they are made.
   */
  function finish(plan: Plan): Arranged | null {
    for (const thing of gripped ? (['grip', 'trigger'] as const) : (['trigger'] as const)) {
      if (plan.fitted.some((f) => f.thing === thing)) continue;
      const i = mountsFor(plan, thing).find((j) => quiet(plan, j));
      if (i !== undefined) plan.fitted.push({ mount: i, thing });
    }
    const build: Build = { case: caseId, placed: plan.placed, laid: plan.laid, fitted: plan.fitted };
    const fills: Fill[] = plan.feeds.flatMap(({ source, energy }): Fill[] => {
      if (source === null) return [{ grip: true }];
      const src = free.find((x) => x.id === source)!;
      return src.level < fullOf(src) ? [{ source, energy }] : [];
    });
    const filled = applyFills(build, free, fills);
    if (closeProblems(filled.build, pieces, filled.sources).length) return null;
    const flow = flowOf(filled.build, pieces, filled.sources);
    const fedOn = (piece: number) => flow.fed.filter((f) => f.piece === piece).flatMap((f) => Array.from({ length: f.n }, () => f.energy)).sort().join();
    if (plan.cores.some((id, i) => fedOn(id) !== [...want.cores[i]!.feeds].sort().join())) return null;
    if (flow.ends.length !== 1 + more.length || flow.ends.filter((e) => e.thing === 'barrel').length !== barrels) return null;
    const charges = JSON.stringify(wanted(plan.cores));
    if (flow.ends.some((e) => JSON.stringify(e.charges.map(shape)) !== charges)) return null;
    return { build, fills };
  }

  /** The ends after the first: from another outlet of the last piece, else a tee in the trunk (nearest the end first); then `finish`. */
  function moreEnds(plan: Plan, outs: Fitting[], trunk: Cell[], k: number): Arranged | null {
    if (k === more.length) return finish(copy(plan));
    const thing = more[k]!;
    for (const o of outs) {
      const tried = copy(plan);
      if (!toMount(tried, o, thing)) continue;
      const b = moreEnds(tried, outs.filter((x) => x !== o), trunk, k + 1);
      if (b) return b;
    }
    for (const at of [...trunk].reverse()) {
      for (const side of SIDES) {
        const tried = copy(plan);
        const nx = at.x + STEP[side][0];
        const ny = at.y + STEP[side][1];
        if (inside(nx, ny) && tried.busy[cell(nx, ny)]) continue;
        if (!tee(tried, at, side) || !toMount(tried, { ...at, side }, thing)) continue;
        const b = moreEnds(tried, outs, trunk, k + 1);
        if (b) return b;
      }
    }
    return null;
  }

  /**
   * The pieces of `kinds` from the `i`th on, each put at a place and turn its charge inlet can be reached from `outs`
   * (a core among them fed as `feedsOf` says), then `next` with the last one's outlets. A piece's first `TRIES` such
   * places are tried before giving up on the ones before it.
   */
  function chain(plan: Plan, kinds: string[], i: number, outs: Fitting[], next: (plan: Plan, outs: Fitting[]) => Arranged | null, feedsOf: (kind: string) => EnergyId[] = () => []): Arranged | null {
    if (i === kinds.length) return next(plan, outs);
    let tries = 0;
    const used = plan.placed.map((p) => p.piece);
    for (const piece of unlike(pieces.filter((p) => p.kind === kinds[i] && !used.includes(p.id)))) {
      for (const r of TURNS) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const placed = copy(plan);
            const fits = put(placed, piece, x, y, r);
            if (!fits) continue;
            for (const inlet of inletsOf(fits)) {
              for (const out of outs) {
                const routed = copy(placed);
                if (!toFitting(routed, out, inlet) || !feed(routed, fits, feedsOf(piece.kind))) continue;
                const b = chain(routed, kinds, i + 1, outsOf(fits), next, feedsOf);
                if (b || ++tries >= TRIES) return b;
              }
            }
          }
        }
      }
    }
    return null;
  }

  /** The first end from `outs`, then the rest (or, for a join, the second core's charge brought in first). */
  function ends(plan: Plan, outs: Fitting[]): Arranged | null {
    for (const o of outs) {
      const tried = copy(plan);
      const trunk: Cell[] = [];
      // A join needs conduit in the way to bring the second charge into.
      if (!toMount(tried, o, first, trunk) || (want.how === 'join' && !trunk.length)) continue;
      const b = want.how === 'join' ? join(tried, trunk) : moreEnds(tried, outs.filter((x) => x !== o), trunk, 0);
      if (b) return b;
    }
    return null;
  }

  /** A join: the second core anywhere it fits and can be fed, its charge through its modifiers into the trunk; then the other ends. */
  function join(plan: Plan, trunk: Cell[]): Arranged | null {
    let tries = 0;
    const used = plan.placed.map((p) => p.piece);
    for (const piece of unlike(pieces.filter((p) => p.kind === B!.kind && !used.includes(p.id) && outsOf(p.fittings).length > 0))) {
      for (const r of TURNS) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const tried = copy(plan);
            const fits = put(tried, piece, x, y, r);
            if (!fits || !feed(tried, fits, B!.feeds)) continue;
            const b = chain(tried, modsB, 0, outsOf(fits), (p, outs) => {
              const merged = copy(p);
              return intoTrunk(merged, outs, trunk) ? moreEnds(merged, [], trunk, 0) : null;
            });
            if (b || ++tries >= JOIN_TRIES) return b;
          }
        }
      }
    }
    return null;
  }

  /** After the first core: its modifiers, then the driven core and its modifiers, or the ends. */
  const afterFirst = (plan: Plan, outs: Fitting[]): Arranged | null =>
    want.how === 'drive' ? chain(plan, [...modsA, B!.kind, ...modsB], 0, outs, ends, (k) => (k === B!.kind ? B!.feeds : [])) : chain(plan, modsA, 0, outs, ends);

  for (const piece of unlike(pieces.filter((p) => p.kind === A.kind && outsOf(p.fittings).length > 0))) {
    for (const r of TURNS) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const plan: Plan = { busy: {}, placed: [], laid: [], fitted: [], cores: [], feeds: [] };
          const fits = put(plan, piece, x, y, r);
          if (!fits || !feed(plan, fits, A.feeds)) continue;
          const b = afterFirst(plan, outsOf(fits));
          if (b) return b;
        }
      }
    }
  }
  return null;
}
