// The keeper's habits at a yard (SPEC 17.7, 8.10, 8.12; ships item 15): the refit she signs for, a trade and a
// refit by the bot that leave a state the game's own checks accept, and nothing done when no habit is asked for.

import { describe, expect, it } from 'vitest';
import { applyCommand } from '../src/sim/commands.ts';
import { berthSpots, crewOf, hireRefused, makeHand } from '../src/sim/crew.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import { planOf, statsOf } from '../src/sim/plans.ts';
import { decodeSave, encodeSave } from '../src/sim/save.ts';
import { openSkySetup } from '../src/sim/setup.ts';
import type { GameState } from '../src/sim/state.ts';
import { replay, step } from '../src/sim/step.ts';
import type { BotCtx } from '../src/tools/bot.ts';
import { playBot } from '../src/tools/bot.ts';
import { yardHabits, yardReport } from '../src/tools/botYard.ts';
import { YARD_BOT } from '../src/tools/pinRules.ts';
import { PINS } from '../src/tools/pins.ts';
import { crewed, goAshore, quietShip } from './helpers.ts';

/** A Dray ashore at a yard with money and nothing urgent (a test shortcut: the first job and its cargo gone), `hands` aboard. */
function atYard(hands: number): GameState {
  const s = hands > 0 ? crewed('refit-1', hands) : newGame('refit-1');
  if (hands === 0) goAshore(s);
  s.ship.docked = s.sector.ports.find((p) => p.yard)!.place;
  Object.assign(s, { first: null, contracts: [], money: 50000 });
  s.ship.cargo = [];
  return quietShip(s);
}

/** The bot's hands as a habit gets them, over a bare state. */
function ctxFor(s: GameState, want: number): BotCtx {
  return {
    s,
    o: { upkeep: true, refit: true, crew: want },
    issue: (cmd) => applyCommand(s, cmd),
    until: (done) => {
      for (let i = 0; i < 1e6 && !done(); i++) step(s);
      return true;
    },
    goAshore: () => true,
    keep: () => 0,
    reserve: 8000,
    want,
    tripDays: () => 1,
    day: () => 0,
  };
}

describe('the keeper at the drawing table', () => {
  it('alone in a Dray signs the refit scene\'s refit, and then signs on no more hands than she has bunks', { timeout: 30_000 }, () => {
    const s = atYard(0);
    const h = yardHabits({ upkeep: true, refit: true });
    expect(h.inPort(ctxFor(s, 0))).toEqual({ goal: -1, acted: true });
    expect(h.log.refit).toMatchObject({ cls: 'dray', cost: 496, hold: [60, 73], berths: [6, 2], scene: true });
    expect(statsOf(s)).toMatchObject({ hold: 73, berths: 2 });
    expect(s.money).toBe(50000 - 496);
    // Once a run.
    expect(h.inPort(ctxFor(s, 0)).acted).toBe(false);
    // One bunk left: one hand, and the next is refused.
    while (s.hall.length < 2) s.hall.push(makeHand(s, s.ship.docked!));
    expect(applyCommand(s, { c: 'hire', hand: s.hall[0]!.id, terms: 'wage' })).toBe(true);
    expect(hireRefused(s, s.hall[0]!.id)).toBe('why.noBerth');
    expect(crewOf(s).length).toBe(berthSpots(planOf(s)).length);
  });

  it('with two hands aboard leaves a bed for her and a bunk for each, and nothing in red', { timeout: 30_000 }, () => {
    const s = atYard(2);
    const h = yardHabits({ upkeep: true, refit: true, crew: 2 });
    // The scene's refit would leave one bunk (a bunk kept in a room drawn as hold can't be reached): the small
    // quarters with the one bed are made hold instead.
    expect(h.inPort(ctxFor(s, 2)).acted).toBe(true);
    expect(h.log.refit).toMatchObject({ cls: 'dray', cost: 344, hold: [60, 64], berths: [6, 5], scene: false });
    expect(statsOf(s).berths).toBeGreaterThanOrEqual(3);
    for (const p of crewOf(s)) expect(berthSpots(planOf(s))).toContainEqual(p.crew!.berth);
  });

  it('asks for nothing and issues nothing when no habit is asked for', () => {
    const h = yardHabits({ upkeep: true, crew: 2 });
    const never = () => {
      throw new Error('a habit not asked for acted');
    };
    const c = { s: null, o: {}, issue: never, until: never, goAshore: never, keep: never, reserve: 8000, want: 2, tripDays: never, day: never } as unknown as BotCtx;
    expect(h.inPort(c)).toEqual({ goal: -1, acted: false });
    expect(yardReport([], { upkeep: true, crew: 2 })).toEqual([]);
  });
});

describe('the keeper at the board', () => {
  // On the pin, on Open Sky in a Mastiff: a trade down that clears her mortgage, then a refit of the hull she took.
  it('trades and refits by the commands, and the run replays, saves, and steps the same', { timeout: 60_000 }, () => {
    const r = playBot(PINS.yardBot, YARD_BOT);
    const cleared = r.yard.trades.find((t) => t.cleared)!;
    expect(cleared).toMatchObject({ habit: 'down', from: 'mastiff', owed: 0 });
    expect(r.state.ship.plan).toBe(cleared.to);
    expect(r.state.debt.principal).toBe(0);
    expect(r.yard.refit!.cls).toBe(cleared.to);
    expect(statsOf(r.state).hold).toBe(r.yard.refit!.hold[1]);
    expect(r.recorded.filter((x) => x.cmd.c === 'buyShip' || x.cmd.c === 'refit').map((x) => x.cmd.c)).toEqual(['buyShip', 'refit']);
    // Her form: Open Sky's, with the class asked for.
    const form = openSkySetup(PINS.yardBot);
    form.applicant.shipClass = YARD_BOT.shipClass;
    expect(hashValue(replay(form, r.recorded, r.state.tick))).toBe(hashValue(r.state));
    const s = r.state;
    const back = decodeSave(encodeSave(s, [], 'v'));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(hashValue(back.state)).toBe(hashValue(s));
    expect(planOf(back.state)).toBe(planOf(s));
    for (let i = 0; i < 3000; i++) {
      step(back.state);
      step(s);
    }
    expect(hashValue(back.state)).toBe(hashValue(s));
    expect(yardReport([r], YARD_BOT).join('\n')).toContain('Mortgage cleared by a trade: 1 of 1 runs');
  });
});
