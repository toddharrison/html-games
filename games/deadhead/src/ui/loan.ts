// The application for an advance (SPEC 7.3, 18.6): a form in the lender's application's style (SPEC 4.5), over
// the deck while it is out. Part A is the applicant as the papers have her; Part B who in reach will lend the
// sum, each creditor's terms typed in, and those who won't, struck through. She signs with one, or puts it away.
// Every button is a command.

import { say } from '../content/text/text.ts';
import { owedOnLoans, creditWord } from '../sim/credit.ts';
import type { Command, GameState, LoanOffer } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** A rate in hundredths of a percent as the form types it: 2, 2.5, 2.25. */
export const ratePercent = (bp: number) => String(Math.round(bp) / 100);

/** A sentence's first letter up (a creditor's name may start "the"). */
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

interface LoanFormPaper {
  root: HTMLElement;
  /** Show the state's form, or hide when there is none. */
  update(s: GameState): void;
}

/** An offer's terms as typed on the form. */
function offerBlock(s: GameState, parent: HTMLElement, o: LoanOffer, i: number, command: (cmd: Command) => void): void {
  const box = el('div', 'loan-offer', parent);
  el('div', 'what', box, capital(sayIn(s, 'loan.offer', { creditor: o.creditor, kind: `@creditor.${o.kind}` })));
  el('div', '', box, say('loan.terms', { sum: marks(o.sum), rate: ratePercent(o.rateBp), months: o.months, installment: marks(o.installment) }));
  el('div', 'note', box, say('loan.pledge', { pledge: `@pledge.${o.pledge}` }));
  if (o.favour !== 'none') el('div', 'note', box, say('loan.favour', { favour: `@favour.${o.favour}` }));
  if (o.character) el('div', 'note character', box, say(`character.${o.character}`));
  const b = el('button', 'small sign-with', box, say('loan.sign'));
  b.addEventListener('click', () => command({ c: 'borrow', offer: i }));
}

export function createLoanForm(host: HTMLElement, command: (cmd: Command) => void): LoanFormPaper {
  const root = el('div', 'overlay event-overlay loan-overlay', host);
  root.hidden = true;
  const paper = el('div', 'sheet application loan-form', root);
  let shown = -1;
  return {
    root,
    update(s) {
      const f = s.credit.form;
      if (!f) {
        root.hidden = true;
        shown = -1;
        return;
      }
      if (shown === f.t + f.sum) return;
      shown = f.t + f.sum;
      paper.replaceChildren();
      const head = el('div', 'sheet-head', paper);
      el('h1', '', head, say('loan.title'));
      const place = s.ship.docked ?? s.adrift?.to ?? s.flight?.to ?? 0;
      el('p', 'to', head, sayIn(s, `loan.to.${f.by}`, { place: `#l${place}` }));
      el('p', '', head, f.reason === 'desk' ? say('loan.forDesk', { sum: marks(f.sum) }) : say('loan.for', { what: `@short.${f.reason}`, short: marks(f.short) }));
      const a = el('fieldset', 'part', paper);
      el('legend', '', a, say('loan.partA'));
      el('p', '', a, sayIn(s, 'loan.applicant', { captain: `#p${s.people[0]!.note}`, ship: `#s${s.ship.note}`, lender: `#o${s.debt.lender}`, principal: marks(s.debt.principal) }));
      const owed = owedOnLoans(s);
      el('p', '', a, owed > 0 ? say('loan.others', { owed: marks(owed) }) : say('loan.othersNone'));
      el('p', '', a, say('loan.name', { word: `@creditName.${creditWord(s.credit.name)}` }));
      const b = el('fieldset', 'part', paper);
      el('legend', '', b, say('loan.partB', { sum: marks(f.sum) }));
      if (!f.offers.length) el('p', 'warn', b, say('loan.nobody'));
      const offers = el('div', 'loan-offers', b);
      f.offers.forEach((o, i) => offerBlock(s, offers, o, i, command));
      if (f.refused.length) {
        el('div', 'label', b, say('loan.refusedHead'));
        const ul = el('ul', 'loan-refused', b);
        for (const r of f.refused) el('li', '', ul, capital(sayIn(s, 'loan.refusedRow', { creditor: r.creditor, why: `@${r.why}` })));
      }
      const foot = el('div', 'sheet-foot', paper);
      const away = el('button', 'small', foot, say('loan.putAway'));
      away.addEventListener('click', () => command({ c: 'declineLoan' }));
      el('p', 'note', foot, say('loan.foot'));
      root.hidden = false;
    },
  };
}
