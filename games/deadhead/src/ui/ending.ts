// The file, closed (SPEC 4.6, 14.4, 18.6): the lender's file on the captain, stamped PAID IN FULL,
// REPOSSESSED, SENTENCED, DECEASED, or SETTLED BY SALE, with what the run did, and the epitaph from the log's notable moments.

import { say } from '../content/text/text.ts';
import type { GameState } from '../sim/state.ts';
import { dateText } from './port.ts';
import { sayIn } from './words.ts';
import { owedOnLoans } from '../sim/credit.ts';
import { epitaph } from '../sim/epitaph.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** The epitaph's lines in words (the file, and the register of captains, SPEC 16.1): sums of money as marks, the rest as they are. */
export function epitaphWords(s: GameState): string[] {
  const money = ['principal', 'loans', 'earned', 'pay', 'sum', 'saved'];
  return epitaph(s).map((l) => {
    const slots = Object.fromEntries(Object.entries(l.slots ?? {}).map(([k, v]) => [k, typeof v === 'number' && money.includes(k) ? marks(v) : v]));
    return sayIn(s, l.key, slots).replace(/\s+$/, '');
  });
}

export function openEnding(host: HTMLElement, s: GameState, on: { flyOn(): void; again(): void }): HTMLElement {
  const root = el('div', 'overlay ending', host);
  const file = el('div', 'sheet file-closed', root);
  const kind = s.ending!.kind;
  el('div', `stamp-mark big ${kind}`, file, say(`end.${kind}`));
  el('h1', '', file, sayIn(s, 'end.title', { captain: `#p${s.people[0]!.note}` }));
  // Got by trade, the date of that bill of sale beside its price (SPEC 8.10); the opening hull, day 1.
  const st = s.sector.start!;
  el('p', '', file, sayIn(s, st.t === undefined ? 'end.ship' : 'end.ship.trade', { ship: `#s${s.ship.note}`, cls: `@class.${s.ship.plan}`, lender: `#o${s.debt.lender}`, price: marks(st.price), date: st.t === undefined ? '' : dateText(s, st.t) }));
  // A sentence names the court that gave it (SPEC 13.6); a death what it was of (SPEC 11.5); a sale who took her (SPEC 8.10).
  const by = s.ending!.by ?? '';
  const sold: Record<string, string> = kind === 'sold' ? { ship: `#s${s.ship.note}`, place: `#l${s.ship.docked}`, by: by.startsWith('#l') ? '@broker.yardAt' : by } : {};
  el('p', '', file, sayIn(s, `end.${kind}.text`, { date: dateText(s, s.ending!.t), lender: `#o${s.debt.lender}`, gov: kind === 'sentenced' ? by : '', cause: kind === 'dead' && by ? `@cause.${by}` : '', ...sold }));
  const t = s.tally;
  el('p', '', file, say('end.tally', { trips: t.trips, deadheads: t.deadheads, jobs: t.jobs, late: t.late, failed: t.failed, paid: marks(s.debt.paid) }));
  // New debt (SPEC 7.3): what was borrowed besides, repaid, and still owed.
  if (t.loans > 0) el('p', '', file, say('end.credit', { borrowed: marks(t.borrowed), loans: t.loans, repaid: marks(t.spent.credit), owing: marks(owedOnLoans(s)) }));
  const lines = (Object.keys(t.earned) as (keyof typeof t.earned)[]).filter((k) => t.earned[k] > 0).map((k) => `${say(`receipt.${k}`)} ${marks(t.earned[k])}`);
  if (lines.length) el('p', '', file, say('end.earned', { lines: lines.join(', ') }));
  // The epitaph (SPEC 14.4): the obituary, the moments, the hands, the ship.
  el('h2', '', file, say('end.epitaph'));
  const ep = el('div', 'epitaph', file);
  for (const line of epitaphWords(s)) el('p', '', ep, line);
  const row = el('div', 'button-row', file);
  if (kind === 'free') {
    const fly = el('button', 'sign', row, say('end.flyOn'));
    fly.addEventListener('click', () => {
      root.remove();
      on.flyOn();
    });
  }
  const again = el('button', kind === 'free' ? 'small' : 'sign', row, say('end.again'));
  again.addEventListener('click', () => on.again());
  return root;
}
