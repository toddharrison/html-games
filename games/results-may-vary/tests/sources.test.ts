// Sources (SPEC 10.1): a glass vial and a battery pack are things in the stores, each its own, kept with its shape,
// what it holds, and its level; all come empty. The start's stock on every seed, a vial's shape rolled on a stream of
// its own (nothing else a seed deals moves), the tools that fill a source and what each refuses, a build closed with
// its fills (refused for a fill no tool would make or a source not in the stores; taken, the sources filled at once
// and the fever 25 ticks longer a measure), and the sources kept through taking apart and the save.

import { cloneRng, hashValue } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { BENCH, OUTSIDE, TOOL_IDS, VIAL_SHAPE_IDS, VIAL_SHAPES, type EnergyId } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { applyFills, fillMeasures, toolTakes, workTicks } from '../src/sim/hook/lines.ts';
import { heldSources } from '../src/sim/hook/pieces.ts';
import { rayOf } from '../src/sim/hook/router.ts';
import { giveSource } from '../src/sim/hook/stores.ts';
import type { Build, Fill } from '../src/sim/hook/types.ts';
import { newGame } from '../src/sim/newGame.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { readSave, writeSave } from '../src/sim/save.ts';
import type { GameState } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';
import { handDeal, IDS, rayBuild, testState } from './helpers.ts';

const SEEDS = Array.from({ length: 40 }, (_, i) => `sources-${i}`);

/** Work at the bench until it is done. */
function work(s: GameState): void {
  while (s.hook.bench) {
    tickHook(s);
    s.tick++;
  }
}

describe('the start’s sources (SPEC 10.1)', () => {
  it('6 glass vials, one of each shape and two rolled, and 3 battery packs, ids from 1, all empty, all in the stores', () => {
    for (const seed of SEEDS) {
      const s = testState(seed);
      const src = s.hook.sources;
      expect(src.map((x) => x.id)).toEqual(Array.from({ length: HOOK.startVials + HOOK.startPacks }, (_, i) => i + 1));
      expect(src.map((x) => x.thing)).toEqual([...Array.from({ length: 6 }, () => 'vial'), 'pack', 'pack', 'pack']);
      expect(src.slice(0, 4).map((x) => x.shape)).toEqual(VIAL_SHAPE_IDS);
      for (const x of src.slice(4, 6)) expect(VIAL_SHAPE_IDS).toContain(x.shape);
      for (const x of src) {
        expect(x.level, seed).toBe(0);
        expect(x.device).toBeNull();
        expect(x.energy).toBe(x.thing === 'pack' ? 'galvanic' : null);
      }
      expect(heldSources(s)).toEqual(src);
      expect(heldSources(s, 'pack')).toHaveLength(3);
    }
  });

  it('one of each shape at the start on every pin', () => {
    for (const [name, seed] of Object.entries(PINS)) {
      const s = newGame({ seed, applicant: '' });
      for (const shape of VIAL_SHAPE_IDS) expect(s.hook.sources.some((x) => x.shape === shape), `${name} ${shape}`).toBe(true);
      expect(s.hook.sources.every((x) => x.level === 0)).toBe(true);
    }
  });

  // What these seeds' pieces and deal (and the two streams that make them) hashed to before sources came in: the
  // pinned seeds of the time. A vial's shape is rolled on a stream of its own, so none of them moves.
  const BEFORE: Record<string, string> = {
    'scale-13': '65bb34bf',
    'eye-4': 'a6ae8f4b',
    'temper-1': 'f499bee5',
    'swap-3': 'e612257d',
    'harm-1': 'ff446e1b',
    'mend-12': '739dcb95',
    'still-4': '3d202441',
    'amplify-1': 'da82041b',
    'damp-1': '4945380a',
    'watched-2': 'b211740c',
    'notebook-1': 'dc1d6744',
    'cells-5': '43b0341f',
    'boar-2': '452c7d9e',
    'rat-4': 'dafb2df4',
    'stoop-3': '85d49e63',
    'emitter-1': 'c3b087fa',
  };
  it("a seed's pieces and deal are what they were before sources came in", () => {
    for (const [seed, hash] of Object.entries(BEFORE)) {
      const s = newGame({ seed, applicant: '' });
      expect(hashValue({ pieces: s.hook.pieces, laws: s.laws, rng: { laws: s.rng.laws, pieces: s.rng.pieces } }), seed).toBe(hash);
    }
  });

  it('a new vial rolls only the `vials` stream and takes the next id; a pack, or a vial of a shape given, rolls nothing', () => {
    const s = testState('sources-x');
    const before = Object.fromEntries(STREAMS.map((n) => [n, cloneRng(s.rng[n])]));
    const v = giveSource(s, 'vial');
    expect(v).toMatchObject({ id: 10, thing: 'vial', energy: null, level: 0, device: null });
    for (const n of STREAMS) {
      if (n === 'vials') expect(s.rng[n]).not.toEqual(before[n]);
      else expect(s.rng[n], n).toEqual(before[n]);
    }
    const after = cloneRng(s.rng.vials);
    expect(giveSource(s, 'pack')).toMatchObject({ id: 11, thing: 'pack', shape: null, energy: 'galvanic', level: 0 });
    expect(giveSource(s, 'vial', 'bulb')).toMatchObject({ id: 12, shape: 'bulb' });
    expect(s.rng.vials).toEqual(after);
  });
});

describe('the tools (SPEC 10.1, 7.3)', () => {
  const vial = (energy: EnergyId | null, level: number) => ({ id: 1, thing: 'vial' as const, shape: 'vial' as const, energy, level, device: null });
  const pack = (level: number) => ({ id: 2, thing: 'pack' as const, shape: null, energy: 'galvanic' as const, level, device: null });

  it('a vial takes pneuma, caloric, or od, whichever tool fills it, and refuses a second until it is empty', () => {
    for (const [tool, energy] of [
      ['bellows', 'pneuma'],
      ['burner', 'caloric'],
      ['lodestone', 'od'],
    ] as const) {
      expect(toolTakes(tool, 'vial', vial(null, 0))).toBe('ok');
      const { sources } = applyFills({ case: 'ray', placed: [], laid: [], fitted: [] }, [vial(null, 0)], [{ source: 1, energy }]);
      expect(sources[0]).toMatchObject({ energy, level: 6 });
      expect(toolTakes(tool, 'vial', sources[0]!)).toBe('full');
      for (const other of TOOL_IDS.filter((t) => t !== tool && t !== 'dynamo')) expect(toolTakes(other, 'vial', sources[0]!), `${energy} at the ${other}`).toBe('holdsOther');
      // Part drawn, it takes its own again, and nothing else.
      expect(toolTakes(tool, 'vial', { ...sources[0]!, level: 2 })).toBe('ok');
    }
    expect(toolTakes('dynamo', 'vial', vial(null, 0))).toBe('notThisTool');
  });

  it('a pack and the grip’s cell take galvanic current at the dynamo only', () => {
    expect(toolTakes('dynamo', 'pack', pack(0))).toBe('ok');
    expect(toolTakes('dynamo', 'pack', pack(8))).toBe('full');
    expect(toolTakes('dynamo', 'grip', null)).toBe('ok');
    expect(toolTakes('dynamo', 'grip', { thing: 'grip', source: null, shape: null, energy: 'galvanic', level: 4, holds: 4, lets: null })).toBe('full');
    for (const tool of ['bellows', 'burner', 'lodestone'] as const) {
      expect(toolTakes(tool, 'pack', pack(0))).toBe('notThisTool');
      expect(toolTakes(tool, 'grip', null)).toBe('notThisTool');
    }
  });

  it('a fill tops a source up to what it holds; its measures are what it put in; the work is 10 minutes a thing added or moved and 5 a measure', () => {
    const build: Build = { case: 'ray', placed: [{ piece: 1, x: 0, y: 1, r: 0 }], laid: [{ conduit: 'straight', x: 1, y: 1, r: 0 }], fitted: [{ mount: 0, thing: 'vial', source: 1 }, { mount: 1, thing: 'grip', level: 1 }] };
    const sources = [vial('od', 2)];
    const fills: Fill[] = [{ source: 1, energy: 'od' }, { grip: true }];
    const filled = applyFills(build, sources, fills);
    expect(filled.sources[0]!.level).toBe(VIAL_SHAPES.vial.holds);
    expect(filled.build.fitted[1]!.level).toBe(OUTSIDE.grip.holds);
    expect(sources[0]!.level).toBe(2); // copies: the sources given are untouched
    expect(build.fitted[1]!.level).toBe(1);
    expect(fillMeasures(build, sources, fills)).toBe(4 + 3);
    expect(workTicks(null, build, 7)).toBe(4 * BENCH.thingTicks + 7 * BENCH.fillTicks);
    // Since a build before: only what was added or moved counts, never what was taken out.
    const moved: Build = { ...build, placed: [{ piece: 1, x: 0, y: 0, r: 0 }], laid: [], fitted: [...build.fitted, { mount: 2, thing: 'trigger' }] };
    expect(workTicks(build, moved, 0)).toBe(2 * BENCH.thingTicks);
    expect(workTicks(build, build, 0)).toBe(0);
    expect(workTicks(build, { ...build, placed: [{ piece: 1, x: 0, y: 1, r: 0, flip: true }] }, 0)).toBe(BENCH.thingTicks);
  });
});

describe('a build closed with its fills (SPEC 10.1, 7.3)', () => {
  /** The plain ray at the bench, its pack empty: the pack's id. */
  function atBench(): { s: GameState; build: Build; pack: number } {
    const s = testState();
    handDeal(s, ['growth']);
    const build = rayBuild(s, s.laws.cores[0]!.look);
    const pack = build.fitted.find((f) => f.thing === 'pack')!.source!;
    s.hook.sources[pack - 1]!.level = 0;
    s.scientist.at = IDS.fixture.workbench;
    return { s, build, pack };
  }
  const refused = (s: GameState, cmd: Parameters<typeof applyCommand>[1]) => {
    const before = JSON.stringify(s);
    expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  };

  it('refused for a fill no tool would make, a source not in the stores, or a case that does not close with its fills', () => {
    const { s, build, pack } = atBench();
    const other = heldSources(s, 'pack').find((x) => x.id !== pack)!.id;
    const vial = heldSources(s, 'vial')[0]!.id;
    refused(s, { c: 'build', build }); // the pack empty: nothing feeds the core
    refused(s, { c: 'build', build, fills: [{ source: pack, energy: 'pneuma' }] }); // the bellows takes no pack
    refused(s, { c: 'build', build, fills: [{ source: pack, energy: 'galvanic' }, { source: pack, energy: 'galvanic' }] }); // full the second time
    refused(s, { c: 'build', build, fills: [{ source: other, energy: 'galvanic' }] }); // a source not in the build
    const swap = (f: Partial<Build['fitted'][number]>): Build => ({ ...build, fitted: build.fitted.map((x) => (x.thing === 'pack' ? { ...x, ...f } : x)) });
    refused(s, { c: 'build', build: swap({ source: 99 }), fills: [{ source: 99, energy: 'galvanic' }] }); // no such source
    refused(s, { c: 'build', build: swap({ source: vial }), fills: [{ source: vial, energy: 'galvanic' }] }); // a vial is not a pack
    refused(s, { c: 'build', build: { ...build, fitted: [...build.fitted, { mount: 0, thing: 'pack', source: pack }] }, fills: [{ source: pack, energy: 'galvanic' }] }); // one source twice
    refused(s, { c: 'build', build: { ...build, fitted: build.fitted.map(({ source: _s, ...f }) => f) } }); // a pack with no source
    refused(s, { c: 'build', build, fills: [{ source: pack, energy: 'galvanic' }], device: 1 }); // opening a device again: not yet
    refused(s, { c: 'build', build, fills: 'all' as unknown as Fill[] });
    refused(s, { c: 'build', build: { ...build, fitted: build.fitted.filter((f) => f.thing !== 'grip') }, fills: [{ source: pack, energy: 'galvanic' }, { grip: true }] }); // no grip to charge
    // A source in a device is not in the stores.
    expect(applyCommand(s, { c: 'build', build, fills: [{ source: pack, energy: 'galvanic' }] })).toBe(true);
    work(s);
    const again = rayBuild(s, s.laws.cores[0]!.look);
    refused(s, { c: 'build', build: { ...again, fitted: again.fitted.map((f) => (f.thing === 'pack' ? { ...f, source: pack } : f)) } });
  });

  it('taken: the sources filled at once and taken from the stores, and the fever longer by 25 ticks a measure', () => {
    const { s, build, pack } = atBench();
    expect(applyCommand(s, { c: 'build', build, fills: [{ source: pack, energy: 'galvanic' }] })).toBe(true);
    expect(s.hook.sources[pack - 1]).toMatchObject({ level: OUTSIDE.pack.holds, device: 1 });
    expect(s.hook.bench).toMatchObject({ job: 'fever', need: 11 * BENCH.thingTicks + OUTSIDE.pack.holds * BENCH.fillTicks, reopened: false });
    expect(heldSources(s, 'pack').map((x) => x.id)).not.toContain(pack);
  });

  it('a vial fitted is filled with the tool’s energy; an empty source on the case closes with it, feeding nothing', () => {
    const { s, build } = atBench();
    // The core's inlet made a pneuma inlet; a glass bulb on the back for the pack, a phial on the top left empty.
    const core = s.hook.pieces.find((p) => p.id === build.placed[0]!.piece)!;
    core.fittings = core.fittings.map((f) => (f.type === 'galvanic' ? { ...f, type: 'pneuma' } : f));
    const [phial, , bulb] = heldSources(s, 'vial');
    const b: Build = { ...build, fitted: [...build.fitted.map((f) => (f.thing === 'pack' ? { mount: f.mount, thing: 'vial' as const, source: bulb!.id } : f)), { mount: 0, thing: 'vial', source: phial!.id }] };
    expect(applyCommand(s, { c: 'build', build: b, fills: [{ source: bulb!.id, energy: 'pneuma' }] })).toBe(true);
    expect(s.hook.sources[bulb!.id - 1]).toMatchObject({ shape: 'bulb', energy: 'pneuma', level: 9, device: 1 });
    expect(s.hook.sources[phial!.id - 1]).toMatchObject({ energy: null, level: 0, device: 1 });
    expect(s.hook.bench).toMatchObject({ need: 12 * BENCH.thingTicks + 9 * BENCH.fillTicks });
  });

  it('the grip’s cell: a level sent is never trusted; charged by a fill, the device keeps its level on its build', () => {
    const { s } = atBench();
    // Fed by the grip alone: the router's ray with no pack free.
    const arranged = rayOf(s.hook.pieces, s.laws.cores[0]!.look, [], s.hook.sources.map((x) => ({ ...x, device: 99 })))!;
    expect(arranged.fills).toEqual([{ grip: true }]);
    const b: Build = { ...arranged.build, fitted: arranged.build.fitted.map((f) => (f.thing === 'grip' ? { ...f, level: 4 } : f)) };
    refused(s, { c: 'build', build: b });
    expect(applyCommand(s, { c: 'build', build: b, fills: [{ grip: true }] })).toBe(true);
    const things = b.placed.length + b.laid.length + b.fitted.length;
    expect(s.hook.bench).toMatchObject({ need: things * BENCH.thingTicks + OUTSIDE.grip.holds * BENCH.fillTicks });
    work(s);
    expect(s.hook.devices[0]!.build.fitted.find((f) => f.thing === 'grip')!.level).toBe(OUTSIDE.grip.holds);
    expect(s.hook.devices[0]!.ends).toHaveLength(1);
  });
});

describe('sources are kept (SPEC 10.1)', () => {
  function built(): { s: GameState; pack: number } {
    const s = testState();
    handDeal(s, ['growth']);
    const build = rayBuild(s, s.laws.cores[0]!.look);
    const pack = build.fitted.find((f) => f.thing === 'pack')!.source!;
    s.hook.sources[pack - 1]!.level = 3;
    s.scientist.at = IDS.fixture.workbench;
    expect(applyCommand(s, { c: 'build', build })).toBe(true);
    work(s);
    return { s, pack };
  }

  it('through taking apart: back in the stores as it is, its level kept', () => {
    const { s, pack } = built();
    expect(s.hook.sources[pack - 1]).toMatchObject({ level: 3, device: 1 });
    expect(applyCommand(s, { c: 'dismantle', device: 1 })).toBe(true);
    work(s);
    expect(s.hook.devices[0]!.where).toBe('apart');
    expect(s.hook.sources[pack - 1]).toMatchObject({ level: 3, device: null });
  });

  it('through the save', () => {
    const { s } = built();
    const vial = s.hook.sources.find((x) => x.thing === 'vial')!;
    vial.energy = 'od';
    vial.level = 2;
    const loaded = readSave(writeSave(s, [], {}, 'test'));
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect(loaded.state.hook.sources).toEqual(s.hook.sources);
  });
});
