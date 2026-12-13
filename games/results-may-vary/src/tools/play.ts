// A player for the tools (SPEC 18.10): issues commands as the page would, records the ones the sim takes, and
// steps the sim until something is so. The jump-to scenes (tools/scenes.ts) and the scripted play are played with
// it, so what they reach is a real run: its setup and this record replay to the same state.
//
// The scientist walks by `goto` and works the stations by `use`, as a click does; everything at the workbench and
// the console is the sheets' commands. Nothing here writes state.

import { applyCommand, type Command } from '../sim/commands.ts';
import { canUse, linesOf, sourcesOn } from '../sim/hook/lines.ts';
import { heldPieces } from '../sim/hook/pieces.ts';
import { rayOf, type Arranged } from '../sim/hook/router.ts';
import type { Device, Fill, Trial } from '../sim/hook/types.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import type { Fixture } from '../sim/world.ts';

/** Steps any one wait may take before giving up: two game days. */
const MAX = 14_400;

export interface Player {
  s: GameState;
  recorded: Recorded[];
  /** Issue a command; true if the sim took it (only then is it recorded). */
  issue(cmd: Command): boolean;
  /** Issue a command that must be taken, or throw. */
  must(cmd: Command): void;
  /** Step until `done`; throws after `max` steps. */
  until(done: () => boolean, max?: number): void;
  /** Walk to a station's use cell and work it (`use` on arrival). */
  goUse(kind: 'workbench' | 'console'): void;
  /** Walk to a cell by a click (`goto`) and arrive. */
  walk(x: number, y: number): void;
  /** A command of the hands (`take`, `drop`, `exchange`, `dial`, `fire`), waited out. */
  hand(cmd: Command): void;
  /**
   * At the workbench, close a case on a ray of this core and these modifiers (by kind), arranged by the router
   * (`rayOf`), wait out the fever, and take it up. Throws if the pieces held can't be arranged so.
   */
  build(core: string, mods?: string[]): Device;
  /** At the workbench, close a case on this arrangement with its fills (the router's), wait out the fever, and take the device up. */
  make(arranged: Arranged): Device;
  /** At the console, mount the device in hand. */
  mount(): void;
  /**
   * A trial at the console on this body at this dose: the chamber's subject released and this one loaded if
   * need be, the dial set, the device's sources filled at the workbench if they feed it nothing. Null if the trial couldn't fire
   * (the body can't be loaded, no device mounted); else the trial, once it has fired.
   */
  trial(body: number, dose: 1 | 2 | 3): Trial | null;
}

/**
 * The fills that top up every source feeding a device: each vial and pack on a line and short of full (a vial with what
 * it holds, or, empty, with what its line's inlets take), and the grip's cell where it feeds.
 */
export function refills(s: GameState, d: Device): Fill[] {
  const lines = linesOf(d.build, s.hook.pieces, s.hook.sources);
  return sourcesOn(d.build, s.hook.sources).flatMap((x): Fill[] => {
    const line = lines.find((l) => l.mounts.includes(x.mount));
    if (!line || x.level >= x.holds) return [];
    return x.source === null ? [{ grip: true }] : [{ source: x.source, energy: x.energy ?? line.energy }];
  });
}

/** The ladder whose top is highest: the way up out of reach of anything on the floor. */
export function topLadder(s: GameState): Fixture {
  return s.fixtures.filter((f) => f.kind === 'ladder').reduce((a, b) => (b.y < a.y ? b : a));
}

export function player(s: GameState, recorded: Recorded[] = []): Player {
  const consoleWait = () => p.until(() => s.hook.chamber.job === null);

  const p: Player = {
    s,
    recorded,
    issue(cmd) {
      if (!applyCommand(s, cmd)) return false;
      recorded.push({ at: s.tick, cmd });
      return true;
    },
    must(cmd) {
      if (!p.issue(cmd)) throw new Error(`refused at tick ${s.tick}: ${JSON.stringify(cmd)}`);
    },
    until(done, max = MAX) {
      const end = s.tick + max;
      while (!done()) {
        if (s.tick >= end) throw new Error(`gave up waiting at tick ${s.tick}`);
        step(s);
      }
    },
    goUse(kind) {
      const f = s.fixtures.find((x) => x.kind === kind && x.use);
      if (!f) throw new Error(`no ${kind} with a place to stand`);
      if (s.scientist.at === f.id) return;
      p.must({ c: 'goto', x: f.use!.x, y: f.use!.y, use: f.id });
      p.until(() => s.scientist.at === f.id);
    },
    walk(x, y) {
      p.must({ c: 'goto', x, y });
      p.until(() => s.scientist.walk === null);
    },
    hand(cmd) {
      p.must(cmd);
      p.until(() => s.hook.hand === null);
    },
    build(core, mods = []) {
      const arranged = rayOf(heldPieces(s), core, mods, s.hook.sources);
      if (!arranged) throw new Error(`no arrangement of a ray of ${[core, ...mods].join(', ')} from the pieces held`);
      return p.make(arranged);
    },
    make({ build, fills }) {
      p.goUse('workbench');
      p.must({ c: 'build', build, fills });
      p.until(() => s.hook.bench === null);
      const d = s.hook.devices.at(-1)!;
      p.must({ c: 'pickup', device: d.n });
      return d;
    },
    mount() {
      p.goUse('console');
      p.must({ c: 'mount' });
      consoleWait();
    },
    trial(body, dose) {
      const c = s.hook.chamber;
      p.goUse('console');
      if (c.device === null) return null;
      const d = s.hook.devices.find((x) => x.n === c.device)!;
      if (!canUse(d.build, s.hook.pieces, s.hook.sources, dose)) {
        // Fill it: the device off the mount, its sources topped up at the bench's tools, back on.
        p.must({ c: 'unmount' });
        p.goUse('workbench');
        p.must({ c: 'fill', fills: refills(s, d), device: d.n });
        p.until(() => s.hook.bench === null);
        p.must({ c: 'pickup', device: d.n });
        p.mount();
      }
      if (c.subject !== body) {
        if (c.subject !== null) p.must({ c: 'release' });
        if (!p.issue({ c: 'load', body })) return null;
        consoleWait();
      }
      if (c.dose !== dose) p.must({ c: 'dose', n: dose });
      const before = s.hook.trials.length;
      p.must({ c: 'trial' });
      p.until(() => s.hook.trials.length > before);
      return s.hook.trials.at(-1)!;
    },
  };
  return p;
}
