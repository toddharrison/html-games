// The mail (SPEC 7.6, M5+). Item 1: the state, the posts, her name with each, and sacks in the hold's room.
// Item 2: the mail posted by the sector's ties. Item 3: the post office's counter, carrying mail, and her name.
// Item 4: mail contracts. Item 5: the mail carries the news. Item 6: her own letters as mail.
// Item 7: smuggling in the sacks. Item 8: mail events. Item 9: drawn.

import { describe, expect, it } from 'vitest';
import { MAIL } from '../src/content/mail.ts';
import { cargoTons, mailTons } from '../src/sim/course.ts';
import { DAY } from '../src/content/tuning.ts';
import { contractOffers, counter, endContract, handed, landMail, letterHere, loadMail, mailDay, sackRefused, sealRespected, mailMonth, mailRate, mailRefused, moveName, postName, postOf, postOfficeAt, postReach, sackRoom, signContract, takeMail, tieOf } from '../src/sim/mail.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { settle } from '../src/sim/jobs.ts';
import { byTraffic, carryNews, newsHere, systemDays } from '../src/sim/port.ts';
import { collectPost, postLetter } from '../src/sim/debt.ts';
import { shipClass } from '../src/sim/course.ts';
import { goAshore } from './helpers.ts';
import { GOODS, type Good } from '../src/content/goods.ts';
import { lawAt } from '../src/sim/market.ts';
import { inspectAtBerth } from '../src/sim/inspection.ts';
import { authorityHere } from '../src/sim/law.ts';
import { step } from '../src/sim/step.ts';
import { eventById, fire, choose } from '../src/sim/events.ts';
import { stowage } from '../src/render/cargo.ts';
import { deckKey, shipLook } from '../src/render/deck.ts';
import { layoutDecks } from '../src/render/layout.ts';
import { getPlan } from '../src/sim/plans.ts';
import { hashValue } from '../src/sim/hash.ts';
import type { GameState, Hull } from '../src/sim/state.ts';
import { newGame, SCHEMA } from '../src/sim/newGame.ts';
import { portOf } from '../src/sim/port.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { PINS } from '../src/tools/pins.ts';

describe('the mail: state and posts', () => {
  it('a new run has its own stream, schema 23, and nothing of hers in the mail yet', () => {
    const s = newGame('mail-1');
    expect(SCHEMA).toBe(27);
    expect(STREAMS).toContain('mail');
    expect(s.ship.mail).toEqual([]);
    expect(s.mailContracts).toEqual([]);
    expect(s.postNames).toEqual([]);
    expect(s.tally.earned.mail).toBe(0);
  });

  it('a port\'s post is its government\'s, or a free port\'s own; offices at size 2+', () => {
    const s = newGame('mail-2');
    for (const p of s.sector.places) {
      const post = postOf(s, p.id);
      expect(post).toBe(p.owner >= 0 ? `g${p.owner}` : `p${p.id}`);
      expect(postOfficeAt(s, p.id)).toBe((portOf(s, p.id)?.size ?? 0) >= MAIL.postSize);
    }
  });

  it('her name with a post starts at 0 and is held to -100..100, kept in post order', () => {
    const s = newGame('mail-3');
    expect(postName(s, 'g1')).toBe(0);
    moveName(s, 'g1', 30);
    moveName(s, 'g0', -250);
    moveName(s, 'g1', 90);
    expect(postName(s, 'g1')).toBe(100);
    expect(postName(s, 'g0')).toBe(-100);
    expect(s.postNames.map((x) => x.post)).toEqual(['g0', 'g1']);
  });

  it('sacks take the hold\'s room a ton at a time, a part-ton the whole ton', () => {
    const s = newGame('mail-4');
    const before = cargoTons(s);
    expect(mailTons(0)).toBe(0);
    expect(mailTons(1)).toBe(1);
    expect(mailTons(MAIL.perTon)).toBe(1);
    expect(mailTons(MAIL.perTon + 1)).toBe(2);
    s.ship.mail.push({ job: 1, from: 0, to: 1, n: 5, t: s.time, heard: [], loaded: s.time }, { job: 2, from: 0, to: 2, n: 2, t: s.time, heard: [], loaded: s.time });
    expect(cargoTons(s)).toBe(before + mailTons(7));
  });
});

/** A pair of post offices in reach of each other with different governments, and its route's days. */
function borderPair(s: GameState) {
  for (const { from, list } of postReach(s.sector)) {
    for (const r of list) {
      const a = s.sector.places[from]!;
      const b = s.sector.places[r.to]!;
      if (a.owner >= 0 && b.owner >= 0 && a.owner !== b.owner) return { a: from, b: r.to, days: r.days };
    }
  }
  return null;
}

describe('the mail posted by the sector\'s ties (SPEC 7.6)', () => {
  it('the post offices open with a few days\' mail, sorted by from and to', () => {
    const s = newGame('mail-5');
    expect(s.mail.length).toBeGreaterThan(0);
    const keys = s.mail.map((h) => h.from * 100000 + h.to);
    expect(keys).toEqual([...keys].sort((x, y) => x - y));
  });

  it('none crosses a war; one government posts more than a border does', () => {
    const s = newGame(PINS.border);
    const p = borderPair(s)!;
    const x = s.sector.places[p.a]!.owner;
    const y = s.sector.places[p.b]!.owner;
    const across = mailRate(s, p.a, p.b, p.days, []);
    s.sector.wars.push({ id: 999, a: x, b: y, started: s.year, entry: 0, goal: p.b, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 1, navyB: 1 } as unknown as GameState['sector']['wars'][number]);
    expect(tieOf(s, p.a, p.b)).toBe('war');
    expect(mailRate(s, p.a, p.b, p.days, [])).toBe(0);
    s.sector.wars.pop();
    s.sector.places[p.b]!.owner = x;
    expect(tieOf(s, p.a, p.b)).toBe('same');
    expect(mailRate(s, p.a, p.b, p.days, [])).toBeGreaterThanOrEqual(across);
  });

  it('a front\'s soldiers write home to their capital at twice the rate', () => {
    const s = newGame(PINS.border);
    let checked = 0;
    for (const { from, list } of postReach(s.sector)) {
      const a = s.sector.places[from]!;
      const cap = a.owner >= 0 ? s.sector.polities[a.owner]!.capital : -1;
      const r = list.find((q) => q.to === cap);
      if (!r) continue;
      const calm = mailRate(s, from, cap, r.days, []);
      const war = mailRate(s, from, cap, r.days, [a.system]);
      expect(war).toBeGreaterThanOrEqual(calm * 2 - 1);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('nothing waits past stale; a hull sailing takes the sacks going her way and lands them (SPEC 6.9.6)', () => {
    const s = newGame('mail-8');
    const h = s.mail.reduce((m, x) => (x.n > m.n ? x : m));
    const days = postReach(s.sector).find((r) => r.from === h.from)!.list.find((r) => r.to === h.to)!.days;
    h.n = 1000;
    h.t = s.time - 100 * DAY;
    mailDay(s);
    const after = s.mail.find((x) => x.from === h.from && x.to === h.to)!;
    // Nobody takes a share by the day: it waits for a hull.
    expect(after.n).toBeGreaterThanOrEqual(1000);
    expect(after.t).toBe(s.time - days * MAIL.staleTimes * DAY);
    const hull: Hull = { ...s.fleet[0]!, at: h.from, to: h.to, sacks: [] };
    loadMail(s, hull);
    expect(s.mail.some((x) => x.from === h.from && x.to === h.to)).toBe(false);
    expect(hull.sacks.find((k) => k.to === h.to)!.n).toBe(after.n);
    // Sacks for further on are posted on at the port she lands them.
    const onward = hull.sacks.filter((k) => k.to !== h.to);
    const before = onward.map((k) => s.mail.find((x) => x.from === h.to && x.to === k.to)?.n ?? 0);
    landMail(s, hull, h.to);
    expect(hull.sacks).toEqual([]);
    onward.forEach((k, i) => expect(s.mail.find((x) => x.from === h.to && x.to === k.to)!.n).toBe(before[i]! + k.n));
    expect(s.mail.some((x) => x.from === h.to && x.to === h.to)).toBe(false);
  });

  it('the same seed posts the same mail', () => {
    const a = newGame('mail-9');
    const b = newGame('mail-9');
    for (let d = 0; d < 20; d++) {
      a.time += DAY;
      b.time += DAY;
      mailDay(a);
      mailDay(b);
    }
    expect(hashValue(a.mail)).toBe(hashValue(b.mail));
  });
});

/** A run docked at a post office with a pigeonhole of at least `n` sacks; the pigeonhole's row. */
function atCounter(seed: string, n = 6) {
  const s = newGame(seed);
  goAshore(s);
  const row = counter(s).find((r) => r.n >= n) ?? counter(s)[0]!;
  return { s, row };
}

describe('the post office and carrying mail (SPEC 7.6)', () => {
  it('the counter shows this port\'s pigeonholes, each with its days and pay a sack', () => {
    const { s, row } = atCounter(PINS.post);
    expect(counter(s).every((r) => s.mail.some((h) => h.from === s.ship.docked && h.to === r.to))).toBe(true);
    expect(row.days).toBeGreaterThan(0);
    expect(row.perSack).toBeGreaterThanOrEqual(row.days * MAIL.perSackDay);
  });

  it('taking sacks makes a mail job, puts them in the hold, and empties the pigeonhole by as many', () => {
    const { s, row } = atCounter(PINS.post);
    const tons = cargoTons(s);
    const jobs = s.contracts.length;
    expect(applyCommand(s, { c: 'mail', to: row.to, n: 5 })).toBe(true);
    const j = s.contracts[jobs]!;
    expect(j.kind).toBe('mail');
    expect(j.sacks).toBe(5);
    expect(j.pay).toBe(5 * row.perSack);
    expect(j.penalty).toBe(0);
    expect(s.ship.mail).toEqual([{ job: j.id, from: s.ship.docked, to: row.to, n: 5, t: row.t, heard: s.ship.mail[0]!.heard, loaded: s.time }]);
    expect(cargoTons(s)).toBe(tons + mailTons(5));
    const left = s.mail.find((h) => h.from === s.ship.docked && h.to === row.to)?.n ?? 0;
    expect(left).toBe(row.n - 5);
  });

  it('refuses more than the pigeonhole, more than the hold, nowhere, and when her name is too low', () => {
    const { s, row } = atCounter(PINS.post);
    expect(mailRefused(s, row.to, row.n + 1)).toBe('why.noMail');
    expect(mailRefused(s, row.to, 0)).toBe('why.noMail');
    s.ship.cargo.push({ good: s.ship.cargo[0]?.good ?? 'metals', tons: shipClass(s).hold - cargoTons(s), job: -1, cost: 0 });
    expect(sackRoom(s)).toBe(0);
    expect(mailRefused(s, row.to, 1)).toBe('why.holdFull');
    s.ship.cargo.pop();
    moveName(s, postOf(s, s.ship.docked!), MAIL.name.noSacks - 1);
    expect(mailRefused(s, row.to, 1)).toBe('why.postRefuses');
    s.ship.docked = null;
    expect(mailRefused(s, row.to, 1)).toBe('why.noPost');
  });

  it('the clerk hands a stranger a share of the pile, a good name all of it, and a signed run every sack (Q71)', () => {
    const { s, row } = atCounter(PINS.post, 20);
    const here = s.ship.docked!;
    const post = postOf(s, here);
    const share = (name: number) => Math.max(Math.min(row.n, MAIL.hand.least), Math.floor((row.n * Math.min(100, Math.max(0, MAIL.hand.stranger + MAIL.hand.perPoint * name))) / 100));
    expect(row.n).toBeGreaterThanOrEqual(20);
    expect(row.hand).toBe(share(0));
    expect(row.hand).toBeLessThan(row.n);
    expect(mailRefused(s, row.to, row.hand + 1)).toBe('why.postName');
    // Her share is of the pile as she found it: taking some and asking again gets no more.
    expect(applyCommand(s, { c: 'mail', to: row.to, n: 1 })).toBe(true);
    expect(handed(s, here, row.to)).toBe(share(0) - 1);
    expect(applyCommand(s, { c: 'mail', to: row.to, n: share(0) - 1 })).toBe(true);
    expect(handed(s, here, row.to)).toBe(0);
    expect(mailRefused(s, row.to, 1)).toBe('why.postName');
    // A better name, more of it; a good one, the pile.
    moveName(s, post, 10);
    expect(handed(s, here, row.to)).toBe(share(10) - share(0));
    moveName(s, post, MAIL.name.good - 10);
    expect(handed(s, here, row.to)).toBe(row.n - share(0));
    // A poor name gets a ton's worth and no more; a signed run, every sack whatever her name.
    moveName(s, post, -MAIL.name.good - 10);
    expect(handed(s, here, row.to)).toBe(Math.max(0, MAIL.hand.least - share(0)));
    s.mailContracts.push({ id: s.nextId++, post, from: row.to, to: here, retainer: MAIL.contract.retainer, since: s.time, out: false, back: false, missed: 0 });
    expect(handed(s, here, row.to)).toBe(row.n - share(0));
  });

  it('delivered on time: full pay and her name up; late: part pay and down; lost: nothing and down more', () => {
    const cases: { how: 'on' | 'late' | 'lost'; pay: (p: number) => number; name: number }[] = [
      { how: 'on', pay: (p) => p, name: MAIL.name.onTime },
      { how: 'late', pay: (p) => Math.floor((p * MAIL.latePercent) / 100), name: MAIL.name.late },
      { how: 'lost', pay: () => 0, name: MAIL.name.lost },
    ];
    for (const c of cases) {
      const { s, row } = atCounter(PINS.post);
      const from = s.ship.docked!;
      expect(takeMail(s, row.to, 3)).toBe(true);
      const j = s.contracts[s.contracts.length - 1]!;
      const money = s.money;
      if (c.how === 'late') s.time = j.deadline + DAY;
      if (c.how === 'lost') s.ship.mail = [];
      s.ship.docked = row.to;
      settle(s, j);
      expect(s.money - money, c.how).toBe(c.pay(j.pay));
      expect(postName(s, postOf(s, from)), c.how).toBe(c.name);
      expect(s.ship.mail).toEqual([]);
      expect(s.contracts.some((x) => x.id === j.id)).toBe(false);
      expect(s.tally.earned.mail).toBe(c.pay(j.pay));
    }
  });
});

/** A run ashore at a size 3+ office with an offer; the offer's port. */
function atPostmaster() {
  for (const seed of [PINS.post, 'mail-c1', 'mail-c2', 'mail-c3']) {
    const s = newGame(seed);
    goAshore(s);
    const o = contractOffers(s)[0];
    if (o) return { s, to: o.to, from: s.ship.docked! };
  }
  throw new Error('no postmaster with an offer');
}

/** Deliver a mail job from `from` to `to` by hand: take a sack there, and settle it at the far end. */
function carry(s: GameState, from: number, to: number) {
  const h = s.mail.find((x) => x.from === from && x.to === to) ?? (s.mail.push({ from, to, n: 1, t: s.time }), s.mail[s.mail.length - 1]!);
  if (!h.n) h.n = 1;
  s.ship.docked = from;
  expect(takeMail(s, to, 1)).toBe(true);
  s.ship.docked = to;
  settle(s, s.contracts[s.contracts.length - 1]!);
}

describe('mail contracts (SPEC 7.6)', () => {
  it('a size 3+ postmaster offers the steadiest pairs, none to a poor name, at most two held', () => {
    const { s, to, from } = atPostmaster();
    expect((portOf(s, from)?.size ?? 0) >= MAIL.contract.size).toBe(true);
    const offers = contractOffers(s);
    expect(offers.length).toBeLessThanOrEqual(MAIL.contract.offers);
    expect(offers.map((o) => o.rate)).toEqual([...offers.map((o) => o.rate)].sort((a, b) => b - a));
    expect(applyCommand(s, { c: 'mailContract', to })).toBe(true);
    expect(s.mailContracts).toHaveLength(1);
    expect(contractOffers(s).some((o) => o.to === to)).toBe(false);
    moveName(s, postOf(s, from), MAIL.name.noContract - 10);
    expect(contractOffers(s)).toEqual([]);
    moveName(s, postOf(s, from), 50);
    s.mailContracts.push({ ...s.mailContracts[0]!, id: 9999, to: -1 });
    expect(contractOffers(s)).toEqual([]);
  });

  it('carried both ways in a month pays the retainer on the 1st; the first short month is waived', () => {
    const { s, to, from } = atPostmaster();
    expect(signContract(s, to)).toBe(true);
    const c = s.mailContracts[0]!;
    mailMonth(s);
    expect(c.missed).toBe(0);
    s.time += MAIL.contract.firstDays * DAY;
    carry(s, from, to);
    carry(s, to, from);
    expect(c.out && c.back).toBe(true);
    const money = s.money;
    mailMonth(s);
    expect(s.money - money).toBe(MAIL.contract.retainer);
    expect(c.out || c.back).toBe(false);
  });

  it('a month missed brings a letter; two end it and her name falls', () => {
    const { s, to, from } = atPostmaster();
    expect(signContract(s, to)).toBe(true);
    s.time += MAIL.contract.firstDays * DAY;
    const name = postName(s, postOf(s, from));
    const letters = s.post.length;
    mailMonth(s);
    expect(s.mailContracts[0]!.missed).toBe(1);
    expect(s.post.slice(letters).map((l) => l.key)).toEqual(['letter.contractMissed']);
    mailMonth(s);
    expect(s.mailContracts).toEqual([]);
    expect(s.post[s.post.length - 1]!.key).toBe('letter.contractEnded');
    expect(postName(s, postOf(s, from))).toBe(name + MAIL.name.lost);
  });

  it('she can give a run up, at a small cost to her name', () => {
    const { s, to, from } = atPostmaster();
    expect(signContract(s, to)).toBe(true);
    expect(endContract(s, s.mailContracts[0]!.id)).toBe(true);
    expect(s.mailContracts).toEqual([]);
    expect(postName(s, postOf(s, from))).toBe(MAIL.name.late);
  });
});

describe('the mail carries the news (SPEC 7.6)', () => {
  /** Docked and ashore with a pigeonhole to a port more than a day off; fresh news of note where she is. */
  function setUp() {
    const { s } = atCounter(PINS.post);
    const here = s.ship.docked!;
    const sys = s.sector.places[here]!.system;
    const far = postReach(s.sector).find((r) => r.from === here)!.list.find((r) => s.sector.places[r.to]!.system !== sys)!;
    if (!s.mail.some((h) => h.from === here && h.to === far.to)) s.mail.push({ from: here, to: far.to, n: 4, t: s.time });
    const row = { to: far.to };
    const entry = s.sector.chronicle.findIndex((e, i) => e.fame >= 2 && !s.news.some((n) => n.entry === i));
    s.news.push({ entry, system: s.sector.places[here]!.system, t: s.time });
    return { s, here, to: row.to, entry };
  }

  it('sacks keep what their office had heard that the far end hadn\'t', () => {
    const { s, here, to, entry } = setUp();
    expect(newsHere(s, here)).toContain(entry);
    expect(newsHere(s, to)).not.toContain(entry);
    expect(takeMail(s, to, 1)).toBe(true);
    expect(s.ship.mail[0]!.heard).toContain(entry);
    expect(s.ship.mail[0]!.heard.every((e) => !newsHere(s, to).includes(e))).toBe(true);
  });

  it('delivered ahead of traffic, the port hears it from her; the log and the board say so', () => {
    const { s, to, entry } = setUp();
    expect(takeMail(s, to, 1)).toBe(true);
    const j = s.contracts[s.contracts.length - 1]!;
    s.time += DAY / 2;
    s.ship.docked = to;
    settle(s, j);
    const n = s.news.find((x) => x.entry === entry)!;
    expect(newsHere(s, to)).toContain(entry);
    expect(n.brought).toEqual([to]);
    expect(byTraffic(s, n, to)).toBe(false);
    expect(s.log.some((l) => l.key === 'log.newsBrought')).toBe(true);
    expect(s.flags).toContain(`news:${entry}`);
  });

  it('news the far end already had by traffic isn\'t brought', () => {
    const { s, to, entry } = setUp();
    expect(takeMail(s, to, 1)).toBe(true);
    const j = s.contracts[s.contracts.length - 1]!;
    s.time += 60 * DAY;
    // A hull that left after it happened got there first (SPEC 6.9.6).
    carryNews(s, s.ship.docked!, s.time - 30 * DAY, to, s.time - 10 * DAY);
    s.ship.docked = to;
    settle(s, j);
    expect(s.news.find((x) => x.entry === entry)!.brought).toBeUndefined();
    expect(s.log.some((l) => l.key === 'log.newsBrought')).toBe(false);
  });
});

describe('her own letters travel as mail (SPEC 7.6)', () => {
  /** Ashore at the start, and a post office in another system in reach, with its traffic days. */
  function setUp() {
    const { s } = atCounter(PINS.post);
    const here = s.ship.docked!;
    const sys = s.sector.places[here]!.system;
    const far = postReach(s.sector).find((r) => r.from === here)!.list.find((r) => s.sector.places[r.to]!.system !== sys)!;
    const days = systemDays(s, s.sector.places[far.to]!.system, sys);
    return { s, here, far: far.to, days };
  }

  it('handed to her, or posted where she is, it is brought at once', () => {
    const { s, here } = setUp();
    postLetter(s, 'letter.postcard', {});
    postLetter(s, 'letter.postcard', {}, here);
    expect(s.post.slice(-2).every((l) => l.read)).toBe(true);
  });

  it('posted far off, it waits until traffic could have brought it, then she picks it up here', () => {
    const { s, far, days } = setUp();
    expect(days).toBeGreaterThan(0);
    postLetter(s, 'letter.postcard', {}, far);
    const l = s.post[s.post.length - 1]!;
    expect(l.read).toBe(false);
    collectPost(s);
    expect(l.read).toBe(false);
    s.time += days * DAY;
    expect(letterHere(s, l, s.ship.docked!)).toBe(true);
    collectPost(s);
    expect(l.read).toBe(true);
  });

  it('a letter posted before her sacks came aboard rides with them, ahead of traffic', () => {
    const { s, here, far } = setUp();
    postLetter(s, 'letter.postcard', {}, here === far ? -1 : here);
    s.ship.docked = far;
    postLetter(s, 'letter.postcard', {}, here);
    const l = s.post[s.post.length - 1]!;
    expect(l.read).toBe(false);
    s.ship.docked = here;
    if (!s.mail.some((h) => h.from === here && h.to === far)) s.mail.push({ from: here, to: far, n: 2, t: s.time });
    expect(takeMail(s, far, 1)).toBe(true);
    const j = s.contracts[s.contracts.length - 1]!;
    s.ship.docked = far;
    settle(s, j);
    expect(l.brought).toEqual([far]);
    collectPost(s);
    expect(l.read).toBe(true);
  });
});

describe('smuggling in the sacks (SPEC 7.6)', () => {
  /** Ashore at a government's port that bans a good, its back room found, a ton of that good and a sack aboard. */
  function atFence(seed: string) {
    const s = newGame(seed);
    goAshore(s);
    for (const p of s.sector.ports) {
      if (s.sector.places[p.place]!.owner < 0 || p.authority !== 'government') continue;
      const good = GOODS.find((g) => lawAt(s, p.place, g) === 'banned');
      if (!good) continue;
      s.ship.docked = p.place;
      s.ship.dockedAt = s.time;
      s.law.rooms.push(p.place);
      s.ship.cargo.push({ good, tons: 2, job: -1, cost: 500, dark: true });
      s.ship.mail.push({ job: 777, from: p.place, to: p.place, n: 3, t: s.time, heard: [], loaded: s.time });
      s.money = 10_000;
      return { s, place: p.place, good: good as Good };
    }
    throw new Error('no port that bans anything');
  }

  it('a government of a seal-keeping kind, strict enough at most, passes sealed mail; others and free ports don\'t', () => {
    const { s, place } = atFence('sack-1');
    const owner = s.sector.places[place]!.owner;
    const g = s.sector.governments.find((x) => x.polity === owner)!;
    s.sector.polities[owner]!.kind = 'federation';
    g.strictness.value = MAIL.seal.strictness;
    expect(sealRespected(s, place)).toBe(true);
    g.strictness.value = MAIL.seal.strictness + 1;
    expect(sealRespected(s, place)).toBe(false);
    g.strictness.value = 0;
    s.sector.polities[owner]!.kind = 'junta';
    expect(sealRespected(s, place)).toBe(false);
    s.sector.places[place]!.owner = -1;
    expect(sealRespected(s, place)).toBe(false);
  });

  it('the fence puts a ton of her own in a sack for a fee; not two, not without sacks or a back room', () => {
    const { s, good } = atFence('sack-2');
    expect(sackRefused(s, good, 2)).toBe('why.badSum');
    s.ship.cargo.push({ good: 'livestock', tons: 1, job: -1, cost: 80 });
    expect(sackRefused(s, 'livestock', 1)).toBe('why.wontSack');
    s.ship.cargo.pop();
    const money = s.money;
    expect(applyCommand(s, { c: 'sack', good, tons: 1 })).toBe(true);
    expect(s.money).toBe(money - Math.max(MAIL.smuggle.feeLeast, Math.ceil((500 * MAIL.smuggle.feePercent) / 100)));
    expect(s.ship.mail[0]!.hidden).toEqual({ good, tons: 1, cost: 500 });
    expect(s.ship.cargo.find((l) => l.good === good)!.tons).toBe(1);
    expect(sackRefused(s, good, 1)).toBe('why.noSacks');
    s.law.rooms = [];
    expect(sackRefused(s, good, 1)).toBe('why.noBackRoom');
  });

  /** Inspect at the berth (complying, declaring nothing) until the inspectors leave. */
  function inspect(s: GameState) {
    inspectAtBerth(s, true);
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    for (let n = 0; n < 30000 && s.law.inspection; n++) step(s);
  }

  it('where the seal isn\'t kept, a sack may be opened: tampering, the good seized, her name with the post gone', () => {
    let opened = 0;
    for (let k = 0; k < 12 && !opened; k++) {
      const { s, place, good } = atFence(`sack-open-${k}`);
      s.sector.polities[s.sector.places[place]!.owner]!.kind = 'junta';
      authorityHere(s)!.strictness.value = 5;
      s.ship.cargo = s.ship.cargo.filter((l) => l.good !== good);
      s.ship.mail[0]!.hidden = { good, tons: 1, cost: 500 };
      inspect(s);
      if (!s.ship.mail[0]!.opened) continue;
      opened++;
      expect(s.ship.mail[0]!.hidden).toBeUndefined();
      expect(postName(s, postOf(s, place))).toBe(-100);
      expect(s.law.notice!.found.some((f) => f.good === good)).toBe(true);
      expect(s.sheets.some((sh) => sh.charges.some((c) => c.offence === 'tampering'))).toBe(true);
    }
    expect(opened).toBeGreaterThan(0);
  });

  it('where the seal is kept, sealed mail is never opened', () => {
    for (let k = 0; k < 6; k++) {
      const { s, place, good } = atFence(`sack-seal-${k}`);
      s.sector.polities[s.sector.places[place]!.owner]!.kind = 'federation';
      authorityHere(s)!.strictness.value = 0;
      s.ship.cargo = s.ship.cargo.filter((l) => l.good !== good);
      s.ship.mail[0]!.hidden = { good, tons: 1, cost: 500 };
      inspect(s);
      expect(s.ship.mail[0]!.hidden).toEqual({ good, tons: 1, cost: 500 });
    }
  });

  it('delivered, the sacks give up what the fence put in them', () => {
    const { s, good } = atFence('sack-3');
    s.ship.cargo = s.ship.cargo.filter((l) => l.good !== good);
    s.ship.mail[0]!.hidden = { good, tons: 1, cost: 500 };
    s.contracts.push({ id: 777, kind: 'mail', giver: '', from: s.ship.docked!, to: s.ship.docked!, good: null, tons: 0, pay: 10, penalty: 0, deadline: s.time + DAY, expires: s.time, who: '', sacks: 3 });
    settle(s, s.contracts[s.contracts.length - 1]!);
    expect(s.ship.cargo.find((l) => l.good === good)).toMatchObject({ tons: 1, job: -1, dark: true });
  });
});

describe('mail events (SPEC 7.6, 14.1)', () => {
  it('a split sack left lies loses a sack from the biggest bag, and her name with its post', () => {
    const { s, row } = atCounter(PINS.post);
    const from = s.ship.docked!;
    expect(takeMail(s, row.to, 5)).toBe(true);
    fire(s, eventById('mail.split')!);
    expect(choose(s, 1)).toBe(true);
    expect(s.ship.mail[0]!.n).toBe(4);
    expect(postName(s, postOf(s, from))).toBe(-2);
  });

  it('a job pays for the sacks that got there; all lost, it settles as lost', () => {
    const { s, row } = atCounter(PINS.post);
    expect(takeMail(s, row.to, 4)).toBe(true);
    const j = s.contracts[s.contracts.length - 1]!;
    s.ship.mail[0]!.n = 2;
    const money = s.money;
    s.ship.docked = row.to;
    settle(s, j);
    expect(s.money - money).toBe(Math.floor(j.pay / 2));
    const t2 = atCounter(PINS.post);
    expect(takeMail(t2.s, t2.row.to, 1)).toBe(true);
    fire(t2.s, eventById('mail.split')!);
    t2.s.ship.mail[0]!.n = 1;
    expect(choose(t2.s, 1)).toBe(true);
    expect(t2.s.ship.mail).toEqual([]);
  });
});

describe('the mail drawn (SPEC 7.6, 8.2)', () => {
  it('the ship\'s look has the mail by its post\'s government, a quarter ton a sack', () => {
    const { s, row } = atCounter(PINS.post);
    const owner = s.sector.places[s.ship.docked!]!.owner;
    expect(shipLook(s).mail).toEqual([]);
    expect(takeMail(s, row.to, 6)).toBe(true);
    expect(shipLook(s).mail).toEqual([{ post: owner, tons: 6 / MAIL.perTon }]);
  });

  it('sacks stand on the bays after the cargo, banded by their post; the still layer redraws for them', () => {
    const plan = getPlan('dray');
    const m = stowage(plan, [{ good: 'ore', tons: 30 }], 60, [{ post: 2, tons: 3 }]);
    const all = [...m.values()].flat();
    expect(all.filter((q) => q === 'ore').length).toBeGreaterThan(0);
    expect(all.filter((q) => q === 'mail:2').length).toBeGreaterThan(0);
    const { s, row } = atCounter(PINS.post);
    const layout = layoutDecks(plan, 1200, 700);
    const key = deckKey(s, layout);
    expect(takeMail(s, row.to, 2)).toBe(true);
    expect(deckKey(s, layout)).not.toBe(key);
  });
});

