// The mail (SPEC 7.6, M5+). Item 1: the state, the posts, her name with each, and sacks in the hold's room.
// Item 2: the mail posted by the sector's ties.

import { describe, expect, it } from 'vitest';
import { MAIL } from '../src/content/mail.ts';
import { cargoTons, mailTons } from '../src/sim/course.ts';
import { DAY } from '../src/content/tuning.ts';
import { mailDay, mailRate, moveName, postName, postOf, postOfficeAt, postReach, tieOf } from '../src/sim/mail.ts';
import { hashValue } from '../src/sim/hash.ts';
import type { GameState } from '../src/sim/state.ts';
import { newGame, SCHEMA } from '../src/sim/newGame.ts';
import { portOf } from '../src/sim/port.ts';
import { STREAMS } from '../src/sim/rng.ts';

describe('the mail: state and posts', () => {
  it('a new run has its own stream, schema 14, and nothing of hers in the mail yet', () => {
    const s = newGame('mail-1');
    expect(SCHEMA).toBe(14);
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
    s.ship.mail.push({ job: 1, from: 0, to: 1, n: 5, t: s.time, heard: [] }, { job: 2, from: 0, to: 2, n: 2, t: s.time, heard: [] });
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
    const s = newGame('tour-1');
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
    const s = newGame('tour-1');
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

  it('other ships carry a share each day and nothing waits past stale', () => {
    const s = newGame('mail-8');
    const h = s.mail.reduce((m, x) => (x.n > m.n ? x : m));
    const days = postReach(s.sector).find((r) => r.from === h.from)!.list.find((r) => r.to === h.to)!.days;
    h.n = 1000;
    h.t = s.time - 100 * DAY;
    mailDay(s);
    const after = s.mail.find((x) => x.from === h.from && x.to === h.to)!;
    expect(after.n).toBeLessThan(1000);
    expect(after.n).toBeGreaterThan(800);
    expect(after.t).toBe(s.time - days * MAIL.staleTimes * DAY);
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

