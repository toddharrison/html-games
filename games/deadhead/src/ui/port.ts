// The port's papers (SPEC 4.2, 6.5, 6.6, 7.1, 7.3, 18.6), read standing at the airlock: the dock office
// (the fee, fuel and rations, passing time, the news board), the market board (prices chalked up, and
// those remembered from elsewhere, smudged with age), the job board (slips pinned up), and the lender
// (the desk or the wire office, the post, the shoebox and the ledger). Every button is a command.

import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { GOODS } from '../content/goods.ts';
import { MORTGAGE } from '../content/terms.ts';
import { say } from '../content/text/text.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from '../sim/clock.ts';
import { cargoTons, routeBetween, shipClass } from '../sim/course.ts';
import { payingHere, payRefused, wireFee } from '../sim/debt.ts';
import { takeRefused } from '../sim/jobs.ts';
import { buyPrice, lawAt, market, sellPrice } from '../sim/market.ts';
import { dockFee, newsHere, portOf, supplyOffer } from '../sim/port.ts';
import { tell } from '../sim/sector/tell.ts';
import type { Command, GameState, Job } from '../sim/state.ts';
import { buyRefused, ownTons, sellRefused } from '../sim/trade.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

export function dateText(s: GameState, t: number): string {
  const c = calendar(t, s.year);
  return say('top.date', { ...c });
}

export type PortTab = 'dock' | 'market' | 'jobs' | 'lender';

export interface PortPanel {
  root: HTMLElement;
  open(s: GameState, tab?: PortTab): void;
  close(): void;
  isOpen(): boolean;
  /** Redraw if anything it shows has changed. */
  refresh(s: GameState): void;
}

export function createPortPanel(host: HTMLElement, command: (cmd: Command) => void): PortPanel {
  const root = el('div', 'overlay port-panel', host);
  root.hidden = true;
  const sheet = el('div', 'sheet port', root);
  const head = el('div', 'book-head', sheet);
  const title = el('h1', '', head);
  const sub = el('div', 'note', head);
  const close = el('button', 'small close', head, say('port.close'));
  close.addEventListener('click', () => (root.hidden = true));
  const tabs = el('div', 'tabs', sheet);
  const page = el('div', 'page', sheet);
  let tab: PortTab = 'dock';
  let key = '';
  const TABS: PortTab[] = ['dock', 'market', 'jobs', 'lender'];
  const tabButtons = TABS.map((t) => {
    const b = el('button', 'tab', tabs, say(`port.tab.${t}`));
    b.addEventListener('click', () => {
      tab = t;
      key = '';
      last && draw(last);
    });
    return b;
  });
  let last: GameState | null = null;

  const button = (parent: HTMLElement, label: string, cmd: Command | null, why: string | null = null) => {
    const b = el('button', 'small', parent, label);
    b.disabled = cmd === null || why !== null;
    if (why) b.title = say(why);
    if (cmd) b.addEventListener('click', () => command(cmd));
    return b;
  };

  const dock = (s: GameState) => {
    const here = s.ship.docked!;
    const fee = dockFee(s);
    el('p', '', page, say('dock.fee', { fee, per: fee / Math.max(1, Math.ceil((s.time - s.ship.dockedAt) / DAY)) }));
    for (const what of ['fuel', 'rations'] as const) {
      const o = supplyOffer(s, what);
      const row = el('div', 'supply-row', page);
      if (!o) {
        el('span', '', row, say(what === 'fuel' ? 'dock.noFuel' : 'dock.noRations'));
        continue;
      }
      el('span', '', row, say(`dock.${what}`, { price: o.price, stock: o.stock, room: o.room }));
      const fill = Math.min(o.room, o.stock, Math.floor(s.money / Math.max(1, o.price)));
      button(row, say('dock.fill'), fill > 0 ? { c: 'supply', what, units: fill } : null);
      const ten = Math.min(10, o.room, o.stock);
      button(row, say('dock.buy10'), ten > 0 && ten * o.price <= s.money ? { c: 'supply', what, units: ten } : null);
    }
    el('h2', '', page, say('dock.wait'));
    el('p', 'note', page, say('dock.waitNote'));
    const waits = el('div', 'button-row', page);
    for (const h of [2, 6, 12, 24, 72]) button(waits, say('dock.waitHours', { hours: h }), { c: 'wait', hours: h });
    el('h2', '', page, say('dock.news'));
    const news = newsHere(s, here).slice(-6).reverse();
    if (!news.length) el('p', 'note', page, say('dock.noNews'));
    for (const id of news) {
      const e = s.sector.chronicle[id]!;
      el('div', 'entry', page, say('dock.newsLine', { date: `${e.month}/${e.year}`, text: tell(s.sector, e) }));
    }
  };

  const marketTab = (s: GameState) => {
    const here = s.ship.docked!;
    const m = market(s, here);
    if (!m) {
      el('p', '', page, say('why.noMarket'));
      return;
    }
    el('p', 'note', page, say('market.head'));
    const table = el('table', 'board-table chalk', page);
    const hr = el('tr', '', table);
    for (const k of ['market.good', 'market.buy', 'market.sell', 'market.aboard']) el('th', '', hr, say(k));
    el('th', '', hr);
    GOODS.forEach((g, i) => {
      if (!m.target[i] && ownTons(s, g) === 0) return;
      const tr = el('tr', '', table);
      el('td', '', tr, say(`good.${g}`));
      const law = lawAt(s, here, g);
      const b = buyPrice(s, m, i);
      const sp = sellPrice(s, m, i);
      el('td', 'num', tr, law === 'banned' ? say('market.banned') : b ? String(b) : '-');
      el('td', 'num', tr, law === 'banned' ? '' : sp ? String(sp) : say('market.none'));
      const own = ownTons(s, g);
      const carried = s.ship.cargo.filter((l) => l.good === g).reduce((n, l) => n + l.tons, 0);
      el('td', 'num', tr, carried ? `${own}${carried > own ? ` (+${carried - own})` : ''}` : '');
      const acts = el('td', 'acts', tr);
      if (law === 'licensed') el('span', 'note', acts, say('market.licensed'));
      button(acts, say('market.buy1'), { c: 'buy', good: g, tons: 1 }, buyRefused(s, g, 1));
      button(acts, say('market.buy5'), { c: 'buy', good: g, tons: 5 }, buyRefused(s, g, 5));
      if (own) {
        button(acts, say('market.sell1'), { c: 'sell', good: g, tons: 1 }, sellRefused(s, g, 1));
        button(acts, say('market.sellAll'), { c: 'sell', good: g, tons: own }, sellRefused(s, g, own));
      }
    });
    // Prices remembered from elsewhere (SPEC 6.5): smudged in proportion to their age.
    const others = s.known.filter((k) => k.place !== here);
    if (!others.length) return;
    el('h2', '', page, say('market.remembered'));
    el('p', 'note', page, say('market.rememberedNote'));
    const t2 = el('table', 'board-table chalk old', page);
    const h2 = el('tr', '', t2);
    el('th', '', h2);
    for (const g of GOODS) el('th', 'rot', h2, say(`good.${g}`));
    for (const k of others) {
      const days = Math.floor((s.time - k.t) / DAY);
      const tr = el('tr', '', t2);
      tr.style.opacity = String(Math.max(0.35, 1 - days / 90));
      tr.style.filter = `blur(${Math.min(1.2, days / 60)}px)`;
      el('td', '', tr, sayIn(s, 'market.rememberedRow', { place: `#l${k.place}`, days }));
      for (let i = 0; i < GOODS.length; i++) el('td', 'num', tr, k.sell[i] ? String(k.sell[i]) : '');
    }
  };

  const jobLine = (s: GameState, j: Job) =>
    j.kind === 'haul'
      ? sayIn(s, 'jobs.haul', { tons: j.tons, good: `@good.${j.good}`, place: `#l${j.to}` })
      : j.kind === 'courier'
        ? sayIn(s, 'jobs.courier', { place: `#l${j.to}` })
        : sayIn(s, 'jobs.fare', { place: `#l${j.to}`, who: `@${j.who}` });

  const jobs = (s: GameState) => {
    const port = portOf(s, s.ship.docked!)!;
    if (port.size < 2) el('p', 'note', page, say('jobs.noBoard'));
    else if (!s.board.length) el('p', 'note', page, say('jobs.none'));
    else el('p', 'note', page, say('jobs.head'));
    const pins = el('div', 'slips', page);
    for (const j of s.board) {
      const slip = el('div', `slip ${j.kind}`, pins);
      el('div', 'what', slip, jobLine(s, j));
      const r = routeBetween(s.sector, j.from, j.to);
      const trip = r ? say('jobs.trip', { days: (r.hours / 24).toFixed(1) }) : '';
      el('div', '', slip, say('jobs.terms', { pay: marks(j.pay), deadline: dateText(s, j.deadline), days: Math.floor((j.deadline - s.time) / DAY), trip }));
      if (j.penalty) el('div', 'note', slip, say('jobs.penalty', { penalty: marks(j.penalty) }));
      el('div', 'note', slip, sayIn(s, 'jobs.giver', { giver: j.giver }));
      button(slip, say('jobs.take'), { c: 'take', job: j.id }, takeRefused(s, j.id));
    }
    el('h2', '', page, say('jobs.aboard'));
    if (!s.contracts.length) el('p', 'note', page, say('jobs.aboardNone'));
    for (const j of s.contracts) el('div', 'entry', page, say('jobs.aboardRow', { what: jobLine(s, j), deadline: dateText(s, j.deadline) }));
    el('p', 'note', page, say('supply.hold', { n: cargoTons(s), of: shipClass(s).hold }));
  };

  const lender = (s: GameState) => {
    const d = s.debt;
    el('h2', '', page, sayIn(s, 'lender.head', { lender: `#o${d.lender}` }));
    const how = payingHere(s);
    el('p', '', page, how === 'desk' ? say('lender.desk') : how === 'wire' ? say('lender.wire', { fee: marks(wireFee(Math.max(d.due, 1))) }) : say('lender.none'));
    el('p', '', page, say('lender.owed', { principal: marks(d.principal), due: marks(d.due), missed: d.missed }));
    el('p', 'note', page, say('lender.terms', { minimum: marks(MORTGAGE.minimum), fee: marks(MORTGAGE.lateFee) }));
    if (how && d.principal > 0) {
      const row = el('div', 'button-row', page);
      if (d.due > 0) button(row, say('lender.payDue', { due: marks(d.due) }), { c: 'pay', amount: d.due }, payRefused(s, d.due));
      for (const n of [1000, 5000]) button(row, say('lender.pay', { amount: marks(n) }), { c: 'pay', amount: n }, payRefused(s, n));
      button(row, say('lender.payAll', { amount: marks(d.principal) }), { c: 'pay', amount: d.principal }, payRefused(s, d.principal));
    }
    el('h2', '', page, say('lender.post'));
    const post = s.post.filter((l) => l.read).slice(-4).reverse();
    if (!post.length) el('p', 'note', page, say('lender.noPost'));
    for (const l of post) {
      const letter = el('div', `letter ${l.key.replace('letter.', '')}`, page);
      el('div', 'note', letter, dateText(s, l.t));
      el('p', '', letter, sayIn(s, l.key, { ...l.slots, due: marks(Number(l.slots.due ?? 0)), principal: marks(Number(l.slots.principal ?? 0)) }));
    }
    shoebox(s, page);
  };

  const draw = (s: GameState) => {
    last = s;
    const here = s.ship.docked;
    if (here === null) return;
    const port = portOf(s, here)!;
    title.textContent = sayIn(s, 'port.title', { place: `#l${here}` });
    const owner = s.sector.places[here]!.owner;
    sub.textContent = sayIn(s, 'port.sub', { size: port.size, owner: owner >= 0 ? `#g${owner}` : '@port.free', approach: `@approachShort.${port.approach}` });
    tabButtons.forEach((b, i) => b.classList.toggle('on', TABS[i] === tab));
    page.replaceChildren();
    if (tab === 'dock') dock(s);
    else if (tab === 'market') marketTab(s);
    else if (tab === 'jobs') jobs(s);
    else lender(s);
  };

  /** What the page shows depends on: the place, the time, the money, the hold, the board, the debt. */
  const keyOf = (s: GameState) =>
    `${tab}|${s.ship.docked}|${s.time}|${s.money}|${cargoTons(s)}|${s.board.length}|${s.contracts.length}|${s.debt.principal}|${s.ship.fuel / FUEL_UNIT | 0}|${s.ship.rations / RATION_UNIT | 0}|${s.post.length}`;

  return {
    root,
    open(s, t) {
      if (t) tab = t;
      root.hidden = false;
      key = keyOf(s);
      draw(s);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
    refresh(s) {
      if (root.hidden) return;
      const k = keyOf(s);
      if (k === key) return;
      key = k;
      draw(s);
    },
  };
}

/** The shoebox and, once the accounts are done, the ledger (SPEC 18.6). */
export function shoebox(s: GameState, page: HTMLElement): void {
  el('h2', '', page, say('lender.shoebox'));
  el('p', 'note', page, say('lender.shoeboxNote', { money: marks(s.money) }));
  if (s.ledgerAt < 0) return;
  el('h3', '', page, say('lender.ledger', { date: dateText(s, s.ledgerAt) }));
  const sums: Record<string, number> = {};
  const kinds: string[] = [];
  const kept = s.receipts.filter((r) => r.t <= s.ledgerAt);
  for (const r of kept) {
    if (!(r.kind in sums)) kinds.push(r.kind);
    sums[r.kind] = (sums[r.kind] ?? 0) + r.amount;
  }
  const ul = el('ul', '', page);
  for (const k of kinds) el('li', 'num', ul, say('lender.ledgerRow', { kind: say(`receipt.${k}`), amount: marks(sums[k]!) }));
  const first = kept[0]?.t ?? 0;
  const span = Math.max(1, Math.floor((s.ledgerAt - first) / DAY));
  const net = kept.reduce((n, r) => n + r.amount, 0);
  el('p', '', page, net >= 0 ? say('lender.ledgerGains') : say('lender.ledgerLasts', { days: Math.max(0, Math.floor((s.money * span) / -net)) }));
}
