// Collectors (SPEC 7.3.1, 10.7, Q32), M4a: a loan in default (`Loan.collect`) has its creditor's people waiting
// at any berth in the creditor's home system. They want what is due and a fee for coming: paid, they go (and stop
// coming while nothing more falls due); her own cargo handed over at the port's price; or turned away, when they
// take what cash and cargo they can find and leave the captain hurt. In transit they come on the scope (M4b).
// The mortgage's lender doesn't send collectors: its lien impounds her (sim/law.ts `impound`).

import { COLLECTORS } from '../content/law.ts';
import { BOARD } from '../content/trouble.ts';
import { fightAt } from './fights.ts';
import { STOCK_PER_TON } from '../content/economy.ts';
import { creditName, credit } from './credit.ts';
import { harm } from './hazards.ts';
import { stopForPaper } from './law.ts';
import { addLog } from './log.ts';
import { GOOD_INDEX, market, sellPrice } from './market.ts';
import { spend } from './money.ts';
import { moment } from './moments.ts';
import { CAPTAIN } from './newGame.ts';
import type { GameState, Loan } from './state.ts';
import { MORTGAGE } from '../content/terms.ts';
import { creditMortgage } from './debt.ts';

/** What a defaulted loan's collectors want: what is due, and their fee. */
function wanted(l: Loan): { due: number; fee: number } {
  const due = Math.min(l.owed, l.due);
  return { due, fee: Math.floor((due * COLLECTORS.feePercent) / 100) };
}

/** At a berth (port.ts `berthBusiness`): a defaulted loan whose creditor is based in this system sends its people. */
export function collectorsAtBerth(s: GameState): void {
  const here = s.ship.docked;
  if (here === null || s.law.collector || s.law.notice || s.ending) return;
  const sys = s.sector.places[here]!.system;
  // Open Sky (SPEC 4.4, M5b): three behind on the mortgage, the lender's own people wait in its home system.
  const d = s.debt;
  const base = s.sector.orgs[d.lender]?.base ?? -1;
  if (s.setup.mode === 'openSky' && d.missed >= MORTGAGE.repossessAt && d.due > 0 && base >= 0 && s.sector.places[base]!.system === sys) {
    s.law.collector = { loan: -1, place: here, due: d.due, fee: Math.floor((d.due * COLLECTORS.feePercent) / 100), t: s.time };
    s.tally.collectors++;
    addLog(s, 'log.collectors', { creditor: `#o${d.lender}`, due: d.due });
    moment(s, 'moment.collectors', { creditor: `#o${d.lender}`, place: `#l${here}` });
    stopForPaper(s);
    return;
  }
  const l = s.credit.loans.find((x) => !x.closed && x.collect && x.due > 0 && s.sector.places[x.base]?.system === sys);
  if (!l) return;
  const w = wanted(l);
  s.law.collector = { loan: l.id, place: here, due: w.due, fee: w.fee, t: s.time };
  s.tally.collectors++;
  addLog(s, 'log.collectors', { creditor: l.creditor, due: w.due });
  moment(s, 'moment.collectors', { creditor: l.creditor, place: `#l${here}` });
  stopForPaper(s);
}

/** Her own cargo taken against `sum` at the port's price: what it came to. */
function takeCargo(s: GameState, sum: number): number {
  const m = s.ship.docked === null ? null : market(s, s.ship.docked);
  if (!m) return 0;
  let value = 0;
  for (const lot of s.ship.cargo) {
    if (lot.job >= 0 || value >= sum) continue;
    const per = sellPrice(s, m, GOOD_INDEX[lot.good]);
    if (per <= 0) continue;
    const take = Math.min(lot.tons, Math.ceil((sum - value) / per));
    lot.tons -= take;
    value += take * per;
    m.stock[GOOD_INDEX[lot.good]]! += take * STOCK_PER_TON;
  }
  s.ship.cargo = s.ship.cargo.filter((x) => x.tons > 0);
  return value;
}

function collectorRefused(s: GameState, answer: string): string | null {
  const c = s.law.collector;
  if (!c) return 'why.noCollector';
  if (answer === 'pay') return c.due + c.fee > s.money ? 'why.short' : null;
  return answer === 'cargo' || answer === 'refuse' || answer === 'fight' ? null : 'why.badSum';
}

/** The answer (SPEC 10.7: collectors take a payment, or seize what they can). */
export function answerCollector(s: GameState, answer: 'pay' | 'cargo' | 'refuse' | 'fight'): boolean {
  if (collectorRefused(s, answer)) return false;
  const c = s.law.collector!;
  const mortgage = c.loan < 0;
  const l = mortgage ? null : s.credit.loans.find((x) => x.id === c.loan)!;
  const creditor = l ? l.creditor : `#o${s.debt.lender}`;
  const sum = c.due + c.fee;
  // M4b: a fight on the dock (SPEC 15.1): her and whoever is by the lock against their two.
  if (answer === 'fight') {
    s.law.collector = null;
    fightAt(s, { foe: 'collector', who: creditor, n: BOARD.crew.collector, quality: BOARD.quality.collector, loan: c.loan, polity: -1, sum });
    return true;
  }
  let got = 0;
  if (answer === 'pay') {
    spend(s, 'credit', sum);
    got = sum;
  } else {
    got = takeCargo(s, sum);
    if (answer === 'refuse' && got < sum) {
      const cash = Math.min(s.money, sum - got);
      if (cash > 0) spend(s, 'credit', cash);
      got += cash;
      harm(s, s.people.find((p) => p.id === CAPTAIN)!, COLLECTORS.harm);
      creditName(s, COLLECTORS.name);
    }
  }
  // The fee is theirs; the rest goes against the loan (or the mortgage).
  if (l) credit(s, l, Math.max(0, Math.min(l.owed, got - c.fee)));
  else creditMortgage(s, Math.max(0, Math.min(s.debt.principal, got - c.fee)));
  addLog(s, `log.collectors.${answer}`, { creditor, got });
  s.law.collector = null;
  s.clock.paused = false;
  s.saveMarks++;
  return true;
}
