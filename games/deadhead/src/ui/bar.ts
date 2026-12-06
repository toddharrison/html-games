// The bar (SPEC 4.2, 7.2, 14.2, 18.6, M5a): the port's papers' last page is the room behind the harbour office
// where people sit. A drink buys an hour of what is going round. The people of note at home here are at their
// tables, those who know each other at one. She sits down at a table (the page's doing, no command) and gets up
// again; at it she can talk business for an hour (which meets a stranger), stand them a drink, or pass an hour
// with them, and a contact's table shows what their trust opens: their job slips, a market report, papers, a
// loan, an introduction, a quiet word, a wreck. Every other button is a command.

import { CREDIT } from '../content/credit.ts';
import { GOODS } from '../content/goods.ts';
import { OFFER_TRUST, RUMOUR, TRUST } from '../content/living.ts';
import { say } from '../content/text/text.ts';
import { contactLoanRefused } from '../sim/credit.ts';
import { takeRefused } from '../sim/jobs.ts';
import { lawAt } from '../sim/market.ts';
import { forgerHere, forgeryOffer, forgeRefused } from '../sim/papers.ts';
import { drinkRefused } from '../sim/rumours.ts';
import { tell } from '../sim/sector/tell.ts';
import { askRefused, barTables, chatRefused, contactOf, natureKnown, offersOf, peopleHere, reportPlaces, sitRefused, standCost, standRefused, trustWord, wordCharges } from '../sim/trust.ts';
import type { Command, GameState, Job } from '../sim/state.ts';
import { cardsSection } from './cards.ts';
import { sayIn } from './words.ts';
import { rumourText } from './notebook.ts';
import { storyText } from '../sim/stories.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

interface BarUi {
  button(parent: HTMLElement, label: string, cmd: Command | null, why?: string | null): HTMLButtonElement;
  /** A job slip, as the job board draws one. */
  slip(parent: HTMLElement, s: GameState, j: Job): HTMLElement;
  /** The person of note whose table is open, or -1; and opening one. */
  open: number;
  setOpen(note: number): void;
}

export function barPage(s: GameState, page: HTMLElement, ui: BarUi): void {
  const here = s.ship.docked!;
  el('p', 'note', page, sayIn(s, 'bar.head', { place: `#l${here}` }));
  const top = el('div', 'button-row', page);
  ui.button(top, say('bar.drink', { cost: RUMOUR.drink }), { c: 'drink' }, drinkRefused(s));
  // What was said here lately: the notebook's last lines from this bar (SPEC 14.2, 14.3).
  const heard = s.rumours.filter((r) => r.place === here && r.via === 'bar').slice(-2);
  const told = s.stories.filter((h) => h.place === here && !h.teller).slice(-1);
  if (heard.length || told.length) {
    el('h3', '', page, say('bar.heard'));
    for (const r of heard) el('p', 'pencil', page, rumourText(s, r));
    for (const h of told) {
      const st = storyText(s, h);
      el('p', 'pencil', page, sayIn(s, st.key, st.slots));
    }
  }
  el('h2', '', page, say('bar.who'));
  const groups = barTables(s, here);
  if (!groups.length) el('p', 'note', page, say('bar.nobody'));
  // A table to each party (SPEC 7.2): those who know each other already sit together.
  const tables = el('div', 'bar-tables', page);
  for (const group of groups) {
    const box = el('div', `bar-group${group.length > 1 ? ' party' : ''}`, tables);
    if (group.length > 1) {
      const head = el('div', 'bar-party', box);
      el('span', 'note', head, say('bar.party', { n: group.length }));
      ui.button(head, say('bar.round', { cost: marks(standCost(s, group[0]!, true)) }), { c: 'stand', who: group[0]!, table: true }, standRefused(s, group[0]!, true));
    }
    for (const n of group) {
      const a = contactOf(s, n);
      const row = el('div', `bar-table${a ? ' known' : ''}${ui.open === n ? ' on' : ''}`, box);
      el('span', '', row, sayIn(s, a ? 'bar.contact' : 'bar.stranger', { person: `#p${n}`, kind: `@contact.${a?.kind ?? ''}`, trade: `@trade.${s.sector.people[n]!.trade}`, trust: a ? `@trust.${trustWord(a)}` : '' }));
      // One way to a table and one way from it: sit down, get up. What is done there is on the table.
      const b = el('button', 'small', row, say(ui.open === n ? 'bar.getUp' : 'bar.sitDown'));
      const why = ui.open === n ? null : sitRefused(s, n);
      b.disabled = why !== null;
      if (why) b.title = say(why);
      b.addEventListener('click', () => ui.setOpen(ui.open === n ? -1 : n));
    }
  }
  if (ui.open >= 0 && peopleHere(s, here).includes(ui.open)) table(s, page, ui, ui.open);
  // The card table in the corner (SPEC 7.7).
  cardsSection(s, page, ui);
}

/** Someone's table, sat at: what an hour or a drink might do, and for a contact what their trust opens and the slips they have put down. */
function table(s: GameState, page: HTMLElement, ui: BarUi, note: number): void {
  const a = contactOf(s, note);
  const sheet = el('div', 'slip contact-table', page);
  el('div', 'what', sheet, a ? sayIn(s, 'bar.tableHead', { person: `#p${note}`, kind: `@contact.${a.kind}` }) : sayIn(s, 'bar.tableStranger', { person: `#p${note}`, trade: `@trade.${s.sector.people[note]!.trade}` }));
  if (a) {
    el('p', 'pencil', sheet, sayIn(s, 'notebook.contactNote', { trust: `@trust.${trustWord(a)}`, how: sayIn(s, `how.${a.how}`, { by: `#p${a.by}` }), done: a.done, failed: a.failed }));
    const nature = natureKnown(s, a);
    if (nature.length) el('p', 'pencil', sheet, say('bar.nature', { list: nature.map((t) => say(`nature.${t}`)).join('; ') }));
  } else el('p', 'note', sheet, say('bar.strangerNote'));
  // What she can do at the table (SPEC 7.2): an hour of business, a drink, an hour of nothing in particular.
  const acts = el('div', 'button-row', sheet);
  ui.button(acts, say(a ? 'bar.sitAgain' : 'bar.sit'), { c: 'sit', who: note }, sitRefused(s, note));
  ui.button(acts, say('bar.stand', { cost: marks(standCost(s, note)) }), { c: 'stand', who: note }, standRefused(s, note));
  ui.button(acts, say('bar.chat'), { c: 'chat', who: note }, chatRefused(s, note));
  const up = el('button', 'small', acts, say('bar.getUp'));
  up.addEventListener('click', () => ui.setOpen(-1));
  if (!a) return;
  const list = el('ul', 'offers', sheet);
  for (const o of offersOf(s, a)) {
    const li = el('li', o.why ? 'shut' : '', list, say(`offer.${o.offer}`));
    if (o.why) li.title = say(o.why);
    if (o.why === 'contact.why.trust') li.textContent += ` ${say('bar.needs', { n: OFFER_TRUST[o.offer] })}`;
  }
  // Their slips (SPEC 7.1): on the table, each with why there is work for it.
  const slips = s.board.filter((j) => j.contact === note);
  if (slips.length) {
    el('h3', '', sheet, say('bar.slips'));
    const pins = el('div', 'slips', sheet);
    for (const j of slips) {
      const slip = ui.slip(pins, s, j);
      if (j.why !== undefined && s.sector.chronicle[j.why]) el('div', 'note', slip, say('job.why', { entry: tell(s.sector, s.sector.chronicle[j.why]!) }));
      if (j.idea) el('div', 'warn', slip, say(`bar.idea.${j.idea.id}`));
      ui.button(slip, say('jobs.take'), { c: 'take', job: j.id }, takeRefused(s, j.id));
    }
  }
  const row = el('div', 'button-row', sheet);
  const shown = (offer: 'report' | 'intro' | 'word' | 'wreck' | 'credit') => offersOf(s, a).some((o) => o.offer === offer);
  if (shown('report')) {
    // A banker's reports cover many ports: the row wraps (the user, 2026-12-05: it ran off the page).
    const r = el('div', 'supply-row wrap', sheet);
    el('span', 'note', r, say('bar.report', { fee: TRUST.reportFee }));
    for (const p of reportPlaces(s, a)) ui.button(r, sayIn(s, 'bar.reportOn', { place: `#l${p}` }), { c: 'ask', who: note, what: 'report', place: p }, askRefused(s, note, 'report', p));
  }
  if (shown('intro')) ui.button(row, say('bar.intro'), { c: 'ask', who: note, what: 'intro' }, askRefused(s, note, 'intro'));
  if (shown('wreck')) ui.button(row, say('bar.wreck'), { c: 'ask', who: note, what: 'wreck' }, askRefused(s, note, 'wreck'));
  if (shown('word')) {
    const c = wordCharges(s, a)[0];
    ui.button(row, c ? say('bar.word', { charge: say(`charge.${c.offence}`), fee: marks(TRUST.wordFee * c.severity) }) : say('bar.wordNone'), { c: 'ask', who: note, what: 'word' }, askRefused(s, note, 'word'));
  }
  if (shown('credit') && s.setup.terms.credit) {
    const r = el('div', 'supply-row', sheet);
    el('span', 'note', r, say('bar.credit'));
    for (const sum of CREDIT.asks) ui.button(r, marks(sum), { c: 'ask', who: note, what: 'credit', sum }, contactLoanRefused(s, note, sum));
  }
  // Papers made to order (SPEC 13.7, Q40): a forger's, at their table.
  if (forgerHere(s)?.note === note) {
    const reg = forgeryOffer(s, 'registry');
    if (reg) {
      el('div', 'what', sheet, say('forge.head', { quality: reg.quality }));
      const r = el('div', 'supply-row', sheet);
      el('span', '', r, say(s.law.registry ? 'forge.registryHeld' : 'forge.registry', { price: marks(reg.price), quality: s.law.registry }));
      ui.button(r, say('forge.buy'), { c: 'forge', what: 'registry' }, forgeRefused(s, 'registry'));
      const permit = forgeryOffer(s, 'permit')!;
      for (const good of GOODS.filter((g) => lawAt(s, s.ship.docked!, g) === 'licensed')) {
        const pr = el('div', 'supply-row', sheet);
        el('span', '', pr, say('forge.permit', { good: `@good.${good}`, price: marks(permit.price) }));
        ui.button(pr, say('forge.buy'), { c: 'forge', what: 'permit', good }, forgeRefused(s, 'permit', good));
      }
    }
  }
}
