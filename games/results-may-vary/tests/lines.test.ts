// The lines of a case and what a use draws on them (SPEC 10.1, 10.7), on hand-made pieces in a ray's case (mounts:
// 0 the top at x 1, 9 the back): a line is one energy's run from its sources to its inlets; each inlet asks the dial's
// dose; the sources give in mount order, a vial no more than it lets through, a pack whatever is asked; what is given
// is shared evenly among the inlets, an odd measure not drawn, and an inlet's share is its volume. An inlet given
// nothing is not fed. The examples of the second playtest's calls, and each shape's numbers.

import { describe, expect, it } from 'vitest';
import { mountsOf, VIAL_SHAPE_IDS, VIAL_SHAPES, type EnergyId, type FittingType, type Side, type VialShapeId } from '../src/content/bench.ts';
import { CORE_LOOKS } from '../src/content/looks.ts';
import { flowOf, key } from '../src/sim/hook/flow.ts';
import { canUse, drawOf, endsAt, linesOf, sourcesOn, usesOf } from '../src/sim/hook/lines.ts';
import type { Build, Piece, Source } from '../src/sim/hook/types.ts';

const A = CORE_LOOKS[0]!.id;
const B = CORE_LOOKS[1]!.id;
type F = [Side, FittingType, 'in' | 'out'];
const piece = (id: number, kind: string, fits: F[]): Piece => ({ id, kind, shape: 'one', fittings: fits.map(([side, type, dir]) => ({ x: 0, y: 0, side, type, dir })), device: null, ruined: false });
const MOUNTS = mountsOf('ray');
const mount = (side: Side, x: number, y: number) => MOUNTS.findIndex((m) => m.side === side && m.x === x && m.y === y);
const TOP = mount('N', 1, 0);
const BACK = mount('W', 0, 1);
const vial = (id: number, shape: VialShapeId, energy: EnergyId, level: number = VIAL_SHAPES[shape].holds): Source => ({ id, thing: 'vial', shape, energy: level ? energy : null, level, device: null });
const pack = (id: number, level: number = 8): Source => ({ id, thing: 'pack', shape: null, energy: 'galvanic', level, device: null });
const HANDLE: Build['fitted'] = [
  { mount: mount('S', 5, 2), thing: 'grip' },
  { mount: mount('S', 3, 2), thing: 'trigger' },
];

/**
 * One core at (1, 1) with inlets of `energy` north (and south, with `two`), its charge out east along the middle row
 * to a barrel on the front. From the back's mount a tee splits the run up and down, round to both inlets; the top
 * mount joins the run too (a tee at (1, 0)), so a source there is on the same line.
 */
function rig(energy: EnergyId, two: boolean, fitted: Build['fitted']): { build: Build; pieces: Piece[] } {
  const fits: F[] = [['N', energy, 'in'], ['E', 'charge', 'out']];
  if (two) fits.push(['S', energy, 'in']);
  return {
    pieces: [piece(1, A, fits)],
    build: {
      case: 'ray',
      placed: [{ piece: 1, x: 1, y: 1, r: 0 }],
      laid: [
        { conduit: 'tee', x: 0, y: 1, r: 1 },
        { conduit: 'elbow', x: 0, y: 0, r: 3 },
        { conduit: 'tee', x: 1, y: 0, r: 1 },
        { conduit: 'elbow', x: 0, y: 2, r: 2 },
        { conduit: 'elbow', x: 1, y: 2, r: 1 },
        ...[2, 3, 4, 5, 6].map((x) => ({ conduit: 'straight' as const, x, y: 1, r: 0 as const })),
      ],
      fitted: [...fitted, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE],
    },
  };
}
const N_IN = key(1, 1, 'N');
const S_IN = key(1, 1, 'S');

describe('lines (SPEC 10.1)', () => {
  it('sources whose runs meet are one line, in mount order, reaching the inlets of its energy', () => {
    const { build, pieces } = rig('pneuma', true, [
      { mount: BACK, thing: 'vial', source: 2 },
      { mount: TOP, thing: 'vial', source: 1 },
    ]);
    const lines = linesOf(build, pieces, [vial(1, 'vial', 'pneuma'), vial(2, 'phial', 'pneuma')]);
    expect(lines).toEqual([{ energy: 'pneuma', mounts: [TOP, BACK], inlets: [N_IN, S_IN], level: 10 }]);
  });

  it('two energies meeting in one run of brass are a line each, to its own energy’s inlets; one reaching none of its own is on no line', () => {
    // The flow marks the caloric current's meetings wrong; the caloric vial feeds nothing and is on no line.
    const { build, pieces } = rig('pneuma', true, [
      { mount: TOP, thing: 'vial', source: 1 },
      { mount: BACK, thing: 'vial', source: 2 },
    ]);
    expect(linesOf(build, pieces, [vial(1, 'vial', 'caloric'), vial(2, 'vial', 'pneuma')])).toEqual([{ energy: 'pneuma', mounts: [BACK], inlets: [N_IN, S_IN], level: 6 }]);
    // A pneuma core with a pneuma inlet north and a caloric inlet south: two lines from the one run.
    const mixed = [piece(1, A, [['N', 'pneuma', 'in'], ['S', 'caloric', 'in'], ['E', 'charge', 'out']])];
    expect(linesOf(build, mixed, [vial(1, 'vial', 'caloric'), vial(2, 'bulb', 'pneuma')])).toEqual([
      { energy: 'caloric', mounts: [TOP], inlets: [S_IN], level: 6 },
      { energy: 'pneuma', mounts: [BACK], inlets: [N_IN], level: 9 },
    ]);
    // The grip as a handle, meeting nothing, is on no line.
    expect(linesOf(build, pieces, [vial(1, 'vial', 'pneuma'), vial(2, 'vial', 'pneuma')]).flatMap((l) => l.mounts)).not.toContain(mount('S', 5, 2));
  });

  it('an empty vial is on the first line its run meets; empty vials alone, on a line of the inlets they reach, which gives nothing', () => {
    const { build, pieces } = rig('pneuma', true, [
      { mount: TOP, thing: 'vial', source: 1 },
      { mount: BACK, thing: 'vial', source: 2 },
    ]);
    expect(linesOf(build, pieces, [vial(1, 'vial', 'pneuma', 0), vial(2, 'vial', 'pneuma')])).toEqual([{ energy: 'pneuma', mounts: [TOP, BACK], inlets: [N_IN, S_IN], level: 6 }]);
    expect(linesOf(build, pieces, [vial(1, 'vial', 'pneuma', 0), vial(2, 'bulb', 'pneuma', 0)])).toEqual([{ energy: 'pneuma', mounts: [TOP, BACK], inlets: [N_IN, S_IN], level: 0 }]);
  });

  it('each source on a build as drawn, in mount order, the grip’s cell among them', () => {
    const { build } = rig('pneuma', false, [
      { mount: BACK, thing: 'pack', source: 3 },
      { mount: TOP, thing: 'vial', source: 1 },
    ]);
    const on = sourcesOn({ ...build, fitted: build.fitted.map((f) => (f.thing === 'grip' ? { ...f, level: 2 } : f)) }, [vial(1, 'thistle', 'od', 4), pack(3, 5)]);
    expect(on).toEqual([
      { mount: TOP, thing: 'vial', source: 1, shape: 'thistle', energy: 'od', level: 4, holds: 6, lets: 3 },
      { mount: mount('S', 5, 2), thing: 'grip', source: null, shape: null, energy: 'galvanic', level: 2, holds: 4, lets: null },
      { mount: BACK, thing: 'pack', source: 3, shape: null, energy: 'galvanic', level: 5, holds: 8, lets: null },
    ]);
  });
});

/** `rig` with this source on the back, feeding one inlet or two. */
const one = (src: Source, thing: 'vial' | 'pack' = 'vial') => rig(src.energy ?? 'pneuma', false, [{ mount: BACK, thing, source: src.id }]);
const two = (src: Source, thing: 'vial' | 'pack' = 'vial') => rig(src.energy ?? 'pneuma', true, [{ mount: BACK, thing, source: src.id }]);

describe('the draw (SPEC 10.1, 10.7): the examples', () => {
  it('a phial into one inlet gives volume 1 at any dial', () => {
    const src = vial(1, 'phial', 'pneuma');
    const { build, pieces } = one(src);
    for (const dose of [1, 2, 3]) {
      const d = drawOf(build, pieces, [src], dose);
      expect(d.given).toEqual({ [N_IN]: 1 });
      expect(d.lines[0]).toMatchObject({ each: 1, drawn: 1, why: null, takes: [{ mount: BACK, source: 1, n: 1 }] });
    }
  });

  it('a thistle tube into one inlet at dial 3 gives 3, and is empty in two uses', () => {
    const src = vial(1, 'thistle', 'caloric');
    const { build, pieces } = one(src);
    expect(drawOf(build, pieces, [src], 3).given).toEqual({ [N_IN]: 3 });
    expect(usesOf(build, pieces, [src], 3).map((u) => u.uses)).toEqual([2]);
  });

  it('a thistle tube into two inlets at dial 3 gives 1 each and draws 2', () => {
    const src = vial(1, 'thistle', 'caloric');
    const { build, pieces } = two(src);
    const d = drawOf(build, pieces, [src], 3);
    expect(d.given).toEqual({ [N_IN]: 1, [S_IN]: 1 });
    expect(d.lines[0]).toMatchObject({ each: 1, drawn: 2, takes: [{ mount: BACK, source: 1, n: 2 }] });
  });

  it('a phial into two inlets feeds neither and draws nothing', () => {
    const src = vial(1, 'phial', 'od');
    const { build, pieces } = two(src);
    for (const dose of [1, 2, 3]) {
      const d = drawOf(build, pieces, [src], dose);
      expect(d.given).toEqual({ [N_IN]: 0, [S_IN]: 0 });
      expect(d.lines[0]).toMatchObject({ each: 0, drawn: 0, why: 'short', takes: [] });
      expect(canUse(build, pieces, [src], dose)).toBe(false);
    }
    expect(usesOf(build, pieces, [src], 1).map((u) => u.uses)).toEqual([0]);
  });

  it('two vials on a line into one inlet at dial 3 give 3: two from the first (in mount order) and one from the next', () => {
    const first = vial(1, 'vial', 'pneuma');
    const next = vial(2, 'vial', 'pneuma');
    const { build, pieces } = rig('pneuma', false, [
      { mount: BACK, thing: 'vial', source: 2 },
      { mount: TOP, thing: 'vial', source: 1 },
    ]);
    const d = drawOf(build, pieces, [first, next], 3);
    expect(d.given).toEqual({ [N_IN]: 3 });
    expect(d.lines[0]!.takes).toEqual([
      { mount: TOP, source: 1, n: 2 },
      { mount: BACK, source: 2, n: 1 },
    ]);
  });

  it('a pack into two inlets at dial 2 gives 2 each', () => {
    const src = pack(1);
    const { build, pieces } = two(src, 'pack');
    const d = drawOf(build, pieces, [src], 2);
    expect(d.given).toEqual({ [N_IN]: 2, [S_IN]: 2 });
    expect(d.lines[0]).toMatchObject({ each: 2, drawn: 4, takes: [{ mount: BACK, source: 1, n: 4 }] });
    expect(usesOf(build, pieces, [src], 2).map((u) => u.uses)).toEqual([2]);
  });

  it('the grip’s cell gives whatever is asked, as a pack does, up to what it holds; its level is on its own entry', () => {
    // A core over the grip: its galvanic inlet south, conduit down to the grip on the bottom at x 1.
    const pieces = [piece(1, A, [['S', 'galvanic', 'in'], ['E', 'charge', 'out']])];
    const build: Build = {
      case: 'ray',
      placed: [{ piece: 1, x: 1, y: 1, r: 0 }],
      laid: [{ conduit: 'straight', x: 1, y: 2, r: 1 }, ...[2, 3, 4, 5, 6].map((x) => ({ conduit: 'straight' as const, x, y: 1, r: 0 as const }))],
      fitted: [{ mount: mount('S', 1, 2), thing: 'grip', level: 4 }, { mount: mount('S', 3, 2), thing: 'trigger' }, { mount: mount('E', 6, 1), thing: 'barrel' }],
    };
    expect(drawOf(build, pieces, [], 3).lines[0]).toMatchObject({ each: 3, takes: [{ mount: mount('S', 1, 2), source: null, n: 3 }] });
    // 4 measures at dial 3: 3, then the 1 left.
    expect(usesOf(build, pieces, [], 3).map((u) => u.uses)).toEqual([2]);
    const flat: Build = { ...build, fitted: build.fitted.map(({ level: _level, ...f }) => f) };
    expect(drawOf(flat, pieces, [], 3).lines[0]).toMatchObject({ each: 0, why: 'empty' });
  });

  it('an empty source gives nothing: its inlets get nothing, and why', () => {
    const src = vial(1, 'bulb', 'pneuma', 0);
    const { build, pieces } = one(src);
    expect(drawOf(build, pieces, [src], 2).lines[0]).toMatchObject({ each: 0, why: 'empty' });
    expect(canUse(build, pieces, [src], 1)).toBe(false);
  });
});

describe("each vial shape's numbers (SPEC 10.1)", () => {
  it('holds and lets through as the glass says: into one inlet, the volume and the uses at each dial', () => {
    const expected: Record<VialShapeId, { volume: number[]; uses: number[] }> = {
      phial: { volume: [1, 1, 1], uses: [4, 4, 4] },
      vial: { volume: [1, 2, 2], uses: [6, 3, 3] },
      bulb: { volume: [1, 1, 1], uses: [9, 9, 9] },
      thistle: { volume: [1, 2, 3], uses: [6, 3, 2] },
    };
    expect(VIAL_SHAPES).toEqual({ phial: { holds: 4, lets: 1 }, vial: { holds: 6, lets: 2 }, bulb: { holds: 9, lets: 1 }, thistle: { holds: 6, lets: 3 } });
    for (const shape of VIAL_SHAPE_IDS) {
      const src = vial(1, shape, 'pneuma');
      const { build, pieces } = rig('pneuma', false, [{ mount: BACK, thing: 'vial', source: 1 }]);
      expect([1, 2, 3].map((dose) => drawOf(build, pieces, [src], dose).given[N_IN]), shape).toEqual(expected[shape].volume);
      expect([1, 2, 3].map((dose) => usesOf(build, pieces, [src], dose)[0]!.uses), shape).toEqual(expected[shape].uses);
    }
  });
});

describe('an inlet given nothing is not fed (SPEC 10.1, 10.7)', () => {
  it('the volumes given are the feed’s; untold, every fed inlet is volume 1', () => {
    const src = vial(1, 'thistle', 'pneuma');
    const { build, pieces } = two(src);
    expect(flowOf(build, pieces, [src]).fed).toEqual([{ piece: 1, energy: 'pneuma', n: 2, volumes: [1, 1] }]);
    expect(flowOf(build, pieces, [src], { [N_IN]: 3, [S_IN]: 2 }).fed).toEqual([{ piece: 1, energy: 'pneuma', n: 2, volumes: [3, 2] }]);
    expect(flowOf(build, pieces, [src], { [N_IN]: 2 }).fed).toEqual([{ piece: 1, energy: 'pneuma', n: 1, volumes: [2] }]);
  });

  it('a core fed nothing else does not strike', () => {
    const src = vial(1, 'phial', 'pneuma');
    const { build, pieces } = two(src);
    expect(flowOf(build, pieces, [src]).struck).toEqual([1]);
    const at = flowOf(build, pieces, [src], drawOf(build, pieces, [src], 1).given);
    expect(at.struck).toEqual([]);
    expect(at.ends).toEqual([]);
    expect(endsAt(build, pieces, [src], 1)).toEqual([]);
  });

  it('a driven core whose driver is unfed strikes as itself, where it is fed', () => {
    // A at (1, 1) fed pneuma at two inlets from a phial on the back (round the tee); its charge east into B at (3, 1),
    // which a pack on the top at x 3 feeds at its north inlet; B's charge on to the barrel on the front.
    const pieces = [piece(1, A, [['N', 'pneuma', 'in'], ['S', 'pneuma', 'in'], ['E', 'charge', 'out']]), piece(2, B, [['W', 'charge', 'in'], ['E', 'charge', 'out'], ['N', 'galvanic', 'in']])];
    const build: Build = {
      case: 'ray',
      placed: [
        { piece: 1, x: 1, y: 1, r: 0 },
        { piece: 2, x: 3, y: 1, r: 0 },
      ],
      laid: [
        { conduit: 'tee', x: 0, y: 1, r: 1 },
        { conduit: 'elbow', x: 0, y: 0, r: 3 },
        { conduit: 'elbow', x: 1, y: 0, r: 0 },
        { conduit: 'elbow', x: 0, y: 2, r: 2 },
        { conduit: 'elbow', x: 1, y: 2, r: 1 },
        { conduit: 'straight', x: 2, y: 1, r: 0 },
        { conduit: 'straight', x: 3, y: 0, r: 1 },
        ...[4, 5, 6].map((x) => ({ conduit: 'straight' as const, x, y: 1, r: 0 as const })),
      ],
      fitted: [{ mount: BACK, thing: 'vial', source: 1 }, { mount: mount('N', 3, 0), thing: 'pack', source: 2 }, { mount: mount('E', 6, 1), thing: 'barrel' }, ...HANDLE],
    };
    const sources = [vial(1, 'phial', 'pneuma'), pack(2)];
    const untold = flowOf(build, pieces, sources).ends[0]!.charges[0]!;
    expect(untold.kind).toBe(B);
    expect(untold.by?.kind).toBe(A);
    const [end] = endsAt(build, pieces, sources, 1);
    expect(end!.charges).toEqual([{ piece: 2, kind: B, feeds: [{ energy: 'galvanic', n: 1, volumes: [1] }], by: null, mods: [] }]);
    expect(canUse(build, pieces, sources, 1)).toBe(true);
    // At dial 3 the pack gives B volume 3.
    expect(endsAt(build, pieces, sources, 3)[0]!.charges[0]!.feeds).toEqual([{ energy: 'galvanic', n: 1, volumes: [3] }]);
  });
});
