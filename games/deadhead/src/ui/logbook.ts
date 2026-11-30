// The logbook in the captain's cabin (SPEC 8.11, 18.6): what the captain knows of her past. It starts with
// the bill of sale and the lender's summary; it fills in as things are found (M3 on).

import { say } from '../content/text/text.ts';
import { band } from '../sim/ship.ts';
import { life, nameAt, tell } from '../sim/sector/tell.ts';
import type { GameState } from '../sim/state.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface Logbook {
  root: HTMLElement;
  open(s: GameState): void;
  close(): void;
  isOpen(): boolean;
}

export function createLogbook(host: HTMLElement): Logbook {
  const root = el('div', 'overlay logbook', host);
  root.hidden = true;
  const book = el('div', 'sheet book ledger', root);
  const head = el('div', 'book-head', book);
  el('h1', '', head, say('lb.title'));
  const close = el('button', 'small close', head, say('lb.close'));
  close.addEventListener('click', () => (root.hidden = true));
  const page = el('div', 'page', book);

  const open = (s: GameState) => {
    const sec = s.sector;
    const st = sec.start!;
    const ship = sec.ships[s.ship.note]!;
    const captain = s.people[0]!.note;
    page.replaceChildren();
    const sale = el('div', 'bill', page);
    el('h2', '', sale, say('lb.sale'));
    el('p', '', sale, say('lb.saleText', {
      year: s.year, org: nameAt(sec, `#o${st.lender}`), person: nameAt(sec, `#p${captain}`), ship: s.ship.name, built: ship.built,
      yard: ship.yard >= 0 ? nameAt(sec, `#l${ship.yard}`) : say('alm.yardBeyond'), price: st.price.toLocaleString('en-GB'),
    }));
    const prev = ship.owners.filter((o) => !o.ref.startsWith('#o') || sec.orgs[Number(o.ref.slice(2))]!.kind !== 'lender');
    const before = prev.length >= 2 ? prev[prev.length - 2]! : prev[0];
    if (before) el('p', '', sale, say(`lb.how.${st.how}`, { owner: nameAt(sec, before.ref, sec.chronicle[before.entry]!.year) }));
    const sum = el('div', 'summary', page);
    el('h2', '', sum, say('lb.summary'));
    el('h3', '', sum, say('lb.names'));
    el('p', '', sum, ship.names.map((n) => `${n.name} (${n.from})`).join(', '));
    el('h3', '', sum, say('lb.owners'));
    const ul = el('ul', '', sum);
    for (const o of ship.owners) el('li', '', ul, `${o.from}: ${nameAt(sec, o.ref, o.from)}`);
    el('h3', '', sum, say('lb.parts'));
    const parts = el('ul', 'parts', sum);
    for (const c of s.ship.components) el('li', '', parts, say('lb.part', { part: say(`component.${c.id}`), band: say(`band.${band(c.condition)}`) }));
    el('h3', '', sum, say('lb.past'));
    for (const e of life(sec, `#s${ship.id}`)) {
      if (e.fame < 1) continue;
      const row = el('div', 'entry', sum);
      el('span', 'num', row, String(e.year));
      row.append(` ${tell(sec, e)}`);
    }
    root.hidden = false;
  };
  return { root, open, close: () => (root.hidden = true), isOpen: () => !root.hidden };
}
