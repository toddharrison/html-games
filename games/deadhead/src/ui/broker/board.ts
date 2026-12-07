// The broker's list (SPEC 8.10, 18.6): the hulls lying on lenders' lots here and within reach, pinned up beside
// the yard's work sheet. A hull lying here is chosen for her survey; one lying elsewhere is seen and bought there.
// At its foot, selling her up.

import { SHIP_TRADE } from '../../content/shipTrade.ts';
import { say } from '../../content/text/text.ts';
import { lotsInReach } from '../../sim/lots.ts';
import { nameAt } from '../../sim/sector/tell.ts';
import type { GameState } from '../../sim/state.ts';
import { sayIn } from '../words.ts';
import type { BrokerPaper } from './broker.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** The board on the Yard tab, wherever `boardHere` says it is read: `open` takes up one of the broker's papers. */
export function boardSlip(s: GameState, parent: HTMLElement, open: (paper: BrokerPaper) => void): void {
  const slip = el('div', 'slip yard-sheet broker-board', parent);
  el('div', 'what', slip, say('broker.board.title'));
  const rows = lotsInReach(s);
  if (!rows.length) el('p', 'note', slip, say('broker.board.none', { lanes: SHIP_TRADE.reach }));
  else {
    el('p', 'note', slip, say('broker.board.head', { lanes: SHIP_TRADE.reach }));
    const table = el('table', 'board-table', slip);
    const head = el('tr', '', table);
    for (const k of ['name', 'class', 'years', 'lies', 'lot', 'price']) el('th', k === 'years' || k === 'price' ? 'num' : '', head, say(`broker.col.${k}`));
    el('th', '', head);
    for (const r of rows) {
      const tr = el('tr', r.here ? 'here' : 'there', table);
      el('td', 'name', tr, r.name);
      el('td', '', tr, say(`class.${r.cls}`));
      el('td', 'num', tr, String(r.years));
      el('td', '', tr, r.here ? say('broker.lies.here') : sayIn(s, 'broker.lies.there', { place: `#l${r.at}`, days: r.days }));
      el('td', '', tr, nameAt(s.sector, `#o${r.lender}`));
      el('td', 'num', tr, marks(r.price));
      const act = el('td', 'acts', tr);
      if (r.here) el('button', 'small', act, say('broker.board.survey')).addEventListener('click', () => open({ k: 'survey', ship: r.ship }));
      else el('span', 'note', act, say('broker.board.there'));
    }
  }
  el('p', 'note', slip, say('broker.board.sellUp'));
  el('button', 'small', slip, say('broker.board.sellUpOpen')).addEventListener('click', () => open({ k: 'sellUp' }));
}
