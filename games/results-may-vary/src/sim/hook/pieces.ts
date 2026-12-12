// Pieces (SPEC 10.1): what lies in the stores, and a piece or a length of conduit turned in a case. Reads no laws
// (nor does anything it imports), so the screens may use it. A piece is in the stores while it is in no device and
// not ruined; its size and fittings never change.

import { CONDUIT, SHAPES, SIDES, type ConduitId, type ShapeId, type Side, type Turn } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { GameState } from '../state.ts';
import type { Build, Fitting, Piece } from './types.ts';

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

const turnSide = (side: Side, r: number): Side => SIDES[(SIDES.indexOf(side) + r) % 4]!;

/** A shape's cells turned `r` quarter turns clockwise, their top left kept at (0, 0). */
export function turnedCells(shape: ShapeId, r: Turn): [number, number][] {
  let cells = SHAPES[shape].map(([x, y]): [number, number] => [x, y]);
  for (let i = 0; i < r; i++) {
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    cells = cells.map(([x, y]) => [h - 1 - y, x]);
  }
  return cells;
}

/** A piece's fittings with the piece turned `r` quarter turns clockwise, in its turned cells. */
export function turnedFittings(piece: Piece, r: Turn): Fitting[] {
  let cells = turnedCells(piece.shape, 0);
  let fits = piece.fittings.map((f) => ({ ...f }));
  for (let i = 0; i < r; i++) {
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    fits = fits.map((f) => ({ ...f, x: h - 1 - f.y, y: f.x, side: turnSide(f.side, 1) }));
    cells = cells.map(([x, y]) => [h - 1 - y, x]);
  }
  return fits;
}

/** The sides a length of conduit opens on, turned `r` quarter turns clockwise. */
export function conduitFittings(conduit: ConduitId, r: Turn): Side[] {
  return CONDUIT[conduit].opens.map((side) => turnSide(side, r));
}

/** What a build is, by kind: its first core piece's kind (its hum and colour; '' if none), and its modifier kinds, in the order placed. */
export function buildKinds(pieces: readonly Piece[], build: Build): { core: string; mods: string[] } {
  const kinds = build.placed.flatMap((p) => pieces.find((x) => x.id === p.piece)?.kind ?? []);
  return { core: kinds.find(isCoreLook) ?? '', mods: kinds.filter((k) => !isCoreLook(k)) };
}
