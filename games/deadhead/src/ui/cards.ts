// The card table (SPEC 7.7, 18.6): the bar's corner where Short Haul is played, and the felt itself, which lies
// over the port's papers while she is sat at it. What is on it comes from sim/cards.ts; every button is a
// command. The only thing kept here is which of her cards she has a finger on.

import { CARDS } from '../content/cards.ts';
import { say } from '../content/text/text.ts';
import { dealRefused, handOf, handsToday, lookChance, lookedToday, lookRefused, raidRefused, rankOf, readChance, sittersHere, suitOf, tableRefused, tablesHere } from '../sim/cards.ts';
import { backRoomFound, backRoomHere, gamingBanned } from '../sim/law.ts';
import type { CardSeat, Command, GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Who a seat is, in words. */
function seatName(s: GameState, x: CardSeat): string {
  if (x.kind === 'dealer') return say('cards.seat.dealer');
  if (x.kind === 'local') return say(x.name);
  if (x.kind === 'master') return say('cards.seat.master', { name: x.name, ship: x.ship });
  return sayIn(s, 'cards.seat.person', { person: `#p${x.note}` });
}

const handName = (cards: readonly number[]): string => {
  const h = handOf(cards);
  return say(`cards.hand.${h.kind}`, { rank: h.top });
};

// The four suits, drawn: stars, moons, suns, rings. Two in oxblood, two in ink.
const SUITS = [
  '<polygon points="12,2 14.6,8.9 22,9.3 16.2,13.9 18.2,21 12,16.9 5.8,21 7.8,13.9 2,9.3 9.4,8.9"/>',
  '<path d="M15.5 2.2a10 10 0 1 0 6.3 15.4A8.2 8.2 0 0 1 15.5 2.2z"/>',
  '<circle cx="12" cy="12" r="4.6"/><g stroke-width="2" stroke-linecap="round" fill="none"><path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4M4.8 4.8l2.4 2.4M16.8 16.8l2.4 2.4M19.2 4.8l-2.4 2.4M7.2 16.8l-2.4 2.4"/></g>',
  '<circle cx="12" cy="12" r="5.2"/><ellipse cx="12" cy="12" rx="10.4" ry="3.3" transform="rotate(-22 12 12)" fill="none" stroke-width="1.7"/>',
];

function suitMark(suit: number, size: number): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="0">${SUITS[suit]}</svg>`;
}

/** A card, face up or face down. */
function cardEl(parent: HTMLElement, card: number | null, cls = ''): HTMLElement {
  if (card === null) return el('div', `card back ${cls}`, parent);
  const suit = suitOf(card);
  const c = el('div', `card face suit-${suit} ${cls}`, parent);
  c.title = say('cards.card', { rank: rankOf(card), suit: say(`cards.suit.${suit}`) });
  const corner = el('div', 'corner', c);
  el('span', 'rank', corner, String(rankOf(card)));
  el('span', 'pip', corner).innerHTML = suitMark(suit, 13);
  el('div', 'mark', c).innerHTML = suitMark(suit, 34);
  return c;
}

interface BarButtons {
  button(parent: HTMLElement, label: string, cmd: Command | null, why?: string | null): HTMLButtonElement;
}

/**
 * The bar's corner: the tables this port keeps, who is in the chairs tonight, and sitting in. Where gaming is
 * against the law the bar has only a word about it, and the tables are on the back room's page (`room` 'back').
 */
export function cardsSection(s: GameState, page: HTMLElement, ui: BarButtons, room: 'bar' | 'back' = 'bar'): void {
  const banned = gamingBanned(s);
  if (room === 'back' && !banned) return;
  if (room === 'bar' && banned) {
    const here = s.ship.docked!;
    el('h2', '', page, say('cards.head'));
    el('p', 'note', page, `${cap(sayIn(s, 'cards.banned', { polity: `#g${s.sector.places[here]!.owner}` }))} ${say(backRoomFound(s) ? 'cards.bannedFound' : 'cards.bannedHint')}`);
    return;
  }
  const tables = tablesHere(s);
  if (!tables.length) return;
  el('h2', '', page, say(banned ? 'cards.headBack' : 'cards.head'));
  el('p', 'note', page, `${say(banned ? 'cards.aboutBack' : 'cards.about')} ${say('cards.houseBar')}`);
  if (banned) el('p', 'note', page, say('cards.raidRisk'));
  const looked = banned ? lookedToday(s) : null;
  if (looked && looked.result !== 'none') {
    const who = looked.seat >= 0 ? sittersHere(s, tables[0]!.stake)[looked.seat] : undefined;
    el('p', 'pencil', page, cap(say(`cards.looked.${looked.result}`, { who: who ? seatName(s, who) : '' })));
  }
  const late = handsToday(s) >= CARDS.evening;
  if (late) el('p', 'pencil', page, say(s.cardsDay?.raided ? 'cards.raidedToday' : 'cards.late'));
  else if (handsToday(s) > 0) el('p', 'pencil', page, say('cards.today', { n: handsToday(s), most: CARDS.evening }));
  const rows = el('div', 'bar-tables card-tables', page);
  for (const t of tables) {
    const row = el('div', 'bar-table', rows);
    const what = el('span', '', row, say('cards.tableRow', { stake: marks(t.stake) }));
    el('div', 'note', what, say('cards.who', { list: sittersHere(s, t.stake).map((x) => seatName(s, x)).join('; ') }));
    ui.button(row, say('cards.sit', { need: marks(t.need) }), { c: 'table', stake: t.stake }, late ? (s.cardsDay?.raided ? 'cards.why.raided' : 'cards.why.late') : tableRefused(s, t.stake));
  }
  if (!banned && backRoomHere(s) && !backRoomFound(s) && CARDS.tables.some((t) => t.backRoom && !tables.some((x) => x.stake === t.stake))) el('p', 'note', page, say('cards.backRoom'));
}

export interface CardTableUi {
  root: HTMLElement;
  update(s: GameState): void;
}

export function createCardTable(host: HTMLElement, command: (cmd: Command) => void): CardTableUi {
  const root = el('div', 'overlay card-overlay', host);
  root.hidden = true;
  const felt = el('div', 'felt', root);
  let shown = '';
  let picked: number[] = [];
  let last: GameState | null = null;

  const redraw = () => {
    shown = '';
    if (last) api.update(last);
  };

  const button = (parent: HTMLElement, label: string, cmd: Command | null, cls = 'small', why: string | null = null): HTMLButtonElement => {
    const b = el('button', cls, parent, label);
    if (why) {
      b.disabled = true;
      b.title = say(why);
    } else if (cmd) b.addEventListener('click', () => command(cmd));
    return b;
  };

  const draw = (s: GameState) => {
    const t = s.table!;
    const stake = t.stake;
    const head = el('div', 'felt-head', felt);
    el('h1', '', head, say('cards.title'));
    el('span', 'plate', head, sayIn(s, 'cards.stake', { stake: marks(stake), place: `#l${t.place}` }));
    const watch = t.stage === 'raid' || t.stage === 'raided';
    const looked = gamingBanned(s) ? lookedToday(s) : null;
    if (!watch) el('p', 'rules', felt, `${say('cards.rules')} ${say('cards.house', { stake: marks(stake), chair: marks(Math.floor((stake * CARDS.chair) / 100)) })}`);

    // The others, round the far side.
    const seats = el('div', 'seats', felt);
    const showdown = t.stage === 'shown' && !!t.last?.shown;
    t.seats.forEach((x, i) => {
      const won = t.stage === 'shown' && !!t.last?.winners.includes(i);
      // The chair she has made out as the harbour office's, or the one that stood up with the watch.
      const told = (looked?.result === 'informer' && looked.seat === i) || (watch && t.raid?.informer === i);
      const seat = el('div', `seat${x.out ? ' out' : ''}${x.did === 'folded' ? ' folded' : ''}${won ? ' won' : ''}${x.kind === 'dealer' ? ' dealer' : ''}${told ? ' informer' : ''}`, seats);
      el('div', 'who', seat, cap(seatName(s, x)));
      if (told) el('div', 'tell', seat, say('cards.seat.tell'));
      el('div', 'purse', seat, say('cards.purse', { n: marks(x.purse) }));
      const cards = el('div', 'cards', seat);
      if (x.cards.length) for (const c of x.cards) cardEl(cards, showdown && x.in ? c : null, 'small');
      const did = x.out ? say('cards.did.out')
        : x.did === 'drew' ? (x.drew ? say('cards.did.drew', { n: x.drew }) : say('cards.did.pat'))
        : x.did === 'bet' ? `${x.drew ? say('cards.did.drew', { n: x.drew }) : say('cards.did.pat')}, ${say('cards.did.bet', { n: marks(CARDS.bet * stake) })}`
        : x.did ? say(`cards.did.${x.did}`) : '';
      el('div', `did ${x.did}`, seat, showdown && x.in ? handName(x.cards) : did);
    });

    // The middle: the pot, and what has just happened.
    const mid = el('div', 'middle', felt);
    if (t.stage === 'draw' || t.stage === 'bet') el('div', 'pot', mid, say('cards.pot', { n: marks(t.pot) }));
    const opener = t.opener >= 0 ? seatName(s, t.seats[t.opener]!) : '';
    if (t.stage === 'draw') el('p', 'said', mid, say('cards.pick'));
    if (t.stage === 'bet') {
      el('p', 'said', mid, opener ? cap(say('cards.opened', { who: opener, n: marks(t.toCall) })) : say('cards.noOpen'));
      if (t.read) el('p', `said read ${t.read}`, mid, say(`cards.read.${t.read}`, { who: opener }));
    }
    if (watch && t.raid) {
      const r = t.raid;
      el('p', 'said result lost', mid, say('cards.raid'));
      if (r.informer >= 0 && t.seats[r.informer]) el('p', 'said', mid, cap(say('cards.raid.informer', { who: seatName(s, t.seats[r.informer]!) })));
      if (r.answer) el('p', `said result ${r.answer === 'bought' ? 'won' : 'lost'}`, mid, say(`cards.raided.${r.answer}`, { sum: marks(r.sum) }));
      if (r.taken) el('p', 'said', mid, say('cards.raided.took', { n: marks(r.taken) }));
      if (r.charged) el('p', 'said', mid, `${say('cards.raided.charge')}${r.answer === 'refused' ? ` ${say('cards.raided.bribeCharge')}` : ''}`);
    } else if (looked && (t.stage === 'sit' || t.stage === 'shown')) {
      el('p', `said look ${looked.result}`, mid, cap(say(`cards.looked.${looked.result}`, { who: looked.seat >= 0 && t.seats[looked.seat] ? seatName(s, t.seats[looked.seat]!) : '' })));
    }
    if (t.stage === 'shown' && t.last) {
      const l = t.last;
      const others = l.winners.filter((w) => w >= 0).map((w) => seatName(s, t.seats[w]!)).join(', ');
      const mine = l.winners.includes(-1);
      const text = mine && l.winners.length > 1 ? say('cards.split', { who: others, n: marks(l.share), pot: marks(l.pot) })
        : mine ? say(l.shown ? 'cards.won' : 'cards.wonAlone', { hand: handName(t.hand), n: marks(l.share), pot: marks(l.pot), rake: marks(l.rake) })
        : l.folded ? say('cards.lostFolded', { who: others })
        : say('cards.lost', { who: others, hand: handName(t.seats[l.winners[0]!]!.cards), yours: handName(t.hand) });
      el('p', `said result ${mine ? 'won' : 'lost'}`, mid, cap(text));
    }

    // Her side of the table.
    const mineEl = el('div', 'mine', felt);
    if (t.hand.length && t.stage !== 'sit' && !watch) {
      const cards = el('div', 'cards', mineEl);
      t.hand.forEach((c, i) => {
        const card = cardEl(cards, c, picked.includes(i) ? 'picked' : '');
        if (t.stage !== 'draw') return;
        card.classList.add('mine');
        card.addEventListener('click', () => {
          picked = picked.includes(i) ? picked.filter((p) => p !== i) : [...picked, i];
          redraw();
        });
      });
      el('p', 'yours', mineEl, say('cards.yours', { hand: handName(t.hand) }));
    }
    const row = el('div', 'button-row', mineEl);
    const refused = dealRefused(s);
    if (t.stage === 'sit') button(row, say('cards.deal', { stake: marks(stake), chair: marks(Math.floor((stake * CARDS.chair) / 100)) }), { c: 'deal' }, 'sign', refused);
    if (t.stage === 'draw') button(row, picked.length ? say('cards.throw', { n: picked.length }) : say('cards.pat'), { c: 'throwIn', cards: [...picked].sort((a, b) => a - b) }, 'sign');
    if (t.stage === 'bet') {
      if (t.toCall > 0) {
        button(row, say('cards.fold'), { c: 'play', answer: 'fold' });
        button(row, say('cards.call', { n: marks(t.toCall) }), { c: 'play', answer: 'stay' }, 'sign');
        button(row, say('cards.raise', { n: marks(CARDS.raise * stake), more: marks(CARDS.raise * stake - t.toCall) }), { c: 'play', answer: 'bet' });
        if (!t.read) button(row, say('cards.read', { percent: readChance(s) }), { c: 'read' });
      } else {
        button(row, say('cards.stay'), { c: 'play', answer: 'stay' }, 'sign');
        button(row, say('cards.bet', { n: marks(CARDS.bet * stake) }), { c: 'play', answer: 'bet' });
      }
    }
    if (t.stage === 'shown') {
      const again = button(row, say('cards.dealAgain', { stake: marks(stake), chair: marks(Math.floor((stake * CARDS.chair) / 100)) }), { c: 'deal' }, 'sign', refused);
      if (refused) el('p', 'note', mineEl, say(refused));
      void again;
    }
    // A game against the law: a careful look at the others before a hand, once a day.
    if ((t.stage === 'sit' || t.stage === 'shown') && gamingBanned(s) && !looked) button(row, say('cards.look', { percent: lookChance(s) }), { c: 'lookOver' }, 'small', lookRefused(s));
    if (t.stage === 'raid' && t.raid) {
      button(row, say('cards.raid.quiet'), { c: 'raid', answer: 'quiet' }, 'sign');
      button(row, say('cards.raid.bribe', { sum: marks(t.raid.sum), odds: t.raid.odds }), { c: 'raid', answer: 'bribe' }, 'small', raidRefused(s, 'bribe'));
    }

    const foot = el('div', 'felt-foot', felt);
    el('span', 'note', foot, t.hands ? say(`cards.sitting.${t.net > 0 ? 'up' : t.net < 0 ? 'down' : 'even'}`, { hands: t.hands, sum: marks(t.net < 0 ? -t.net : t.net) }) : say('cards.time'));
    const mid2 = t.stage === 'draw' || t.stage === 'bet';
    if (t.stage !== 'raid') button(foot, mid2 ? say('cards.getUpMid', { n: marks(t.paid) }) : say(t.stage === 'raided' ? 'cards.raided.go' : 'cards.getUp'), { c: 'getUp' }, t.stage === 'raided' ? 'sign' : 'small');
  };

  const api: CardTableUi = {
    root,
    update(s) {
      last = s;
      const t = s.table;
      if (t?.stage !== 'draw') picked = [];
      const key = t ? `${t.stage}|${t.hands}|${t.pot}|${t.read}|${s.money}|${t.hand.join(',')}|${picked.join(',')}|${t.seats.map((x) => x.purse).join(',')}|${t.raid?.answer ?? ''}|${lookedToday(s)?.result ?? ''}` : '';
      if (key === shown) return;
      shown = key;
      root.hidden = !t;
      felt.replaceChildren();
      if (t) draw(s);
    },
  };
  return api;
}
