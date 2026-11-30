// The file, closed (SPEC 4.6, 14.4, 18.6): the lender's file on the captain, stamped PAID IN FULL or
// REPOSSESSED, with what the run did. The epitaph proper comes with the log's notable moments (M4).

import { say } from '../content/text/text.ts';
import type { GameState } from '../sim/state.ts';
import { dateText } from './port.ts';
import { sayIn } from './words.ts';
import { owedOnLoans } from '../sim/credit.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

export function openEnding(host: HTMLElement, s: GameState, on: { flyOn(): void; again(): void }): HTMLElement {
  const root = el('div', 'overlay ending', host);
  const file = el('div', 'sheet file-closed', root);
  const kind = s.ending!.kind;
  el('div', `stamp-mark big ${kind}`, file, say(`end.${kind}`));
  el('h1', '', file, sayIn(s, 'end.title', { captain: `#p${s.people[0]!.note}` }));
  el('p', '', file, sayIn(s, 'end.ship', { ship: `#s${s.ship.note}`, lender: `#o${s.debt.lender}`, price: marks(s.sector.start!.price) }));
  // A sentence names the government whose court gave it: the one whose sheet ran past 12 (SPEC 13.6).
  const court = [...s.sheets].sort((a, b) => b.charges.length - a.charges.length || a.polity - b.polity)[0];
  el('p', '', file, sayIn(s, `end.${kind}.text`, { date: dateText(s, s.ending!.t), lender: `#o${s.debt.lender}`, gov: court ? `#g${court.polity}` : '' }));
  const t = s.tally;
  el('p', '', file, say('end.tally', { trips: t.trips, deadheads: t.deadheads, jobs: t.jobs, late: t.late, failed: t.failed, paid: marks(s.debt.paid) }));
  // New debt (SPEC 7.3): what was borrowed besides, repaid, and still owed.
  if (t.loans > 0) el('p', '', file, say('end.credit', { borrowed: marks(t.borrowed), loans: t.loans, repaid: marks(t.spent.credit), owing: marks(owedOnLoans(s)) }));
  const lines = (Object.keys(t.earned) as (keyof typeof t.earned)[]).filter((k) => t.earned[k] > 0).map((k) => `${say(`receipt.${k}`)} ${marks(t.earned[k])}`);
  if (lines.length) el('p', '', file, say('end.earned', { lines: lines.join(', ') }));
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
