// The port's papers (SPEC 4.2, 6.5, 6.6, 7.1, 7.3, 18.6), read standing at the airlock: the dock office
// (the fee, fuel and rations, passing time, the news board), the market board (prices chalked up, and
// those remembered from elsewhere, smudged with age), the job board (slips pinned up), and the lender
// (the desk or the wire office, the post, the shoebox and the ledger). Every button is a command.

import { cabinetRoom, rackRoom, sparePrice, yardHere, yardQuote } from '../sim/yard.ts';
import { contractOffers, counter, mailRefused, nameWord, openTons, postName, postOf, postOfficeAt, postRef, sackFee, sackRefused, sackRoom } from '../sim/mail.ts';
import { MAIL } from '../content/mail.ts';
import { carryLaw, gearRefused, outfitter } from '../sim/gear.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { OUTFITTER } from '../content/trouble.ts';
import { GRADES, MEDICAL, RACKS } from '../content/upkeep.ts';
import { band, points } from '../sim/ship.ts';
import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { GOODS } from '../content/goods.ts';
import { MORTGAGE } from '../content/terms.ts';
import { say } from '../content/text/text.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from '../sim/clock.ts';
import { cargoTons, shipClass } from '../sim/course.ts';
import { mortgageTerms, payingHere, payRefused, wireFee } from '../sim/debt.ts';
import { takeRefused } from '../sim/jobs.ts';
import { harbourBoard, hullMaster, hullName } from '../sim/fleet.ts';
import { weatherAt } from '../sim/weather.ts';
import { buyPrice, lawAt, market, sellPrice } from '../sim/market.ts';
import { authOf, authoritiesAt, authorityHere, authRef, backRoomFound, backRoomHere, fencePrice, fenceRefused, fineAt, finesRefused, noticeHere, sheetOf, standing, standingWord } from '../sim/law.ts';
import { COMPARTMENT, PAPERS } from '../content/law.ts';
import { compartmentPrice, compartmentRefused, hiddenTons, permitFor, permitRefused } from '../sim/papers.ts';
import { byTraffic, dockFee, newsHere, portOf, supplyOffer } from '../sim/port.ts';
import { tell } from '../sim/sector/tell.ts';
import type { Command, GameState } from '../sim/state.ts';
import { buyRefused, ownTons, sellRefused } from '../sim/trade.ts';
import { sayIn } from './words.ts';
import { contractSlip, jobLine } from './contracts.ts';
import { renderBook } from './book.ts';
import { berthsLeft, hireRefused, termsFor } from '../sim/crew.ts';
import { haggleChance } from '../sim/commands.ts';
import { CREDIT } from '../content/credit.ts';
import { askRefused, creditWord, loanPayRefused } from '../sim/credit.ts';
import { ratePercent } from './loan.ts';
import { barPage } from './bar.ts';
import { cardsSection } from './cards.ts';
import { outing, salvageRefused, wrecksKnown } from '../sim/salvage.ts';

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

export type PortTab = 'dock' | 'market' | 'jobs' | 'post' | 'lender' | 'hall' | 'bar' | 'back' | 'yard' | 'outfitter';

export interface PortPanel {
  root: HTMLElement;
  open(s: GameState, tab?: PortTab): void;
  close(): void;
  isOpen(): boolean;
  /** Redraw if anything it shows has changed. */
  refresh(s: GameState): void;
}

/**
 * `hint` names a tab the shipper's slip points at (SPEC 18.6), or null; `shown` hears which tab is on the page
 * (the job board read is the slip's to tick).
 */
export function createPortPanel(host: HTMLElement, command: (cmd: Command) => void, hint: () => PortTab | null = () => null, shown: (tab: PortTab) => void = () => {}): PortPanel {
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
  const TABS: PortTab[] = ['dock', 'market', 'jobs', 'post', 'lender', 'hall', 'bar', 'yard', 'outfitter', 'back'];
  /** The contact whose table is open at the bar (UI state), or -1. */
  let barOpen = -1;
  let bookAt = 0;
  const tabButtons = TABS.map((t) => {
    const b = el('button', 'tab', tabs, say(`port.tab.${t}`));
    b.dataset.tab = t;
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

  /** The post office's counter, a tab of its own (SPEC 7.6, 18.6): pigeonholes behind a grille, a row each, the sacks taken from it. */
  const postOffice = (s: GameState) => {
    const here = s.ship.docked!;
    if (!postOfficeAt(s, here)) {
      el('p', 'note', page, say('post.noOffice'));
      return;
    }
    const post = postOf(s, here);
    const n = postName(s, post);
    const ref = postRef(post);
    const postWord = sayIn(s, ref.key, ref.slots);
    const word = nameWord(s, post);
    const box = el('div', 'pigeonholes', page);
    el('p', 'note', box, say('post.intro'));
    el('p', 'note', box, say('post.name', { word: say(`post.word.${word}`, { post: postWord }) }));
    const rows = counter(s);
    if (!rows.length) el('p', 'note', box, say('post.none'));
    const room = sackRoom(s);
    for (const r of rows) {
      const row = el('div', 'supply-row pigeonhole', box);
      const age = Math.floor((s.time - r.t) / DAY);
      el('span', '', row, sayIn(s, 'post.row', { place: `#l${r.to}`, n: r.n, age: age ? say('post.age', { n: age }) : '@post.ageToday', each: r.perSack, days: r.days }));
      // The clerk hands her a share of the pile by her name with the post (SPEC 7.6): the row says how many.
      if (r.hand < r.n) el('span', 'note clerk-hand', row, say(r.hand ? 'post.hand' : 'post.handNone', { n: r.hand }));
      const all = Math.min(r.hand, room);
      button(row, say('post.takeAll', { n: all }), all > 0 ? { c: 'mail', to: r.to, n: all } : null, all > 0 ? mailRefused(s, r.to, all) : r.hand ? 'why.holdFull' : 'why.postName');
      const ton = Math.min(MAIL.perTon, r.hand, room);
      if (ton < all) button(row, say('post.takeTon', { n: ton }), { c: 'mail', to: r.to, n: ton }, mailRefused(s, r.to, ton));
    }
    el('p', 'note', box, say('post.room', { n: room }));
    // The postmaster's book (SPEC 7.6): her runs through here, and what is offered.
    el('h3', '', box, say('post.master'));
    for (const c of s.mailContracts.filter((x) => x.from === here || x.to === here)) {
      const row = el('div', 'supply-row pigeonhole', box);
      const mark = (done: boolean) => say(done ? 'post.done' : 'post.notYet');
      el('span', '', row, sayIn(s, 'post.contract', {
        from: `#l${c.from}`, place: `#l${c.to}`, retainer: c.retainer,
        out: say('post.out', { mark: mark(c.out) }), back: say('post.back', { mark: mark(c.back) }), missed: c.missed ? say('post.missed') : '',
      }));
      button(row, say('post.end'), { c: 'endMailContract', id: c.id });
    }
    const offers = contractOffers(s);
    for (const o of offers) {
      const row = el('div', 'supply-row pigeonhole', box);
      el('span', '', row, sayIn(s, 'post.offer', { place: `#l${o.to}`, n: Math.max(1, Math.round((o.rate * 7) / 200)), retainer: MAIL.contract.retainer }));
      button(row, say('post.sign'), { c: 'mailContract', to: o.to });
    }
    if (!offers.length) {
      const size = (portOf(s, here)?.size ?? 0) < MAIL.contract.size;
      const why = size ? 'size' : n < MAIL.name.noContract ? 'name' : s.mailContracts.length >= MAIL.contract.most ? 'full' : '';
      el('p', 'note', box, say(why ? `post.masterWhy.${why}` : 'post.masterNone'));
    }
  };

  /** The harbour's board (SPEC 6.9.5): the hulls that lie here, are expected, and have sailed, chalked up. */
  const harbour = (s: GameState) => {
    const here = s.ship.docked!;
    const b = harbourBoard(s, here);
    el('h2', '', page, say('harbour.title'));
    // The weather the harbour master knows of (SPEC 5.11.2).
    for (const w of weatherAt(s, here)) {
      const days = Math.max(1, Math.ceil((w.until - s.time) / DAY));
      if (w.kind === 'flare') el('p', 'note', page, say('weather.flare', { days }));
      else if (w.kind === 'storm') el('p', 'note', page, sayIn(s, w.place === here ? 'weather.stormHere' : 'weather.storm', { place: `#l${w.place}`, days }));
      else {
        const l = s.sector.lanes[w.lane]!;
        el('p', 'note', page, sayIn(s, 'weather.front', { system: `#y${l.a === s.sector.places[here]!.system ? l.b : l.a}`, more: w.more, days }));
      }
    }
    // A rush on here, or a place the people have left (SPEC 6.9.9).
    if (s.sector.places[here]!.abandoned >= 0) el('p', 'note', page, say('harbour.ghost', { year: s.sector.places[here]!.abandoned }));
    else if (s.rushes.some((x) => x.place === here && x.until > s.time)) el('p', 'note', page, say('harbour.rush'));
    if (!b.inPort.length && !b.due.length && !b.overdue.length && !b.sailed.length && !b.laidUp.length) {
      el('p', 'note', page, say('harbour.none'));
      return;
    }
    el('p', 'note', page, say('harbour.note'));
    const table = el('table', 'board-table chalk harbour', page);
    const hr = el('tr', '', table);
    for (const k of ['harbour.col.ship', 'harbour.col.class', 'harbour.col.master']) el('th', '', hr, say(k));
    el('th', '', hr);
    const section = (name: string, rows: [string, string, string, string][], keep: number) => {
      if (!rows.length) return;
      const head = el('tr', 'sec', table);
      el('td', '', head, say(name)).colSpan = 4;
      for (const r of rows.slice(0, keep)) {
        const tr = el('tr', '', table);
        r.forEach((text, i) => el('td', i === 0 ? 'ship' : '', tr, text));
      }
      if (rows.length > keep) {
        const more = el('tr', 'more', table);
        el('td', '', more, say('harbour.more', { n: rows.length - keep })).colSpan = 4;
      }
    };
    const cls = (c: string) => say(`class.${c}`);
    const ago = (t: number) => {
      const n = Math.floor((s.time - t) / DAY);
      return n > 0 ? say('harbour.ago', { n }) : say('harbour.today');
    };
    // A hull that was robbed on the way in says so (SPEC 6.9.7).
    // Or that she ran a blockade, or was turned back by one; or that a navy has her (SPEC 6.9.8).
    const inLine = (r: (typeof b.inPort)[number]) => {
      if (r.hull.req) return sayIn(s, 'harbour.req', { polity: `#g${r.hull.req.polity}` });
      const last = b.landed.find((m) => m.hull === r.hull.id && m.t === r.hull.left);
      if (last?.blockade === 'turned') return sayIn(s, r.days > 1 ? 'harbour.turned' : 'harbour.turnedToday', { from: `#y${s.sector.places[r.from]!.system}`, days: r.days - 1 });
      let line = r.from < 0 ? say('harbour.inNew') : sayIn(s, r.days > 1 ? 'harbour.in' : 'harbour.inToday', { from: `#l${r.from}`, days: r.days - 1 });
      if (last?.blockade === 'ran') line = say('harbour.ran', { line });
      return last?.robbed ? say('harbour.robbed', { line, tons: last.robbed }) : line;
    };
    const dueLine = (r: (typeof b.due)[number]) => {
      const line = sayIn(s, r.days > 0 ? 'harbour.due' : 'harbour.dueToday', { from: `#l${r.from}`, days: r.days });
      return r.convoy ? say('harbour.convoy', { line }) : line;
    };
    section('harbour.sec.inPort', b.inPort.map((r) => [hullName(s, r.hull), cls(r.hull.cls), hullMaster(s, r.hull), inLine(r)]), 8);
    section('harbour.sec.due', b.due.map((r) => [r.name, cls(r.cls), r.master, dueLine(r)]), 6);
    section('harbour.sec.overdue', b.overdue.map((r) => [r.name, cls(r.cls), r.master, sayIn(s, r.missing ? 'harbour.missing' : r.days > 0 ? 'harbour.overdue' : 'harbour.overdueToday', { from: `#l${r.from}`, days: r.days })]), 4);
    section('harbour.sec.sailed', b.sailed.map((m) => [m.name, cls(m.cls), '', sayIn(s, m.tons ? 'harbour.sailed' : 'harbour.sailedLight', { to: `#l${m.other}`, tons: m.tons, good: m.good ? `@good.${m.good}` : '', ago: ago(m.t) })]), 6);
    section('harbour.sec.laid', b.laidUp.map((h) => [hullName(s, h), cls(h.cls), hullMaster(s, h), say('harbour.laid')]), 4);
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
      // A big depot's stock is more than anyone could carry: say so, not a long number (the harbour keeps a month of its works').
      el('span', '', row, say(o.reserve ? 'dock.fuelReserve' : `dock.${what}`, { price: o.price, stock: o.stock >= 1000 ? '@dock.plenty' : marks(o.stock), room: o.room }));
      const fill = Math.min(o.room, o.stock, Math.floor(s.money / Math.max(1, o.price)));
      button(row, say('dock.fill'), fill > 0 ? { c: 'supply', what, units: fill } : null);
      const ten = Math.min(10, o.room, o.stock);
      button(row, say('dock.buy10'), ten > 0 && ten * o.price <= s.money ? { c: 'supply', what, units: ten } : null);
      // Short of the cash to fill her: the clerk has an application for an advance (SPEC 7.3).
      const all = Math.min(o.room, o.stock);
      if (s.setup.terms.credit && all > fill) button(row, say('dock.fillCredit'), { c: 'supply', what, units: all });
    }
    // Medical stores for the cabinet (SPEC 8.7, 11.5): every dock office keeps them.
    const med = el('div', 'supply-row', page);
    const room = cabinetRoom(s);
    el('span', '', med, say('dock.medical', { price: MEDICAL.price, n: s.ship.medical, room }));
    const fillMed = Math.min(room, Math.floor(s.money / MEDICAL.price));
    button(med, say('dock.fill'), fillMed > 0 ? { c: 'medical', n: fillMed } : null);
    button(med, say('dock.buy1'), room > 0 && MEDICAL.price <= s.money ? { c: 'medical', n: 1 } : null);
    sheetSlip(s);
    // Wrecks she has word of in this system (SPEC 7.1, M5a): the harbour's chart table, and the way out to her.
    const sys = s.sector.places[here]!.system;
    const wrecks = wrecksKnown(s).filter((w) => w.system === sys);
    if (wrecks.length) {
      el('h2', '', page, say('dock.wrecks'));
      for (const w of wrecks) {
        const row = el('div', 'supply-row', page);
        const o = outing(s, w.ship, w.system);
        el('span', '', row, sayIn(s, 'dock.wreck', { ship: `#s${w.ship}`, how: `@dock.wreckHow.${w.how}` }));
        button(row, say('dock.goOut', { hours: o.hours, fuel: o.fuel }), { c: 'salvage', ship: w.ship, system: w.system }, salvageRefused(s, w.ship, w.system));
      }
    }
    harbour(s);
    el('h2', '', page, say('dock.wait'));
    el('p', 'note', page, say('dock.waitNote'));
    const waits = el('div', 'button-row', page);
    for (const h of [2, 6, 12, 24, 72]) button(waits, say('dock.waitHours', { hours: h }), { c: 'wait', hours: h });
    el('h2', '', page, say('dock.news'));
    const news = newsHere(s, here).slice(-6).reverse();
    if (!news.length) el('p', 'note', page, say('dock.noNews'));
    for (const id of news) {
      const e = s.sector.chronicle[id]!;
      // What her own sacks brought before traffic did (SPEC 7.6) says so.
      const n = s.news.find((x) => x.entry === id)!;
      const brought = !!n.brought?.includes(here) && !byTraffic(s, n, here);
      el('div', 'entry', page, say(brought ? 'dock.newsBrought' : 'dock.newsLine', { date: `${e.month}/${e.year}`, text: tell(s.sector, e) }));
    }
  };

  /**
   * The outfitter's (SPEC 11.6, 18.6): gear hung on pegs and laid out on a blanket, arms as the law here allows;
   * bought for whoever is picked, and what each person aboard carries.
   */
  let gearFor = CAPTAIN;
  const outfitterTab = (s: GameState) => {
    const slip = el('div', 'outfitter', page);
    el('div', 'what', slip, say('outfitter.title'));
    const offers = outfitter(s);
    if (!offers.length) {
      el('p', 'note', slip, say('outfitter.none'));
      return;
    }
    el('p', 'note', slip, say('outfitter.note', { carry: `@carry.${carryLaw(s, s.ship.docked!)}` }));
    if (!s.people.some((p) => p.id === gearFor)) gearFor = CAPTAIN;
    const who = el('div', 'button-row', slip);
    el('span', 'note', who, say('outfitter.for'));
    for (const p of s.people) {
      const b = el('button', `small${p.id === gearFor ? ' on' : ''}`, who, p.role === 'captain' ? say('roster.captain') : sayIn(s, 'roster.crew', { name: `#p${p.note}` }));
      b.addEventListener('click', () => {
        gearFor = p.id;
        key = '';
        draw(s);
      });
    }
    const table = el('table', 'board-table outfitter-table', page);
    for (const o of offers) {
      const tr = el('tr', '', table);
      el('td', '', tr, say(`gear.${o.kind}.${o.quality}`));
      el('td', 'note', tr, say(`gear.does.${o.kind}`, { n: OUTFITTER.bonus[o.quality] ?? 0 }));
      const why = gearRefused(s, gearFor, o.kind, o.quality);
      button(el('td', '', tr), say('outfitter.buy', { price: marks(o.price) }), why ? null : { c: 'gear', who: gearFor, kind: o.kind, quality: o.quality }, why);
    }
    for (const p of s.people) {
      const name = p.role === 'captain' ? '@roster.captain' : `#p${p.note}`;
      el('p', 'note', page, p.gear.length ? sayIn(s, 'outfitter.carries', { person: name, list: p.gear.map((g) => say(`gear.${g.kind}.${g.quality}`)).join(', ') }) : sayIn(s, 'outfitter.nothing', { person: name }));
    }
  };

  /**
   * The yard's work sheet (SPEC 8.10, 18.6): each part's state and what the yard will do for what and how long;
   * the spares racks, every grade at a yard, used and salvaged from the chandler anywhere.
   */
  const yardTab = (s: GameState) => {
    const has = yardHere(s);
    const slip = el('div', 'slip yard-sheet', page);
    el('div', 'what', slip, say(has ? 'yard.title' : 'yard.chandler'));
    if (!has) el('p', 'note', slip, say('yard.none'));
    if (s.yardUntil > s.time) el('p', 'warn', slip, say('yard.busy', { when: dateText(s, s.yardUntil) }));
    if (has) {
      el('p', 'note', slip, say('yard.head'));
      for (const c of s.ship.components) {
        const row = el('div', 'supply-row', slip);
        el('span', '', row, say('yard.row', { component: `@component.${c.id}`, band: `@band.${band(c.condition)}`, condition: points(c.condition), ceiling: points(c.ceiling) }));
        for (const job of ['repair', 'bringUp', 'overhaul'] as const) {
          const q = yardQuote(s, job, c.id);
          if (!q) continue;
          const label = say(`yard.${job}`, { cost: marks(q.cost), hours: q.hours });
          // Short, the yard's office has an application for an advance (SPEC 7.3), unless the form's Terms say no.
          const short = q.cost > s.money;
          button(row, short && s.setup.terms.credit ? say('yard.onCredit', { label }) : label, { c: 'yard', job, component: c.id }, short && !s.setup.terms.credit ? 'why.noCash' : null);
        }
      }
      // Hidden compartments (SPEC 13.7, 8.10): fitted behind the hold's tie-downs, asked about quietly.
      el('div', 'what', slip, say('compartment.head', { tons: COMPARTMENT.tons, hours: COMPARTMENT.hours }));
      s.ship.compartments.forEach((c, i) => el('p', 'note', slip, say('compartment.row', { n: i + 1, tons: c.tons, grade: c.grade, aboard: hiddenTons(s, i) })));
      const row = el('div', 'supply-row', slip);
      for (const grade of [1, 2, 3]) button(row, say('compartment.fit', { grade, cost: marks(compartmentPrice(grade)) }), { c: 'compartment', grade }, compartmentRefused(s, grade));
    }
    el('h2', '', page, say('yard.spares'));
    el('p', 'note', page, say('yard.racks', { n: GRADES.reduce((n, g) => n + s.ship.spares[g], 0), of: RACKS[s.setup.applicant.shipClass] }) + ' ' + say('supply.sparesGrades', { ...s.ship.spares }));
    for (const g of GRADES) {
      const price = sparePrice(s, g);
      if (!price) continue;
      const row = el('div', 'supply-row', page);
      el('span', '', row, say('yard.spare', { grade: `@grade.${g}`, price: marks(price) }));
      button(row, say('yard.buy'), rackRoom(s) > 0 && price <= s.money ? { c: 'spares', grade: g, n: 1 } : null);
    }
  };

  /**
   * The sheets on her (SPEC 13.3), pinned in the dock office: each authority over this port (the harbour's, the
   * system's, the government's) with its standing, the charges, the fines; her notice if she is on the board
   * (SPEC 18.6); and the permits the office sells for its licensed goods (SPEC 13.7).
   */
  const sheetSlip = (s: GameState) => {
    const here = s.ship.docked!;
    const auths = authoritiesAt(s, here);
    const slip = el('div', 'slip sheet-slip', page);
    el('div', 'what', slip, say('sheet.head'));
    if (!auths.length) el('p', 'note', slip, say('sheet.none'));
    else {
      for (const a of auths) el('p', '', slip, sayIn(s, `sheet.whose.${authOf(a).tier}`, { auth: authRef(a), standing: `@standing.${standingWord(standing(s, a))}` }));
      const charges = auths.flatMap((a) => sheetOf(s, a)?.charges ?? []).filter((c, i, all) => all.findIndex((x) => x.root === c.root) === i).sort((x, y) => x.t - y.t || x.id - y.id);
      if (!charges.length) el('p', 'note', slip, say('sheet.empty'));
      const ul = el('ul', 'charges', slip);
      for (const c of charges.slice(-8).reverse()) {
        const li = el('li', c.cleared ? 'cleared' : 'open', ul, sayIn(s, 'sheet.row', { date: dateText(s, c.t), place: `#l${c.place}`, charge: `@charge.${c.offence}`, severity: c.severity }));
        if (c.cleared) el('span', 'stamp-mark small', li, say(`sheet.${c.cleared}`));
      }
      const fine = fineAt(s, here);
      if (fine > 0) {
        el('p', '', slip, say('sheet.fine', { fine: marks(fine) }));
        if (s.law.held === here) el('p', 'warn', slip, say('sheet.held'));
        button(slip, say('sheet.pay', { fine: marks(fine) }), { c: 'payFines' }, finesRefused(s));
      }
    }
    if (s.law.impounded === here) el('p', 'warn', slip, say('sheet.impounded'));
    const others = s.sheets.filter((x) => !auths.includes(x.auth) && standing(s, x.auth) > 0);
    if (others.length) {
      const lines = others.map((x) => sayIn(s, 'sheet.elsewhereRow', { auth: authRef(x.auth), standing: `@standing.${standingWord(standing(s, x.auth))}` }));
      el('p', 'note', slip, say('sheet.elsewhere', { lines: lines.join('; ') }));
    }
    const wanted = noticeHere(s, here);
    if (wanted) el('p', 'warn wanted-bill', slip, sayIn(s, 'sheet.wantedBill', { captain: `#p${s.people[0]!.note}`, standing: `@standing.${standingWord(wanted)}` }));
    const g = authorityHere(s);
    const licensed = g ? GOODS.filter((good) => lawAt(s, here, good) === 'licensed') : [];
    if (g && licensed.length) {
      el('div', 'what', slip, say('permit.head', { cost: marks(PAPERS.permit) }));
      for (const good of licensed) {
        const row = el('div', 'supply-row', slip);
        const p = permitFor(s, g.polity, good);
        el('span', '', row, p ? sayIn(s, p.quality ? 'permit.forged' : 'permit.held', { good: `@good.${good}`, date: dateText(s, p.until) }) : say('permit.none', { good: `@good.${good}` }));
        if (!p || p.quality) button(row, say('permit.buy'), { c: 'permit', good }, permitRefused(s, good));
      }
    }
  };

  /** The back room (SPEC 6, 13; 18.6): a fence over a chandler's, found from the market board's margin. */
  const backTab = (s: GameState) => {
    const here = s.ship.docked!;
    const m = market(s, here);
    if (!m || !backRoomFound(s)) {
      el('p', 'note', page, say('why.noBackRoom'));
      return;
    }
    el('p', 'note', page, say('back.head'));
    el('p', 'note', page, say('back.risk'));
    const table = el('table', 'board-table back', page);
    const hr = el('tr', '', table);
    for (const k of ['back.good', 'back.law', 'back.buy', 'back.sell', 'market.aboard']) el('th', '', hr, say(k));
    el('th', '', hr);
    let any = false;
    GOODS.forEach((g, i) => {
      const b = fencePrice(s, m, i, 'buy');
      const sp = fencePrice(s, m, i, 'sell');
      const own = ownTons(s, g);
      if (!b && !sp) return;
      any = true;
      const tr = el('tr', '', table);
      el('td', '', tr, say(`good.${g}`));
      el('td', '', tr, say(lawAt(s, here, g) === 'banned' ? 'back.banned' : 'back.licensed'));
      el('td', 'num', tr, b ? String(b) : '-');
      el('td', 'num', tr, sp ? String(sp) : '-');
      el('td', 'num', tr, own ? String(own) : '');
      const acts = el('td', 'acts', tr);
      button(acts, say('back.buy1'), { c: 'fence', side: 'buy', good: g, tons: 1 }, fenceRefused(s, 'buy', g, 1));
      button(acts, say('back.buy5'), { c: 'fence', side: 'buy', good: g, tons: 5 }, fenceRefused(s, 'buy', g, 5));
      if (own) {
        button(acts, say('back.sell1'), { c: 'fence', side: 'sell', good: g, tons: 1 }, fenceRefused(s, 'sell', g, 1));
        button(acts, say('back.sellAll'), { c: 'fence', side: 'sell', good: g, tons: own }, fenceRefused(s, 'sell', g, own));
      }
    });
    if (!any) el('p', 'note', page, say('back.nothing'));
    el('p', 'note', page, say('supply.hold', { n: cargoTons(s), of: shipClass(s).hold }));
    // The game (SPEC 7.7): where gaming is against the law, this is where it is played.
    cardsSection(s, page, { button }, 'back');
    // The mail (SPEC 7.6): a ton of her own under the letters, sewn shut.
    el('h2', '', page, say('back.sacks'));
    el('p', 'note', page, say('back.sacksNote'));
    for (const b of s.ship.mail.filter((x) => x.hidden)) el('p', '', page, sayIn(s, 'back.inSacks', { tons: b.hidden!.tons, good: `@good.${b.hidden!.good}`, place: `#l${b.to}` }));
    if (!s.ship.mail.length) el('p', 'note', page, say('back.sacksNone'));
    else {
      const row = el('div', 'button-row', page);
      for (const g of GOODS) {
        if (!openTons(s, g) || (MAIL.smuggle.never as readonly string[]).includes(g) || (lawAt(s, here, g) === 'legal' && s.ship.mail.every((b) => lawAt(s, b.to, g) === 'legal'))) continue;
        button(row, say('back.sackIt', { good: say(`good.${g}`), fee: sackFee(s, g, 1) }), { c: 'sack', good: g, tons: 1 }, sackRefused(s, g, 1));
      }
    }
    // Forgeries are a forger's, at the bar (SPEC 13.7, Q40, M5a).
    el('p', 'note', page, say('back.forgers'));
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
    // The margin (SPEC 18.6): where a good is banned, a pencilled note leads to the back room.
    if (backRoomHere(s)) {
      const margin = el('div', 'margin-note', page);
      if (backRoomFound(s)) el('span', '', margin, say('market.marginKnown'));
      else {
        el('span', '', margin, say('market.margin'));
        const b = button(margin, say('market.marginFollow'), { c: 'backRoom' });
        // The page turns to the back room once the command has found it (the key sees the room).
        b.addEventListener('click', () => (tab = 'back'));
      }
    }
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

  const jobs = (s: GameState) => {
    const port = portOf(s, s.ship.docked!)!;
    if (port.size < 2) el('p', 'note', page, say('jobs.noBoard'));
    else if (!s.board.length) el('p', 'note', page, say('jobs.none'));
    else el('p', 'note', page, say('jobs.head'));
    const pins = el('div', 'slips', page);
    // A contact's slips are on their table at the bar (M5a), not pinned here.
    for (const j of s.board.filter((x) => x.contact === undefined)) button(contractSlip(pins, s, j), say('jobs.take'), { c: 'take', job: j.id }, takeRefused(s, j.id));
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
    el('p', 'note', page, say(s.setup.mode === 'openSky' ? 'lender.termsOpenSky' : 'lender.terms', { minimum: marks(mortgageTerms(s).minimum), fee: marks(MORTGAGE.lateFee) }));
    if (how && d.principal > 0) {
      const row = el('div', 'button-row', page);
      if (d.due > 0) button(row, say('lender.payDue', { due: marks(d.due) }), { c: 'pay', amount: d.due }, payRefused(s, d.due));
      for (const n of [1000, 5000]) button(row, say('lender.pay', { amount: marks(n) }), { c: 'pay', amount: n }, payRefused(s, n));
      button(row, say('lender.payAll', { amount: marks(d.principal) }), { c: 'pay', amount: d.principal }, payRefused(s, d.principal));
    }
    creditors(s, how);
    // Her letters aren't kept here: each lies on her desk in its envelope (SPEC 18.6, ui/letter.ts).
    shoebox(s, page);
  };

  /**
   * Other creditors (SPEC 7.3): each loan's ledger line and its payments (she chooses what to pay: at a desk, or
   * by wire), her name with lenders, and at a lender's desk the application for an advance.
   */
  const creditors = (s: GameState, how: 'desk' | 'wire' | null) => {
    el('h2', '', page, say('lender.creditors'));
    el('p', 'note', page, say('lender.name', { word: `@creditName.${creditWord(s.credit.name)}` }));
    const open = s.credit.loans.filter((l) => !l.closed);
    if (!open.length) el('p', 'note', page, say('lender.noLoans'));
    for (const l of open) {
      const box = el('div', 'loan-line', page);
      el('div', '', box, sayIn(s, 'lender.loanRow', { creditor: l.creditor, owed: marks(l.owed), due: marks(l.due), rate: ratePercent(l.rateBp), missed: l.missed }));
      el('div', 'note', box, say('lender.loanPledge', { pledge: `@pledge.${l.pledge}` }));
      if (l.collect) el('div', 'warn', box, say('lender.loanDefault'));
      if (!how) continue;
      const row = el('div', 'button-row', box);
      if (l.due > 0) button(row, say('lender.loanPayDue', { due: marks(l.due) }), { c: 'payLoan', loan: l.id, amount: l.due }, loanPayRefused(s, l.id, l.due));
      if (l.owed > 500) button(row, say('lender.loanPay', { amount: marks(500) }), { c: 'payLoan', loan: l.id, amount: 500 }, loanPayRefused(s, l.id, 500));
      button(row, say('lender.loanPayAll', { owed: marks(l.owed) }), { c: 'payLoan', loan: l.id, amount: l.owed }, loanPayRefused(s, l.id, l.owed));
    }
    for (const l of s.credit.loans.filter((x) => x.closed).slice(-3)) el('p', 'note', page, sayIn(s, 'lender.paidOff', { creditor: l.creditor }));
    if (how !== 'desk' || !s.setup.terms.credit) return;
    el('h3', '', page, say('lender.ask'));
    el('p', 'note', page, say('lender.askNote'));
    const asks = el('div', 'button-row', page);
    for (const sum of CREDIT.asks) button(asks, say('lender.askSum', { sum: marks(sum) }), { c: 'apply', sum }, askRefused(s, sum));
  };

  /** The hiring hall (SPEC 12.5, 18.6): service books on the bar table, one open; signing off below. */
  const hall = (s: GameState) => {
    el('h2', '', page, say('hall.head'));
    el('p', 'note', page, say('hall.note', { berths: berthsLeft(s) }));
    if (!s.hall.length) el('p', 'note', page, say('hall.none'));
    else {
      bookAt = Math.min(bookAt, s.hall.length - 1);
      const covers = el('div', 'book-covers', page);
      s.hall.forEach((h, i) => {
        const c = el('button', `book-cover${i === bookAt ? ' on' : ''}`, covers);
        el('span', 'cover-title', c, say('book.title'));
        el('span', 'cover-name', c, `${h.given} ${h.family}`);
        c.addEventListener('click', () => {
          bookAt = i;
          key = '';
          draw(s);
        });
      });
      const h = s.hall[bookAt]!;
      const year = calendar(s.time, s.year).year;
      const foot = renderBook(s, page, {
        id: h.id, given: h.given, family: h.family, born: year - h.age, age: h.age, home: h.home, look: h.look, skills: h.skills,
        shown: h.traits.slice(0, 1), book: h.book, wage: h.wage, share: h.share, prefers: h.prefers, former: h.note >= 0,
      });
      el('div', 'sign-line', foot, say('book.signHere'));
      const why = hireRefused(s, h.id);
      button(foot, h.haggled ? say('hall.haggled') : say('hall.haggle', { chance: haggleChance(s) }), h.haggled ? null : { c: 'haggle', hand: h.id });
      const w = termsFor(h, 'wage');
      const sh = termsFor(h, 'share');
      button(foot, say('hall.hireWage', { wage: w.wage.toLocaleString('en-GB') }), { c: 'hire', hand: h.id, terms: 'wage' }, why);
      button(foot, say('hall.hireShare', { share: sh.share }), { c: 'hire', hand: h.id, terms: 'share' }, why);
    }
    // Signing a hand off (SPEC 12.5): the captain's letter goes in their book.
    const crew = s.people.filter((p) => p.role === 'crew');
    if (!crew.length) return;
    el('h2', '', page, say('hall.aboard'));
    el('p', 'note', page, say('hall.aboardNote'));
    for (const p of crew) {
      const row = el('div', 'supply-row', page);
      el('span', '', row, sayIn(s, 'hall.aboardRow', { name: `#p${p.note}`, trade: `@trade.${p.crew!.trade}`, owed: marks(p.crew!.owed) }));
      for (const letter of ['honest', 'generous', 'damning'] as const) {
        button(row, say(`hall.letter${letter[0]!.toUpperCase()}${letter.slice(1)}`), { c: 'discharge', who: p.id, letter });
      }
      if (p.crew!.leaving) el('div', 'warn', page, sayIn(s, 'hall.leaving', { name: `#p${p.note}`, why: `@${p.crew!.leaving}` }));
    }
  };

  const draw = (s: GameState) => {
    last = s;
    const here = s.ship.docked;
    if (here === null) return;
    const port = portOf(s, here)!;
    title.textContent = sayIn(s, 'port.title', { place: `#l${here}` });
    const owner = s.sector.places[here]!.owner;
    sub.textContent = sayIn(s, 'port.sub', { size: port.size, owner: owner >= 0 ? `#g${owner}` : '@port.free', approach: `@approachShort.${port.approach}` });
    if (tab === 'back' && !backRoomFound(s)) tab = 'market';
    const hinted = hint();
    tabButtons.forEach((b, i) => {
      b.classList.toggle('on', TABS[i] === tab);
      b.classList.toggle('hinted', TABS[i] === hinted && TABS[i] !== tab);
      b.hidden = TABS[i] === 'back' && !backRoomFound(s);
    });
    page.replaceChildren();
    if (tab === 'dock') dock(s);
    else if (tab === 'market') marketTab(s);
    else if (tab === 'jobs') jobs(s);
    else if (tab === 'post') postOffice(s);
    else if (tab === 'back') backTab(s);
    else if (tab === 'hall') hall(s);
    else if (tab === 'yard') yardTab(s);
    else if (tab === 'outfitter') outfitterTab(s);
    else if (tab === 'bar') barPage(s, page, { button, slip: contractSlip, open: barOpen >= 0 ? barOpen : lastSat(s), setOpen: (n) => { barOpen = n; key = ''; draw(s); } });
    else lender(s);
    shown(tab);
  };

  /** What the page shows depends on: the place, the time, the money, the hold, the board, the debt. */
  const keyOf = (s: GameState) =>
    `${tab}|${s.ship.docked}|${s.time}|${s.money}|${cargoTons(s)}|${s.board.length}|${s.contracts.length}|${s.debt.principal}|${s.ship.fuel / FUEL_UNIT | 0}|${s.ship.rations / RATION_UNIT | 0}|${s.post.length}|${s.law.rooms.length}|${s.sheets.map((x) => x.charges.length).join(',')}|${s.law.held}|${s.tally.spent.fines}|${s.hall.map((h) => `${h.id}${h.haggled ? 'h' : ''}${h.wage}`).join(',')}|${s.people.length}|${bookAt}|${hint()}|${s.yardUntil}|${JSON.stringify(s.ship.spares)}|${s.ship.components.map((c) => `${c.condition}${c.fault ? 'f' : ''}${c.jury}`).join(',')}|${s.credit.loans.map((l) => `${l.id}:${l.owed}:${l.due}`).join(',')}|${s.credit.form ? 1 : 0}|${s.people.map((p) => p.gear.map((g) => g.kind + g.quality).join('+')).join(',')}|${s.contacts.map((c) => `${c.note}:${c.trust}${c.burned ? 'b' : ''}`).join(',')}|${s.board.map((j) => j.id).join(',')}|${s.rumours.length}|${s.stories.length}|${barOpen}|${s.wait}|${s.salvage.stripped.length}|${s.mailContracts.map((c) => `${c.id}${c.out ? 'o' : ''}${c.back ? 'b' : ''}${c.missed}`).join(',')}|${s.postNames.map((x) => x.n).join(',')}|${s.mail.length}|${s.shipping.length ? s.shipping[s.shipping.length - 1]!.t : 0}`;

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

/** The contact here she last sat with (the log says), whose table the bar opens at; -1 if none. */
function lastSat(s: GameState): number {
  for (let i = s.log.length - 1; i >= 0; i--) {
    const l = s.log[i]!;
    if (l.key !== 'log.contact.sat') continue;
    const note = Number(String(l.slots?.person ?? '').slice(2));
    return s.contacts.some((c) => c.note === note && c.place === s.ship.docked) ? note : -1;
  }
  return -1;
}

/** The shoebox and, once the accounts are done, the ledger (SPEC 18.6). */
export function shoebox(s: GameState, page: HTMLElement): void {
  el('h2', '', page, say('lender.shoebox'));
  el('p', 'note', page, say('lender.shoeboxNote', { money: marks(s.money) }));
  // The signed delivery receipts in it (SPEC 7.1, 18.6), until the accounts sort them into the ledger.
  const loose = s.shoebox.filter((d) => d.t > s.ledgerAt);
  if (loose.length) {
    el('p', '', page, say('lender.papers', { n: loose.length }));
    const box = el('ul', 'shoebox-papers', page);
    for (const d of [...loose].reverse()) {
      const pay = d.lines.filter((l) => !l.loan).reduce((n, l) => n + l.pay, 0);
      if (d.dark) {
        el('li', 'scrap-row', box, say('lender.scrapRow', { date: dateText(s, d.t), pay: marks(pay) }));
        continue;
      }
      el('li', '', box, sayIn(s, 'lender.paperRow', { date: dateText(s, d.t), place: d.place >= 0 ? `#l${d.place}` : '@delivery.underWay', lines: say('lender.paperLines', { n: d.lines.length }), pay: marks(pay) }));
    }
  }
  if (s.ledgerAt < 0) return;
  el('h3', '', page, say('lender.ledger', { date: dateText(s, s.ledgerAt) }));
  const sorted = s.shoebox.filter((d) => d.t <= s.ledgerAt).length;
  if (sorted) el('p', 'note', page, say('lender.ledgerPapers', { n: sorted }));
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
