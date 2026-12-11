// The jump-to scenes (src/tools/scenes.ts, SPEC 18.10): each plays from its seed by real commands, its setup and
// record replay to the same hash, and it holds what it promises. Each is played on its own seed and on one more.
// The whole file takes about a quarter of a second here.

import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import { feetCell } from '../src/sim/body.ts';
import { timeOf } from '../src/sim/clock.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, replay } from '../src/sim/step.ts';
import { isSolid, kindAt, ladderAt, roomAt } from '../src/sim/world.ts';
import { playScene, SCENES, type SceneRun } from '../src/tools/scenes.ts';

const fixtureId = (s: GameState, kind: string) => s.fixtures.find((f) => f.kind === kind)!.id;
const chamber = (s: GameState) => s.rooms.find((r) => r.kind === 'chamber')!;
const isRat = (s: GameState, id: number | null) => id !== null && s.bodies[id]!.species === 'rat';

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
    expect(r.state.scientist.at).toBe(fixtureId(r.state, 'workbench'));
    expect(r.paper).toEqual({ kind: 'workbench' });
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
};

describe('jump-to scenes', () => {
  it('every scene has its check', () => {
    expect(SCENES.map((x) => x.name).sort()).toEqual(Object.keys(HOLDS).sort());
  });

  for (const scene of SCENES) {
    for (const seed of [undefined, '424242']) {
      it(`${scene.name} on ${seed ?? 'its own seed'}`, () => {
        const r = playScene(scene.name, seed);
        expect(r.setup.seed.startsWith(seed ?? scene.seed)).toBe(true);
        expect(hashState(replay(r.setup, r.recorded, r.state.tick))).toBe(hashState(r.state));
        HOLDS[scene.name]!(r);
      });
    }
  }

  it('a scene that needs something of the deal moves on to the next seed that has it', () => {
    // Device 1's flaw on seed 100000 isn't burnout: the notebook is played on the next seed in the search.
    expect(playScene('notebook', '100000').setup.seed).toBe('100000-2');
    // A scene that needs nothing plays on the seed given.
    expect(playScene('start', '100000').setup.seed).toBe('100000');
  });

  it("refuses a scene it doesn't know", () => {
    expect(() => playScene('nowhere')).toThrow(/no scene/);
  });
});
