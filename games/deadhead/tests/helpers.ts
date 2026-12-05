// Helpers shared by the trade's tests.

import { expect } from 'vitest';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { makeHand } from '../src/sim/crew.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { answerLaw } from '../src/tools/trouble.ts';

/** Walk the captain to the airlock: port business is done ashore (SPEC 4.2). */
export function goAshore(s: GameState): void {
  // Customs at the berth first (SPEC 13.4): everything declared, let aboard, waited out, the paper read.
  answerLaw({ s, issue: (cmd) => applyCommand(s, cmd), tick: () => step(s) });
  for (let i = 0; i < 20000 && s.law.inspection; i++) step(s);
  if (s.law.notice) applyCommand(s, { c: 'noted' });
  // Receipts for work settled at the berth are signed first (SPEC 7.1); a captain asleep at the helm wakes.
  while (s.deliveries.length) expect(applyCommand(s, { c: 'signDelivery' })).toBe(true);
  for (let i = 0; i < 200000 && s.people.find((p) => p.id === CAPTAIN)!.dozing; i++) step(s);
  expect(applyCommand(s, { c: 'man', who: CAPTAIN, station: 'lock' })).toBe(true);
  for (let i = 0; i < 5000 && !ashore(s); i++) step(s);
  expect(ashore(s)).toBe(true);
  // A delivery made ashore (the first job, SPEC 4.5.1): its receipt signed.
  while (s.deliveries.length) expect(applyCommand(s, { c: 'signDelivery' })).toBe(true);
}

/** At a berth: events answered (the first choice the sim takes), customs and collectors answered as the careful captain would, until nothing waits. */
export function settleBerth(s: GameState, collectors = true): void {
  for (let n = 0; n < 100000; n++) {
    if (s.event) {
      for (let c = 0; c < 6 && s.event; c++) applyCommand(s, { c: 'choose', choice: c });
    } else if (s.law.inspection || s.law.notice || (collectors && s.law.collector)) {
      if (!answerLaw({ s, issue: (cmd) => applyCommand(s, cmd), tick: () => step(s) })) step(s);
    } else return;
  }
  throw new Error(`the berth never settled: ${JSON.stringify({ e: s.event?.id, i: s.law.inspection?.stage, n: s.law.notice?.kind, c: !!s.law.collector, a: s.alerts, w: s.wait, end: s.ending })}`);
}

/** A run docked at its start with `n` hands signed on from the hall (more drawn if the hall is short). */
export function crewed(seed: string, n: number, terms: 'wage' | 'share' = 'wage'): GameState {
  const s = newGame(seed);
  goAshore(s);
  while (s.hall.length < n) s.hall.push(makeHand(s, s.ship.docked!));
  for (const h of s.hall.slice(0, n)) expect(applyCommand(s, { c: 'hire', hand: h.id, terms })).toBe(true);
  return s;
}

/**
 * A ship that won't fault on its own (SPEC 8.5) for a test about something else: every part held as if by a
 * jury-rig that won't give out in the test's time, which keeps the fault rolls off it. A test shortcut only.
 */
export function quietShip(s: GameState): GameState {
  for (const c of s.ship.components) {
    c.jury = s.time + 1e12;
    c.juryKind = 'event';
  }
  // Nothing on the scope either (M4b): no contacts come.
  s.scope.next = 1e15;
  return s;
}
