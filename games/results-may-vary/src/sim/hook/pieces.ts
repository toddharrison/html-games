// Pieces (SPEC 10.1): what lies in the stores (pieces, and the sources: vials and battery packs), and a piece or a
// length of conduit placed in a case, flipped left to right and then turned. Reads no laws (nor does anything it
// imports), so the screens may use it. A piece is in the stores while it is in no device and not ruined, a source
// while it is in no device; a piece's size and fittings never change, nor a vial's shape. The flip is how a piece is
// placed, never the piece.

import { CONDUIT, OUTSIDE, SHAPES, SIDES, VIAL_SHAPES, type ConduitId, type EnergyId, type ShapeId, type Side, type Turn, type VialShapeId } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { GameState } from '../state.ts';
import type { Build, Fitting, Piece, Source } from './types.ts';

/** One step across a side, and the side facing it. */
export const STEP: Readonly<Record<Side, [number, number]>> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const OPP: Readonly<Record<Side, Side>> = { N: 'S', E: 'W', S: 'N', W: 'E' };

const inStores = (p: Piece) => p.device === null && !p.ruined;

/** The pieces in the stores, by id; only those of `kind` if given. */
export function heldPieces(s: GameState, kind?: string): Piece[] {
  return s.hook.pieces.filter((p) => inStores(p) && (kind === undefined || p.kind === kind));
}

/** How many pieces of a kind lie in the stores. */
export function heldCount(s: GameState, kind: string): number {
  return heldPieces(s, kind).length;
}

/** The kinds with a piece in the stores, in the order each was first stocked. */
export function storeKinds(s: GameState): string[] {
  const out: string[] = [];
  for (const p of s.hook.pieces) if (!out.includes(p.kind) && s.hook.pieces.some((q) => q.kind === p.kind && inStores(q))) out.push(p.kind);
  return out;
}

/** The sources in the stores (in no device), by id; only vials or only packs if `thing` is given. */
export function heldSources(s: GameState, thing?: Source['thing']): Source[] {
  return s.hook.sources.filter((x) => x.device === null && (thing === undefined || x.thing === thing));
}

/** A source as fitted on a build: what it is, its id (null for the grip), shape, what it holds now, and what it holds full and lets through at a use (null: whatever is asked). */
export interface FittedSource {
  thing: 'vial' | 'pack' | 'grip';
  source: number | null;
  shape: VialShapeId | null;
  /** The energy it holds: a vial's (null when empty); a pack's and the grip's cell's always galvanic. */
  energy: EnergyId | null;
  level: number;
  holds: number;
  lets: number | null;
}

/** What a source holds full: a vial's shape's measures, a pack's. */
export function fullOf(src: Source): number {
  return src.thing === 'pack' ? OUTSIDE.pack.holds : VIAL_SHAPES[src.shape!].holds;
}

/**
 * What a fitted thing is as a source, read from `sources` by its id (the grip's cell from its own `level`, flat when
 * absent), or null: not a source, or a vial or pack whose id names no source.
 */
export function fittedSource(f: Build['fitted'][number], sources: readonly Source[]): FittedSource | null {
  if (f.thing === 'grip') return { thing: 'grip', source: null, shape: null, energy: 'galvanic', level: f.level ?? 0, holds: OUTSIDE.grip.holds, lets: null };
  if (f.thing !== 'vial' && f.thing !== 'pack') return null;
  const src = f.source === undefined ? undefined : sources.find((x) => x.id === f.source && x.thing === f.thing);
  if (!src) return null;
  if (src.thing === 'pack') return { thing: 'pack', source: src.id, shape: null, energy: 'galvanic', level: src.level, holds: fullOf(src), lets: null };
  return { thing: 'vial', source: src.id, shape: src.shape, energy: src.energy, level: src.level, holds: fullOf(src), lets: VIAL_SHAPES[src.shape!].lets };
}

const turnSide = (side: Side, r: number): Side => SIDES[(SIDES.indexOf(side) + r) % 4]!;
const MIRROR: Readonly<Record<Side, Side>> = { N: 'N', E: 'W', S: 'S', W: 'E' };
/** A side as placed: mirrored left to right if flipped, then turned. */
const placeSide = (side: Side, r: number, flip: boolean): Side => turnSide(flip ? MIRROR[side] : side, r);

/** A shape's cells flipped left to right (if `flip`), then turned `r` quarter turns clockwise, their top left kept at (0, 0). */
export function turnedCells(shape: ShapeId, r: Turn, flip = false): [number, number][] {
  let cells = SHAPES[shape].map(([x, y]): [number, number] => [x, y]);
  if (flip) {
    const w = Math.max(...cells.map((c) => c[0])) + 1;
    cells = cells.map(([x, y]) => [w - 1 - x, y]);
  }
  for (let i = 0; i < r; i++) {
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    cells = cells.map(([x, y]) => [h - 1 - y, x]);
  }
  return cells;
}

/** A piece's fittings with the piece flipped left to right (if `flip`), then turned `r` quarter turns clockwise, in its placed cells. */
export function turnedFittings(piece: Piece, r: Turn, flip = false): Fitting[] {
  let cells = turnedCells(piece.shape, 0);
  let fits = piece.fittings.map((f) => ({ ...f }));
  if (flip) {
    const w = Math.max(...cells.map((c) => c[0])) + 1;
    fits = fits.map((f) => ({ ...f, x: w - 1 - f.x, side: MIRROR[f.side] }));
  }
  for (let i = 0; i < r; i++) {
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    fits = fits.map((f) => ({ ...f, x: h - 1 - f.y, y: f.x, side: turnSide(f.side, 1) }));
    cells = cells.map(([x, y]) => [h - 1 - y, x]);
  }
  return fits;
}

/** Every side a length of conduit opens on, flipped left to right (if `flip`), then turned `r` quarter turns clockwise. */
export function conduitFittings(conduit: ConduitId, r: Turn, flip = false): Side[] {
  return CONDUIT[conduit].opens.map((side) => placeSide(side, r, flip));
}

/** A length of conduit's openings by channel (what connects to what), placed as `conduitFittings` places them. */
export function conduitChannels(conduit: ConduitId, r: Turn, flip = false): Side[][] {
  return CONDUIT[conduit].channels.map((ch) => ch.map((side) => placeSide(side, r, flip)));
}

/**
 * The placement after a flip as seen: F (`h`) mirrors what is placed left to right, V (`v`) top to bottom. A placement
 * is a mirror (if `flip`) then `r` quarter turns; a mirror after the turn is a mirror before it turned the other way,
 * and V is F then a half turn. So F then F is as it was, and F then V is a half turn.
 */
export function flipped(r: Turn, flip: boolean, axis: 'h' | 'v'): { r: Turn; flip: boolean } {
  return { r: (((axis === 'h' ? 4 : 6) - r) % 4) as Turn, flip: !flip };
}

/** What a build is, by kind: its first core piece's kind (its hum and colour; '' if none), and its modifier kinds, in the order placed. */
export function buildKinds(pieces: readonly Piece[], build: Build): { core: string; mods: string[] } {
  const kinds = build.placed.flatMap((p) => pieces.find((x) => x.id === p.piece)?.kind ?? []);
  return { core: kinds.find(isCoreLook) ?? '', mods: kinds.filter((k) => !isCoreLook(k)) };
}
