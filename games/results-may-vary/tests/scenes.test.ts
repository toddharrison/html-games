// The jump-to scenes (src/tools/scenes.ts, SPEC 18.10): each plays from its seed by real commands, its setup and
// record replay to the same hash, and it holds what it promises. A scene that needs nothing of a seed is played on
// its own seed and on one more; a pinned one on its pin (tests/pins.test.ts asks the pin's rule). The whole file
// takes about a third of a second here.

import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import { boxOf, feetCell } from '../src/sim/body.ts';
import { timeOf } from '../src/sim/clock.ts';
import { isCoreLook } from '../src/content/looks.ts';
import { harmState } from '../src/sim/harm.ts';
import { CONDUIT, ENERGIES, mountsOf, type EnergyId } from '../src/content/bench.ts';
import { closeProblems, flowOf } from '../src/sim/hook/flow.ts';
import { applyFills, canUse, linesOf, sourcesOn } from '../src/sim/hook/lines.ts';
import type { Build, Fill } from '../src/sim/hook/types.ts';
import { pairingKey } from '../src/sim/hook/notebook.ts';
import { heldPieces } from '../src/sim/hook/pieces.ts';
import { aimAt, trace } from '../src/sim/hook/ray.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, replay } from '../src/sim/step.ts';
import { isSolid, kindAt, ladderAt, roomAt } from '../src/sim/world.ts';
import { PIN_RULES } from '../src/tools/pinRules.ts';
import { playScene, SCENES, type SceneRun } from '../src/tools/scenes.ts';

const fixtureId = (s: GameState, kind: string) => s.fixtures.find((f) => f.kind === kind)!.id;
const chamber = (s: GameState) => s.rooms.find((r) => r.kind === 'chamber')!;
const isRat = (s: GameState, id: number | null) => id !== null && s.bodies[id]!.species === 'rat';
const animal = (s: GameState) => s.bodies.find((b) => b.species === 'boar')!;

/** What each scene promises, as a check on where it ended. */
const HOLDS: Record<string, (r: SceneRun) => void> = {
  start(r) {
    const s = r.state;
    expect(s.tick).toBe(0);
    expect(r.recorded).toEqual([]);
    const me = feetCell(s.bodies[s.scientist.body]!);
    expect(roomAt(s, me.x, me.y)?.kind).toBe('lab');
  },
  bench(r) {
    const s = r.state;
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
    expect(s.hook.bench).toBeNull();
    expect(r.bench).toBeNull();
    // The starting stock: three pieces of each of three core kinds and three modifier kinds, all in the stores.
    expect(heldPieces(s)).toHaveLength(18);
    expect(r.paper).toBeNull();
  },
  arranged(r) {
    const s = r.state;
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
    expect(s.hook.devices).toEqual([]);
    // Laid out as the router arranged it, its source from the stores as it is: empty, so nothing flows until it is
    // filled at a tool (the benchtop does not yet carry the router's fills). Filled at the right one, it flows.
    const b = r.bench as Build;
    expect(closeProblems(b, s.hook.pieces, s.hook.sources)).toEqual(['unstruck']);
    const src = b.fitted.find((x) => x.source !== undefined);
    const fills = (energy: EnergyId): Fill[] => (src ? [{ source: src.source!, energy }] : [{ grip: true }]);
    const ok = ENERGIES.filter((e) => {
      const x = applyFills(b, s.hook.sources, fills(e));
      return closeProblems(x.build, s.hook.pieces, x.sources).length === 0;
    });
    expect(ok.length).toBeGreaterThan(0);
    const x = applyFills(b, s.hook.sources, fills(ok[0]!));
    const f = flowOf(x.build, s.hook.pieces, x.sources);
    expect(f.struck).toHaveLength(1);
    expect(f.makes).toEqual({ rays: 1, emitters: 0 });
    expect(f.ends[0]!.charges[0]!.mods).toHaveLength(1);
  },
  two(r) {
    const s = r.state;
    const d = s.hook.devices.find((x) => x.where === 'hand')!;
    expect(d.build.placed.filter((p) => isCoreLook(s.hook.pieces[p.piece - 1]!.kind))).toHaveLength(2);
    const c = d.ends[0]!.charges[0]!;
    expect(c.by).not.toBeNull();
    expect(s.known.kinds.some((k) => k.role === 'pairing' && k.kind === pairingKey('drive', c.by!.kind, c.kind))).toBe(true);
  },
  emitter(r) {
    const s = r.state;
    const d = s.hook.devices.at(-1)!;
    expect(d.where).toBe('floor');
    expect(d.ends.map((e) => e.thing)).toEqual(['dish']);
    expect(d.on).toBe(true);
    expect(s.hook.pulses).toHaveLength(1);
    expect(s.hook.pulses[0]!.tick).toBeGreaterThanOrEqual(s.tick - 1);
    expect(s.hook.trials.at(-1)!.from).toBe('pulse');
    expect(r.paused).toBe(true);
  },
  beams(r) {
    const s = r.state;
    const d = s.hook.devices.find((x) => x.where === 'hand')!;
    expect(d.ends.map((e) => e.thing)).toEqual(['barrel', 'barrel']);
    expect(s.hook.beam?.device).toBe(d.n);
    expect(s.hook.beam!.tick).toBeGreaterThanOrEqual(s.tick - 1);
    expect(s.hook.trials.at(-1)!.shots).toHaveLength(2);
    expect(r.paused).toBe(true);
  },
  reopened(r) {
    const s = r.state;
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
    expect(s.hook.bench).toBeNull();
    const d = s.hook.devices.at(-1)!;
    expect(r.bench).toEqual({ device: d.n });
    expect(['hand', 'bench']).toContain(d.where);
    // Tested, and come back with one source empty and another part drained, each on a line of its own.
    expect(s.hook.trials.filter((t) => t.device === d.n).length).toBeGreaterThan(0);
    const xs = sourcesOn(d.build, s.hook.sources).filter((x) => x.source !== null);
    expect(xs.some((x) => x.level === 0)).toBe(true);
    expect(xs.some((x) => x.level > 0 && x.level < x.holds)).toBe(true);
    expect(linesOf(d.build, s.hook.pieces, s.hook.sources).length).toBeGreaterThanOrEqual(2);
  },
  copper(r) {
    const s = r.state;
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
    expect(s.hook.devices).toEqual([]);
    const b = r.bench as Build;
    expect(b.case).toBe('bulbed');
    // Closes as laid out, its sources filled at the tools: one core struck on two energies, a barrel on the front.
    expect(closeProblems(b, s.hook.pieces, s.hook.sources)).toEqual([]);
    const f = flowOf(b, s.hook.pieces, s.hook.sources);
    expect(f.struck).toHaveLength(1);
    expect(f.fed.map((x) => x.energy)).toHaveLength(2);
    expect(f.wrong).toEqual([]);
    expect(f.ends.map((e) => [mountsOf(b.case)[e.mount]!.side, e.thing])).toEqual([['E', 'barrel']]);
    // A copper crossover and a double bend, each carrying both energies, one down each channel.
    const energies = f.fed.map((x) => x.energy);
    for (const id of ['crossover', 'double'] as const) {
      const c = b.laid.find((x) => x.conduit === id)!;
      expect(CONDUIT[id].copper).toBe(true);
      const through = f.carrying.filter((x) => x.x === c.x && x.y === c.y).map((x) => x.what);
      expect(new Set(through)).toEqual(new Set(energies));
    }
    // A flipped piece beside its unflipped twin: two pieces of one kind at one turn.
    const kind = (p: Build['placed'][number]) => s.hook.pieces[p.piece - 1]!.kind;
    expect(b.placed.some((p) => p.flip && b.placed.some((q) => !q.flip && kind(q) === kind(p) && q.r === p.r))).toBe(true);
  },
  odd(r) {
    const s = r.state;
    const ds = s.hook.devices;
    expect(ds.map((d) => d.build.case)).toEqual(['pistol', 'bulbed', 'yoke']);
    expect(ds.map((d) => d.where)).toEqual(['mount', 'floor', 'hand']);
    expect(s.hook.chamber.device).toBe(1);
    for (const d of ds) expect(canUse(d.build, s.hook.pieces, s.hook.sources, 1)).toBe(true);
  },
  rack(r) {
    const s = r.state;
    const ds = s.hook.devices;
    expect(ds.map((d) => d.build.case)).toEqual(['ray', 'long', 'bulbed']);
    expect(ds.map((d) => [d.where, d.peg])).toEqual([
      ['rack', 1],
      ['rack', 2],
      ['rack', 3],
    ]);
    expect(s.scientist.hand).toBeNull();
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
  },
  ready(r) {
    const s = r.state;
    const c = s.hook.chamber;
    expect(s.scientist.at).toBe(fixtureId(s, 'console'));
    expect(c.device).not.toBeNull();
    expect(isRat(s, c.subject)).toBe(true);
    expect(c.dose).toBe(2);
    expect(c.job).toBeNull();
    expect(s.hook.trials).toEqual([]);
    expect(r.paper).toEqual({ kind: 'console' });
  },
  result(r) {
    const s = r.state;
    const c = s.hook.chamber;
    expect(isRat(s, c.subject)).toBe(true);
    const rat = s.bodies[c.subject!]!;
    expect(rat.mass).toBeGreaterThan(300);
    expect(rat.place).toBe('chamber');
    const last = s.hook.trials.at(-1)!;
    expect(last.subject).toBe(rat.id);
    expect(s.known.lines.some((l) => l.trial === last.n)).toBe(true);
    expect(r.paper).toEqual({ kind: 'console' });
  },
  wrong(r) {
    const s = r.state;
    const loose = s.bodies.filter((b) => b.place === 'loose');
    expect(loose).toHaveLength(1);
    expect(s.incidentAt).toBeGreaterThan(0);
    expect(s.clock.speed).toBe(1);
    expect(s.hook.chamber.subject).toBeNull();
    // Rubble where one of the chamber's side walls stood, on its bottom row.
    const room = chamber(s);
    const bottom = room.y + room.h - 1;
    expect([kindAt(s.world, room.x - 1, bottom), kindAt(s.world, room.x + room.w, bottom)]).toContain(CELL.rubble);
    expect(s.known.lines.some((l) => l.phrases.some((p) => p.key.startsWith('hook.incident.')))).toBe(true);
  },
  notebook(r) {
    const s = r.state;
    const pages = s.known.kinds;
    const inked = pages.filter((p) => p.ink !== null);
    expect(inked.length).toBeGreaterThanOrEqual(1);
    expect(pages.some((p) => p.ink === null && p.tallies.length > 0)).toBe(true);
    // Unknown: met and blank; and a kind dealt but never met (no page at all).
    expect(pages.some((p) => p.ink === null && p.tallies.length === 0)).toBe(true);
    expect(s.laws.cores.some((c) => !pages.some((p) => p.kind === c.look))).toBe(true);
    // A device page part legible: one of its parts inked, another not.
    const legible = (k: string) => inked.some((p) => p.kind === k);
    expect(s.known.devices.some((d) => d.parts.some(legible) && !d.parts.every(legible))).toBe(true);
    expect(r.paper).toEqual({ kind: 'notebook', page: 'method' });
    expect(r.paused).toBe(true);
  },
  night(r) {
    const t = timeOf(r.state.tick);
    expect(t.day).toBe(1);
    expect(t.hour).toBe(22);
    expect(r.view).toBe('fit');
  },
  ladder(r) {
    const s = r.state;
    const me = feetCell(s.bodies[s.scientist.body]!);
    expect(ladderAt(s, me.x, me.y)).not.toBeNull();
    expect(isSolid(s.world, me.x, me.y + 1)).toBe(false);
    expect(s.scientist.walk).toBeNull();
  },
  hand(r) {
    const s = r.state;
    expect(s.scientist.hand?.kind).toBe('device');
    const d = s.hook.devices.find((x) => x.where === 'hand')!;
    expect(d.dial).toBe(2);
    expect(canUse(d.build, s.hook.pieces, s.hook.sources, d.dial)).toBe(true);
    expect(s.hook.hand).toBeNull();
    // F now would fire at a rat in the rack.
    const aim = aimAt(s, undefined)!;
    expect('ray' in aim).toBe(true);
    if (!('ray' in aim)) return;
    expect(isRat(s, trace(s, aim.ray, aim.len, s.scientist.body).body)).toBe(true);
  },
  cells(r) {
    const s = r.state;
    const c = s.hook.changed.at(-1)!;
    expect(kindAt(s.world, c.x, c.y)).toBe(CELL.heldAir);
    expect(c.tick).toBeGreaterThanOrEqual(s.tick - 1);
    const last = s.hook.trials.at(-1)!;
    expect(last.from).toBe('hand');
    expect(last.subject).toBeNull();
    expect(r.paused).toBe(true);
  },
  tags(r) {
    const s = r.state;
    const tried = s.bodies.filter((b) => b.place === 'rack' && s.hook.trials.some((t) => t.from === 'chamber' && t.subject === b.id));
    expect(tried.some((b) => b.mass > 300)).toBe(true);
    expect(s.hook.chamber.subject).toBeNull();
  },
  fight(r) {
    const s = r.state;
    const me = s.bodies[0]!;
    const boar = animal(s);
    expect(boar.place).toBe('loose');
    expect(boar.fight.strike).toMatchObject({ target: 0, hit: true, tick: me.fight.hitAt });
    expect(['hurt', 'badly']).toContain(harmState(me));
    expect(s.ending).toBeNull();
    expect(r.paused).toBe(true);
  },
  down(r) {
    const s = r.state;
    expect(harmState(s.bodies[0]!)).toBe('down');
    expect(s.bodies[0]!.motion).toBe('down');
    expect(s.ending).toBeNull();
    expect(r.paused).toBe(true);
  },
  ending(r) {
    const s = r.state;
    expect(s.ending?.kind).toBe('killed');
    expect(harmState(s.bodies[0]!)).toBe('dead');
  },
  rat(r) {
    const s = r.state;
    const rat = s.bodies[s.scientist.body]!;
    expect(rat.species).toBe('rat');
    expect(rat.place).toBe('loose');
    expect(rat.mind).toBe(0);
    expect(s.bodies[0]!.mind).toBe(rat.id);
  },
  stoop(r) {
    const s = r.state;
    const me = s.bodies[0]!;
    expect(boxOf(me.species, me.mass).h).toBe(3);
    expect(me.crawl).toBe(true);
    expect(s.scientist.at).toBe(fixtureId(s, 'workbench'));
    expect(s.hook.bench?.job).toBe('fill');
  },
};

describe('jump-to scenes', () => {
  it('every scene has its check', () => {
    expect(SCENES.map((x) => x.name).sort()).toEqual(Object.keys(HOLDS).sort());
  });

  for (const scene of SCENES) {
    for (const seed of scene.pin ? [undefined] : [undefined, '424242']) {
      it(`${scene.name} on ${seed ?? (scene.pin ? `its pin, ${scene.pin}` : 'its own seed')}`, () => {
        const r = playScene(scene.name, seed);
        if (seed) expect(r.setup.seed).toBe(seed);
        expect(hashState(replay(r.setup, r.recorded, r.state.tick))).toBe(hashState(r.state));
        HOLDS[scene.name]!(r);
      });
    }
  }

  it('a pinned scene refuses a seed without what it needs, and says why', () => {
    let seed = 'unfit-1';
    for (let i = 2; PIN_RULES.cellsScene.holds(seed) === null; i++) seed = `unfit-${i}`;
    expect(() => playScene('cells', seed)).toThrow(new RegExp(`seed ${seed} does not suit the cells scene: .*its pin, cellsScene`));
  });

  it("refuses a scene it doesn't know", () => {
    expect(() => playScene('nowhere')).toThrow(/no scene/);
  });
});
