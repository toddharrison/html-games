// The mail (SPEC 7.6, M5+). Item 1: the state, the posts, her name with each, and sacks in the hold's room.

import { describe, expect, it } from 'vitest';
import { MAIL } from '../src/content/mail.ts';
import { cargoTons, mailTons } from '../src/sim/course.ts';
import { moveName, postName, postOf, postOfficeAt } from '../src/sim/mail.ts';
import { newGame, SCHEMA } from '../src/sim/newGame.ts';
import { portOf } from '../src/sim/port.ts';
import { STREAMS } from '../src/sim/rng.ts';

describe('the mail: state and posts', () => {
  it('a new run has no mail yet, its own stream, and schema 14', () => {
    const s = newGame('mail-1');
    expect(SCHEMA).toBe(14);
    expect(STREAMS).toContain('mail');
    expect(s.mail).toEqual([]);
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
