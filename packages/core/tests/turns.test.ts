import { describe, expect, it } from 'vitest';
import { HASTE, makeTurnClock, runFrame, switchMode, turnsDue, type TurnHooks } from '../src/platform/index.ts';

function hooks(mode: 'turns' | 'running', queue: string[], drops: number[] = []) {
  const ran: string[] = [];
  const h: TurnHooks = {
    clock: makeTurnClock(3, mode),
    busy: () => queue.length > 0,
    turn: () => {
      ran.push(queue.shift() ?? 'wait');
      return drops.includes(ran.length) ? 'drop' : undefined;
    },
    draw: () => {},
  };
  return { h, ran };
}

describe('the turn clock', () => {
  it('in turns, holds while there is nothing to do, and runs a command at once', () => {
    const { h, ran } = hooks('turns', []);
    expect(runFrame(h, 1000)).toBe(0);
    expect(h.clock.carry).toBe(1);
    h.busy = () => ran.length < 1;
    expect(runFrame(h, 16)).toBe(1);
    expect(ran).toEqual(['wait']);
  });

  it('in turns, plays an order out at the pace and stops when it is done', () => {
    const queue = ['step', 'step', 'step', 'step'];
    const { h, ran } = hooks('turns', queue);
    expect(runFrame(h, 16)).toBe(1); // at once
    let frames = 0;
    while (queue.length > 0 && frames < 200) {
      runFrame(h, 16);
      frames++;
    }
    expect(ran).toEqual(['step', 'step', 'step', 'step']);
    // Three more turns at 3 a second take about a second of frames.
    expect(frames).toBeGreaterThan(50);
    expect(frames).toBeLessThan(70);
    expect(runFrame(h, 1000)).toBe(0);
  });

  it('in turns, draws the last turn to its end at the pace, then holds', () => {
    const queue = ['step'];
    const { h } = hooks('turns', queue);
    expect(runFrame(h, 16)).toBe(1);
    let was = h.clock.carry;
    expect(was).toBeLessThan(0.1);
    let frames = 0;
    while (h.clock.carry < 1) {
      expect(runFrame(h, 16)).toBe(0);
      expect(h.clock.carry - was).toBeLessThan(0.06);
      was = h.clock.carry;
      frames++;
    }
    // A turn at 3 a second is a third of a second of frames.
    expect(frames).toBeGreaterThan(17);
    expect(frames).toBeLessThan(23);
    expect(runFrame(h, 1000)).toBe(0);
    expect(h.clock.carry).toBe(1);
  });

  /** How far each frame moves a walk of `queue`'s steps, with `more` given at those frames. */
  function walk(more: Record<number, string[]>): { moves: number[]; ran: string[] } {
    const queue = ['step'];
    const { h, ran } = hooks('turns', queue);
    h.waiting = () => queue.length;
    const moves: number[] = [];
    let was = 0;
    for (let i = 0; i < 400; i++) {
      queue.push(...(more[i] ?? []));
      runFrame(h, 16);
      const at = ran.length - 1 + h.clock.carry;
      if (at === was && queue.length === 0) break;
      moves.push(at - was);
      was = at;
    }
    return { moves, ran };
  }

  it('in turns, a command given while a turn is drawn follows on at the same speed', () => {
    const { moves, ran } = walk({ 8: ['next'] });
    expect(ran).toEqual(['step', 'next']);
    for (const m of moves.slice(0, -1)) expect(m).toBeCloseTo(0.048, 6);
  });

  it('in turns, commands piling up hurry it gently, and all are played', () => {
    const { moves, ran } = walk({ 4: ['a'], 8: ['b'], 12: ['c'] });
    expect(ran).toEqual(['step', 'a', 'b', 'c']);
    expect(Math.max(...moves)).toBeGreaterThan(0.06);
    expect(Math.max(...moves)).toBeLessThanOrEqual(0.048 * HASTE.most);
    for (let i = 1; i < moves.length - 1; i++) expect(Math.abs(moves[i]! - moves[i - 1]!)).toBeLessThan(0.006);
  });

  it('in turns, a turn that did not pass leaves the picture on the last one', () => {
    const { h } = hooks('turns', []);
    h.busy = () => true;
    h.turn = () => 'none';
    for (let i = 0; i < 30; i++) {
      expect(runFrame(h, 16)).toBe(0);
      expect(h.clock.carry).toBe(1);
    }
  });

  it('in running, passes turns at the pace, a wait when nothing is given', () => {
    const { h, ran } = hooks('running', []);
    h.clock.carry = 0;
    let total = 0;
    for (let i = 0; i < 60; i++) total += runFrame(h, 1000 / 60);
    expect(total).toBe(3);
    expect(ran).toEqual(['wait', 'wait', 'wait']);
    h.clock.speed = 2;
    total = 0;
    for (let i = 0; i < 60; i++) total += runFrame(h, 1000 / 60);
    expect(total).toBe(6);
  });

  it('drops from running to turns when a turn asks, if allowed', () => {
    const { h } = hooks('running', [], [1]);
    runFrame(h, 16);
    expect(h.clock.mode).toBe('turns');
    const b = hooks('running', [], [1]);
    b.h.clock.autoDrop = false;
    runFrame(b.h, 16);
    expect(b.h.clock.mode).toBe('running');
  });

  it('holds everything while paused, and switches either way', () => {
    const c = makeTurnClock(3, 'running');
    c.paused = true;
    expect(turnsDue(c, 1000, true)).toEqual({ turns: 0, carry: 1 });
    switchMode(c);
    expect(c.mode).toBe('turns');
    switchMode(c);
    expect(c.mode).toBe('running');
  });
});
