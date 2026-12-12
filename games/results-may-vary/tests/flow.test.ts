// What flows through a case (SPEC 10.1), on hand-made pieces in a ray's case (7 by 3; mounts: 0 to 5 the top and
// bottom at x 1, 3, 5, 6 to 8 the front's rows, 9 the back's middle): a core strikes on one feed, a struck core drives
// another, two charges at one end are joined, a meeting of the wrong types passes nothing, a tee splits, conduit
// carries an energy and a charge, a modifier passes the charge on; and each reason a case can't be closed.

import { describe, expect, it } from 'vitest';
import { mountsOf, type FittingType, type Side } from '../src/content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS } from '../src/content/looks.ts';
import { closeProblems, flowOf, partsFor } from '../src/sim/hook/flow.ts';
import type { Build, Piece } from '../src/sim/hook/types.ts';

const A = CORE_LOOKS[0]!.id;
const B = CORE_LOOKS[1]!.id;
const M = MOD_LOOKS[0]!.id;
type F = [Side, FittingType, 'in' | 'out'];
/** A 1 by 1 piece with these fittings. */
const piece = (id: number, kind: string, fits: F[]): Piece => ({ id, kind, shape: 'one', fittings: fits.map(([side, type, dir]) => ({ x: 0, y: 0, side, type, dir })), device: null, ruined: false });
const MOUNTS = mountsOf('ray');
const mount = (side: Side, x: number, y: number) => MOUNTS.findIndex((m) => m.side === side && m.x === x && m.y === y);
const straight = (x0: number, x1: number, y: number): Build['laid'] => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ conduit: 'straight' as const, x: x0 + i, y, r: 0 as const }));
/** A grip and a trigger underneath, at x 5 and 3, where nothing meets them. */
const HANDLE: Build['fitted'] = [
  { mount: mount('S', 5, 2), thing: 'grip' },
  { mount: mount('S', 3, 2), thing: 'trigger' },
];

/** One core at the back of the middle row, its galvanic inlet west and charge out east; conduit on to a barrel. */
function bare(fed = true): { build: Build; pieces: Piece[] } {
  const pieces = [piece(1, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']])];
  const fitted: Build['fitted'] = [{ mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE];
  if (fed) fitted.push({ mount: mount('W', 0, 1), thing: 'pack' });
  return { pieces, build: { case: 'ray', placed: [{ piece: 1, x: 0, y: 1, r: 0 }], laid: straight(1, 6, 1), fitted } };
}

describe('the flow (SPEC 10.1)', () => {
  it('mounts are numbered top and bottom pairs, then the front, then the back', () => {
    expect(MOUNTS).toHaveLength(10);
    expect(MOUNTS.slice(0, 2)).toEqual([
      { side: 'N', x: 1, y: 0 },
      { side: 'S', x: 1, y: 2 },
    ]);
    expect(MOUNTS[9]).toEqual({ side: 'W', x: 0, y: 1 });
    expect(mountsOf('long')).toHaveLength(11);
    expect(mountsOf('box')).toHaveLength(9);
  });

  it('a core strikes on one feed it takes, and its charge reaches the barrel: a ray, closable', () => {
    const { build, pieces } = bare();
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([1]);
    expect(f.fed).toEqual([{ piece: 1, energy: 'galvanic', n: 1 }]);
    expect(f.ends).toEqual([{ mount: mount('E', 6, 1), thing: 'barrel', charges: [{ piece: 1, kind: A, feeds: [{ energy: 'galvanic', n: 1 }], by: null, mods: [] }] }]);
    expect(f.makes).toEqual({ rays: 1, emitters: 0 });
    expect(f.wrong).toEqual([]);
    expect(closeProblems(build, pieces)).toEqual([]);
    expect(partsFor(f.makes)).toBe(4);
  });

  it('an unfed core does not strike: nothing comes out, and the case says so', () => {
    const { build, pieces } = bare(false);
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([]);
    expect(f.ends).toEqual([]);
    expect(f.carrying).toEqual([]);
    expect(closeProblems(build, pieces)).toEqual(['unstruck']);
  });

  it('conduit carries an energy to an inlet and the charge to the barrel, and the flow is listed where it runs', () => {
    const pieces = [piece(1, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']])];
    const build: Build = { case: 'ray', placed: [{ piece: 1, x: 2, y: 1, r: 0 }], laid: [...straight(0, 1, 1), ...straight(3, 6, 1)], fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE] };
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([1]);
    expect(f.carrying).toContainEqual({ x: 0, y: 1, side: 'W', what: 'galvanic', dir: 'in' });
    expect(f.carrying).toContainEqual({ x: 1, y: 1, side: 'E', what: 'galvanic', dir: 'out' });
    expect(f.carrying).toContainEqual({ x: 2, y: 1, side: 'W', what: 'galvanic', dir: 'in' });
    expect(f.carrying).toContainEqual({ x: 2, y: 1, side: 'E', what: 'charge', dir: 'out' });
    expect(f.carrying).toContainEqual({ x: 6, y: 1, side: 'E', what: 'charge', dir: 'out' });
    expect(f.ends).toHaveLength(1);
  });

  it("a struck core's charge into another's charge inlet drives it, unfed: the end carries the driven charge, driven by the first", () => {
    const pieces = [piece(1, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']]), piece(2, B, [['W', 'charge', 'in'], ['E', 'charge', 'out'], ['N', 'od', 'in']])];
    const build: Build = { case: 'ray', placed: [{ piece: 1, x: 0, y: 1, r: 0 }, { piece: 2, x: 1, y: 1, r: 0 }], laid: straight(2, 6, 1), fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE] };
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([1, 2]);
    expect(f.fed).toEqual([{ piece: 1, energy: 'galvanic', n: 1 }]);
    expect(f.ends[0]!.charges).toEqual([{ piece: 2, kind: B, feeds: [], by: { piece: 1, kind: A, feeds: [{ energy: 'galvanic', n: 1 }], by: null, mods: [] }, mods: [] }]);
    expect(closeProblems(build, pieces)).toEqual([]);
  });

  it('two cores driving each other: the charge never runs back into a core already in its chain', () => {
    const pieces = [piece(1, A, [['W', 'galvanic', 'in'], ['E', 'charge', 'out'], ['S', 'charge', 'in']]), piece(2, B, [['W', 'charge', 'in'], ['S', 'charge', 'out'], ['E', 'charge', 'out']])];
    const build: Build = {
      case: 'ray',
      placed: [
        { piece: 1, x: 0, y: 1, r: 0 },
        { piece: 2, x: 1, y: 1, r: 0 },
      ],
      // B's charge out of its south side, round under A, and up into A's charge inlet.
      laid: [{ conduit: 'elbow', x: 1, y: 2, r: 1 }, { conduit: 'elbow', x: 0, y: 2, r: 2 }, ...straight(2, 6, 1)],
      fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE],
    };
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([1, 2]);
    const c = f.ends[0]!.charges;
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe(B);
    expect(c[0]!.by!.kind).toBe(A);
    expect(c[0]!.by!.by).toBeNull();
  });

  it("two cores' charges brought to one end are joined (through a tee)", () => {
    const pieces = [piece(1, A, [['N', 'galvanic', 'in'], ['E', 'charge', 'out']]), piece(2, B, [['S', 'pneuma', 'in'], ['E', 'charge', 'out']])];
    const build: Build = {
      case: 'ray',
      placed: [
        { piece: 1, x: 1, y: 0, r: 0 },
        { piece: 2, x: 1, y: 2, r: 0 },
      ],
      laid: [{ conduit: 'elbow', x: 2, y: 0, r: 0 }, { conduit: 'tee', x: 2, y: 1, r: 3 }, { conduit: 'elbow', x: 2, y: 2, r: 1 }, ...straight(3, 6, 1)],
      fitted: [{ mount: mount('N', 1, 0), thing: 'pack' }, { mount: mount('S', 1, 2), thing: 'bottle' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE],
    };
    const f = flowOf(build, pieces);
    expect(f.struck).toEqual([1, 2]);
    expect(f.ends).toHaveLength(1);
    expect(f.ends[0]!.charges.map((c) => [c.kind, c.by, c.feeds])).toEqual([
      [A, null, [{ energy: 'galvanic', n: 1 }]],
      [B, null, [{ energy: 'pneuma', n: 1 }]],
    ]);
    expect(closeProblems(build, pieces)).toEqual([]);
  });

  it('a tee splits one charge so that two ends carry it: two rays, one form', () => {
    const pieces = [piece(1, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']])];
    const build: Build = {
      case: 'ray',
      placed: [{ piece: 1, x: 0, y: 1, r: 0 }],
      laid: [
        { conduit: 'tee', x: 1, y: 1, r: 1 },
        { conduit: 'straight', x: 1, y: 0, r: 1 },
        { conduit: 'straight', x: 1, y: 2, r: 1 },
      ],
      fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('N', 1, 0), thing: 'barrel' }, { mount: mount('S', 1, 2), thing: 'barrel' }, ...HANDLE],
    };
    const f = flowOf(build, pieces);
    expect(f.ends.map((e) => [e.mount, e.charges.map((c) => c.piece)])).toEqual([
      [mount('N', 1, 0), [1]],
      [mount('S', 1, 2), [1]],
    ]);
    expect(f.makes).toEqual({ rays: 2, emitters: 0 });
    expect(partsFor(f.makes)).toBe(4);
    expect(partsFor({ rays: 1, emitters: 1 })).toBe(10);
  });

  it('a modifier passes the charge on and is in its way; two are met in order', () => {
    const pieces = [piece(1, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']]), piece(2, M, [['W', 'charge', 'in'], ['E', 'charge', 'out']]), piece(3, M, [['W', 'charge', 'in'], ['E', 'charge', 'out']])];
    const one: Build = { case: 'ray', placed: [{ piece: 1, x: 0, y: 1, r: 0 }, { piece: 2, x: 1, y: 1, r: 0 }], laid: straight(2, 6, 1), fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE] };
    expect(flowOf(one, pieces).ends[0]!.charges[0]!.mods).toEqual([M]);
    const two: Build = { ...one, placed: [...one.placed, { piece: 3, x: 2, y: 1, r: 0 }], laid: straight(3, 6, 1) };
    expect(flowOf(two, pieces).ends[0]!.charges[0]!.mods).toEqual([M, M]);
    // Turned the wrong way round, a modifier passes nothing: the charge meets its outlet.
    const back: Build = { ...one, placed: [one.placed[0]!, { piece: 2, x: 1, y: 1, r: 2 }] };
    expect(flowOf(back, pieces).ends).toEqual([]);
  });

  it('a meeting of the wrong types passes nothing and is listed', () => {
    // An energy at a charge inlet.
    const pieces = [piece(1, A, [['W', 'charge', 'in'], ['E', 'charge', 'out'], ['N', 'galvanic', 'in']])];
    const build: Build = { case: 'ray', placed: [{ piece: 1, x: 0, y: 1, r: 0 }], laid: straight(1, 6, 1), fitted: [{ mount: mount('W', 0, 1), thing: 'pack' }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE] };
    const f = flowOf(build, pieces);
    expect(f.wrong).toEqual([{ x: 0, y: 1, side: 'W' }]);
    expect(f.struck).toEqual([]);
    // An energy at an inlet of another energy.
    const odd = [piece(1, A, [['W', 'pneuma', 'in'], ['E', 'charge', 'out'], ['N', 'galvanic', 'in']])];
    expect(flowOf(build, odd).wrong).toEqual([{ x: 0, y: 1, side: 'W' }]);
    // A charge at an energy inlet: the core's own charge led round, over it, into its own galvanic inlet.
    const round = [piece(1, A, [['N', 'galvanic', 'in'], ['E', 'charge', 'out'], ['W', 'pneuma', 'in']])];
    const loop: Build = {
      case: 'ray',
      placed: [{ piece: 1, x: 0, y: 1, r: 0 }],
      laid: [
        { conduit: 'elbow', x: 1, y: 1, r: 1 },
        { conduit: 'elbow', x: 1, y: 0, r: 0 },
        { conduit: 'elbow', x: 0, y: 0, r: 3 },
      ],
      fitted: [{ mount: mount('W', 0, 1), thing: 'bottle' }, ...HANDLE],
    };
    const g = flowOf(loop, round);
    expect(g.struck).toEqual([1]);
    expect(g.fed).toEqual([{ piece: 1, energy: 'pneuma', n: 1 }]);
    expect(g.wrong).toEqual([{ x: 0, y: 1, side: 'N' }]);
  });
});

describe("closing the case: the case's own rules (SPEC 10.1)", () => {
  it('names each problem, once, in order', () => {
    const { build, pieces } = bare();
    const core = piece(5, A, [['E', 'charge', 'out'], ['W', 'galvanic', 'in']]);
    const all = [...pieces, core, piece(6, A, []), piece(7, M, [])];
    const ok = (b: Build) => closeProblems(b, all);
    expect(ok(build)).toEqual([]);
    expect(ok({ ...build, placed: [] })).toEqual(['empty']);
    expect(ok({ ...build, placed: [{ piece: 1, x: 7, y: 1, r: 0 }] })).toContain('outside');
    expect(ok({ ...build, laid: [...build.laid, { conduit: 'straight', x: 0, y: 1, r: 0 }] })).toContain('overlap');
    expect(ok({ ...build, fitted: [...build.fitted, { mount: mount('N', 1, 0), thing: 'grip' }] })).toContain('badMount'); // a grip goes underneath
    expect(ok({ ...build, fitted: [...build.fitted, { mount: 99, thing: 'barrel' }] })).toContain('badMount');
    expect(ok({ ...build, fitted: [...build.fitted, { mount: mount('E', 6, 1), thing: 'barrel' }] })).toContain('badMount'); // two on one mount
    expect(ok({ ...build, fitted: [...build.fitted, ...[0, 2, 4].map((m) => ({ mount: m, thing: 'barrel' as const }))] })).toContain('tooMany');
    expect(ok({ ...build, laid: [...build.laid, ...straight(0, 2, 0), ...straight(0, 2, 2)] })).toContain('tooMany');
    expect(ok({ ...build, placed: [...build.placed, { piece: 5, x: 0, y: 0, r: 0 }, { piece: 6, x: 1, y: 0, r: 0 }] })).toContain('tooManyCores');
    expect(ok({ ...build, placed: [{ piece: 7, x: 0, y: 1, r: 0 }] })).toEqual(['noCore']);
    expect(ok({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'pack') })).toEqual(['unstruck']);
    expect(ok({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'barrel') })).toEqual(['noEnd']);
    expect(ok({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'trigger') })).toEqual(['noTrigger']);
    expect(ok({ ...build, fitted: build.fitted.filter((f) => f.thing !== 'grip') })).toEqual(['noGrip']);
    expect(ok({ case: 'ray', placed: [], laid: [], fitted: [] })).toEqual(['empty', 'noTrigger']);
  });
});
