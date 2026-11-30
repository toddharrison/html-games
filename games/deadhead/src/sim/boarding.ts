// Who comes alongside (SPEC 10.7, 13.5, 15.1), M4b: pirates with a demand (pay, hand over cargo, bluff, or fight),
// a defaulted creditor's people (pay, cargo, bluff, fight), hunters after the bounty and the law come to arrest
// her (surrender, pay the hunters off, bluff, fight). Pirates here are people with reasons: the band and its
// head are the sector's own, and their hail says what the chronicle says set them on it. Taken in by the law,
// she is brought to its port in the system and the arrest is decided there (sim/law.ts `arrest`).

import { BOARD } from '../content/trouble.ts';
import { COLLECTORS } from '../content/law.ts';
import { BASE_PRICE, DOCKING_DS } from '../content/economy.ts';
import { skillOf } from './body.ts';
import { credit, creditName } from './credit.ts';
import { goneFrom, lawPort, pirateWant, trouble, whereNow } from './contacts.ts';
import { gearBonus } from './gear.ts';
import { harm } from './hazards.ts';
import { arrest, fineAt, stopForPaper } from './law.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { spend } from './money.ts';
import { moment } from './moments.ts';
import { CAPTAIN } from './newGame.ts';
import { nextInt } from './rng.ts';
import type { Boarding, Contact, GameState } from './state.ts';
import { startFight } from './fights.ts';

/** The chance a bluff is believed (SPEC 11.2): the captain's Talking against theirs, good clothes helping. */
function bluffOdds(s: GameState, kind: Boarding['kind']): number {
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  return clamp(50 + 20 * (skillOf(me, 'talking') - BOARD.bluffAgainst[kind]) + gearBonus(me, 'talking'), 5, 95);
}

/** They are alongside, and say what they want (SPEC 10.7). The paper waits. */
export function startBoarding(s: GameState, c: Contact): void {
  const kind: Boarding['kind'] = c.kind === 'pirate' ? 'pirate' : c.kind === 'collector' ? 'collector' : c.kind === 'hunter' ? 'hunter' : 'arrest';
  const loan = s.credit.loans.find((l) => l.id === c.loan);
  const due = loan ? Math.min(loan.owed, loan.due) : 0;
  const at = whereNow(s);
  const port = at && c.polity >= 0 ? lawPort(s, at.system, c.polity) : -1;
  const sum =
    kind === 'pirate' ? pirateWant(s)
    : kind === 'collector' ? due + Math.floor((due * COLLECTORS.feePercent) / 100)
    : kind === 'hunter' ? Math.max(1000, (port >= 0 ? fineAt(s, port) : 1000) * BOARD.hunterTimes)
    : 0;
  s.boarding = { contact: c.id, kind, who: c.who, head: c.head, reason: c.reason, polity: c.polity, loan: c.loan, sum, bluffOdds: bluffOdds(s, kind), t: s.time };
  s.tally.boarded++;
  addLog(s, `log.board.${kind}`, { who: c.who, sum });
  moment(s, `moment.board.${kind}`, { who: c.who });
  stopForPaper(s);
}

/** Which answers each kind of boarder takes (SPEC 10.7, 15.1). */
const ANSWERS: Record<Boarding['kind'], string[]> = {
  pirate: ['pay', 'cargo', 'bluff', 'fight'],
  collector: ['pay', 'cargo', 'bluff', 'fight'],
  hunter: ['pay', 'surrender', 'bluff', 'fight'],
  arrest: ['surrender', 'fight'],
};

export function boardRefused(s: GameState, answer: string): string | null {
  const b = s.boarding;
  if (!b) return 'why.noBoarding';
  if (!ANSWERS[b.kind].includes(answer)) return 'why.badSum';
  if (answer === 'pay' && b.sum > s.money) return 'why.short';
  if (answer === 'cargo' && !s.ship.cargo.length) return 'why.noCargo';
  return null;
}

/** Her cargo taken against `sum` at the base price, the dearest first (shippers' too, for pirates); what it came to. */
export function takeCargo(s: GameState, sum: number, own: boolean): number {
  let value = 0;
  const lots = [...s.ship.cargo].filter((l) => !own || l.job < 0).sort((a, b) => BASE_PRICE[b.good] - BASE_PRICE[a.good] || a.tons - b.tons);
  for (const l of lots) {
    if (value >= sum) break;
    const per = BASE_PRICE[l.good];
    const take = Math.min(l.tons, Math.ceil((sum - value) / Math.max(1, per)));
    l.tons -= take;
    value += take * per;
  }
  s.ship.cargo = s.ship.cargo.filter((x) => x.tons > 0);
  return value;
}

/** Done with them: the contact casts off and she makes way again. */
function done(s: GameState): void {
  const c = trouble(s);
  s.boarding = null;
  s.clock.paused = false;
  if (c) goneFrom(s, c, 'done');
  if (s.flight) s.flight.hove = false;
  s.saveMarks++;
}

/** The answer (SPEC 10.7). A fight is SPEC 15.1 (sim/fights.ts). */
export function answerBoarding(s: GameState, answer: 'pay' | 'cargo' | 'bluff' | 'surrender' | 'fight'): boolean {
  if (boardRefused(s, answer)) return false;
  const b = s.boarding!;
  if (answer === 'fight') {
    s.boarding = null;
    const n = trouble(s)?.crew ?? 3;
    const q = trouble(s)?.quality ?? 2;
    startFight(s, { foe: b.kind === 'arrest' ? 'law' : b.kind, who: b.who, where: 'ship', n, quality: q, contact: b.contact, loan: b.loan, polity: b.polity, sum: b.sum });
    return true;
  }
  if (answer === 'bluff') {
    const pass = nextInt(s.rng.fights, 100) < b.bluffOdds;
    addLog(s, pass ? `log.board.bluffed.${b.kind}` : 'log.board.bluffFailed', { who: b.who });
    if (pass) {
      done(s);
      return true;
    }
    // Not believed: they take what they came for, and more (SPEC 13.5's harder answer).
    if (b.kind === 'hunter') return answerBoarding(s, 'surrender');
    const cash = Math.min(s.money, b.sum);
    if (cash > 0) spend(s, b.kind === 'pirate' ? 'pirates' : 'credit', cash);
    const got = takeCargo(s, b.sum, b.kind === 'collector') + cash;
    if (b.kind === 'collector') collected(s, b, got);
    addLog(s, 'log.board.stripped', { who: b.who, got });
    done(s);
    return true;
  }
  if (answer === 'pay') {
    spend(s, b.kind === 'pirate' ? 'pirates' : b.kind === 'hunter' ? 'bribes' : 'credit', b.sum);
    if (b.kind === 'collector') collected(s, b, b.sum);
    addLog(s, `log.board.paid.${b.kind}`, { who: b.who, sum: b.sum });
    done(s);
    return true;
  }
  if (answer === 'cargo') {
    // Pirates take the best of what is aboard, shippers' too, to twice their price in cash; collectors her own, against what is due.
    const got = takeCargo(s, b.kind === 'pirate' ? b.sum * 2 : b.sum, b.kind === 'collector');
    if (b.kind === 'collector') collected(s, b, got);
    addLog(s, 'log.board.cargo', { who: b.who, got });
    done(s);
    return true;
  }
  // Surrender: the hunters or the law take her in.
  s.boarding = null;
  takeIn(s, b.polity, '', [], [], false);
  return true;
}

/** What collectors got goes against the loan, their fee first (SPEC 7.3.1). */
export function collected(s: GameState, b: { loan: number; sum: number }, got: number): void {
  const l = s.credit.loans.find((x) => x.id === b.loan);
  if (!l) return;
  const fee = b.sum - Math.min(l.owed, l.due);
  credit(s, l, Math.max(0, Math.min(l.owed, got - Math.max(0, fee))));
}

/** Turned away hard (a fight lost to collectors): they take cargo then cash, the captain is hurt, her name suffers. */
export function stripped(s: GameState, sum: number, own: boolean, kind: 'pirates' | 'credit'): number {
  let got = takeCargo(s, sum, own);
  if (got < sum) {
    const cash = Math.min(s.money, sum - got);
    if (cash > 0) spend(s, kind, cash);
    got += cash;
  }
  return got;
}

/** Collectors' parting shot when she won't pay (SPEC 7.3.1): the captain hurt, her name with lenders. */
export function roughedUp(s: GameState): void {
  harm(s, s.people.find((p) => p.id === CAPTAIN)!, COLLECTORS.harm);
  creditName(s, COLLECTORS.name);
}

/**
 * Taken in by the law (SPEC 10.7, 13.6): brought on a line to the government's port in this system (the
 * approach skipped, docking as usual), the arrest decided there. `searched`: what was found is already seized.
 */
export function takeIn(s: GameState, polity: number, _auth: string, charges: number[], found: { good: (typeof s.ship.cargo)[number]['good']; tons: number }[], searched: boolean): void {
  const f = s.flight;
  const at = whereNow(s);
  let port = at ? lawPort(s, at.system, polity) : -1;
  if (port < 0) port = [...s.sector.ports].sort((a, b) => a.place - b.place).find((p) => s.sector.places[p.place]!.owner === polity && p.authority === 'government')?.place ?? -1;
  const c = trouble(s);
  if (c) goneFrom(s, c, 'done');
  s.scope.contacts = [];
  s.scope.slip = -1;
  s.boarding = null;
  s.alerts = s.alerts.filter((a) => a.kind !== 'contact');
  if (!f || port < 0) return;
  s.law.escort = { polity, auth: _auth, charges, found: searched ? found : [] };
  f.to = port;
  f.done = f.need;
  f.stage = 'dock';
  f.stageLeft = DOCKING_DS;
  f.hove = false;
  f.overburn = false;
  f.faultAt = -1;
  s.tally.escorted++;
  addLog(s, 'log.takenIn', { gov: `#g${polity}`, place: `#l${port}` });
  moment(s, 'moment.takenIn', { gov: `#g${polity}`, place: `#l${port}` });
  s.clock.paused = false;
  s.saveMarks++;
}

/** At the berth she was brought to (sim/port.ts `arrive`): the arrest, with what the patrol found already seized. */
export function arriveTakenIn(s: GameState): void {
  const e = s.law.escort!;
  s.law.escort = null;
  if (e.found.length) arrest(s, e.charges, e.found, {}, false);
  else arrest(s, e.charges);
}
