// Her post as it is read off the desk (SPEC 18.6, ui/letter.ts): who a letter is from, what it says, and which
// are notices. Where the letters lie is the layout's (tests/save.test.ts).

import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/content/text/text.ts';
import { postLetter } from '../src/sim/debt.ts';
import { newGame } from '../src/sim/newGame.ts';
import { nameAt } from '../src/sim/sector/tell.ts';
import type { Letter } from '../src/sim/state.ts';
import { isNotice, letterFrom, letterKind, letterText } from '../src/ui/letter.ts';
import { PINS } from '../src/tools/pins.ts';

const letter = (key: string, slots: Record<string, string | number>, from = -1): Letter => ({ t: 0, key, slots, read: true, from });

describe('her post, read (SPEC 18.6)', () => {
  it('a letter is from the lender, a creditor, a postmaster, or someone she knows', () => {
    const s = newGame(PINS.scene);
    const lender = `#o${s.debt.lender}`;
    const name = nameAt(s.sector, lender);
    expect(letterFrom(s, letter('letter.bill', { lender, due: 400 })).toLowerCase()).toBe(name.toLowerCase());
    expect(letterFrom(s, letter('letter.collectors', { lender, due: 400, missed: 2 })).toLowerCase()).toBe(name.toLowerCase());
    expect(letterFrom(s, letter('letter.credit.late', { creditor: lender, due: 90, rate: '3' })).toLowerCase()).toBe(name.toLowerCase());
    expect(letterFrom(s, letter('letter.postcard', { person: '#p0', place: '#l0' }))).toContain(nameAt(s.sector, '#p0'));
    expect(letterFrom(s, letter('letter.contractMissed', { from: '#l0', place: '#l1' }))).toBe(`The postmaster, ${nameAt(s.sector, '#l0')}`);
    // It starts with a capital, as it is typed on the envelope.
    for (const l of [letter('letter.bill', { lender }), letter('letter.contractEnded', { from: '#l0', place: '#l1' })]) expect(letterFrom(s, l).charAt(0)).toBe(letterFrom(s, l).charAt(0).toUpperCase());
  });

  it('says what the letter says, its sums in marks', () => {
    const s = newGame(PINS.scene);
    const text = letterText(s, letter('letter.bill', { lender: `#o${s.debt.lender}`, due: 1250 }));
    expect(text).toContain('1,250 marks');
    expect(text).toContain(nameAt(s.sector, `#o${s.debt.lender}`));
    expect(text).not.toMatch(/[{}#]/);
  });

  it('a lien, a final demand, and a contract lost are notices; a bill is not', () => {
    expect(isNotice(letter('letter.lien', {}))).toBe(true);
    expect(isNotice(letter('letter.credit.default', {}))).toBe(true);
    expect(isNotice(letter('letter.contractEnded', {}))).toBe(true);
    expect(isNotice(letter('letter.bill', {}))).toBe(false);
    expect(isNotice(letter('letter.postcard', {}))).toBe(false);
    expect(letterKind(letter('letter.credit.default', {}))).toBe('credit-default');
    expect(letterKind(letter('letter.lien', {}))).toBe('lien');
  });

  it('every letter there is has its words, and a letter the lender posts is hers on the desk when she is in port', () => {
    for (const k of ['letterFrom.lender', 'letterFrom.creditor', 'letterFrom.person', 'letterFrom.post', 'letter.postedAt', 'letter.byHand', 'letter.keep', 'desk.letter', 'desk.letterSealed']) expect(TEXT[k], k).toBeTruthy();
    const s = newGame(PINS.scene);
    const before = s.post.length;
    postLetter(s, 'letter.bill', { lender: `#o${s.debt.lender}`, due: 400 });
    expect(s.post).toHaveLength(before + 1);
    // Handed to her at the berth (no post office to travel from): picked up at once.
    expect(s.post[before]!.read).toBe(true);
    expect(letterText(s, s.post[before]!)).toContain('400 marks');
  });
});
