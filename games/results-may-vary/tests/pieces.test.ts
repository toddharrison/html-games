// Pieces (SPEC 10.1): each component in the stores is a piece with its own size and fittings, rolled on the
// `pieces` stream as it enters and never changed; the starting stock; a piece turned and flipped in a case.

import { cloneRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { CONDUIT_IDS, SHAPE_IDS, SHAPES, type Side, type Turn } from '../src/content/bench.ts';
import { isCoreLook } from '../src/content/looks.ts';
import { conduitChannels, conduitFittings, flipped, heldCount, heldPieces, storeKinds, turnedCells, turnedFittings } from '../src/sim/hook/pieces.ts';
import type { Fitting, Piece } from '../src/sim/hook/types.ts';
import { givePiece } from '../src/sim/hook/stores.ts';
import { feedOf } from '../src/sim/laws.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { testState } from './helpers.ts';

const SEEDS = Array.from({ length: 100 }, (_, i) => `pieces-${i}`);
const STEP: Record<Side, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

describe('pieces (SPEC 10.1)', () => {
  it('the starting stock: 18 pieces, three of each of the six kinds stocked, ids from 1, all in the stores', () => {
    for (const seed of SEEDS) {
      const s = testState(seed);
      expect(s.hook.pieces).toHaveLength(18);
      expect(s.hook.pieces.map((p) => p.id)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
      const kinds = storeKinds(s);
      expect(kinds).toHaveLength(6);
      expect(kinds.filter(isCoreLook)).toHaveLength(3);
      for (const k of kinds) expect(heldCount(s, k), seed).toBe(3);
      expect(heldPieces(s)).toHaveLength(18);
      expect(s.known.kinds.map((p) => p.kind)).toEqual(kinds);
    }
  });

  it('sizes only of the four shapes; each fitting on a free side of one of its cells, never two on one side', () => {
    for (const seed of SEEDS) {
      for (const p of testState(seed).hook.pieces) {
        expect(SHAPE_IDS).toContain(p.shape);
        const cells: readonly (readonly [number, number])[] = SHAPES[p.shape];
        for (const f of p.fittings) {
          expect(cells.some(([x, y]) => x === f.x && y === f.y)).toBe(true);
          expect(cells.some(([x, y]) => x === f.x + STEP[f.side][0] && y === f.y + STEP[f.side][1])).toBe(false);
        }
        const sides = p.fittings.map((f) => `${f.x},${f.y},${f.side}`);
        expect(sides.every((k, i) => sides.indexOf(k) === i)).toBe(true);
      }
    }
  });

  it('a core piece has its charge outlet and an inlet its kind takes; every inlet of an energy is one its kind takes', () => {
    for (const seed of SEEDS) {
      const s = testState(seed);
      for (const p of s.hook.pieces.filter((x) => isCoreLook(x.kind))) {
        expect(p.fittings[0]).toMatchObject({ type: 'charge', dir: 'out' });
        const second = p.fittings[1]!;
        expect(second.dir).toBe('in');
        expect(second.type).not.toBe('charge');
        for (const f of p.fittings) {
          if (f.type === 'charge') continue;
          expect(f.dir).toBe('in');
          expect(feedOf(s.laws, p.kind, f.type), `${seed} ${p.kind} ${f.type}`).not.toBeNull();
        }
      }
    }
  });

  it('a modifier piece has a charge inlet and outlet, and at most a second of each', () => {
    for (const seed of SEEDS) {
      for (const p of testState(seed).hook.pieces.filter((x) => !isCoreLook(x.kind))) {
        expect(p.fittings.every((f) => f.type === 'charge')).toBe(true);
        const ins = p.fittings.filter((f) => f.dir === 'in').length;
        const outs = p.fittings.filter((f) => f.dir === 'out').length;
        expect(ins).toBeGreaterThanOrEqual(1);
        expect(outs).toBeGreaterThanOrEqual(1);
        expect(ins).toBeLessThanOrEqual(2);
        expect(outs).toBeLessThanOrEqual(2);
      }
    }
  });

  it('the same seed gives the same pieces; another, others', () => {
    expect(testState('p1').hook.pieces).toEqual(testState('p1').hook.pieces);
    expect(testState('p1').hook.pieces).not.toEqual(testState('p2').hook.pieces);
  });

  it('a new piece rolls only the `pieces` stream, and takes the next id', () => {
    const s = testState('p3');
    const before = Object.fromEntries(STREAMS.map((n) => [n, cloneRng(s.rng[n])]));
    const p = givePiece(s, storeKinds(s)[0]!);
    expect(p.id).toBe(19);
    for (const n of STREAMS) {
      if (n === 'pieces') expect(s.rng[n]).not.toEqual(before[n]);
      else expect(s.rng[n], n).toEqual(before[n]);
    }
  });

  it('a piece turned keeps every fitting on a free side of its turned cells; a turn is clockwise', () => {
    for (const p of testState('p4').hook.pieces) {
      expect(turnedFittings(p, 0)).toEqual(p.fittings);
      for (const r of [1, 2, 3] as const) {
        const cells = turnedCells(p.shape, r);
        for (const f of turnedFittings(p, r)) {
          expect(cells.some(([x, y]) => x === f.x && y === f.y)).toBe(true);
          expect(cells.some(([x, y]) => x === f.x + STEP[f.side][0] && y === f.y + STEP[f.side][1])).toBe(false);
        }
      }
    }
    const p = testState('p4').hook.pieces[0]!;
    expect(turnedCells('bar2', 1)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(turnedFittings({ ...p, shape: 'bar2', fittings: [{ x: 1, y: 0, side: 'E', type: 'charge', dir: 'out' }] }, 1)).toEqual([{ x: 0, y: 1, side: 'S', type: 'charge', dir: 'out' }]);
    expect(turnedFittings({ ...p, shape: 'bar3', fittings: [{ x: 2, y: 0, side: 'N', type: 'charge', dir: 'in' }] }, 2)).toEqual([{ x: 0, y: 0, side: 'S', type: 'charge', dir: 'in' }]);
  });

  /** A piece's cells and fittings as placed, as sorted text, after `see` maps each (x, y, side) within a box w by h. */
  const placedAs = (p: Piece, r: Turn, flip: boolean, see: (x: number, y: number, side: Side, w: number, h: number) => [number, number, Side] = (x, y, side) => [x, y, side]) => {
    const cells = turnedCells(p.shape, r, flip);
    const w = Math.max(...cells.map((c) => c[0])) + 1;
    const h = Math.max(...cells.map((c) => c[1])) + 1;
    const at = (x: number, y: number, side: Side) => see(x, y, side, w, h).join();
    return {
      cells: cells.map(([x, y]) => at(x, y, 'N').slice(0, -2)).sort(),
      fits: turnedFittings(p, r, flip).map((f: Fitting) => `${at(f.x, f.y, f.side)}:${f.type}:${f.dir}`).sort(),
    };
  };
  const H: Record<Side, Side> = { N: 'N', E: 'W', S: 'S', W: 'E' };
  const V: Record<Side, Side> = { N: 'S', E: 'E', S: 'N', W: 'W' };

  it('flipped, a piece is mirrored left to right and then turned: F mirrors what is placed as seen, V top to bottom', () => {
    for (const p of testState('p4').hook.pieces) {
      for (const r of [0, 1, 2, 3] as const) {
        for (const flip of [false, true]) {
          const f = flipped(r, flip, 'h');
          const v = flipped(r, flip, 'v');
          expect(placedAs(p, f.r, f.flip), `${p.id} F`).toEqual(placedAs(p, r, flip, (x, y, side, w) => [w - 1 - x, y, H[side]]));
          expect(placedAs(p, v.r, v.flip), `${p.id} V`).toEqual(placedAs(p, r, flip, (x, y, side, _w, h) => [x, h - 1 - y, V[side]]));
          // Every fitting still on a free side of its placed cells.
          const cells = turnedCells(p.shape, r, flip);
          for (const x of turnedFittings(p, r, flip)) {
            expect(cells.some(([a, b]) => a === x.x && b === x.y)).toBe(true);
            expect(cells.some(([a, b]) => a === x.x + STEP[x.side][0] && b === x.y + STEP[x.side][1])).toBe(false);
          }
        }
      }
    }
  });

  it('F then F is as it was; F then V is a half turn; the piece itself never changes', () => {
    const p = testState('p4').hook.pieces[0]!;
    const before = structuredClone(p);
    for (const r of [0, 1, 2, 3] as const) {
      for (const flip of [false, true]) {
        const f = flipped(r, flip, 'h');
        expect(flipped(f.r, f.flip, 'h')).toEqual({ r, flip });
        const v = flipped(f.r, f.flip, 'v');
        expect(v).toEqual({ r: (r + 2) % 4, flip });
        expect(placedAs(p, v.r, v.flip)).toEqual(placedAs(p, r, flip, (x, y, side, w, h) => [w - 1 - x, h - 1 - y, H[V[side]]]));
      }
    }
    expect(turnedFittings(p, 1, true)).not.toEqual(turnedFittings(p, 1));
    expect(p).toEqual(before);
  });

  it('conduit flipped opens on the mirrored sides; a channel stays a channel', () => {
    expect(conduitFittings('elbow', 0, true)).toEqual(['E', 'S']);
    expect(conduitChannels('double', 0)).toEqual([
      ['W', 'S'],
      ['N', 'E'],
    ]);
    expect(conduitChannels('double', 0, true)).toEqual([
      ['E', 'S'],
      ['N', 'W'],
    ]);
    for (const c of CONDUIT_IDS) for (const r of [0, 1, 2, 3] as const) for (const flip of [false, true]) expect(conduitChannels(c, r, flip).flat().sort()).toEqual([...conduitFittings(c, r, flip)].sort());
  });
});
