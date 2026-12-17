// The sim's core (SPEC 13.3, 13.4): a run is its setup and its commands on their turns, and plays the same however
// it is played; the streams are the seed's; the text table is whole.

import { describe, expect, it } from 'vitest';
import { AREAS, say, TEXT } from '../src/content/text/index.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { newGame } from '../src/sim/newGame.ts';
import { STREAMS } from '../src/sim/rng.ts';
import type { Recorded } from '../src/sim/state.ts';
import { hashState, replay, run, step } from '../src/sim/step.ts';

describe('a run', () => {
  it('starts at turn 0 with every stream, and is plain JSON', () => {
    const s = newGame({ seed: 'a' });
    expect(s.turn).toBe(0);
    expect(Object.keys(s.rng)).toEqual([...STREAMS]);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('the same seed gives the same state; another seed another', () => {
    expect(hashState(newGame({ seed: 'a' }))).toBe(hashState(newGame({ seed: 'a' })));
    expect(hashState(newGame({ seed: 'a' }))).not.toBe(hashState(newGame({ seed: 'b' })));
  });

  it('replays to the same hash from its setup and record', () => {
    const record: Recorded[] = [
      { at: 0, cmd: { c: 'wait' } },
      { at: 3, cmd: { c: 'wait' } },
    ];
    const a = replay({ seed: 'r' }, record, 10);
    const b = replay({ seed: 'r' }, record, 10);
    expect(a.turn).toBe(10);
    expect(hashState(a)).toBe(hashState(b));
  });

  it('played turn by turn is the same as played from the record in one go (turns and running are one sim)', () => {
    const record: Recorded[] = [{ at: 2, cmd: { c: 'wait' } }];
    const s = newGame({ seed: 'p' });
    for (let t = 0; t < 6; t++) {
      for (const r of record) if (r.at === s.turn) applyCommand(s, r.cmd);
      step(s);
    }
    expect(hashState(s)).toBe(hashState(run(newGame({ seed: 'p' }), record, 6)));
  });

  it('a record picked up mid-run skips what is past', () => {
    const s = run(newGame({ seed: 'm' }), [], 4);
    expect(run(s, [{ at: 1, cmd: { c: 'wait' } }], 8).turn).toBe(8);
  });
});

describe('the text table', () => {
  it('every key starts with its area', () => {
    for (const [area, lines] of Object.entries(AREAS)) for (const key of Object.keys(lines)) expect(key.startsWith(`${area}.`), key).toBe(true);
  });

  it('fills slots and refuses a missing key', () => {
    expect(say('core.clock.turns', { n: 12 })).toBe('Turn 12');
    expect(() => say('core.nothing')).toThrow();
    expect(Object.keys(TEXT).length).toBeGreaterThan(0);
  });
});
