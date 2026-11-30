// The dev panel's cheats and "Copy replay" (tools/cheats.ts, SPEC 17.6): a run with cheats in it replays
// exactly, cheats where they were made, and says it was dev-touched.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { step } from '../src/sim/step.ts';
import { applyCheat, readReplay, replayFile, runReplay, type Cheat, type CheatAt } from '../src/tools/cheats.ts';
import { playScene } from '../src/tools/scenes.ts';
import { player } from '../src/tools/play.ts';
import { CAPTAIN } from '../src/sim/newGame.ts';

describe('cheats and the replay file', () => {
  it('a scene with no cheats is clean, and replays to its hash', () => {
    const r = playScene('fault', 'tour-1');
    const f = replayFile(r.state, r.recorded, [], 'test', 'fault');
    expect(f.devTouched).toBe(false);
    const back = readReplay(JSON.stringify(f));
    expect(typeof back).not.toBe('string');
    expect(hashValue(runReplay(back as typeof f))).toBe(f.hash);
  });

  it('cheats between commands at one tick replay in their order, and mark the run', () => {
    const r = playScene('docked', 'tour-1');
    const s = r.state;
    const p = player(s, r.recorded);
    const cheats: CheatAt[] = [];
    const cheat = (c: Cheat) => {
      expect(applyCheat(s, c)).toBe(true);
      cheats.push({ at: s.tick, after: p.recorded.length, cheat: c });
    };
    const money = s.money;
    cheat({ k: 'money', amount: 5000 });
    expect(s.money).toBe(money + 5000);
    cheat({ k: 'hand' });
    expect(s.people.filter((q) => q.role === 'crew')).toHaveLength(1);
    p.must({ c: 'pause', on: false });
    cheat({ k: 'event', id: 'harbourFee' });
    expect(s.event?.id).toBe('harbourFee');
    p.must({ c: 'choose', choice: 0 });
    for (let i = 0; i < 50; i++) step(s);
    p.must({ c: 'man', who: CAPTAIN, station: 'helm' });
    cheat({ k: 'fault', part: 'drive' });
    expect(s.alerts).toHaveLength(1);
    const f = replayFile(s, p.recorded, cheats, 'test');
    expect(f.devTouched).toBe(true);
    expect(hashValue(runReplay(f))).toBe(f.hash);
    // Moved after the next command, a cheat replays to another state.
    const moved = { ...f, cheats: f.cheats.map((c, i) => (i === 2 ? { ...c, after: c.after + 1 } : c)) };
    expect(hashValue(runReplay(moved))).not.toBe(f.hash);
  }, 10000);

  it('adds a hand under way', () => {
    const r = playScene('underway', 'tour-1');
    expect(applyCheat(r.state, { k: 'hand' })).toBe(true);
    expect(r.state.ship.docked).toBeNull();
    expect(r.state.people).toHaveLength(2);
  });

  it('refuses what isn\'t a replay', () => {
    expect(readReplay('{')).toBe('not JSON');
    expect(readReplay('{"game":"deadhead"}')).toBe('not a Deadhead replay');
  });
});
