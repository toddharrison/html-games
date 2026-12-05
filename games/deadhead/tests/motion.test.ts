// The ship at work (SPEC 18.1): what moves on the deck is read from the state, so nothing runs that isn't
// running: the bells burn only while she makes way, harder on a hard burn, hot on an overburn; the thrusters and
// lift engines work as she casts off and comes in; fans turn with life support; the lights go with the power.

import { describe, expect, it } from 'vitest';
import { motionOf } from '../src/render/motion.ts';
import { CONDITION_POINT } from '../src/content/tuning.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';

function underWay(s: GameState, over: Partial<NonNullable<GameState['flight']>> = {}): GameState {
  s.ship.docked = null;
  s.flight = { from: 0, to: 0, done: 0, need: 1e12, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false, ...over };
  return s;
}

describe('the ship at work', () => {
  it('at a berth: no burn, no manoeuvring, the collar made fast, the fans and lights on', () => {
    const s = newGame('motion');
    const m = motionOf(s);
    expect(m.docked).toBe(s.ship.docked !== null);
    expect(m.burn).toBe(0);
    expect(m.manoeuvre).toBe(false);
    expect(m.fans).toBeGreaterThan(0);
    expect(m.power).toBeGreaterThan(0);
  });

  it('under way the bells burn, harder on a hard burn; hove to or out of fuel they go out', () => {
    const cruise = motionOf(underWay(newGame('motion'))).burn;
    expect(cruise).toBeGreaterThan(0);
    expect(motionOf(underWay(newGame('motion'), { burn: 'hard' })).burn).toBeGreaterThan(cruise);
    expect(motionOf(underWay(newGame('motion'), { burn: 'economy' })).burn).toBeLessThan(cruise);
    expect(motionOf(underWay(newGame('motion'), { hove: true })).burn).toBe(0);
    const dry = underWay(newGame('motion'));
    dry.ship.fuel = 0;
    expect(motionOf(dry).burn).toBe(0);
    expect(motionOf(underWay(newGame('motion'), { overburn: true })).overburn).toBe(true);
  });

  it('casting off and coming in, the thrusters and lift engines work and the bells only idle', () => {
    for (const stage of ['undock', 'dock'] as const) {
      const m = motionOf(underWay(newGame('motion'), { stage }));
      expect(m.manoeuvre).toBe(true);
      expect(m.burn).toBe(0);
    }
  });

  it('a dead plant stops the fans; a rough or faulted drive sputters', () => {
    const s = underWay(newGame('motion'));
    const plant = s.ship.components.find((c) => c.id === 'lifeSupport')!;
    plant.condition = 0;
    expect(motionOf(s).fans).toBe(0);
    const drive = s.ship.components.find((c) => c.id === 'drive')!;
    drive.condition = 100 * CONDITION_POINT;
    expect(motionOf(s).rough).toBe(0);
    drive.condition = 30 * CONDITION_POINT;
    expect(motionOf(s).rough).toBeGreaterThan(0);
  });
});
