// The logbook in the captain's cabin (SPEC 8.11, 18.6): what the captain knows of her past. It starts with
// the bill of sale and the lender's summary; it fills in as things are found (M3 on).

import { planOf } from '../sim/plans.ts';
import { sayIn } from './words.ts';
import type { OwnClass } from '../content/ships/classes.ts';
import { say } from '../content/text/text.ts';
import { band } from '../sim/ship.ts';
import { bookPrice } from '../sim/sector/present.ts';
import { life, nameAt, tell } from '../sim/sector/tell.ts';
import type { GameState } from '../sim/state.ts';
import { dateText } from './port.ts';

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
    const sold = {
      org: nameAt(sec, `#o${st.lender}`), person: nameAt(sec, `#p${captain}`), ship: s.ship.name, cls: say(`class.${ship.cls}`), built: ship.built,
      yard: ship.yard >= 0 ? nameAt(sec, `#l${ship.yard}`) : say('alm.yardBeyond'), price: st.price.toLocaleString('en-GB'),
    };
    // A hull got by trade (SPEC 8.10): the trade's date and price, and what she gave for her.
    if (st.t !== undefined) {
      el('p', '', sale, say('broker.lb.sale', { ...sold, date: dateText(s, st.t) }));
      if (st.gave) {
        const by = st.gave.by.startsWith('#l') ? say('broker.yardAt', { place: nameAt(sec, st.gave.by) }) : nameAt(sec, st.gave.by);
        el('p', '', sale, say('broker.lb.gave', { gave: nameAt(sec, `#s${st.gave.ship}`), by, fetched: st.gave.fetched.toLocaleString('en-GB') }));
      }
    } else el('p', '', sale, say('lb.saleText', { ...sold, year: s.year }));
    const book = bookPrice(ship.cls as OwnClass);
    if (st.price !== book) el('p', '', sale, say(st.price > book ? 'lb.priced.up' : 'lb.priced.down', { usual: book.toLocaleString('en-GB') }));
    // How she came to the seller (`st.how`, from the entry `st.howEntry` that put her on its lot): the last owner
    // before that who wasn't a lender. A hull got by trade was the lot's until the captain's purchase; one she
    // sold and bought back names the captain herself.
    const held = ship.owners.findIndex((o) => o.entry === st.howEntry);
    const prev = ship.owners.slice(0, held < 0 ? ship.owners.length - 1 : held).filter((o) => !o.ref.startsWith('#o') || sec.orgs[Number(o.ref.slice(2))]!.kind !== 'lender');
    const before = prev[prev.length - 1];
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
    // Her ways (SPEC 8.11): each quirk with the entry behind it; and what has been found aboard.
    const quirks = s.ship.components.flatMap((c) => c.quirks.map((q) => ({ c, q })));
    if (quirks.length) {
      el('h3', '', sum, say('logbook.quirks'));
      const qs = el('ul', '', sum);
      for (const { c, q } of quirks) {
        const e = sec.chronicle[q.entry];
        el('li', '', qs, `${say(`component.${c.id}`)}: ${say(`quirk.${q.id}`)}${e ? ` (${e.year}: ${tell(sec, e)})` : ''}`);
      }
    }
    const found = s.ship.finds.filter((f) => f.found >= 0);
    if (found.length) {
      el('h3', '', sum, say('logbook.finds'));
      const fs = el('ul', '', sum);
      const plan = planOf(s);
      for (const f of found) {
        const fx = plan.fixtures.find((x) => x.id === f.fixture);
        el('li', '', fs, sayIn(s, `log.find.${f.kind}`, { ...f.slots, finder: `#p${captain}`, fixture: fx ? `@fixture.${fx.kind}` : '', part: fx?.component ? `@part.${fx.component}` : '' }));
      }
    }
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
