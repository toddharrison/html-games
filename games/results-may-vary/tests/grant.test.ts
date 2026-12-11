// The grant application's reviewers and the generated applicant (SPEC 4.4, 3.4): the same reference number gives
// the same three and the same name; different numbers vary; every comment is a line in the text table.

import { describe, expect, it } from 'vitest';
import { APPLICANT_FIELD, METHODS } from '../src/content/grant.ts';
import { TEXT } from '../src/content/text/index.ts';
import { reviewsFor } from '../src/sim/grant.ts';
import { applicantName } from '../src/sim/names.ts';

describe('the reviewers (SPEC 4.4)', () => {
  it('the same reference number gives the same reviewers and the same applicant name', () => {
    expect(reviewsFor('482913')).toEqual(reviewsFor('482913'));
    expect(applicantName('482913')).toBe(applicantName('482913'));
  });

  it('three of them: Reviewer 2 a rival in the applicant’s field, with a method of the seven and its comment', () => {
    for (let i = 0; i < 50; i++) {
      const [r1, r2, r3] = reviewsFor(`grant-${i}`);
      expect([r1!.n, r2!.n, r3!.n]).toEqual([1, 2, 3]);
      expect(r2!.field).toBe(APPLICANT_FIELD);
      expect(r1!.field).not.toBe(APPLICANT_FIELD);
      expect(METHODS).toContain(r2!.method);
      expect(r2!.comment).toBe(`papers.reviewer2.${r2!.method}`);
      expect(r1!.method).toBeNull();
      expect(new Set([r1!.name, r2!.name, r3!.name]).size).toBe(3);
      for (const r of [r1!, r2!, r3!]) {
        expect(TEXT[r.comment], r.comment).toBeDefined();
        expect(TEXT[`papers.field.${r.field}`]).toBeDefined();
        expect(TEXT[`papers.title.${r.title}`]).toBeDefined();
      }
    }
  });

  it('different reference numbers vary: methods, comments, and names', () => {
    const all = Array.from({ length: 60 }, (_, i) => reviewsFor(String(100000 + i)));
    expect(new Set(all.map((r) => r[1]!.method)).size).toBeGreaterThan(4);
    expect(new Set(all.map((r) => r[2]!.comment)).size).toBeGreaterThan(1);
    expect(new Set(all.map((r) => r[0]!.name)).size).toBeGreaterThan(40);
    expect(new Set(all.map((_, i) => applicantName(String(100000 + i)))).size).toBeGreaterThan(40);
  });

  it('a generated name is an initial and a surname', () => {
    for (let i = 0; i < 20; i++) expect(applicantName(`n-${i}`)).toMatch(/^[A-Z]\. [A-Z][a-z]+$/);
  });
});
