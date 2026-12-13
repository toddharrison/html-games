// The lines of a case and what a use draws on them (SPEC 10.1, 10.7), for any arrangement; the tools that fill a
// source, and the bench's work. Reads no laws (nor does anything it imports), so the screens may use it: the sim and
// the benchtop both call these, and must agree.
//
// - A **line** is one energy's run from its sources' mounts through conduit to the inlets of that energy it reaches.
//   Sources whose runs meet (share a conduit opening or an inlet) are one line, an energy at a time: two energies
//   meeting in one run of brass are two lines, each feeding its own energy's inlets (the meeting is wrong at the
//   other's, as the flow says). An empty vial holds no energy: it is on the first line its run meets, or, alone, on
//   the line of the first inlet its run reaches (a line that gives nothing). A source whose run reaches no inlet of
//   its energy (the grip as a handle) is on no line: it feeds nothing, and there is nothing to draw.
// - **The draw**, at a use at the dial's dose: each of a line's inlets asks the dose in measures, wherever they are
//   (on one core or two). The line's sources give in mount order, a vial at most what it lets through, a pack or the
//   grip's cell whatever is asked, none more than it holds. What the line gives is shared evenly among its inlets and
//   an odd measure is not drawn: each inlet's share is the volume it is given (1 to 3). The draw is taken from the
//   sources in mount order, the first giving what it can.
// - A fill tops a source up at the tool of an energy; each measure put in is `BENCH.fillTicks` of work, each piece,
//   conduit, or thing added or moved `BENCH.thingTicks`.

import { BENCH, inCase, mountsOf, OUTSIDE, TOOLS, type EnergyId, type Side, type ToolId } from '../../content/bench.ts';
import { flowOf, key, sidesOf } from './flow.ts';
import { fittedSource, fullOf, OPP, STEP, type FittedSource } from './pieces.ts';
import type { Build, End, Fill, Piece, Source } from './types.ts';

/** One energy's run from its sources to the inlets it feeds. */
export interface SourceLine {
  /** The energy it carries (for a line of empty vials alone, its inlets'). */
  energy: EnergyId;
  /** Its sources' mounts, in mount order. */
  mounts: number[];
  /** The inlets of its energy it reaches (at least one), by `key(x, y, side)` in the case, in the order first reached. */
  inlets: string[];
  /** What its sources hold, summed, in measures. */
  level: number;
}

/** A source on a build as drawn (`FittedSource`), with its mount. */
export type SourceOn = FittedSource & { mount: number };

/** Each source fitted on a build, in mount order, as it is: what it is, its shape, energy, level, what it holds full, what it lets through. The grip is one. */
export function sourcesOn(build: Build, sources: readonly Source[]): SourceOn[] {
  return [...build.fitted]
    .sort((a, b) => a.mount - b.mount)
    .flatMap((f) => {
      const src = fittedSource(f, sources);
      return src ? [{ ...src, mount: f.mount }] : [];
    });
}

/** The cell sides a source's run passes (conduit openings, and the fitting it ends at), and the energy inlets it reaches, from its mount. */
function runFrom(build: Build, at: ReturnType<typeof sidesOf>, mount: number): { keys: string[]; inlets: { k: string; type: EnergyId }[] } {
  const m = mountsOf(build.case)[mount]!;
  const seen: Record<string, true> = {};
  const keys: string[] = [];
  const inlets: { k: string; type: EnergyId }[] = [];
  const enter = (x: number, y: number, side: Side): void => {
    const k = key(x, y, side);
    const a = at[k];
    if (seen[k] || !a) return;
    seen[k] = true;
    keys.push(k);
    if ('conduit' in a) {
      for (const o of a.opens) if (o !== side) leave(x, y, o);
    } else if (a.f.dir === 'in' && a.f.type !== 'charge') inlets.push({ k, type: a.f.type });
  };
  const leave = (x: number, y: number, side: Side): void => {
    const k = key(x, y, side);
    if (seen[k]) return;
    seen[k] = true;
    keys.push(k);
    const nx = x + STEP[side][0];
    const ny = y + STEP[side][1];
    if (inCase(build.case, nx, ny)) enter(nx, ny, OPP[side]);
  };
  enter(m.x, m.y, m.side);
  return { keys, inlets };
}

/** The lines of a build with the sources as they are, in the order of their first mount (see the header). */
export function linesOf(build: Build, pieces: readonly Piece[], sources: readonly Source[]): SourceLine[] {
  return linesWith(build, pieces, sources).map((l) => l.line);
}

/** The lines, each with its sources in mount order. */
function linesWith(build: Build, pieces: readonly Piece[], sources: readonly Source[]): { line: SourceLine; members: SourceOn[] }[] {
  const at = sidesOf(build, pieces);
  const on = sourcesOn(build, sources);
  const runs = on.map((s) => runFrom(build, at, s.mount));
  // The groups of sources whose runs meet, each by its members' indices, in mount order.
  const group = on.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : root(group[i]!));
  for (let i = 0; i < on.length; i++) {
    for (let j = 0; j < i; j++) if (runs[i]!.keys.some((k) => runs[j]!.keys.includes(k))) group[root(i)] = root(j);
  }
  const out: { line: SourceLine; members: SourceOn[] }[] = [];
  const roots: number[] = [];
  for (let i = 0; i < on.length; i++) if (!roots.includes(root(i))) roots.push(root(i));
  for (const r of roots) {
    const members = on.flatMap((_, i) => (root(i) === r ? [i] : []));
    const reached = members.flatMap((i) => runs[i]!.inlets);
    const energies: EnergyId[] = [];
    for (const i of members) if (on[i]!.energy && !energies.includes(on[i]!.energy!)) energies.push(on[i]!.energy!);
    const inletsOf = (energy: EnergyId) => reached.flatMap((x, j) => (x.type === energy && reached.findIndex((y) => y.k === x.k) === j ? [x.k] : []));
    const lines = energies.map((energy) => ({ energy, inlets: inletsOf(energy), srcs: members.filter((i) => on[i]!.energy === energy) })).filter((l) => l.inlets.length);
    // The empty vials: on the first line, else on a line of the first inlet they reach.
    const empties = members.filter((i) => on[i]!.energy === null);
    if (empties.length && !lines.length && reached.length) lines.push({ energy: reached[0]!.type, inlets: inletsOf(reached[0]!.type), srcs: [] });
    if (lines.length) lines[0]!.srcs = members.filter((i) => lines[0]!.srcs.includes(i) || empties.includes(i));
    for (const l of lines) {
      const srcs = l.srcs.map((i) => on[i]!);
      out.push({ line: { energy: l.energy, mounts: srcs.map((x) => x.mount), inlets: l.inlets, level: srcs.reduce((a, x) => a + x.level, 0) }, members: srcs });
    }
  }
  return out.sort((a, b) => a.line.mounts[0]! - b.line.mounts[0]!);
}

/** One line's draw at a dose, from its sources' levels (in mount order): each inlet's share, and what each source gives. */
function drawLine(line: SourceLine, members: readonly SourceOn[], levels: readonly number[], dose: number): { each: number; takes: number[] } {
  const n = line.inlets.length;
  const ask = dose * n;
  let got = 0;
  const offers = members.map((m, i) => {
    const give = Math.min(m.lets ?? ask, levels[i]!, ask - got);
    got += give;
    return give;
  });
  const each = Math.floor(got / n);
  let left = each * n;
  return {
    each,
    takes: offers.map((o) => {
      const t = Math.min(o, left);
      left -= t;
      return t;
    }),
  };
}

/** A line's draw at a use. */
export interface LineDraw {
  line: SourceLine;
  /** The volume each of its inlets is given: 0 to 3 (0, nothing: the inlet is not fed). */
  each: number;
  /** Measures drawn from its sources in all: `each` for each inlet. */
  drawn: number;
  /**
   * Why its inlets get nothing: `empty`, its sources hold nothing; `short`, what they give shared among its inlets
   * comes to less than a measure each (none is drawn). Null when they get something.
   */
  why: 'empty' | 'short' | null;
  /** What is taken from each of its sources that gives, by mount (and source id; null for the grip), in mount order. */
  takes: { mount: number; source: number | null; n: number }[];
}

/** What a use at a dose draws: each line's draw, in line order, and the volume each inlet is given, by `key`, for `flowOf`. */
export interface Draw {
  lines: LineDraw[];
  given: Record<string, number>;
}

/** What a use at this dose (the dial, 1 to 3) draws on a build's sources as they are (see the header). */
export function drawOf(build: Build, pieces: readonly Piece[], sources: readonly Source[], dose: number): Draw {
  const given: Record<string, number> = {};
  const lines = linesWith(build, pieces, sources).map(({ line, members }): LineDraw => {
    const { each, takes } = drawLine(
      line,
      members,
      members.map((m) => m.level),
      dose,
    );
    for (const k of line.inlets) given[k] = each;
    const why = each > 0 ? null : line.level === 0 ? 'empty' : 'short';
    return { line, each, drawn: each * line.inlets.length, why, takes: members.flatMap((m, i) => (takes[i]! > 0 ? [{ mount: m.mount, source: m.source, n: takes[i]! }] : [])) };
  });
  return { lines, given };
}

/** How many uses each line holds at this dose before its inlets get nothing (the slip's count), in line order (`linesOf`'s). */
export function usesOf(build: Build, pieces: readonly Piece[], sources: readonly Source[], dose: number): { line: SourceLine; uses: number }[] {
  return linesWith(build, pieces, sources).map(({ line, members }) => {
    const levels = members.map((m) => m.level);
    let uses = 0;
    for (;;) {
      const d = drawLine(line, members, levels, dose);
      if (!d.each) break;
      d.takes.forEach((t, i) => (levels[i]! -= t));
      uses++;
    }
    return { line, uses };
  });
}

/** The ends as fed at this dose: the flow with the volumes the draw gives each inlet. What the sheet predicts from. */
export function endsAt(build: Build, pieces: readonly Piece[], sources: readonly Source[], dose: number): End[] {
  return flowOf(build, pieces, sources, drawOf(build, pieces, sources, dose).given).ends;
}

/** May the device be used at this dose: does some struck core reach an end with the volumes the draw gives? */
export function canUse(build: Build, pieces: readonly Piece[], sources: readonly Source[], dose: number): boolean {
  return endsAt(build, pieces, sources, dose).length > 0;
}

/**
 * Whether a tool takes a thing to fill: `ok`; `notThisTool` (a pack or the grip's cell anywhere but the dynamo, a vial
 * at the dynamo); `holdsOther` (a vial still holding another energy); `full`. `held` is the source as it is (a
 * `Source`, or a `FittedSource` from `sourcesOn`, the grip's included); null for the grip's cell flat.
 */
export function toolTakes(tool: ToolId, thing: 'vial' | 'pack' | 'grip', held: Source | FittedSource | null): 'ok' | 'notThisTool' | 'holdsOther' | 'full' {
  const energy = TOOLS[tool].energy;
  if ((thing === 'vial') !== (energy !== 'galvanic')) return 'notThisTool';
  if (!held) return 'ok';
  if (thing === 'vial' && held.level > 0 && held.energy !== energy) return 'holdsOther';
  const full = 'holds' in held ? held.holds : fullOf(held);
  return held.level >= full ? 'full' : 'ok';
}

/** The fills made in order, on copies: the build (the grip's cell's `level` on its entry) and every source; and the measures they put in. */
function fillAll(build: Build, sources: readonly Source[], fills: readonly Fill[]): { build: Build; sources: Source[]; measures: number } {
  const b: Build = { case: build.case, placed: build.placed.map((p) => ({ ...p })), laid: build.laid.map((c) => ({ ...c })), fitted: build.fitted.map((f) => ({ ...f })) };
  const srcs = sources.map((x) => ({ ...x }));
  let measures = 0;
  for (const f of fills) {
    if ('grip' in f) {
      const grip = b.fitted.find((x) => x.thing === 'grip');
      if (!grip) continue;
      measures += OUTSIDE.grip.holds - (grip.level ?? 0);
      grip.level = OUTSIDE.grip.holds;
    } else {
      const src = srcs.find((x) => x.id === f.source);
      if (!src) continue;
      measures += fullOf(src) - src.level;
      src.level = fullOf(src);
      if (src.thing === 'vial') src.energy = f.energy;
    }
  }
  return { build: b, sources: srcs, measures };
}

/**
 * The build and the sources as they would be with these fills made, in order (copies; nothing is checked: the sim
 * checks each with `toolTakes`): a source filled to the top with the fill's energy, the grip's cell charged.
 */
export function applyFills(build: Build, sources: readonly Source[], fills: readonly Fill[]): { build: Build; sources: Source[] } {
  return fillAll(build, sources, fills);
}

/** The measures these fills put in, made in order on the sources as they are. */
export function fillMeasures(build: Build, sources: readonly Source[], fills: readonly Fill[]): number {
  return fillAll(build, sources, fills).measures;
}

/**
 * The bench's work in ticks: `BENCH.thingTicks` for each piece, length of conduit, or thing added or moved since
 * `was` (a device's build before it was opened; null for a new build, where everything in it counts), and
 * `BENCH.fillTicks` for each measure filled. A piece is the same where its id, place, turn, and flip are; a length of
 * conduit or a thing where one alike lies or is screwed on there in `was` (each matched once); nothing taken out counts.
 */
export function workTicks(was: Build | null, now: Build, measures: number): number {
  const sameAt = (a: { x: number; y: number; r: number; flip?: true }, b: { x: number; y: number; r: number; flip?: true }) => a.x === b.x && a.y === b.y && a.r === b.r && (a.flip === true) === (b.flip === true);
  let changed = 0;
  for (const p of now.placed) if (!was?.placed.some((q) => q.piece === p.piece && sameAt(p, q))) changed++;
  const laid = [...(was?.laid ?? [])];
  for (const c of now.laid) {
    const i = laid.findIndex((q) => q.conduit === c.conduit && sameAt(c, q));
    if (i >= 0) laid.splice(i, 1);
    else changed++;
  }
  const fitted = [...(was?.fitted ?? [])];
  for (const f of now.fitted) {
    const i = fitted.findIndex((q) => q.mount === f.mount && q.thing === f.thing && q.source === f.source);
    if (i >= 0) fitted.splice(i, 1);
    else changed++;
  }
  return changed * BENCH.thingTicks + measures * BENCH.fillTicks;
}

/**
 * What an arrangement makes with every source on it full (SPEC 10.1: parts are costed so, never by the levels of the
 * moment, so a form fed from an empty source is paid for when the case is closed, and once): each pack and the grip's
 * cell topped up, each vial with what it holds, or, empty, with the energy of the line it is on (one on no line feeds
 * nothing however full).
 */
export function makesFull(build: Build, pieces: readonly Piece[], sources: readonly Source[]): { rays: number; emitters: number } {
  const lines = linesOf(build, pieces, sources);
  const fills = sourcesOn(build, sources).flatMap((x): Fill[] => {
    if (x.source === null) return [{ grip: true }];
    const energy = x.energy ?? lines.find((l) => l.mounts.includes(x.mount))?.energy;
    return energy ? [{ source: x.source, energy }] : [];
  });
  const full = applyFills(build, sources, fills);
  return flowOf(full.build, pieces, full.sources).makes;
}

/** What inlets of these volumes add, each by `FEED`'s list for its volume (the first entry is volume 1's). */
export const added = (by: readonly number[], volumes: readonly number[]): number => volumes.reduce((a, v) => a + by[v - 1]!, 0);

/** Is an arrangement what it was: the same case, with nothing added, moved, or taken out (`workTicks` counts what is added or moved, either way round)? */
export const sameBuild = (a: Build, b: Build): boolean => a.case === b.case && workTicks(a, b, 0) === 0 && workTicks(b, a, 0) === 0;
