// The bill of sale (SPEC 8.10, 18.6): a form in the lender's application's style, read top to bottom. A, what
// she gives; B, what she takes (nothing, selling up); C, the reckoning, two sums that each add up to the mark;
// what happens to what is aboard; every red line with its reason. Signed at the foot. The figures are the sim's
// (`sim/shipTrade.ts`): this only lays them out.

import { SHIP_TRADE } from '../../content/shipTrade.ts';
import { say } from '../../content/text/text.ts';
import { band } from '../../sim/ship.ts';
import type { Bill } from '../../sim/shipTrade.ts';
import type { GameState } from '../../sim/state.ts';
import { dateText } from '../port.ts';
import { sayIn } from '../words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** A red line's reason in words, its sums as the bill types them (21,900, not 21900). */
const redLine = (s: GameState, r: Bill['red'][number]) => sayIn(s, r.key, Object.fromEntries(Object.entries(r.slots).map(([k, v]) => [k, typeof v === 'number' ? marks(v) : v])));

/** A line of the reckoning: its words, the figure, whether it is taken off, and whether it is a sum's result. `more` is the field. */
export interface Reckoned {
  key: string;
  slots: Record<string, string | number>;
  marks: number;
  sign: '+' | '-' | '=' | 'note';
  more?: true;
}

/**
 * The reckoning's lines from a bill, in two sums. The mortgage: the price, less what hers fetches, what is owed,
 * less the cash down, comes to the mortgage as it will stand (or paid off, the rest paid to her). The cash: what
 * she has, less the cash down and the papers, with what is paid to her and what the supplies over her room sold
 * for, comes to her cash after. Selling up has one sum: her cash, what she fetches, less every debt and wage.
 * `lender` is the mortgage's.
 */
export function reckoning(b: Bill, cash: number, lender: number): Reckoned[] {
  const out: Reckoned[] = [];
  const line = (key: string, n: number, sign: Reckoned['sign'], slots: Record<string, string | number> = {}) => out.push({ key, slots, marks: n, sign });
  const gave = `#s${b.gives.ship}`;
  const sold = b.over.reduce((n, o) => n + o.marks, 0);
  if (!b.takes) {
    line('broker.c.cash', cash, '+');
    line('broker.c.fetches', b.gives.fetches, '+', { ship: gave });
    line('broker.c.owed', b.owed, '-');
    for (const d of b.debts) line('broker.c.debt', d.owed, '-', { creditor: d.creditor });
    if (b.wages > 0) line('broker.c.wages', b.wages, '-');
    if (b.fee > 0) line('broker.c.fee', b.fee, '-');
    if (sold > 0) line('broker.c.over', sold, '+');
    line('broker.c.after', b.cashAfter, '=');
    return out;
  }
  line('broker.c.price', b.takes.price, '+', { ship: `#s${b.takes.ship}` });
  line('broker.c.fetches', b.gives.fetches, '-', { ship: gave });
  line('broker.c.owed', b.owed, '+');
  line('broker.c.required', b.required, '-');
  out.push({ key: 'broker.c.more', slots: {}, marks: b.more, sign: '-', more: true });
  if (b.principal === 0 && b.back > 0) line('broker.c.paidOff', b.back, '=');
  else line('broker.c.principal', b.principal, '=');
  // Owing nothing, the lender lends nothing again: the trade is cash, and there is no most to say.
  if (b.owed > 0) line('broker.c.most', b.most, 'note', { lender: `#o${lender}` });
  line('broker.c.cash', cash, '+');
  line('broker.c.down', b.required + b.more, '-');
  line('broker.c.fee', b.fee, '-');
  if (b.back > 0) line('broker.c.back', b.back, '+');
  if (sold > 0) line('broker.c.over', sold, '+');
  line('broker.c.after', b.cashAfter, '=');
  return out;
}

/** A line's figure as the bill types it: taken off with a minus, a sum below nothing with one too, and nothing a plain 0. */
export function figure(r: Reckoned): string {
  if (Math.round(r.marks) === 0) return '0';
  return `${r.sign === '-' ? '− ' : ''}${marks(r.marks).replace(/^-/, '− ')}`;
}

/**
 * The most she can put down beyond what is required, from her bill with nothing more, as the sim reckons it: her
 * cash after on that bill (what she has, less the required and the papers, with what is paid to her and what the
 * stores over her room fetch), and never past paying the mortgage off.
 */
export function moreCap(b0: Bill): number {
  return Math.max(0, Math.min(b0.cashAfter, b0.principal));
}

export interface BillAsk {
  /** The lender whose hull she takes, for the head; -1 selling up. */
  lender: number;
  /** The most she may put down beyond what is required (0 selling up). */
  cap: number;
  /** Why the command would refuse it (a text key), or null. */
  refused: string | null;
  /** Selling up: the clerk has asked once more. */
  asked: boolean;
  setMore(n: number): void;
  sign(): void;
  /** Selling up, the second signature. */
  confirm(): void;
  /** Not yet: back to the bill, unasked. */
  unask(): void;
  away(): void;
}

/** The bill drawn on `paper`. */
export function drawBill(paper: HTMLElement, s: GameState, b: Bill, ask: BillAsk): void {
  const sec = s.sector;
  const captain = `#p${s.people[0]!.note}`;
  const place = `#l${s.ship.docked}`;
  const head = el('div', 'sheet-head', paper);
  el('h1', '', head, say('broker.bill.title'));
  const date = dateText(s, s.time);
  el('p', 'to', head, b.takes ? sayIn(s, 'broker.bill.to', { place, date, lender: `#o${ask.lender}`, captain, ship: `#s${s.ship.note}` }) : sayIn(s, 'broker.bill.toUp', { place, date, captain, ship: `#s${s.ship.note}` }));

  // A: her hull, the yard's survey of her, what she fetches and from whom, and what set it.
  const a = el('fieldset', 'part', paper);
  el('legend', '', a, say('broker.bill.partA'));
  const mine = sec.ships[s.ship.note]!;
  el('p', '', a, sayIn(s, 'broker.bill.gives', { ship: `#s${s.ship.note}`, cls: `@class.${s.ship.plan}`, built: mine.built, yard: mine.yard >= 0 ? `#l${mine.yard}` : '@alm.yardBeyond' }));
  el('div', 'label', a, say('broker.bill.survey'));
  const parts = el('ul', 'parts', a);
  for (const c of s.ship.components) el('li', '', parts, say('lb.part', { part: say(`component.${c.id}`), band: say(`band.${band(c.condition)}`) }));
  el('p', '', a, say('broker.bill.worth', { worth: marks(b.gives.worth) }));
  if (b.gives.by) {
    const by = b.gives.by.startsWith('#l') ? '@broker.yardAt' : b.gives.by;
    el('p', '', a, sayIn(s, b.gives.own ? 'broker.bill.byOwn' : 'broker.bill.by', { by, place: b.gives.by, fetches: marks(b.gives.fetches) }));
  }
  el('p', 'note', a, say(`broker.bill.set.${b.gives.set}`));

  // B: the other hull and her price; nothing, selling up.
  const bb = el('fieldset', 'part', paper);
  el('legend', '', bb, say('broker.bill.partB'));
  if (b.takes) {
    const hers = sec.ships[b.takes.ship]!;
    el('p', '', bb, sayIn(s, 'broker.bill.takes', { ship: `#s${hers.id}`, cls: `@class.${hers.cls}`, built: hers.built, yard: hers.yard >= 0 ? `#l${hers.yard}` : '@alm.yardBeyond', lender: `#o${ask.lender}`, price: marks(b.takes.price) }));
  } else el('p', '', bb, say('broker.bill.takesNone'));

  // C: the reckoning, what is aboard, and what stops it.
  const c = el('fieldset', 'part', paper);
  el('legend', '', c, say('broker.bill.partC'));
  const table = el('table', 'reckoning', c);
  for (const r of reckoning(b, s.money, s.debt.lender)) {
    const tr = el('tr', r.sign === '=' ? 'total' : r.sign === 'note' ? 'note' : '', table);
    el('td', '', tr, sayIn(s, r.key, r.slots));
    const fig = el('td', 'num', tr);
    // Nothing more can be put down: the row reads a plain 0, with no field.
    if (r.more && ask.cap > 0) {
      const input = el('input', 'line more', fig);
      input.type = 'number';
      input.min = '0';
      input.max = String(ask.cap);
      input.step = '1000';
      input.value = String(r.marks);
      input.addEventListener('change', () => ask.setMore(Math.max(0, Math.min(ask.cap, Math.floor(Number(input.value) || 0)))));
      el('div', 'note', fig, say('broker.more.upTo', { most: marks(ask.cap) }));
    } else fig.textContent = figure(r);
  }
  if (b.takes || b.over.length) el('div', 'label', c, say('broker.bill.aboard'));
  if (b.takes && !b.over.length) el('p', '', c, say('broker.bill.across'));
  for (const o of b.over) el('p', '', c, say('broker.bill.over', { what: say(`broker.over.${o.what}`), units: o.units, marks: marks(o.marks) }));
  if (b.red.length) {
    el('div', 'label warn', c, say('broker.bill.red'));
    const ul = el('ul', 'red', c);
    for (const r of b.red) el('li', 'warn', ul, redLine(s, r));
  }

  // The foot: the master's signature, disabled with the first reason while any red line stands.
  const foot = el('div', 'sheet-foot', paper);
  const why = b.red[0] ? redLine(s, b.red[0]) : ask.refused ? say(ask.refused) : null;
  if (ask.asked) {
    el('p', 'warn', foot, say('broker.up.sure'));
    el('button', 'sign', foot, say('broker.up.yes')).addEventListener('click', ask.confirm);
    el('button', 'small', foot, say('broker.up.no')).addEventListener('click', ask.unask);
    return;
  }
  const box = el('div', 'signature-box', foot);
  const sign = el('button', 'sign on-line', el('div', 'sig-line', box), say('broker.bill.sign'));
  sign.disabled = why !== null;
  if (why) sign.title = why;
  sign.addEventListener('click', ask.sign);
  el('div', 'sig-label', box, say('broker.bill.signLabel'));
  el('button', 'small', foot, say('broker.bill.away')).addEventListener('click', ask.away);
  // The red lines are just above; a refusal the bill doesn't list is said here.
  if (why && !b.red.length) el('p', 'warn', foot, why);
  el('p', 'note', foot, b.takes ? say('broker.bill.foot', { hours: SHIP_TRADE.handoverHours }) : say('broker.up.foot'));
}
