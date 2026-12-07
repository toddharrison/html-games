// The card table (SPEC 7.7): Short Haul's hands, a hand from the ante to the pot, the others' play by their
// character, reads, the money (none made or lost but the house's cut), the evening, and what a sitting leaves.

import { afterEach, describe, expect, it } from 'vitest';
import { CARDS } from '../src/content/cards.ts';
import { TEXT } from '../src/content/text/text.ts';
import { DAY, HOUR } from '../src/content/tuning.ts';
import {
  answerRaid, cardsStep, deal, dealRefused, getUp, handOf, handsToday, informerHere, informerOdds, lookChance, lookedToday, lookOver, lookRefused, play, raidRefused,
  readChance, readSeat, sitDown, sittersHere, strength, tableRefused, tablesHere, throwIn, throwsIn,
} from '../src/sim/cards.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { bribeOf } from '../src/sim/inspection.ts';
import { authorityHere, backRoomHere, corruptionHere, findBackRoom, gamingBanned } from '../src/sim/law.ts';
import { portOf } from '../src/sim/port.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { CardSeat, GameState } from '../src/sim/state.ts';
import { contactOf, meet, peopleHere } from '../src/sim/trust.ts';
import { player } from '../src/tools/play.ts';
import { playScene } from '../src/tools/scenes.ts';
import { PINS } from '../src/tools/pins.ts';

const WAS = JSON.stringify(CARDS);
afterEach(() => {
  Object.assign(CARDS, JSON.parse(WAS));
});

/** A card of a rank (1-9) in a suit (0-3). */
const card = (rank: number, suit = 0) => suit * CARDS.ranks + rank - 1;
const hand = (...ranks: number[]) => ranks.map((r, i) => card(r, i));

const game = (money = 5000): GameState => {
  const s = newGame(PINS.scene);
  s.money = money;
  return s;
};

/** Everything on the table and in her pocket: only the house's cut ever leaves it. */
const marksIn = (s: GameState) => s.money + s.table!.pot + s.table!.raked + s.table!.seats.reduce((n, x) => n + x.purse, 0);

describe('Short Haul: the hands (SPEC 7.7)', () => {
  it('a full crew beats a clear lane beats a pair of hands beats nothing', () => {
    const crew = handOf(hand(2, 2, 2));
    const lane = handOf(hand(7, 8, 9));
    const pair = handOf(hand(9, 9, 8));
    const high = handOf(hand(9, 8, 6));
    expect([crew.kind, lane.kind, pair.kind, high.kind]).toEqual(['crew', 'lane', 'pair', 'nothing']);
    expect(crew.value).toBeGreaterThan(lane.value);
    expect(lane.value).toBeGreaterThan(pair.value);
    expect(pair.value).toBeGreaterThan(high.value);
  });

  it('orders hands of a kind by their ranks, whatever order the cards are held in', () => {
    expect(handOf(hand(5, 5, 2)).value).toBeGreaterThan(handOf(hand(4, 4, 9)).value);
    expect(handOf(hand(5, 5, 7)).value).toBeGreaterThan(handOf(hand(5, 5, 6)).value);
    expect(handOf(hand(9, 4, 2)).value).toBeGreaterThan(handOf(hand(8, 7, 5)).value);
    expect(handOf(hand(3, 9, 9)).value).toBe(handOf(hand(9, 3, 9)).value);
    expect(handOf(hand(4, 6, 5)).kind).toBe('lane');
    // A lane doesn't go round the corner.
    expect(handOf(hand(9, 1, 2)).kind).toBe('nothing');
    // Suits make no hand.
    expect(handOf([card(2, 1), card(5, 1), card(9, 1)]).kind).toBe('nothing');
  });

  it('strength is the share of all hands beaten', () => {
    expect(strength(hand(1, 3, 5))).toBeLessThan(5);
    expect(strength(hand(9, 9, 9))).toBe(99);
    expect(strength(hand(2, 2, 3))).toBeGreaterThan(strength(hand(9, 8, 6)));
    expect(strength(hand(1, 2, 3))).toBeGreaterThan(strength(hand(9, 9, 8)));
  });

  it('the others keep a made hand, a pair, two neighbours, or their high card', () => {
    expect(throwsIn(hand(4, 4, 4))).toEqual([]);
    expect(throwsIn(hand(3, 4, 5))).toEqual([]);
    expect(throwsIn(hand(6, 2, 6))).toEqual([1]);
    expect(throwsIn(hand(2, 7, 8))).toEqual([0]);
    expect(throwsIn(hand(9, 2, 5))).toEqual([1, 2]);
  });
});

describe('the table (SPEC 7.7)', () => {
  it('a bar keeps tables by the port\'s size, and the high one for those who know the back room', () => {
    const s = game();
    const here = s.ship.docked!;
    const size = s.sector.ports.find((p) => p.place === here)!.size;
    const open = CARDS.tables.filter((t) => size >= t.size && !t.backRoom).map((t) => t.stake);
    expect(tablesHere(s).map((t) => t.stake)).toEqual(open);
    s.law.rooms.push(here);
    expect(tablesHere(s).map((t) => t.stake)).toEqual(CARDS.tables.filter((t) => size >= t.size).map((t) => t.stake));
  });

  it('the chairs are people who are in port, and the house\'s dealer; the same all day', () => {
    const s = game();
    const here = s.ship.docked!;
    const seats = sittersHere(s, 10);
    // Always a full table: a chair nobody of note fills is a local's.
    expect(seats.length).toBe(CARDS.seats);
    expect(seats[seats.length - 1]!.kind).toBe('dealer');
    expect(seats[seats.length - 1]!.purse).toBe(CARDS.house * 10);
    for (const x of seats.slice(0, -1)) {
      if (x.kind === 'person') expect(peopleHere(s, here)).toContain(x.note);
      else if (x.kind === 'master') expect(s.fleet.some((h) => h.at === here && h.to < 0)).toBe(true);
      else expect(TEXT[x.name]).toBeTruthy();
      expect(x.purse).toBeGreaterThanOrEqual(CARDS.purse[0]! * 10);
      expect(x.purse).toBeLessThanOrEqual(CARDS.purse[1]! * 10);
    }
    s.time += 3 * HOUR;
    expect(hashValue(sittersHere(s, 10))).toBe(hashValue(seats));
    // A port with nobody in still has a game: two locals, not the same one twice.
    s.fleet = [];
    for (const p of s.sector.people) if (p.home === here) p.home = -1;
    const quiet = sittersHere(s, 10);
    expect(quiet.map((x) => x.kind)).toEqual(['local', 'local', 'dealer']);
    expect(quiet[0]!.name).not.toBe(quiet[1]!.name);
  });

  it('wants an ante, the chair, and a raise in hand; one table at a time; and a stake the bar keeps', () => {
    const s = game(10 * CARDS.sitWith - 1);
    expect(tableRefused(s, 10)).toBe('cards.why.short');
    s.money = 10 * CARDS.sitWith;
    expect(tableRefused(s, 10)).toBeNull();
    expect(tableRefused(s, 7)).toBe('cards.why.noTable');
    expect(sitDown(s, 10)).toBe(true);
    expect(tableRefused(s, 10)).toBe('cards.why.seated');
  });

  it('is played ashore, through commands', () => {
    const s = game();
    expect(applyCommand(s, { c: 'table', stake: 10 })).toBe(false);
    const p = player(s);
    p.goAshore();
    expect(applyCommand(s, { c: 'table', stake: 10 })).toBe(true);
    expect(applyCommand(s, { c: 'throwIn', cards: [] })).toBe(false);
    expect(applyCommand(s, { c: 'deal' })).toBe(true);
    expect(applyCommand(s, { c: 'throwIn', cards: [0, 0] })).toBe(false);
    expect(applyCommand(s, { c: 'throwIn', cards: [3] })).toBe(false);
    expect(applyCommand(s, { c: 'throwIn', cards: [0, 2] })).toBe(true);
    expect(applyCommand(s, { c: 'deal' })).toBe(false);
    expect(applyCommand(s, { c: 'play', answer: 'stay' })).toBe(true);
    expect(s.table!.stage).toBe('shown');
    expect(applyCommand(s, { c: 'getUp' })).toBe(true);
    expect(s.table).toBeNull();
  });
});

describe('a hand (SPEC 7.7)', () => {
  it('everyone antes and pays for the chair but the house\'s dealer, and gets three cards from one deck', () => {
    const s = game();
    sitDown(s, 10);
    const before = marksIn(s);
    expect(deal(s)).toBe(true);
    const t = s.table!;
    expect(t.stage).toBe('draw');
    expect(t.pot).toBe(10 * t.seats.length);
    expect(t.seats[t.seats.length - 1]!.purse).toBe(CARDS.house * 10);
    // An ante to the pot and as much again to the house for the chair.
    expect(s.money).toBe(4980);
    expect(t.paid).toBe(20);
    expect(t.raked).toBe(10 * t.seats.length);
    const dealt = [...t.hand, ...t.seats.flatMap((x) => x.cards), ...t.deck];
    expect(dealt.length).toBe(CARDS.ranks * CARDS.suits);
    expect([...dealt].sort((a, b) => a - b)).toEqual(dealt.map((_, i) => i));
    expect(marksIn(s)).toBe(before);
  });

  it('no mark is made or lost over a night of hands, but what the house takes for the chairs', { timeout: 30_000 }, () => {
    const s = game(100_000);
    CARDS.evening = 1000;
    sitDown(s, 10);
    const before = marksIn(s);
    const answers = ['stay', 'bet', 'fold', 'stay', 'bet'] as const;
    let hands = 0;
    for (let i = 0; i < 300 && deal(s); i++) {
      const t = s.table!;
      throwIn(s, i % 3 === 0 ? [] : throwsIn(t.hand));
      if (i % 4 === 0) readSeat(s);
      const money = s.money;
      const paid = t.paid;
      play(s, answers[i % answers.length]!);
      hands++;
      const l = t.last!;
      expect(l.rake).toBeGreaterThanOrEqual(Math.ceil((l.pot * CARDS.rake) / 100));
      expect(l.share * l.winners.length + l.rake).toBe(l.pot);
      // What the hand did to her is what the tally and the table say.
      expect(s.money - money - paid).toBe(l.net);
      expect(t.pot).toBe(0);
      expect(marksIn(s)).toBe(before);
      for (const x of t.seats) expect(x.purse).toBeGreaterThanOrEqual(0);
    }
    expect(hands).toBeGreaterThan(50);
    // The pot is the winner's whole; the house lives on the chairs.
    expect(s.table!.raked).toBeGreaterThanOrEqual(hands * 10);
    expect(s.tally.earned.cards - s.tally.spent.cards).toBe(s.table!.net);
    expect(s.money - 100_000).toBe(s.table!.net);
  });

  it('goes the same way from the same seed', () => {
    const run = () => {
      const s = game();
      sitDown(s, 10);
      for (let i = 0; i < 12 && deal(s); i++) {
        throwIn(s, throwsIn(s.table!.hand));
        readSeat(s);
        play(s, i % 2 ? 'stay' : 'bet');
      }
      return hashValue(s);
    };
    expect(run()).toBe(run());
  });

  /** A table set by hand at the betting, nobody having opened: her cards and one other's (the dealer's, or a local's). */
  const facing = (s: GameState, hers: number[], theirs: number[], loose = 0, kind: CardSeat['kind'] = 'dealer'): CardSeat => {
    sitDown(s, 10);
    deal(s);
    const t = s.table!;
    t.seats = [t.seats[t.seats.length - 1]!];
    const x = t.seats[0]!;
    x.kind = kind;
    t.pot = 20;
    t.hand = hers;
    x.cards = theirs;
    x.loose = loose;
    x.bluffing = false;
    t.stage = 'bet';
    t.opener = -1;
    t.toCall = 0;
    return x;
  };

  it('the best hand left takes the pot', () => {
    const s = game();
    const x = facing(s, hand(9, 9, 2), hand(8, 8, 3));
    const money = s.money;
    play(s, 'stay');
    const l = s.table!.last!;
    expect(l.winners).toEqual([-1]);
    expect(l.rake).toBe(0);
    expect(s.money).toBe(money + 20);
    // She put in an ante and the chair's charge: the pot of two antes leaves her square.
    expect(l.net).toBe(0);
    expect(x.did).toBe('stayed');
    expect(l.shown).toBe(true);
  });

  it('a dead heat is shared, but one with the house\'s dealer is the house\'s', () => {
    const s = game();
    facing(s, [card(9, 0), card(9, 1), card(4, 0)], [card(9, 2), card(9, 3), card(4, 1)], 0, 'local');
    const money = s.money;
    play(s, 'stay');
    expect(s.table!.last!.winners).toEqual([-1, 0]);
    expect(s.money).toBe(money + 10);
    const h = game();
    const dealer = facing(h, [card(9, 0), card(9, 1), card(4, 0)], [card(9, 2), card(9, 3), card(4, 1)]);
    const purse = dealer.purse;
    const hers = h.money;
    play(h, 'stay');
    expect(h.table!.last!.winners).toEqual([0]);
    expect(h.money).toBe(hers);
    expect(dealer.purse).toBe(purse + 20);
  });

  it('they fold a poor hand to a bet, and a loose player stays where a careful one folds', () => {
    // A hand between a careful player's bar and a reckless one's.
    let mid: number[] | null = null;
    for (let a = 9; a >= 1 && !mid; a--) for (let b = a - 1; b >= 1 && !mid; b--) for (let c = b - 1; c >= 1 && !mid; c--) {
      const st = strength(hand(a, b, c));
      if (st < CARDS.stay && st >= CARDS.stay - CARDS.traits.reckless!.loose) mid = hand(a, b, c);
    }
    expect(mid).not.toBeNull();
    const careful = game();
    const x = facing(careful, hand(1, 3, 5), mid!);
    const money = careful.money;
    play(careful, 'bet');
    expect(x.did).toBe('folded');
    expect(careful.table!.last!.shown).toBe(false);
    expect(careful.table!.last!.winners).toEqual([-1]);
    // The pot was 20 and her bet 40.
    expect(careful.money).toBe(money + 20);
    const reckless = game();
    const y = facing(reckless, hand(1, 3, 5), mid!, CARDS.traits.reckless!.loose);
    play(reckless, 'bet');
    expect(y.did).toBe('stayed');
    expect(reckless.table!.last!.winners).toEqual([0]);
  });

  it('a raise wants a better hand of them than a bet, and one who opened on nothing lets it go', () => {
    const s = game();
    const x = facing(s, hand(1, 3, 5), hand(4, 4, 2));
    // They opened with a low pair: good for a bet, not for a raise.
    const t = s.table!;
    expect(strength(x.cards)).toBeGreaterThanOrEqual(CARDS.stay);
    expect(strength(x.cards)).toBeLessThan(CARDS.stayRaise);
    const bet = CARDS.bet * 10;
    const raise = CARDS.raise * 10;
    t.opener = 0;
    t.toCall = bet;
    x.paid += bet;
    x.purse -= bet;
    t.pot += bet;
    x.did = 'bet';
    play(s, 'bet');
    expect(x.did).toBe('folded');
    expect(t.last!.winners).toEqual([-1]);
    // The same raise into the cards for it is met.
    const s2 = game();
    const y = facing(s2, hand(1, 3, 5), hand(7, 8, 9));
    const t2 = s2.table!;
    t2.opener = 0;
    t2.toCall = bet;
    y.paid += bet;
    y.purse -= bet;
    t2.pot += bet;
    y.did = 'bet';
    const purse = y.purse;
    play(s2, 'bet');
    expect(y.purse).toBe(purse - (raise - bet) + t2.last!.share);
    expect(t2.last!.winners).toEqual([0]);
    // An ante, the chair, and the raise.
    expect(t2.last!.net).toBe(-20 - raise);
  });

  it('folding costs what she has in, and the others show down without her', () => {
    const s = game();
    facing(s, hand(9, 9, 9), hand(1, 3, 5));
    const money = s.money;
    play(s, 'fold');
    const l = s.table!.last!;
    expect(l.folded).toBe(true);
    expect(l.winners).toEqual([0]);
    expect(s.money).toBe(money);
    expect(l.net).toBe(-20);
    expect(s.tally.spent.cards).toBe(20);
  });
});

describe('reading them (SPEC 7.7)', () => {
  it('is by her talking against their guard, once a hand, and tells a bluff from the cards', () => {
    const s = game();
    sitDown(s, 10);
    deal(s);
    const t = s.table!;
    t.stage = 'bet';
    expect(readSeat(s)).toBe(false);
    t.opener = 0;
    t.seats[0]!.guard = 0;
    const me = s.people[0]!;
    me.skills.talking = 0;
    expect(readChance(s)).toBe(CARDS.read.base);
    me.skills.talking = 3;
    expect(readChance(s)).toBe(CARDS.read.base + 3 * CARDS.read.perTalking);
    t.seats[0]!.guard = 2;
    expect(readChance(s)).toBe(CARDS.read.base + 3 * CARDS.read.perTalking - 2 * CARDS.read.perGuard);
    me.skills.talking = 9;
    expect(readChance(s)).toBe(CARDS.read.most);
    // A sure read.
    CARDS.read.most = 100;
    CARDS.read.base = 200;
    t.seats[0]!.bluffing = true;
    me.skills.talking = 2;
    const learned = JSON.stringify(me);
    expect(readSeat(s)).toBe(true);
    expect(t.read).toBe('bluff');
    expect(JSON.stringify(me)).not.toBe(learned);
    expect(readSeat(s)).toBe(false);
    t.read = '';
    t.seats[0]!.bluffing = false;
    readSeat(s);
    expect(t.read).toBe('strong');
    // And one that can't be made.
    CARDS.read.base = -200;
    CARDS.read.least = 0;
    t.read = '';
    readSeat(s);
    expect(t.read).toBe('none');
  });
});

describe('a sitting (SPEC 7.7)', () => {
  it('getting up: one slip in the shoebox, a line in the log, and the time gone', () => {
    const s = game();
    sitDown(s, 10);
    for (let i = 0; i < 5; i++) {
      deal(s);
      throwIn(s, []);
      play(s, 'stay');
    }
    const net = s.table!.net;
    const receipts = s.receipts.length;
    const time = s.time;
    expect(getUp(s)).toBe(true);
    expect(s.table).toBeNull();
    expect(s.tally.cardHands).toBe(5);
    if (net) expect(s.receipts.slice(receipts)).toEqual([{ t: time, kind: 'cards', amount: net }]);
    else expect(s.receipts.length).toBe(receipts);
    expect(s.log.some((l) => l.key.startsWith('log.cards.'))).toBe(true);
    // Five hands at a quarter of an hour: two hours, to the hour.
    expect(s.wait).toBe(time + 2 * HOUR);
  });

  it('walking away from a hand leaves her stake on the table', () => {
    const s = game();
    sitDown(s, 10);
    deal(s);
    throwIn(s, []);
    const paid = s.table!.paid;
    getUp(s);
    expect(s.money).toBe(5000 - paid);
    expect(s.tally.spent.cards).toBe(paid);
    // And leaving the port is getting up.
    const s2 = game();
    sitDown(s2, 10);
    deal(s2);
    s2.ship.docked = null;
    cardsStep(s2);
    expect(s2.table).toBeNull();
    expect(s2.tally.spent.cards).toBe(20);
  });

  it('a table plays an evening and breaks up; tomorrow it is back', () => {
    const s = game(100_000);
    CARDS.evening = 6;
    sitDown(s, 10);
    for (let i = 0; i < 6; i++) {
      expect(dealRefused(s)).toBeNull();
      deal(s);
      throwIn(s, []);
      play(s, 'stay');
    }
    expect(handsToday(s)).toBe(6);
    expect(dealRefused(s)).toBe('cards.why.late');
    getUp(s);
    s.wait = null;
    sitDown(s, 10);
    expect(dealRefused(s)).toBe('cards.why.late');
    s.time += DAY;
    expect(handsToday(s)).toBe(0);
    expect(dealRefused(s)).toBeNull();
  });

  it('those who can\'t cover a hand get up, and a house cleaned out shuts the table', () => {
    const s = game(100_000);
    sitDown(s, 10);
    const t = s.table!;
    if (t.seats.length > 1) {
      t.seats[0]!.purse = 10 * CARDS.sitWith - 1;
      deal(s);
      expect(t.seats[0]!.out).toBe(true);
      expect(t.seats[0]!.cards).toEqual([]);
      throwIn(s, []);
      play(s, 'stay');
    }
    t.seats[t.seats.length - 1]!.purse = 10 * CARDS.sitWith - 1;
    expect(dealRefused(s)).toBe('cards.why.shut');
    expect(deal(s)).toBe(false);
  });

  it('someone of note she cleans out thinks the less of her; a few hands with a stranger and she knows them', () => {
    const s = game();
    const here = s.ship.docked!;
    const who = peopleHere(s, here);
    expect(who.length).toBeGreaterThan(0);
    const known = meet(s, who[0]!, 'bar')!;
    known.trust = 30;
    sitDown(s, 10);
    const t = s.table!;
    const seat = (note: number, lost: number): CardSeat => ({ ...t.seats[t.seats.length - 1]!, kind: 'person', note, came: 200, purse: 200 - lost });
    t.seats = [seat(who[0]!, CARDS.trustAt * 10), ...(who[1] !== undefined ? [seat(who[1], 0)] : []), t.seats[t.seats.length - 1]!];
    t.net = 60;
    t.hands = CARDS.meetAt;
    getUp(s);
    expect(known.trust).toBe(30 - CARDS.trustLost);
    if (who[1] !== undefined) expect(contactOf(s, who[1])).not.toBeNull();
    // And one who takes as much off her warms to her.
    const s2 = game();
    const a = meet(s2, who[0]!, 'bar')!;
    a.trust = 30;
    sitDown(s2, 10);
    const t2 = s2.table!;
    t2.seats = [{ ...t2.seats[t2.seats.length - 1]!, kind: 'person', note: who[0]!, came: 200, purse: 200 + CARDS.trustAt * 10 }, t2.seats[t2.seats.length - 1]!];
    t2.net = -60;
    t2.hands = 3;
    getUp(s2);
    expect(a.trust).toBe(30 + CARDS.trustWon);
  });
});

describe('where gaming is against the law (SPEC 7.7)', () => {
  /** A game with her berthed at a port whose government has shut the card tables (the scenes' seed had two such). */
  const dry = (money = 5000): GameState => {
    const s = game(money);
    const place = s.sector.places.find((p) => gamingBanned(s, p.id) && portOf(s, p.id)!.size >= 1)!;
    s.ship.docked = place.id;
    return s;
  };
  /** An informer in a chair every day, the watch at the hand numbered `at` of her day; or never one. */
  const informer = (at: number) => {
    CARDS.informer.least = 100;
    CARDS.informer.most = 100;
    CARDS.raidFrom = at;
    CARDS.raidSpan = 1;
  };
  const nobody = () => {
    CARDS.informer.least = 0;
    CARDS.informer.most = 0;
  };
  /** A hand played out the cheapest way: stand pat, and stay or fold. */
  const hand = (s: GameState) => {
    expect(deal(s)).toBe(true);
    if (s.table!.stage !== 'draw') return;
    throwIn(s, []);
    play(s, s.table!.toCall > 0 ? 'fold' : 'stay');
  };
  /** Sat in the back room with the watch in the door, `net` up or down on the night. */
  const raided = (net: number): GameState => {
    informer(0);
    const s = dry();
    findBackRoom(s);
    sitDown(s, 10);
    s.money += Math.max(0, net);
    s.table!.net = net;
    expect(deal(s)).toBe(true);
    expect(s.table!.stage).toBe('raid');
    return s;
  };
  const charges = (s: GameState) => s.sheets.flatMap((x) => x.charges).map((c) => c.offence).sort();

  it('is by the government\'s law on the card tables as it stands, where its authority holds', () => {
    const s = game();
    let banned = 0;
    let lawful = 0;
    for (const g of s.sector.polities) {
      const law = g.laws.find((l) => l.subject === 'gaming')!;
      expect(['legal', 'banned']).toContain(law.status);
      expect(s.sector.chronicle[law.entry]).toBeTruthy();
    }
    for (const p of s.sector.places) {
      const port = portOf(s, p.id);
      if (!port) continue;
      const law = p.owner >= 0 ? s.sector.polities[p.owner]!.laws.find((l) => l.subject === 'gaming')! : null;
      const should = port.authority === 'government' && law?.status === 'banned';
      expect(gamingBanned(s, p.id)).toBe(should);
      if (should) banned++;
      else lawful++;
    }
    expect(banned).toBeGreaterThan(0);
    expect(lawful).toBeGreaterThan(0);
    // The law changed, the tables follow.
    const d = dry();
    const law = d.sector.polities[d.sector.places[d.ship.docked!]!.owner]!.laws.find((l) => l.subject === 'gaming')!;
    law.status = 'legal';
    expect(gamingBanned(d)).toBe(false);
    expect(tablesHere(d).length).toBeGreaterThan(0);
    // In space there is no law on it.
    s.ship.docked = null;
    expect(gamingBanned(s)).toBe(false);
  });

  it('the bar keeps no table there; the back room has every table the port runs to, once she knows the door', () => {
    const s = dry();
    expect(tablesHere(s)).toEqual([]);
    expect(tableRefused(s, 10)).toBe('cards.why.noTable');
    expect(backRoomHere(s)).toBe(true);
    expect(findBackRoom(s)).toBe(true);
    const size = portOf(s, s.ship.docked!)!.size;
    expect(tablesHere(s).map((t) => t.stake)).toEqual(CARDS.tables.filter((t) => size >= t.size).map((t) => t.stake));
    expect(sitDown(s, 10)).toBe(true);
  });

  it('some days one of the chairs is the harbour office\'s: by strictness over corruption, the same all day, never at a lawful table', () => {
    const s = dry();
    const g = authorityHere(s)!;
    const n = CARDS.informer;
    const odds = Math.min(n.most, Math.max(n.least, n.base + n.perPoint * (g.strictness.value - corruptionHere(s, g))));
    expect(informerOdds(s)).toBe(odds);
    // Over many days, about that share of them.
    let days = 0;
    for (let d = 0; d < 400; d++) {
      const a = informerHere(s);
      expect(informerHere(s)).toEqual(a);
      if (a) {
        days++;
        // One of the chairs across from her that isn't the dealer's, and a hand of the evening.
        expect(a.seat).toBeGreaterThanOrEqual(0);
        expect(a.seat).toBeLessThan(CARDS.seats - 1);
        expect(a.at).toBeGreaterThanOrEqual(CARDS.raidFrom);
        expect(a.at).toBeLessThan(CARDS.raidFrom + CARDS.raidSpan);
      }
      s.time += DAY;
    }
    expect(Math.abs(days / 4 - odds)).toBeLessThan(8);
    nobody();
    expect(informerHere(s)).toBeNull();
    // Where gaming is lawful nobody is anybody's informer, whatever the numbers.
    informer(0);
    const home = game();
    expect(gamingBanned(home)).toBe(false);
    expect(informerOdds(home)).toBe(0);
    expect(informerHere(home)).toBeNull();
    sitDown(home, 10);
    expect(deal(home)).toBe(true);
    expect(home.table!.stage).toBe('draw');
  });

  it('the watch comes at the informer\'s hand, not before; with no informer nobody comes', { timeout: 20_000 }, () => {
    informer(2);
    const s = dry();
    findBackRoom(s);
    sitDown(s, 10);
    hand(s);
    hand(s);
    expect(s.table!.stage).toBe('shown');
    expect(handsToday(s)).toBe(2);
    const cards = JSON.stringify(s.rng.cards);
    expect(deal(s)).toBe(true);
    expect(s.table!.stage).toBe('raid');
    // Nothing is rolled for the watch, and no hand was dealt.
    expect(JSON.stringify(s.rng.cards)).toBe(cards);
    expect(s.table!.hand).toEqual([]);
    expect(s.table!.raid!.sum).toBe(CARDS.raidBribe * 10);
    // A clean table plays its whole evening.
    nobody();
    const quiet = dry(20000);
    findBackRoom(quiet);
    sitDown(quiet, 10);
    for (let i = 0; i < CARDS.evening; i++) hand(quiet);
    expect(handsToday(quiet)).toBe(CARDS.evening);
    expect(quiet.sheets.flatMap((x) => x.charges)).toEqual([]);
  });

  it('going quietly: the watch takes what she is up, lays a charge, and ends the cards there for the day', () => {
    const s = raided(300);
    const money = s.money;
    // The watch has the room: no hand, no throw, no bet, no look.
    expect(dealRefused(s)).toBe('cards.why.raided');
    expect(deal(s)).toBe(false);
    expect(throwIn(s, [])).toBe(false);
    expect(play(s, 'stay')).toBe(false);
    expect(lookOver(s)).toBe(false);
    expect(answerRaid(s, 'quiet')).toBe(true);
    const t = s.table!;
    expect(t.stage).toBe('raided');
    expect(t.raid).toMatchObject({ answer: 'quiet', taken: 300, charged: true });
    expect(s.money).toBe(money - 300);
    expect(t.net).toBe(0);
    expect(charges(s)).toEqual(['gaming']);
    expect(s.sheets.flatMap((x) => x.charges)[0]!.place).toBe(s.ship.docked);
    expect(s.log.some((l) => l.key === 'log.cards.raidTook')).toBe(true);
    // Answered once.
    expect(answerRaid(s, 'bribe')).toBe(false);
    expect(getUp(s)).toBe(true);
    expect(s.table).toBeNull();
    // No slip for a night that came to nothing, and no second line in the log.
    expect(s.log.filter((l) => l.key.startsWith('log.cards.')).map((l) => l.key)).toEqual(['log.cards.raidTook']);
    // The room is empty for the rest of the day, and back tomorrow.
    expect(handsToday(s)).toBe(CARDS.evening);
    expect(s.cardsDay!.raided).toBe(true);
    sitDown(s, 10);
    expect(dealRefused(s)).toBe('cards.why.late');
    getUp(s);
    s.wait = null;
    s.time += DAY;
    expect(handsToday(s)).toBe(0);
  });

  it('down on the night she has nothing for them to take, but her name goes on the sheet; walking out is going quietly', () => {
    const s = raided(-120);
    const money = s.money;
    expect(getUp(s)).toBe(true);
    expect(s.money).toBe(money);
    expect(charges(s)).toEqual(['gaming']);
    expect(s.log.some((l) => l.key === 'log.cards.raid')).toBe(true);
  });

  it('the sergeant paid: his price, nobody was there, and what she was up is still hers', () => {
    const s = raided(300);
    const g = authorityHere(s)!;
    const r = s.table!.raid!;
    // His price is by the table; whether he takes it is as a bribe at customs.
    expect(r.sum).toBe(CARDS.raidBribe * 10);
    expect(r.odds).toBe(bribeOf(s, g, s.ship.docked!).chance);
    // The chair that told is known now.
    expect(r.informer).toBe(informerHere(s)!.seat);
    r.odds = 100;
    const money = s.money;
    const bribes = s.tally.bribes;
    expect(raidRefused(s, 'bribe')).toBeNull();
    expect(answerRaid(s, 'bribe')).toBe(true);
    expect(s.table!.stage).toBe('raided');
    expect(s.table!.raid).toMatchObject({ answer: 'bought', taken: 0, charged: false });
    expect(s.money).toBe(money - r.sum);
    expect(s.table!.net).toBe(300);
    expect(charges(s)).toEqual([]);
    expect(s.tally.bribes).toBe(bribes + 1);
    expect(s.tally.spent.bribes).toBe(r.sum);
    expect(s.lawSeen.find((x) => x.polity === g.polity)!.bribes).toBe(1);
    expect(s.log.some((l) => l.key === 'log.cards.raidBought')).toBe(true);
    // The game is over for the day all the same.
    expect(dealRefused(s)).toBe('cards.why.raided');
    getUp(s);
    expect(handsToday(s)).toBe(CARDS.evening);
  });

  it('the sergeant not to be paid: her money stays in her pocket, and offering it is a second charge', () => {
    const s = raided(300);
    s.table!.raid!.odds = 0;
    const money = s.money;
    expect(answerRaid(s, 'bribe')).toBe(true);
    expect(s.table!.raid).toMatchObject({ answer: 'refused', taken: 300, charged: true });
    expect(s.money).toBe(money - 300);
    expect(charges(s)).toEqual(['bribe', 'gaming']);
    expect(s.tally.spent.bribes).toBe(0);
    expect(s.log.some((l) => l.key === 'log.cards.raidRefused')).toBe(true);
    // Too little in hand for his price: there is only going quietly.
    const poor = raided(0);
    poor.money = poor.table!.raid!.sum - 1;
    expect(raidRefused(poor, 'bribe')).toBe('why.short');
    expect(answerRaid(poor, 'bribe')).toBe(false);
    expect(poor.table!.stage).toBe('raid');
    expect(raidRefused(poor, 'quiet')).toBeNull();
  });

  it('looking the table over: by her talking, once a day, between hands, and it takes its time', () => {
    informer(20);
    const s = dry();
    findBackRoom(s);
    const me = s.people[0]!;
    const n = CARDS.look;
    me.skills.talking = 0;
    expect(lookChance(s)).toBe(Math.max(n.least, n.base));
    me.skills.talking = 4;
    expect(lookChance(s)).toBe(n.base + 4 * n.perTalking);
    me.skills.talking = 2;
    expect(lookRefused(s)).toBe('cards.why.noTable');
    sitDown(s, 10);
    expect(lookRefused(s)).toBeNull();
    // Certain of it: she makes out the chair.
    n.least = 100;
    n.most = 100;
    expect(lookedToday(s)).toBeNull();
    expect(lookOver(s)).toBe(true);
    expect(lookedToday(s)).toEqual({ result: 'informer', seat: informerHere(s)!.seat });
    // Once a day, however often she sits down.
    expect(lookRefused(s)).toBe('cards.why.looked');
    expect(lookOver(s)).toBe(false);
    const time = s.time;
    getUp(s);
    // A quarter of an hour, passed to the hour.
    expect(s.wait).toBe(time + HOUR);
    s.wait = null;
    sitDown(s, 10);
    expect(lookRefused(s)).toBe('cards.why.looked');
    expect(lookedToday(s)!.result).toBe('informer');
    getUp(s);
    s.wait = null;
    s.time += DAY;
    expect(lookedToday(s)).toBeNull();
    // Not in the middle of a hand.
    sitDown(s, 10);
    deal(s);
    expect(lookRefused(s)).toBe('cards.why.midHand');
  });

  it('a look that comes off tells a clean table from an informer\'s; one that doesn\'t tells nothing', () => {
    CARDS.look.least = 100;
    CARDS.look.most = 100;
    nobody();
    const clean = dry();
    findBackRoom(clean);
    sitDown(clean, 10);
    lookOver(clean);
    expect(lookedToday(clean)).toEqual({ result: 'clean', seat: -1 });
    // She can't put a finger on anything, informer or no.
    CARDS.look.least = 0;
    CARDS.look.most = 0;
    for (const there of [true, false]) {
      if (there) informer(20);
      else nobody();
      const s = dry();
      findBackRoom(s);
      sitDown(s, 10);
      lookOver(s);
      expect(lookedToday(s)).toEqual({ result: 'none', seat: -1 });
    }
    // At a lawful table there is nothing to look for.
    const home = game();
    sitDown(home, 10);
    expect(lookRefused(home)).toBe('cards.why.lawful');
    expect(lookOver(home)).toBe(false);
  });

  it('is played through commands, ashore', () => {
    informer(0);
    // Ashore in a junta's back room, by commands (the `backgame` scene).
    const s = playScene('backgame', PINS.banned).state;
    expect(applyCommand(s, { c: 'lookOver' })).toBe(false);
    expect(applyCommand(s, { c: 'raid', answer: 'quiet' })).toBe(false);
    expect(applyCommand(s, { c: 'table', stake: 10 })).toBe(true);
    expect(applyCommand(s, { c: 'lookOver' })).toBe(true);
    expect(applyCommand(s, { c: 'lookOver' })).toBe(false);
    expect(applyCommand(s, { c: 'deal' })).toBe(true);
    expect(s.table!.stage).toBe('raid');
    expect(applyCommand(s, { c: 'raid', answer: 'run' as 'quiet' })).toBe(false);
    expect(applyCommand(s, { c: 'raid', answer: 'quiet' })).toBe(true);
    expect(s.table!.stage).toBe('raided');
    expect(applyCommand(s, { c: 'getUp' })).toBe(true);
  });

  it('has its words', () => {
    for (const k of ['charge.gaming', 'lawSubject.gaming', 'cards.banned', 'cards.bannedHint', 'cards.bannedFound', 'cards.headBack', 'cards.aboutBack', 'cards.raidRisk',
      'cards.raidedToday', 'cards.look', 'cards.looked.informer', 'cards.looked.clean', 'cards.looked.none', 'cards.seat.tell', 'cards.raid', 'cards.raid.informer',
      'cards.raid.quiet', 'cards.raid.bribe', 'cards.raided.quiet', 'cards.raided.bought', 'cards.raided.refused', 'cards.raided.took', 'cards.raided.charge',
      'cards.raided.bribeCharge', 'cards.raided.go', 'cards.why.raided', 'cards.why.lawful', 'cards.why.looked', 'cards.why.noRaid', 'log.cards.raid', 'log.cards.raidTook',
      'log.cards.raidBought', 'log.cards.raidRefused', 'moment.raidBought', 'chron.law.gaming.temperance', 'chron.law.gaming.piety', 'chron.law.gaming.afterRising',
      'chron.law.gaming.revenue', 'chron.law.gaming.repeal']) {
      expect(TEXT[k], k).toBeTruthy();
    }
  });
});
