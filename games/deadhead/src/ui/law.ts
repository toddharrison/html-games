// The law's papers (SPEC 13.4-13.6, 7.3, 18.6), over the deck while they wait: the customs declaration (tick
// what is aboard, then sign with an answer: comply, bluff, or an envelope); the notice after an arrest (what
// was found and seized, the charges, the fine, any days in the cells) or of an impound for a lien; and the
// creditor's collectors at the berth. The game waits on each; every button is a command.

import { GOODS, type Good } from '../content/goods.ts';
import { say } from '../content/text/text.ts';
import { customsLesson } from '../sim/firstJob.ts';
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

export interface NoticePaper {
  root: HTMLElement;
  /** Show the paper the law has waiting, or hide when there is none. */
  update(s: GameState): void;
}

/** Which paper is up, as a key that changes when it does. */
function paperKey(s: GameState): string {
  const n = s.law.notice;
  if (n) return `n${n.t}${n.kind}`;
  const i = s.law.inspection;
  if (i) return `i${i.t}${i.stage}`;
  const d = s.deliveries[0];
  if (d) return `d${d.t}:${d.dark}:${d.lines.length}:${s.deliveries.length}`;
  const c = s.law.collector;
  return c ? `c${c.t}` : '';
}

export function createNoticePaper(host: HTMLElement, command: (cmd: Command) => void): NoticePaper {
  const root = el('div', 'overlay event-overlay notice-overlay', host);
  root.hidden = true;
  const paper = el('div', 'sheet customs-notice', root);
  let shown = '';
  const notice = (s: GameState) => {
    const n = s.law.notice!;
    if (n.kind === 'impound') {
      el('div', 'stamp-mark big seized', paper, say('notice.impound'));
      el('p', '', paper, sayIn(s, 'notice.impoundText', { place: `#l${n.place}`, creditor: n.creditor, due: marks(n.due) }));
      el('button', 'sign', paper, say('notice.ok')).addEventListener('click', () => command({ c: 'noted' }));
      return;
    }
    el('div', 'stamp-mark big seized', paper, say('notice.title'));
    el('p', '', paper, sayIn(s, 'notice.place', { place: `#l${n.place}`, gov: n.polity >= 0 ? `#g${n.polity}` : `#l${n.place}` }));
    if (n.found.length) {
      const lines = n.found.map((f) => sayIn(s, 'notice.foundRow', { tons: f.tons, good: `@good.${f.good}` })).join(', ');
      el('p', '', paper, say('notice.found', { lines }));
    } else el('p', '', paper, say('notice.nothing'));
    if (n.opened) el('p', '', paper, say('notice.opened', { n: n.opened }));
    if (n.lied) el('p', '', paper, say('notice.lied'));
    if (n.taken.length) el('p', '', paper, sayIn(s, 'notice.taken', { lines: n.taken.map((x) => sayIn(s, 'notice.takenName', { person: `#p${x}` })).join(', ') }));
    el('p', '', paper, say('notice.charges', { sum: n.sum }));
    el('p', '', paper, say('notice.fine', { fine: marks(n.fine) }));
    if (n.days > 0) el('p', 'warn', paper, say('notice.cell', { days: n.days }));
    el('button', 'sign', paper, n.days > 0 ? say('notice.serve', { days: n.days }) : say('notice.ok')).addEventListener('click', () => command({ c: 'noted' }));
  };
  const declaration = (s: GameState) => {
    const i = s.law.inspection!;
    // The shipper's slip teaches it on the first delivery (SPEC 18.6): a pencilled line, and the button it needs ringed.
    const lesson = customsLesson(s, i.place);
    el('div', 'stamp-mark big declaration', paper, say('declare.title'));
    el('p', '', paper, sayIn(s, i.stage === 'declare' ? 'declare.place' : 'declare.placeSigned', { place: `#l${i.place}`, gov: `#g${i.polity}` }));
    if (i.stage === 'called') {
      // Signed, and they mean to look: what she put her name to, and how she lets them.
      const listed = i.declared.map((g) => say(`good.${g}`)).join(', ');
      el('p', '', paper, listed ? say('declare.signed', { goods: listed }) : say('declare.signedNothing'));
      el('p', '', paper, say('declare.called'));
      if (lesson) el('p', 'slip-hint declare-lesson', paper, say('declare.lesson.called'));
      const row = el('div', 'button-row', paper);
      const answer = (a: 'comply' | 'bluff' | 'bribe') => command({ c: 'declare', goods: i.declared, answer: a });
      const comply = el('button', 'sign', row, say('declare.let'));
      comply.classList.toggle('hinted', lesson);
      comply.addEventListener('click', () => answer('comply'));
      el('button', 'small', row, say('declare.talk', { odds: i.bluffOdds })).addEventListener('click', () => answer('bluff'));
      const b = el('button', 'small', row, say('declare.envelope', { sum: marks(i.bribe), odds: i.bribeOdds }));
      b.disabled = i.bribe > s.money;
      b.addEventListener('click', () => answer('bribe'));
      return;
    }
    if (i.stage !== 'declare') {
      el('p', 'note', paper, say('declare.aboard'));
      return;
    }
    const ticked = new Set<Good>(i.declared);
    const list = el('div', 'declare-list', paper);
    // Every good aboard, as the sim counts a lie: the hold, the compartments, and what a fence put in the sacks.
    const sacked = (g: Good) => s.ship.mail.some((b) => b.hidden?.good === g);
    const aboard = GOODS.filter((g) => s.ship.cargo.some((l) => l.good === g) || sacked(g));
    if (!aboard.length && !s.ship.mail.length) el('p', 'note', list, say('declare.empty'));
    for (const g of aboard) {
      const open = s.ship.cargo.filter((l) => l.good === g && l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
      const where = open ? 'declare.open' : s.ship.cargo.some((l) => l.good === g) ? 'declare.hidden' : 'declare.sacked';
      const row = el('label', 'declare-row', list);
      const box = el('input', '', row);
      box.type = 'checkbox';
      box.checked = ticked.has(g);
      box.addEventListener('change', () => (box.checked ? ticked.add(g) : ticked.delete(g)));
      el('span', '', row, ` ${say(`good.${g}`)}`);
      el('span', 'note', row, ` (${say(where)})`);
    }
    // The mail, printed on the form by the sack and its destination (SPEC 7.6): declared under seal, not ticked.
    if (s.ship.mail.length) {
      const mail = el('div', 'declare-mail', paper);
      el('h3', '', mail, say('declare.mailHead'));
      const to = new Map<number, number>();
      for (const b of s.ship.mail) to.set(b.to, (to.get(b.to) ?? 0) + b.n);
      for (const [place, n] of [...to].sort((a, b) => a[0] - b[0])) el('p', 'declare-row', mail, sayIn(s, 'declare.mail', { n, place: `#l${place}` }));
      el('p', 'note', mail, say('declare.mailNote'));
    }
    el('p', 'note', paper, say('declare.warn'));
    if (lesson) el('p', 'slip-hint declare-lesson', paper, say('declare.lesson.sign'));
    const sign = el('button', 'sign', paper, say('declare.sign'));
    sign.classList.toggle('hinted', lesson);
    sign.addEventListener('click', () => command({ c: 'declare', goods: GOODS.filter((g) => ticked.has(g)), answer: 'sign' }));
  };
  /** The consignee's receipt (SPEC 7.1, 18.6): a line a job and what it paid, signed into the shoebox. */
  const delivery = (s: GameState) => {
    const d = s.deliveries[0]!;
    if (d.dark) return scrap(s);
    el('div', 'stamp-mark big received', paper, say('delivery.title'));
    el('p', '', paper, sayIn(s, d.place >= 0 ? 'delivery.place' : 'delivery.under', { place: `#l${d.place}`, ship: s.ship.name }));
    const list = el('div', 'receipt-lines', paper);
    for (const l of d.lines) {
      const row = el('div', 'receipt-row', list);
      el('span', '', row, sayIn(s, `delivery.${l.kind}`, { tons: l.tons, good: l.good ? `@good.${l.good}` : '', from: `#l${l.from}`, giver: l.giver, n: l.sacks ?? 0 }));
      const paid = l.gone ? say('delivery.gone') : say(l.loan ? 'delivery.loan' : l.late ? 'delivery.paidLate' : 'delivery.paid', { pay: marks(l.pay) });
      el('span', 'num', row, l.penalty ? `${paid} ${say('delivery.penalty', { penalty: marks(l.penalty) })}` : paid);
    }
    const inHand = d.lines.filter((l) => !l.loan).reduce((n, l) => n + l.pay, 0);
    const charged = d.lines.reduce((n, l) => n + l.penalty, 0);
    if (inHand) el('p', 'receipt-total', paper, say('delivery.total', { pay: marks(inHand) }));
    if (charged) el('p', 'receipt-total warn', paper, say('delivery.charged', { penalty: marks(charged) }));
    el('button', 'sign', paper, say('delivery.sign')).addEventListener('click', () => command({ c: 'signDelivery' }));
  };
  /** Work the law objects to (SPEC 7.1, 13): a scrap in pencil, no heading, no names, nothing to sign; pocketed. */
  const scrap = (s: GameState) => {
    const d = s.deliveries[0]!;
    paper.classList.add('scrap');
    for (const l of d.lines) {
      const what = sayIn(s, `scrap.${l.kind}`, { tons: l.tons, good: l.good ? `@good.${l.good}` : '' });
      const paid = l.gone ? say('scrap.gone', { penalty: marks(l.penalty) }) : say(l.loan ? 'scrap.loan' : l.late ? 'scrap.late' : 'scrap.paid', { pay: marks(l.pay) });
      el('p', 'scrap-line', paper, !l.gone && l.penalty ? `${what} ${paid} ${say('scrap.penalty', { penalty: marks(l.penalty) })}` : `${what} ${paid}`);
    }
    el('button', 'small', paper, say('scrap.pocket')).addEventListener('click', () => command({ c: 'signDelivery' }));
  };
  const collectors = (s: GameState) => {
    const c = s.law.collector!;
    const l = s.credit.loans.find((x) => x.id === c.loan);
    el('div', 'stamp-mark big seized', paper, say('collector.title'));
    el('p', '', paper, sayIn(s, 'collector.text', { creditor: l?.creditor ?? '', due: marks(c.due), fee: marks(c.fee) }));
    const row = el('div', 'button-row', paper);
    const pay = el('button', 'sign', row, say('collector.pay', { sum: marks(c.due + c.fee) }));
    pay.disabled = c.due + c.fee > s.money;
    pay.addEventListener('click', () => command({ c: 'collector', answer: 'pay' }));
    el('button', 'small', row, say('collector.cargo')).addEventListener('click', () => command({ c: 'collector', answer: 'cargo' }));
    el('button', 'small', row, say('collector.refuse')).addEventListener('click', () => command({ c: 'collector', answer: 'refuse' }));
    // M4b (SPEC 15.1): or have it out with them on the dock.
    el('button', 'small', row, say('collector.fight')).addEventListener('click', () => command({ c: 'collector', answer: 'fight' }));
    el('p', 'note', paper, say('collector.refuseNote'));
  };
  return {
    root,
    update(s) {
      const key = paperKey(s);
      // The inspectors at work aboard: the paper steps aside so they can be watched.
      if (!key || (s.law.inspection && s.law.inspection.stage !== 'declare' && s.law.inspection.stage !== 'called' && !s.law.notice)) {
        root.hidden = true;
        shown = '';
        return;
      }
      if (shown === key) return;
      shown = key;
      paper.replaceChildren();
      paper.classList.remove('scrap');
      if (s.law.notice) notice(s);
      else if (s.law.inspection) declaration(s);
      else if (s.deliveries.length) delivery(s);
      else collectors(s);
      root.hidden = false;
    },
  };
}
