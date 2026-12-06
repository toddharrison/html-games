// The ship's ledger (SPEC 18.6, 10.3; the user, 2026-12-05): a book on the desk. Receipts go into the shoebox as
// money moves; the accounts, done at her desk, write them up into this book, and it says what came in and went
// out, by kind and by month, what she owes, and how long the money lasts. It shows only what has been written
// up: anything since is still loose in the shoebox, and the book says how much of it there is.

import { say } from '../content/text/text.ts';
import { ACCOUNTS } from '../content/upkeep.ts';
import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { calendar } from '../sim/clock.ts';
import { crewOf } from '../sim/crew.ts';
import { unsorted } from '../sim/delivery.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import type { Command, GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');
const MONTH = DAY * DAYS_PER_MONTH;

/** What the ledger says of the receipts written up (those up to `ledgerAt`): by kind and by month, pure. */
export function ledgerOf(s: GameState): { kinds: { kind: string; sum: number }[]; months: { month: number; year: number; in: number; out: number }[]; net: number; days: number } {
  const kept = s.receipts.filter((r) => r.t <= s.ledgerAt);
  const kinds: { kind: string; sum: number }[] = [];
  const months: { n: number; month: number; year: number; in: number; out: number }[] = [];
  for (const r of kept) {
    let k = kinds.find((x) => x.kind === r.kind);
    if (!k) kinds.push((k = { kind: r.kind, sum: 0 }));
    k.sum += r.amount;
    const n = Math.floor(r.t / MONTH);
    let m = months.find((x) => x.n === n);
    if (!m) {
      const c = calendar(n * MONTH, s.year);
      months.push((m = { n, month: c.month, year: c.year, in: 0, out: 0 }));
    }
    if (r.amount >= 0) m.in += r.amount;
    else m.out -= r.amount;
  }
  const first = kept[0]?.t ?? 0;
  return { kinds, months: months.map(({ n: _n, ...m }) => m), net: kept.reduce((n, r) => n + r.amount, 0), days: Math.max(1, Math.floor((s.ledgerAt - first) / DAY)) };
}

export interface LedgerBook {
  root: HTMLElement;
  open(s: GameState): void;
  update(s: GameState): void;
  close(): void;
  isOpen(): boolean;
}

export function createLedger(host: HTMLElement, command: (cmd: Command) => void, date: (s: GameState, t: number) => string): LedgerBook {
  const root = el('div', 'overlay ledger-book', host);
  root.hidden = true;
  const book = el('div', 'sheet book ledger', root);
  const head = el('div', 'book-head', book);
  el('h1', '', head, say('ledger.title'));
  const close = el('button', 'small close', head, say('lb.close'));
  close.addEventListener('click', () => (root.hidden = true));
  const page = el('div', 'page', book);
  let key = '';

  const draw = (s: GameState) => {
    page.replaceChildren();
    // The shoebox: what waits to be written up.
    const loose = unsorted(s);
    const box = el('div', 'summary', page);
    el('h2', '', box, say('ledger.shoebox'));
    el('p', '', box, loose ? say('ledger.loose', { n: loose, money: marks(s.money) }) : say('ledger.noLoose', { money: marks(s.money) }));
    const papers = s.shoebox.filter((d) => d.t > s.ledgerAt);
    if (papers.length) {
      const ul = el('ul', 'shoebox-papers', box);
      for (const d of [...papers].reverse()) {
        const pay = d.lines.filter((l) => !l.loan).reduce((n, l) => n + l.pay, 0);
        if (d.dark) el('li', 'scrap-row', ul, say('lender.scrapRow', { date: date(s, d.t), pay: marks(pay) }));
        else el('li', '', ul, sayIn(s, 'lender.paperRow', { date: date(s, d.t), place: d.place >= 0 ? `#l${d.place}` : '@delivery.underWay', lines: say('lender.paperLines', { n: d.lines.length }), pay: marks(pay) }));
      }
    }
    if (loose) {
      const b = el('button', 'small', box, say('ledger.doAccounts', { hours: ACCOUNTS.hours }));
      b.addEventListener('click', () => command({ c: 'accounts', who: CAPTAIN }));
    }

    // The book itself.
    const made = el('div', 'bill', page);
    if (s.ledgerAt < 0) {
      el('h2', '', made, say('ledger.blank'));
      el('p', 'note', made, say('ledger.blankNote'));
    } else {
      el('h2', '', made, say('lender.ledger', { date: date(s, s.ledgerAt) }));
      const l = ledgerOf(s);
      const sorted = s.shoebox.filter((d) => d.t <= s.ledgerAt).length;
      const kinds = el('table', 'board-table ledger-table', made);
      const hk = el('tr', '', kinds);
      for (const h of ['ledger.col.kind', 'ledger.col.in', 'ledger.col.out']) el('th', h === 'ledger.col.kind' ? '' : 'num', hk, say(h));
      for (const k of l.kinds) {
        const tr = el('tr', '', kinds);
        el('td', '', tr, say(`receipt.${k.kind}`));
        el('td', 'num', tr, k.sum > 0 ? marks(k.sum) : '');
        el('td', 'num', tr, k.sum < 0 ? marks(-k.sum) : '');
      }
      const total = el('tr', 'total', kinds);
      el('td', '', total, say('ledger.net'));
      el('td', 'num', total, l.net >= 0 ? marks(l.net) : '');
      el('td', 'num', total, l.net < 0 ? marks(-l.net) : '');
      if (l.months.length > 1) {
        el('h3', '', made, say('ledger.byMonth'));
        const months = el('table', 'board-table ledger-table', made);
        const hm = el('tr', '', months);
        for (const h of ['ledger.col.month', 'ledger.col.in', 'ledger.col.out', 'ledger.col.net']) el('th', h === 'ledger.col.month' ? '' : 'num', hm, say(h));
        for (const m of l.months) {
          const tr = el('tr', '', months);
          el('td', '', tr, say('ledger.month', { month: m.month, year: m.year }));
          el('td', 'num', tr, marks(m.in));
          el('td', 'num', tr, marks(m.out));
          el('td', `num${m.in - m.out < 0 ? ' warn' : ''}`, tr, marks(m.in - m.out));
        }
      }
      if (sorted) el('p', 'note', made, say('lender.ledgerPapers', { n: sorted }));
      el('p', '', made, l.net >= 0 ? say('lender.ledgerGains') : say('lender.ledgerLasts', { days: Math.max(0, Math.floor((s.money * l.days) / -l.net)) }));
    }

    // What she owes, as it stands today.
    const owe = el('div', 'summary', page);
    el('h2', '', owe, say('ledger.owing'));
    const ul = el('ul', '', owe);
    el('li', '', ul, sayIn(s, 'ledger.owe.ship', { lender: `#o${s.debt.lender}`, principal: marks(s.debt.principal), due: marks(s.debt.due) }));
    for (const loan of s.credit.loans.filter((x) => !x.closed)) el('li', '', ul, sayIn(s, 'ledger.owe.loan', { creditor: loan.creditor, owed: marks(loan.owed), due: marks(loan.due) }));
    const wages = crewOf(s).reduce((n, p) => n + p.crew!.owed, 0);
    if (wages > 0) el('li', '', ul, say('ledger.owe.wages', { sum: marks(wages) }));
  };

  const keyOf = (s: GameState) => `${s.receipts.length}|${s.shoebox.length}|${s.ledgerAt}|${s.money}|${s.debt.principal}|${s.debt.due}|${s.credit.loans.map((l) => `${l.owed}:${l.due}`).join(',')}`;
  return {
    root,
    open(s) {
      root.hidden = false;
      key = keyOf(s);
      draw(s);
    },
    update(s) {
      if (root.hidden) return;
      const k = keyOf(s);
      if (k === key) return;
      key = k;
      draw(s);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
