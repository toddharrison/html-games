// The delivery receipt (SPEC 7.1, 18.6): every job settled is a line on the consignee's receipt, one paper a
// berth, which waits to be signed; signed, it goes into the shoebox for the accounts.

import { describe, expect, it } from 'vitest';
import { DAY } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { deliver } from '../src/sim/jobs.ts';
import { lawWaiting } from '../src/sim/inspection.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState, Job } from '../src/sim/state.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';
import { goAshore } from './helpers.ts';

/** Two jobs for the same port, taken off the board by hand: a packet and a fare. */
function twoFor(s: GameState): number {
  const to = s.board[0]!.to;
  const job = (kind: Job['kind'], pay: number): Job => ({
    id: s.nextId++, kind, giver: s.board[0]!.giver, from: s.ship.docked!, to, good: null, tons: 0, pay, penalty: 50,
    deadline: s.time + 1e9, expires: s.time + 1e9, who: '',
  });
  s.contracts.push(job('courier', 400), job('fare', 250));
  return to;
}

describe('the delivery receipt (SPEC 7.1, 18.6)', () => {
  it('a berth\'s deliveries are one receipt, a line each, which stops the clock and waits to be signed', () => {
    const s = newGame('receipt-1');
    goAshore(s);
    const to = twoFor(s);
    s.ship.docked = to;
    const money = s.money;
    deliver(s);
    // Paid as each is settled; the receipt says so.
    expect(s.money - money).toBe(650);
    expect(s.deliveries).toHaveLength(1);
    expect(s.deliveries[0]).toMatchObject({ place: to, dark: false, lines: [{ kind: 'courier', pay: 400, gone: false }, { kind: 'fare', pay: 250 }] });
    expect(s.clock.paused).toBe(true);
    expect(lawWaiting(s)).toBe(true);
    // Nothing else is taken while it is out.
    expect(applyCommand(s, { c: 'wait', hours: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'signDelivery' })).toBe(true);
    expect(s.deliveries).toEqual([]);
    expect(s.clock.paused).toBe(false);
    expect(s.shoebox).toHaveLength(1);
    expect(s.shoebox[0]!.lines).toHaveLength(2);
    expect(s.log.at(-1)!.key).toBe('log.deliverySigned');
    expect(applyCommand(s, { c: 'signDelivery' })).toBe(false);
  });

  it('a job never delivered is a line with its penalty', () => {
    const s = newGame('receipt-2');
    goAshore(s);
    const to = twoFor(s);
    s.contracts = s.contracts.filter((j) => j.kind === 'courier');
    s.contracts[0]!.deadline = s.time;
    s.time += 10 * DAY;
    s.ship.docked = to;
    deliver(s);
    expect(s.deliveries[0]!.lines).toEqual([expect.objectContaining({ kind: 'courier', pay: 0, penalty: 50, late: true })]);
  });

  it('work the law objects to is a scrap of its own, pocketed after the receipt, and into the shoebox too', () => {
    const s = newGame('receipt-4');
    goAshore(s);
    const to = twoFor(s);
    s.contracts.find((j) => j.kind === 'courier')!.smuggle = true;
    s.ship.docked = to;
    deliver(s);
    expect(s.deliveries.map((d) => [d.dark, d.lines.map((l) => l.kind)])).toEqual([[true, ['courier']], [false, ['fare']]]);
    expect(applyCommand(s, { c: 'signDelivery' })).toBe(true);
    expect(s.log.at(-1)!.key).toBe('log.scrapPocketed');
    // The receipt still waits, and the clock with it.
    expect(s.clock.paused).toBe(true);
    expect(applyCommand(s, { c: 'wait', hours: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'signDelivery' })).toBe(true);
    expect(s.shoebox.map((d) => d.dark)).toEqual([true, false]);
    expect(s.clock.paused).toBe(false);
  });

  it('the first contract is signed for ashore, and its receipt comes then', () => {
    const p = playFirstFlight('receipt-3', { helm: true, repair: true });
    const s = p.state;
    expect(s.first!.handed).toBe(true);
    expect(p.recorded.at(-1)!.cmd).toEqual({ c: 'signDelivery' });
    expect(s.shoebox.at(-1)!.lines).toEqual([expect.objectContaining({ kind: 'haul', pay: s.first!.job.pay, tons: s.first!.job.tons, gone: false })]);
  });
});
