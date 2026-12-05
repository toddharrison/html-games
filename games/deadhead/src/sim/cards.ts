// The card table (SPEC 7.7): Short Haul, the three-card game of the sector's bars, played for marks against
// whoever is in port: people of note at home there, masters of the hulls lying in, and the house's dealer. Each
// plays by their own character (SPEC 5.3's traits). A hand: everyone antes, three cards each, she throws in up
// to three and draws, the others draw, one of them may open the betting, she folds, stays, or bets, they answer,
// and the best hand left takes the pot less the house's cut. Hands, best first: a full crew (three alike), a
// clear lane (three in a row), a pair of hands, then the high card. Rolls on the `cards` stream; `content/cards.ts`.
// Where the law bans gaming (a government's law on the card tables, SPEC 5.3) the bar keeps no table: the game
// is in the back room. Some days one of the chairs there is the harbour office's, and the watch follows when
// she asks for a hand; she may look the table over first and see it coming, and when they come the sergeant
// may be paid to have seen nothing.

import { CARDS } from '../content/cards.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { learn, learnFromCheck, skillOf } from './body.ts';
import { harbourBoard, hullMaster, hullName } from './fleet.ts';
import { gearBonus } from './gear.ts';
import { bribeOf, lawSeenOf } from './inspection.ts';
import { authorityHere, backRoomFound, chargeHere, corruptionHere, gamingBanned } from './law.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { moment } from './moments.ts';
import { sittingReceipt, spend } from './money.ts';
import { portOf, startWait, waitRefused } from './port.ts';
import { chance, nextInt } from './rng.ts';
import { alive } from './sector/world.ts';
import type { CardSeat, CardTable, GameState } from './state.ts';
import { contactOf, meet, moveTrust, peopleHere } from './trust.ts';

const DECK = CARDS.ranks * CARDS.suits;

/** A card is a number, 0 to 35: its rank 1-9, its suit 0-3 (for the look alone). */
export const rankOf = (card: number): number => (card % CARDS.ranks) + 1;
export const suitOf = (card: number): number => Math.floor(card / CARDS.ranks);

export type HandKind = 'crew' | 'lane' | 'pair' | 'nothing';

/** What three cards make: the kind, the rank it is named by, and a value that orders any two hands. */
export function handOf(cards: readonly number[]): { kind: HandKind; top: number; value: number } {
  const [a, b, c] = cards.map(rankOf).sort((x, y) => y - x) as [number, number, number];
  if (a === b && b === c) return { kind: 'crew', top: a, value: 3_000_000 + a };
  if (a - b === 1 && b - c === 1) return { kind: 'lane', top: a, value: 2_000_000 + a };
  if (a === b || b === c) return { kind: 'pair', top: b, value: 1_000_000 + b * 10 + (a === b ? c : a) };
  return { kind: 'nothing', top: a, value: a * 100 + b * 10 + c };
}

// Every three-card hand's value, in order: a lookup worked out from the deck alone.
let every: number[] | null = null;

/** How good a hand is, 0-100: the share of all three-card hands it beats. */
export function strength(cards: readonly number[]): number {
  if (!every) {
    every = [];
    for (let i = 0; i < DECK; i++) for (let j = i + 1; j < DECK; j++) for (let k = j + 1; k < DECK; k++) every.push(handOf([i, j, k]).value);
    every.sort((x, y) => x - y);
  }
  const v = handOf(cards).value;
  let lo = 0;
  let hi = every.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (every[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return Math.floor((lo * 100) / every.length);
}

/** Which of three cards one of the others throws in: none of a made hand, a pair's odd card, else all but two neighbours or the highest. */
export function throwsIn(cards: readonly number[]): number[] {
  const h = handOf(cards);
  if (h.kind === 'crew' || h.kind === 'lane') return [];
  const r = cards.map(rankOf);
  if (h.kind === 'pair') return [0, 1, 2].filter((i) => r[i] !== h.top);
  // Two neighbours are a draw to a lane: the higher such two are kept.
  let keep: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const d = r[i]! - r[j]!;
      if ((d === 1 || d === -1) && (!keep.length || r[i]! + r[j]! > r[keep[0]!]! + r[keep[1]!]!)) keep = [i, j];
    }
  }
  if (!keep.length) keep = [r.indexOf(h.top)];
  return [0, 1, 2].filter((i) => !keep.includes(i));
}

const mix = (a: number, b: number): number => Math.imul(a ^ Math.imul(b + 0x9e37, 0x85ebca6b), 0x9e3779b1) >>> 8;

const TRAITS = Object.keys(CARDS.traits).sort();

/** How someone plays, by their traits. */
function character(traits: readonly string[]): { loose: number; bluff: number; guard: number } {
  const out = { loose: 0, bluff: 0, guard: 0 };
  for (const t of traits) {
    const c = CARDS.traits[t];
    if (!c) continue;
    out.loose += c.loose;
    out.bluff += c.bluff;
    out.guard += c.guard;
  }
  return out;
}

/**
 * The tables this port keeps (SPEC 7.7): by its size, and the high one only for those who know the back room.
 * Where gaming is against the law there are none in the bar: every one of them is in the back room, for those
 * who have found it.
 */
export function tablesHere(s: GameState): { stake: number; need: number }[] {
  const here = s.ship.docked;
  const port = here === null ? null : portOf(s, here);
  if (!port) return [];
  const banned = gamingBanned(s);
  if (banned && !backRoomFound(s)) return [];
  return CARDS.tables.filter((t) => port.size >= t.size && (banned || !t.backRoom || backRoomFound(s))).map((t) => ({ stake: t.stake, need: t.stake * CARDS.sitWith }));
}

/**
 * The chance, percent, that one of the chairs at this port's game is the harbour office's today (SPEC 7.7):
 * strictness over corruption, as a fence's informer is. Nothing where gaming is lawful.
 */
export function informerOdds(s: GameState): number {
  const g = authorityHere(s);
  if (!g || !gamingBanned(s)) return 0;
  const n = CARDS.informer;
  return clamp(n.base + n.perPoint * (g.strictness.value - corruptionHere(s, g)), n.least, n.most);
}

/**
 * Today's informer at this port's game, if there is one: which chair (never the dealer's), and the hand of her
 * day here that the watch comes at. By the port and the day, as who is in the chairs is, so getting up and
 * sitting down again changes nothing.
 */
export function informerHere(s: GameState): { seat: number; at: number } | null {
  const here = s.ship.docked;
  const odds = informerOdds(s);
  if (here === null || odds <= 0) return null;
  const day = Math.floor(s.time / DAY);
  if (mix(here + 7001, day) % 100 >= odds) return null;
  const h = mix(here + 9001, day);
  return { seat: h % (CARDS.seats - 1), at: CARDS.raidFrom + (Math.floor(h / 16) % CARDS.raidSpan) };
}

/** Her day at a port's tables: made when something first happens there today. */
function today(s: GameState, place: number): NonNullable<GameState['cardsDay']> {
  const day = Math.floor(s.time / DAY);
  if (!s.cardsDay || s.cardsDay.place !== place || s.cardsDay.day !== day) s.cardsDay = { place, day, hands: 0 };
  return s.cardsDay;
}

/** What she made of the table when she looked it over today, if she has (SPEC 7.7). */
export function lookedToday(s: GameState): NonNullable<NonNullable<GameState['cardsDay']>['looked']> | null {
  const d = s.cardsDay;
  return d && d.place === s.ship.docked && d.day === Math.floor(s.time / DAY) ? (d.looked ?? null) : null;
}

/** The chance she makes anything of the table, percent: her Talking. It is the same whoever is in the chairs, so it tells her nothing. */
export function lookChance(s: GameState): number {
  const me = s.people[0]!;
  const n = CARDS.look;
  return clamp(n.base + n.perTalking * skillOf(me, 'talking') + gearBonus(me, 'talking'), n.least, n.most);
}

/** Why she can't look the table over (a text key), or null: at a game against the law, between hands, once a day. */
export function lookRefused(s: GameState): string | null {
  const t = s.table;
  if (!t) return 'cards.why.noTable';
  if (!gamingBanned(s)) return 'cards.why.lawful';
  if (t.stage !== 'sit' && t.stage !== 'shown') return 'cards.why.midHand';
  if (lookedToday(s)) return 'cards.why.looked';
  return null;
}

/**
 * She takes her time over the others (SPEC 7.7). Passed, she knows: the chair that keeps an eye on the door, or
 * that nobody here is anything but what they look like. Failed, she can't put a finger on anything, which is
 * what a clean table looks like too.
 */
export function lookOver(s: GameState): boolean {
  if (lookRefused(s)) return false;
  const t = s.table!;
  const passed = chance(s.rng.cards, lookChance(s), 100);
  const inf = informerHere(s);
  today(s, t.place).looked = !passed ? { result: 'none', seat: -1 } : inf ? { result: 'informer', seat: inf.seat } : { result: 'clean', seat: -1 };
  t.looks++;
  learn(s, s.people[0]!, 'talking', CARDS.look.teaches * HOUR);
  return true;
}

/**
 * The watch through the door (SPEC 7.7): the table is swept, there are no more cards in this port today, and it
 * is hers to answer: go quietly, or a word with the sergeant.
 */
function raid(s: GameState, t: CardTable): void {
  const g = authorityHere(s);
  t.raid = { sum: CARDS.raidBribe * t.stake, odds: g ? bribeOf(s, g, t.place).chance : 0, informer: informerHere(s)?.seat ?? -1, answer: '', taken: 0, charged: false };
  t.stage = 'raid';
  // The table is swept: no cards, nothing said.
  t.hand = [];
  t.last = null;
  for (const x of t.seats) {
    x.cards = [];
    x.did = '';
  }
  const d = today(s, t.place);
  d.hands = CARDS.evening;
  d.raided = true;
}

/** Why she can't answer the watch so (a text key), or null. */
export function raidRefused(s: GameState, answer: 'quiet' | 'bribe'): string | null {
  const t = s.table;
  if (!t || t.stage !== 'raid' || !t.raid) return 'cards.why.noRaid';
  if (answer === 'bribe' && s.money < t.raid.sum) return 'why.short';
  return null;
}

/**
 * Her answer to the watch (SPEC 7.7). Quietly: what she is up at this table is theirs, and her name goes on the
 * sheet (`gaming`). A word with the sergeant: taken, his price is paid and nobody was here; refused, the money
 * stays in her pocket, offering it is a charge too (`bribe`), and the rest goes as if she had gone quietly.
 */
export function answerRaid(s: GameState, answer: 'quiet' | 'bribe'): boolean {
  if (raidRefused(s, answer)) return false;
  const t = s.table!;
  const r = t.raid!;
  const where = { place: `#l${t.place}` };
  if (answer === 'bribe') {
    const passed = chance(s.rng.cards, r.odds, 100);
    learnFromCheck(s, s.people[0]!, 'talking', 1, passed);
    if (passed) {
      spend(s, 'bribes', r.sum);
      s.tally.bribes++;
      const g = authorityHere(s);
      if (g) lawSeenOf(s, g.polity).bribes++;
      addLog(s, 'log.cards.raidBought', { ...where, sum: r.sum });
      moment(s, 'moment.raidBought', { ...where, sum: r.sum });
      r.answer = 'bought';
      t.stage = 'raided';
      return true;
    }
    chargeHere(s, 'bribe');
  }
  r.taken = clamp(t.net, 0, Math.max(0, s.money));
  s.money -= r.taken;
  s.tally.spent.cards += r.taken;
  t.net -= r.taken;
  r.charged = !!chargeHere(s, 'gaming');
  r.answer = answer === 'bribe' ? 'refused' : 'quiet';
  t.stage = 'raided';
  addLog(s, answer === 'bribe' ? 'log.cards.raidRefused' : r.taken > 0 ? 'log.cards.raidTook' : 'log.cards.raid', { ...where, sum: r.taken });
  return true;
}

/**
 * Who would sit at a table here today: people of note at home here, masters of the hulls lying in, a different
 * few each day, and always the house's dealer. Their purses are by their own numbers and the table's stake.
 */
export function sittersHere(s: GameState, stake: number): CardSeat[] {
  const here = s.ship.docked;
  if (here === null) return [];
  const day = Math.floor(s.time / DAY);
  const purse = (n: number) => (CARDS.purse[0]! + (mix(n, stake) % (CARDS.purse[1]! - CARDS.purse[0]! + 1))) * stake;
  const seat = (kind: CardSeat['kind'], note: number, name: string, ship: string, came: number, traits: readonly string[]): CardSeat => ({
    kind, note, name, ship, purse: came, came, ...character(traits), cards: [], in: false, paid: 0, drew: 0, did: '', out: false, bluffing: false,
  });
  const found: { key: number; seat: CardSeat }[] = [];
  for (const n of peopleHere(s, here)) {
    if (contactOf(s, n)?.burned) continue;
    found.push({ key: n, seat: seat('person', n, '', '', purse(n), s.sector.people[n]!.traits) });
  }
  for (const { hull: h } of harbourBoard(s, here).inPort) {
    const cap = h.note >= 0 ? s.sector.people[s.sector.ships[h.note]!.captain] : undefined;
    if (cap && found.some((f) => f.seat.note === cap.id)) continue;
    const key = 100000 + h.id;
    const traits = cap && alive(cap) ? cap.traits : [TRAITS[mix(h.id, 1) % TRAITS.length]!, TRAITS[mix(h.id, 2) % TRAITS.length]!];
    found.push({ key, seat: seat('master', cap && alive(cap) ? cap.id : -1, hullMaster(s, h), hullName(s, h), purse(key), traits) });
  }
  found.sort((a, b) => mix(a.key, day) - mix(b.key, day) || a.key - b.key);
  const seats = found.slice(0, CARDS.seats - 1).map((f) => f.seat);
  // A chair nobody of note fills is a local's: somebody off shift, by the port and the day (a text key for a name).
  for (let i = seats.length; i < CARDS.seats - 1; i++) {
    const n = mix(here * 31 + i, day);
    let kind = n % CARDS.locals;
    if (seats.some((x) => x.name === `cards.local.${kind}`)) kind = (kind + 1) % CARDS.locals;
    seats.push(seat('local', -1, `cards.local.${kind}`, '', purse(200000 + n), [TRAITS[mix(n, 1) % TRAITS.length]!, TRAITS[mix(n, 2) % TRAITS.length]!]));
  }
  seats.push({ ...seat('dealer', -1, '', '', CARDS.house * stake, []), guard: CARDS.dealerGuard });
  return seats;
}

/** Why she can't sit in at a table of that stake (a text key), or null. */
export function tableRefused(s: GameState, stake: number): string | null {
  if (s.ship.docked === null) return 'why.notDocked';
  if (s.table) return 'cards.why.seated';
  const t = tablesHere(s).find((x) => x.stake === stake);
  if (!t) return 'cards.why.noTable';
  if (s.money < t.need) return 'cards.why.short';
  return null;
}

/** Sit in (SPEC 7.7): the table, and who is at it. Nothing is dealt yet. */
export function sitDown(s: GameState, stake: number): boolean {
  if (tableRefused(s, stake)) return false;
  s.table = {
    place: s.ship.docked!, stake, seats: sittersHere(s, stake), deck: [], hand: [], stage: 'sit', pot: 0, paid: 0, toCall: 0, opener: -1,
    hands: 0, looks: 0, net: 0, raked: 0, read: '', last: null,
  };
  return true;
}

const playing = (t: CardTable): CardSeat[] => t.seats.filter((x) => !x.out);

/** What a seat puts in to be dealt a hand: the stake, but the house's dealer plays on the house (SPEC 7.7). */
const anteOf = (t: CardTable, x: CardSeat): number => (x.kind === 'dealer' && !CARDS.houseAntes ? 0 : t.stake);

/** The hands she has played at this port's tables today: a table plays an evening's worth and breaks up. */
export function handsToday(s: GameState): number {
  const d = s.cardsDay;
  return d && d.place === s.ship.docked && d.day === Math.floor(s.time / DAY) ? d.hands : 0;
}

function played(s: GameState, t: CardTable): void {
  t.hands++;
  today(s, t.place).hands++;
}

/** Why no hand can be dealt (a text key), or null. */
export function dealRefused(s: GameState): string | null {
  const t = s.table;
  if (!t) return 'cards.why.noTable';
  if (t.stage === 'raid' || t.stage === 'raided') return 'cards.why.raided';
  if (t.stage !== 'sit' && t.stage !== 'shown') return 'cards.why.midHand';
  if (handsToday(s) >= CARDS.evening) return 'cards.why.late';
  if (s.money < t.stake * CARDS.sitWith) return 'cards.why.short';
  // The house's dealer cleaned out: the table is shut for the night.
  if (t.seats.some((x) => x.kind === 'dealer' && x.purse < t.stake * CARDS.sitWith)) return 'cards.why.shut';
  return null;
}

/**
 * A hand dealt: those who can't cover it get up, the deck is shuffled, everyone antes, three cards each. At a
 * game against the law with an informer in a chair, the hand the watch comes at brings them instead (nothing is
 * rolled for it, so a table's cards fall the same whether or not it is lawful).
 */
export function deal(s: GameState): boolean {
  if (dealRefused(s)) return false;
  const t = s.table!;
  const informer = informerHere(s);
  if (informer && handsToday(s) >= informer.at) {
    raid(s, t);
    return true;
  }
  for (const x of t.seats) if (x.purse < t.stake * CARDS.sitWith) x.out = true;
  const deck: number[] = [];
  for (let i = 0; i < DECK; i++) deck.push(i);
  for (let i = DECK - 1; i > 0; i--) {
    const j = nextInt(s.rng.cards, i + 1);
    const was = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = was;
  }
  t.deck = deck;
  t.pot = 0;
  t.toCall = 0;
  t.opener = -1;
  t.read = '';
  t.last = null;
  // The chair's charge is the house's, not the pot's.
  const chair = Math.floor((t.stake * CARDS.chair) / 100);
  s.money -= t.stake + chair;
  t.paid = t.stake + chair;
  t.raked += chair;
  t.pot += t.stake;
  t.hand = t.deck.splice(0, 3);
  for (const x of t.seats) {
    x.cards = [];
    x.in = false;
    x.paid = 0;
    x.drew = 0;
    x.did = '';
    x.bluffing = false;
    if (x.out) continue;
    x.in = true;
    const ante = anteOf(t, x);
    if (ante > 0) {
      x.purse -= chair;
      t.raked += chair;
    }
    x.purse -= ante;
    x.paid = ante;
    t.pot += ante;
    x.cards = t.deck.splice(0, 3);
  }
  t.stage = 'draw';
  return true;
}

/** She throws in up to three of her cards (by their place in her hand) and draws; the others draw; one may open. */
export function throwIn(s: GameState, which: readonly number[]): boolean {
  const t = s.table;
  if (!t || t.stage !== 'draw') return false;
  if (which.length > 3 || which.some((i, n) => !Number.isInteger(i) || i < 0 || i > 2 || which.indexOf(i) !== n)) return false;
  for (const i of which) t.hand[i] = t.deck.shift()!;
  const seats = playing(t);
  for (const x of seats) {
    const out = throwsIn(x.cards);
    for (const i of out) x.cards[i] = t.deck.shift()!;
    x.drew = out.length;
    x.did = 'drew';
  }
  // Round the table from a different seat each hand: the first with the cards for it opens; failing that, a bluff.
  const from = t.hands % seats.length;
  const order = seats.map((_, i) => seats[(from + i) % seats.length]!);
  let opener = order.find((x) => strength(x.cards) >= CARDS.open - x.loose) ?? null;
  for (const x of order) {
    // Each rolls, whoever opens, so the stream runs the same whatever the cards.
    const bluffs = chance(s.rng.cards, clamp(CARDS.bluff + x.bluff, 0, CARDS.bluffMost), 100);
    if (!opener && bluffs) {
      opener = x;
      x.bluffing = true;
    }
  }
  if (opener) {
    const bet = CARDS.bet * t.stake;
    opener.purse -= bet;
    opener.paid += bet;
    t.pot += bet;
    t.toCall = bet;
    t.opener = t.seats.indexOf(opener);
    opener.did = 'bet';
  }
  t.stage = 'bet';
  return true;
}

/** The chance she reads the one who bet, percent (SPEC 7.7): her talking against their guard. */
export function readChance(s: GameState): number {
  const t = s.table;
  const x = t && t.opener >= 0 ? t.seats[t.opener] : undefined;
  if (!x) return 0;
  return clamp(CARDS.read.base + CARDS.read.perTalking * skillOf(s.people[0]!, 'talking') - CARDS.read.perGuard * x.guard, CARDS.read.least, CARDS.read.most);
}

/** She looks the one who bet in the eye, once a hand: the cards for it, a bluff, or nothing to be told. */
export function readSeat(s: GameState): boolean {
  const t = s.table;
  if (!t || t.stage !== 'bet' || t.opener < 0 || t.read) return false;
  const passed = chance(s.rng.cards, readChance(s), 100);
  t.read = !passed ? 'none' : t.seats[t.opener]!.bluffing ? 'bluff' : 'strong';
  learn(s, s.people[0]!, 'talking', CARDS.readTeaches * HOUR);
  return true;
}

function put(t: CardTable, x: CardSeat, upTo: number): void {
  const more = upTo - (x.paid - anteOf(t, x));
  if (more <= 0) return;
  x.purse -= more;
  x.paid += more;
  t.pot += more;
}

/**
 * Her answer (SPEC 7.7): fold, stay (matching a bet if there is one), or bet (opening, or raising a bet that
 * stands). The others answer by their cards and their character, and the best hand left takes the pot.
 */
export function play(s: GameState, answer: 'fold' | 'stay' | 'bet'): boolean {
  const t = s.table;
  if (!t || t.stage !== 'bet') return false;
  const opened = t.opener >= 0;
  // The bet everyone left must meet, in marks over the ante.
  const level = (answer === 'bet' ? (opened ? CARDS.raise : CARDS.bet) : opened ? CARDS.bet : 0) * t.stake;
  const her = answer !== 'fold';
  if (her && level > 0) {
    s.money -= level;
    t.paid += level;
    t.pot += level;
  }
  // They stay with a bet at one strength and a raise at another; nobody folds to no bet.
  const bar = level > CARDS.bet * t.stake ? CARDS.stayRaise : CARDS.stay;
  t.seats.forEach((x, i) => {
    if (!x.in) return;
    const met = i === t.opener && level <= CARDS.bet * t.stake;
    if (level === 0 || met) {
      if (x.did !== 'bet') x.did = 'stayed';
      return;
    }
    // One who bluffed an opening and is raised lets it go.
    if (strength(x.cards) >= bar - x.loose && !(x.bluffing && answer === 'bet')) {
      put(t, x, level);
      x.did = 'stayed';
    } else {
      x.in = false;
      x.did = 'folded';
    }
  });
  // The showdown: the best value among those left; equal hands share.
  const left: { who: number; value: number }[] = [];
  if (her) left.push({ who: -1, value: handOf(t.hand).value });
  t.seats.forEach((x, i) => {
    if (x.in) left.push({ who: i, value: handOf(x.cards).value });
  });
  const best = left.reduce((m, x) => Math.max(m, x.value), -1);
  // A dead heat with the house's dealer is the house's.
  const level2 = left.filter((x) => x.value === best).map((x) => x.who);
  const house = CARDS.houseTies ? level2.filter((w) => w >= 0 && t.seats[w]!.kind === 'dealer') : [];
  const winners = house.length ? house : level2;
  const rake = Math.min(Math.ceil((t.pot * CARDS.rake) / 100), CARDS.rakeMost * t.stake);
  const share = winners.length ? Math.floor((t.pot - rake) / winners.length) : 0;
  const pot = t.pot;
  t.raked += pot - share * winners.length;
  for (const w of winners) {
    if (w < 0) s.money += share;
    else t.seats[w]!.purse += share;
  }
  const net = (winners.includes(-1) ? share : 0) - t.paid;
  if (net > 0) s.tally.earned.cards += net;
  else s.tally.spent.cards -= net;
  t.net += net;
  played(s, t);
  t.last = { winners, pot, rake: pot - share * winners.length, share, net, shown: left.length > 1, folded: !her };
  t.pot = 0;
  t.toCall = 0;
  t.stage = 'shown';
  return true;
}

/**
 * She gets up (SPEC 7.7): in the middle of a hand what she has put in stays in. The time she sat has gone; the
 * people of note she played remember how it went; one receipt for the sitting.
 */
export function getUp(s: GameState): boolean {
  const t = s.table;
  if (!t) return false;
  // Walking out past the watch is going quietly.
  if (t.stage === 'raid') answerRaid(s, 'quiet');
  if (t.stage === 'draw' || t.stage === 'bet') {
    // A hand walked away from: her stake is the table's.
    s.tally.spent.cards += t.paid;
    t.net -= t.paid;
    played(s, t);
  }
  for (const x of t.seats) {
    if (x.note < 0 || x.kind === 'dealer') continue;
    const a = contactOf(s, x.note) ?? (x.kind === 'person' && t.hands >= CARDS.meetAt ? meet(s, x.note, 'bar') : null);
    if (!a) continue;
    const theirs = x.purse - x.came;
    if (theirs <= -CARDS.trustAt * t.stake && t.net > 0) moveTrust(s, a, -CARDS.trustLost);
    else if (theirs >= CARDS.trustAt * t.stake && t.net < 0) moveTrust(s, a, CARDS.trustWon);
  }
  sittingReceipt(s, t.net);
  s.tally.cardHands = (s.tally.cardHands ?? 0) + t.hands;
  if (t.hands > 0 && !t.raid) addLog(s, t.net > 0 ? 'log.cards.up' : t.net < 0 ? 'log.cards.down' : 'log.cards.even', { place: `#l${t.place}`, hands: t.hands, sum: t.net < 0 ? -t.net : t.net });
  const hours = Math.ceil((t.hands * CARDS.minutes + t.looks * CARDS.look.minutes) / 60);
  s.table = null;
  if (hours > 0 && s.ship.docked !== null && !waitRefused(s, hours)) startWait(s, hours);
  return true;
}

/** Each step: a table is where she sat down; gone from the port, she has got up. */
export function cardsStep(s: GameState): void {
  if (s.table && s.ship.docked !== s.table.place) getUp(s);
}
