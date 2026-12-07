// The ship trade is no way to make money (SPEC 8.10): however she trades her hull for another and buys her own
// back, with yard work bought on either between, no round ends with more cash less debt than she began with.

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { ComponentId } from '../src/content/ships/format.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { surveyOf, worthOf } from '../src/sim/lots.ts';
import { newGame } from '../src/sim/newGame.ts';
import { bookPrice } from '../src/sim/sector/present.ts';
import type { GameState } from '../src/sim/state.ts';
import type { OwnClass } from '../src/content/ships/classes.ts';
import { PINS } from '../src/tools/pins.ts';
import { goAshore, quietShip } from './helpers.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** What she is worth to herself: cash less every debt. */
const net = (s: GameState): number => s.money - s.debt.principal - s.credit.loans.reduce((n, l) => n + (l.closed ? 0 : l.owed), 0);

/** The handover waited out (as if the hours had passed). */
function handedOver(s: GameState): void {
  s.yardUntil = -1;
  s.wait = null;
  if (s.ending?.kind === 'free' && !s.ending.flyOn) applyCommand(s, { c: 'flyOn' });
}

/** Yard work on her at a yard: each part brought up or overhauled, and the yard's hours passed. */
function yardWork(s: GameState, work: { part: number; job: 'bringUp' | 'overhaul' }[]): void {
  const back = s.ship.docked;
  s.ship.docked = s.sector.ports.find((p) => p.yard)!.place;
  for (const w of work) {
    const id = s.ship.components[w.part % s.ship.components.length]!.id as ComponentId;
    applyCommand(s, { c: 'yard', job: w.job, component: id });
    handedOver(s);
  }
  s.ship.docked = back;
}

function trade(s: GameState, ship: number, more: number): boolean {
  const sh = s.sector.ships[ship];
  if (!sh || !surveyOf(s, ship)) return false;
  s.ship.docked = sh.at;
  const ok = applyCommand(s, { c: 'buyShip', ship, more });
  handedOver(s);
  return ok;
}

function start(): GameState {
  const s = newGame(PINS.everyClass);
  goAshore(s);
  s.ship.cargo = [];
  s.ship.mail = [];
  s.money = 400000;
  return quietShip(s);
}

const job = fc.record({ part: fc.nat(40), job: fc.constantFrom('bringUp' as const, 'overhaul' as const) });

describe('buying and selling back (SPEC 8.10)', () => {
  it('no round ends with more cash less debt than she began, yard work between or not', { timeout: 120_000 }, () => {
    const s0 = start();
    const lots = s0.sector.ships.filter((sh) => surveyOf(s0, sh.id)).map((sh) => sh.id);
    let rounds = 0;
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ take: fc.nat(lots.length - 1), more: fc.constantFrom(0, 1000, 25000), before: fc.array(job, { maxLength: 4 }), between: fc.array(job, { maxLength: 17 }), back: fc.constantFrom(0, 5000) }),
          { minLength: 1, maxLength: 3 },
        ),
        (plan) => {
          const s = copy(s0);
          for (const r of plan) {
            const began = net(s);
            const mine = s.ship.note;
            yardWork(s, r.before);
            const takes = s.sector.ships.filter((sh) => surveyOf(s, sh.id)).map((sh) => sh.id);
            if (!trade(s, takes[r.take % takes.length]!, r.more)) continue;
            yardWork(s, r.between);
            if (!trade(s, mine, r.back)) continue;
            rounds++;
            expect(net(s)).toBeLessThanOrEqual(began);
          }
        },
      ),
      { numRuns: 60 },
    );
    expect(rounds).toBeGreaterThan(30);
  });

  it('an old hull bought at a low survey and overhauled to the yard\'s ceiling fetches no more than was paid for her', { timeout: 30_000 }, () => {
    const s = start();
    const began = net(s);
    const mine = s.ship.note;
    // The oldest hull on a lot, priced by her survey.
    const old = s.sector.ships.filter((sh) => surveyOf(s, sh.id) && surveyOf(s, sh.id)!.priced !== 'book').sort((a, b) => a.built - b.built || a.id - b.id)[0]!;
    const sv = surveyOf(s, old.id)!;
    expect(sv.price).toBeLessThan(sv.book);
    expect(trade(s, old.id, 0)).toBe(true);
    yardWork(s, s.ship.components.map((_, part) => ({ part, job: 'overhaul' as const })));
    for (const c of s.ship.components) expect(c.condition).toBe(95 * 360000);
    expect(worthOf(s)).toBeGreaterThan(bookPrice(s.ship.plan as OwnClass));
    expect(trade(s, mine, 0)).toBe(true);
    expect(net(s)).toBeLessThan(began);
  });
});
