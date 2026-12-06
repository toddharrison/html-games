// The bar's people (SPEC 7.2; the user, 2026-12-05): those who know each other at one table; a drink stood for
// someone, which may or may not work; an hour passed with them, as with a shipmate, which tells her what they
// are like a little at a time.

import { describe, expect, it } from 'vitest';
import { TRUST } from '../src/content/living.ts';
import { TEXT } from '../src/content/text/text.ts';
import { DAY } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { goAshore } from './helpers.ts';
import { barTables, chatRefused, contactOf, drinkChance, meet, natureKnown, nextTold, opensUp, peopleHere, standCost, standRefused, tableOf } from '../src/sim/trust.ts';

/** A game docked at a port with at least `n` people of note at its bar, none of them known to her, none tied to another. */
function atBar(seed: string, n = 2): { s: GameState; who: number[] } {
  const s = newGame(seed);
  goAshore(s);
  const port = s.sector.ports.map((p) => p.place).find((place) => peopleHere(s, place).length >= n);
  if (port === undefined) throw new Error('no port with enough people of note');
  s.ship.docked = port;
  s.ship.dockedAt = s.time;
  s.flight = null;
  s.contacts = [];
  const who = peopleHere(s, port);
  for (const p of s.sector.people) {
    if (!who.includes(p.id)) continue;
    p.friends = [];
    p.rivals = [];
    p.parents = [];
    p.children = [];
    p.spouse = -1;
    p.traits = [];
  }
  s.money = 1000;
  return { s, who };
}

// Each test makes a game (a second or two here; the CI runner is up to five times slower): a minute each.
describe('the bar\'s tables (SPEC 7.2)', { timeout: 60_000 }, () => {
  it('everyone here sits at one table and no more; those who know each other share one, rivals don\'t', () => {
    const { s, who } = atBar('bar-tables', 3);
    const here = s.ship.docked!;
    expect(barTables(s, here)).toEqual(who.map((n) => [n]));
    const [a, b, c] = who as [number, number, number];
    s.sector.people[b]!.friends = [a];
    expect(barTables(s, here)[0]).toEqual([a, b]);
    expect(tableOf(s, b)).toEqual([a, b]);
    // A friend of both joins the two tables into one party.
    s.sector.people[b]!.friends = [];
    s.sector.people[c]!.friends = [a, b];
    expect(barTables(s, here)[0]).toEqual([a, b, c]);
    expect(barTables(s, here).flat().sort((x, y) => x - y)).toEqual(who);
    // A grudge keeps them apart whatever else.
    s.sector.people[c]!.friends = [a];
    s.sector.people[a]!.rivals = [{ who: c, entry: 0 }];
    expect(tableOf(s, c)).toEqual([c]);
  });
});

describe('a drink stood for someone (SPEC 7.2)', { timeout: 60_000 }, () => {
  it('meets a stranger, costs its price, once a day each; it warms them or it doesn\'t', () => {
    const { s, who } = atBar('bar-drink');
    const [a] = who as [number];
    const n = TRUST.drink as Omit<typeof TRUST.drink, 'least' | 'most'> & { least: number; most: number };
    const was = { least: n.least, most: n.most };
    try {
      n.least = n.most = 100;
      expect(standRefused(s, a)).toBeNull();
      expect(applyCommand(s, { c: 'stand', who: a })).toBe(true);
      expect(s.money).toBe(1000 - n.cost);
      const c = contactOf(s, a)!;
      expect(c).toMatchObject({ how: 'bar', trust: TRUST.start.bar + n.warm, drank: s.time });
      expect(s.log.at(-1)!.key).toBe('log.contact.drinkTaken');
      expect(standRefused(s, a)).toBe('contact.why.drank');
      expect(applyCommand(s, { c: 'stand', who: a })).toBe(false);
      // A day on, another; and it never takes them past its cap.
      s.time += DAY;
      c.trust = n.cap - 1;
      expect(applyCommand(s, { c: 'stand', who: a })).toBe(true);
      expect(c.trust).toBe(n.cap);
      s.time += DAY;
      expect(applyCommand(s, { c: 'stand', who: a })).toBe(true);
      expect(c.trust).toBe(n.cap);
      // It doesn't work: the money is gone all the same.
      n.least = n.most = 0;
      s.time += DAY;
      c.trust = 20;
      expect(applyCommand(s, { c: 'stand', who: a })).toBe(true);
      expect(c.trust).toBe(20);
      expect(s.log.at(-1)!.key).toBe('log.contact.drinkNothing');
      expect(s.money).toBe(1000 - 4 * n.cost);
    } finally {
      Object.assign(n, was);
    }
  });

  it('their nature moves the odds: the open-handed are glad of it, the proud aren\'t bought, the pious don\'t drink and may take it amiss', () => {
    const { s, who } = atBar('bar-nature');
    const [a, b] = who as [number, number];
    const base = drinkChance(s, a);
    s.sector.people[a]!.traits = ['generous'];
    expect(drinkChance(s, a)).toBe(base + TRUST.drink.nature.generous!);
    s.sector.people[a]!.traits = ['proud'];
    expect(drinkChance(s, a)).toBeLessThan(base);
    s.sector.people[b]!.traits = ['pious'];
    expect(drinkChance(s, b)).toBe(0);
    meet(s, b, 'bar');
    const c = contactOf(s, b)!;
    c.trust = 30;
    expect(applyCommand(s, { c: 'stand', who: b })).toBe(true);
    expect(c.trust).toBe(30 + TRUST.drink.amiss);
    expect(s.log.at(-1)!.key).toBe('log.contact.drinkPious');
  });

  it('a round for a table is a drink a head, for everyone at it she hasn\'t bought for today', () => {
    const { s, who } = atBar('bar-round', 3);
    const [a, b, c] = who as [number, number, number];
    s.sector.people[b]!.friends = [a];
    s.sector.people[c]!.friends = [a];
    expect(standCost(s, a, true)).toBe(3 * TRUST.drink.cost);
    expect(applyCommand(s, { c: 'stand', who: b })).toBe(true);
    expect(standCost(s, a, true)).toBe(2 * TRUST.drink.cost);
    const money = s.money;
    expect(applyCommand(s, { c: 'stand', who: a, table: true })).toBe(true);
    expect(s.money).toBe(money - 2 * TRUST.drink.cost);
    for (const n of [a, b, c]) expect(contactOf(s, n)?.drank).toBe(s.time);
    expect(standRefused(s, a, true)).toBe('contact.why.drank');
    s.money = 0;
    s.time += DAY;
    expect(standRefused(s, a, true)).toBe('why.short');
  });

  it('a stranger met at a table where someone already thinks well of her starts warmer', () => {
    const { s, who } = atBar('bar-vouch');
    const [a, b] = who as [number, number];
    s.sector.people[b]!.friends = [a];
    meet(s, a, 'bar')!.trust = TRUST.vouchAt;
    expect(meet(s, b, 'bar')!.trust).toBe(TRUST.start.bar + TRUST.vouched);
  });
});

describe('an hour passed with someone (SPEC 7.2)', { timeout: 60_000 }, () => {
  it('takes the hour, once a day each, and warms them a little, never past fair company', () => {
    const { s, who } = atBar('bar-chat');
    const [a] = who as [number];
    expect(chatRefused(s, a)).toBeNull();
    expect(applyCommand(s, { c: 'chat', who: a })).toBe(true);
    const c = contactOf(s, a)!;
    expect(c).toMatchObject({ how: 'bar', trust: TRUST.start.bar + TRUST.chat.warm, chatted: s.time });
    expect(s.wait).not.toBeNull();
    s.wait = null;
    expect(chatRefused(s, a)).toBe('contact.why.chatted');
    s.time += DAY;
    c.trust = TRUST.chat.cap;
    expect(applyCommand(s, { c: 'chat', who: a })).toBe(true);
    expect(c.trust).toBe(TRUST.chat.cap);
  });

  it('tells her what they are like and something of their life, turn about, as far as they know her', () => {
    const { s, who } = atBar('bar-told');
    const [a] = who as [number];
    s.sector.people[a]!.traits = ['shrewd', 'generous'];
    const c = meet(s, a, 'bar')!;
    c.trust = 0;
    expect(opensUp(c)).toBe(true);
    expect(nextTold(s, c)).toEqual({ trait: 'shrewd' });
    expect(applyCommand(s, { c: 'chat', who: a })).toBe(true);
    expect(natureKnown(s, c)).toEqual(['shrewd']);
    expect(c.told).toBe(1);
    expect(s.log.at(-2)!.key).toBe('log.contact.chatNature');
    // No more than that until they know her better.
    s.wait = null;
    s.time += DAY;
    c.trust = TRUST.chat.per - 2;
    expect(opensUp(c)).toBe(false);
    expect(applyCommand(s, { c: 'chat', who: a })).toBe(true);
    expect(c.told).toBe(1);
    expect(s.log.at(-2)!.key).toBe('log.contact.chatNotYet');
    // Trusted further, the next thing: a piece of their life if there is one she doesn't know, else the next trait.
    s.wait = null;
    s.time += DAY;
    c.trust = TRUST.chat.per * 3;
    const next = nextTold(s, c)!;
    const learned = s.learned.length;
    expect(applyCommand(s, { c: 'chat', who: a })).toBe(true);
    expect(c.told).toBe(2);
    if (next.entry !== undefined) {
      expect(s.learned.length).toBe(learned + 1);
      expect(s.learned).toContain(next.entry);
    } else expect(natureKnown(s, c)).toEqual(['shrewd', 'generous']);
  });

  it('has its words', () => {
    for (const k of ['bar.sitDown', 'bar.getUp', 'bar.sit', 'bar.sitAgain', 'bar.stand', 'bar.chat', 'bar.party', 'bar.round', 'bar.tableStranger', 'bar.strangerNote', 'bar.nature', 'contact.why.drank', 'contact.why.chatted',
      'log.contact.drinkTaken', 'log.contact.drinkNothing', 'log.contact.drinkAmiss', 'log.contact.drinkPious', 'log.contact.chatNature', 'log.contact.chatLife', 'log.contact.chatNotYet', 'log.contact.chatNothing'])
      expect(TEXT[k], k).toBeTruthy();
    for (const t of ['ambitious', 'cautious', 'cruel', 'generous', 'greedy', 'honest', 'pious', 'proud', 'reckless', 'shrewd', 'stubborn', 'warlike', 'peaceable', 'loyal', 'vain', 'brave']) expect(TEXT[`nature.${t}`], t).toBeTruthy();
  });
});
