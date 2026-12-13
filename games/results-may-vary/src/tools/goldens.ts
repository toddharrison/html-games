// Golden replays (SPEC 18.8).
// - A day of the applicant driven by held keys: a setup and a record, from 06:00 on day 1 to 06:00 on day 2, that
//   replays to the hash written in tests/golden.test.ts. A change that moves it is a change to how the sim plays.
// - A run saved and loaded midway goes as the same run straight through: a scene's setup and record are replayed to
//   the midpoint (the tick of the record's middle command), saved to text and loaded (sim/save.ts), and played on
//   with the rest of the record; the same record is replayed straight through; the two give the same hash at each
//   checkpoint. The scenes are named, never their seeds or contents, so a scene can change beside this and the
//   golden still holds.

import { feetCell } from '../sim/body.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../sim/clock.ts';
import { heldPieces } from '../sim/hook/pieces.ts';
import { rayOf } from '../sim/hook/router.ts';
import { newGame } from '../sim/newGame.ts';
import { readSave, writeSave } from '../sim/save.ts';
import type { Recorded, Setup } from '../sim/state.ts';
import { hashState, replay, run } from '../sim/step.ts';
import { player, topLadder } from './play.ts';
import { playScene } from './scenes.ts';

/** The held-keys day's setup: it needs nothing of the deal but the growth core every seed stocks. */
const HELD_KEYS_SETUP: Setup = { seed: 'held-keys', applicant: '' };

/**
 * A day of the applicant (SPEC 18.8), driven as a player at the keys would: A and D held to the workbench and
 * released (`move`, `stop`), a growth ray built there in the fever and taken up; walked by held keys to the hatch's
 * ladder, W held half way up it and S back down (`climb`, `stop`); the dial turned (R) and the ray fired (F) at what
 * is in front; at 22:00 a click on the bed (`goto` with `use`), asleep until 06:00. Played by commands only.
 */
export function heldKeysDay(): { setup: Setup; recorded: Recorded[]; end: number } {
  const p = player(newGame(HELD_KEYS_SETUP));
  const s = p.s;
  const me = s.bodies[s.scientist.body]!;
  /** A key held one way until `done`, then let go. */
  const hold = (c: 'move' | 'climb', dir: -1 | 1, done: () => boolean) => {
    p.must({ c, dir });
    p.until(done);
    p.must({ c: 'stop' });
  };
  const walkTo = (x: number) => {
    const dir = x < feetCell(me).x ? -1 : 1;
    hold('move', dir, () => feetCell(me).x === x);
  };

  const bench = s.fixtures.find((f) => f.kind === 'workbench')!;
  walkTo(bench.use!.x);
  p.must({ c: 'use', fixture: bench.id });
  const core = s.laws.cores.find((c) => c.principle === 'growth')!.look;
  const { build, fills } = rayOf(heldPieces(s), core, [], s.hook.sources)!;
  p.must({ c: 'build', build, fills });
  p.until(() => s.hook.bench === null);
  p.must({ c: 'pickup', device: s.hook.devices.at(-1)!.n });

  // The ladder up to the hatch: the highest-reaching one.
  const ladder = topLadder(s);
  walkTo(ladder.x);
  const floor = me.y;
  hold('climb', -1, () => me.y <= floor - (ladder.h >> 1) * 1000);
  p.until(() => s.tick % 50 === 0);
  hold('climb', 1, () => me.y === floor);

  p.hand({ c: 'dial' });
  p.hand({ c: 'fire' });

  p.until(() => s.tick >= 16 * TICKS_PER_HOUR);
  const bed = s.fixtures.find((f) => f.kind === 'bed')!;
  p.must({ c: 'goto', x: bed.use!.x, y: bed.use!.y, use: bed.id });
  p.until(() => s.tick >= TICKS_PER_DAY);
  return { setup: HELD_KEYS_SETUP, recorded: p.recorded, end: s.tick };
}

interface SaveGolden {
  name: string;
  /** The scene whose setup and record are played. */
  scene: string;
}

export const SAVE_GOLDENS: SaveGolden[] = [
  // Saved with the ray built and mounted, its flaw dealt, before any trial: the loaded run breaks the wall.
  { name: 'the test gone wrong, saved midway', scene: 'wrong' },
  // Saved with Device 1's flaw dealt and two trials written; Device 2 is built after the load.
  { name: 'the notebook, saved midway', scene: 'notebook' },
  // Saved with a set ray in hand: the loaded run fires it from the hand and holds a cell of air solid.
  { name: 'a cell changed from the hand, saved midway', scene: 'cells' },
  // Saved before the breakout: the loaded run has the animal bolt, come back, and harm the applicant until down.
  { name: 'the applicant downed, saved midway', scene: 'down' },
  // Saved with the swap ray lying in the power room: the loaded run carries a rat there and swaps into it.
  { name: 'swapped into a rat, saved midway', scene: 'rat' },
  // Saved with the emitter built and in hand, on the way to the rack: the loaded run sets it down and switches it on.
  { name: 'an emitter switched on, saved midway', scene: 'emitter' },
];

/** The ticks compared: the save's, half way on from it, and the scene's end. */
interface SavedMidway {
  ticks: number[];
  /** The state's hash at each tick, played straight through. */
  straight: string[];
  /** The same, played to the save, saved, loaded, and played on. */
  loaded: string[];
}

export function savedMidway(g: SaveGolden): SavedMidway {
  const { setup, state, recorded } = playScene(g.scene);
  const end = state.tick;
  const mid = recorded[recorded.length >> 1]!.at;
  const ticks = [mid, (mid + end) >> 1, end];
  // `run` to a tick applies the commands recorded at that tick after its last step, so a state it ends on already
  // holds them: each leg goes on with only the commands after the state's tick (the saved record ends at it).
  const from = (tick: number): Recorded[] => recorded.filter((r) => r.at > tick);
  const straight = ticks.map((t) => hashState(replay(setup, recorded, t)));

  const saved = replay(setup, recorded, mid);
  const loaded = readSave(writeSave(saved, recorded.filter((r) => r.at <= mid), {}, 'golden'));
  if (!loaded.ok) throw new Error(`the save was refused: ${loaded.key}`);
  const s = loaded.state;
  return { ticks, straight, loaded: ticks.map((t) => hashState(run(s, from(s.tick), t))) };
}
