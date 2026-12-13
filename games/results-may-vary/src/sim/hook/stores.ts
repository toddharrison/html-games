// A component entering the stores (SPEC 10.1): a new piece of its kind, its size and fittings rolled on the `pieces`
// stream, and never changed after; or a source, a glass vial (its shape rolled on the `vials` stream, unless given) or
// a battery pack, empty. Reads the laws (which energies a core kind takes), so the screens may not import
// it. A core piece has a charge outlet and an inlet for one of its kind's energies, then, as its sides allow, an inlet
// for another core's charge, inlets for its other energies, up to two more outlets, and second inlets; a modifier
// piece a charge inlet and outlet, perhaps a second of each. Each fitting goes on a free side of one of its cells,
// drawn at random.

import { chance, nextInt, shuffle, type RngState } from '@html-games/core';
import { BENCH, SHAPE_IDS, SHAPES, SIDES, VIAL_SHAPE_IDS, type FittingType, type ShapeId, type VialShapeId } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { GameState } from '../state.ts';
import { STEP } from './pieces.ts';
import type { Fitting, Piece, Source } from './types.ts';

function rollShape(r: RngState): ShapeId {
  const total = SHAPE_IDS.reduce((a, id) => a + BENCH.shapeOdds[id], 0);
  let roll = nextInt(r, total);
  for (const id of SHAPE_IDS) {
    roll -= BENCH.shapeOdds[id];
    if (roll < 0) return id;
  }
  return SHAPE_IDS[0]!;
}

/** A new piece of `kind` into the stores. */
export function givePiece(s: GameState, kind: string): Piece {
  const r = s.rng.pieces;
  const shape = rollShape(r);
  const cells: readonly (readonly [number, number])[] = SHAPES[shape];
  const has = (x: number, y: number) => cells.some(([a, b]) => a === x && b === y);
  const free = shuffle(
    r,
    cells.flatMap(([x, y]) => SIDES.filter((side) => !has(x + STEP[side][0], y + STEP[side][1])).map((side) => ({ x, y, side }))),
  );
  const fittings: Fitting[] = [];
  const add = (type: FittingType, dir: 'in' | 'out') => {
    const at = free.pop();
    if (at) fittings.push({ ...at, type, dir });
  };
  if (isCoreLook(kind)) {
    const takes = shuffle(
      r,
      s.laws.feeds.filter((f) => f.look === kind).map((f) => f.energy),
    );
    add('charge', 'out');
    for (const e of takes.slice(0, 1)) add(e, 'in');
    add('charge', 'in');
    for (const e of takes.slice(1)) add(e, 'in');
    for (let k = nextInt(r, BENCH.extraOutlets + 1); k > 0; k--) add('charge', 'out');
    for (const e of takes) if (chance(r, BENCH.secondInlet.num, BENCH.secondInlet.den)) add(e, 'in');
  } else {
    add('charge', 'in');
    add('charge', 'out');
    if (chance(r, BENCH.modSecond.num, BENCH.modSecond.den)) add('charge', 'in');
    if (chance(r, BENCH.modSecond.num, BENCH.modSecond.den)) add('charge', 'out');
  }
  const piece: Piece = { id: s.hook.pieces.length + 1, kind, shape, fittings, device: null, ruined: false };
  s.hook.pieces.push(piece);
  return piece;
}

/** A new source into the stores, empty: a battery pack (its energy galvanic, always), or a glass vial of `shape` (rolled on the `vials` stream, each as likely, when not given). */
export function giveSource(s: GameState, thing: Source['thing'], shape?: VialShapeId): Source {
  const src: Source = {
    id: s.hook.sources.length + 1,
    thing,
    shape: thing === 'vial' ? (shape ?? VIAL_SHAPE_IDS[nextInt(s.rng.vials, VIAL_SHAPE_IDS.length)]!) : null,
    energy: thing === 'pack' ? 'galvanic' : null,
    level: 0,
    device: null,
  };
  s.hook.sources.push(src);
  return src;
}
