// The grant application's reviewers (SPEC 4.4): three, each with a generated name, a title, a field, and a
// comment, all rolled on the `grant` stream, so the same reference number always gives the same three. Reviewer 1
// reads the methods; Reviewer 2 is a rival in the applicant's own field, with a method from the seven (SPEC 15.3
// makes the rest of them later); Reviewer 3 writes one line.

import { pick } from '@html-games/core';
import { APPLICANT_FIELD, FIELDS, METHODS, REVIEWER1, REVIEWER3, TITLES, type FieldId, type MethodId, type TitleId } from '../content/grant.ts';
import { personName } from './names.ts';
import { streamsFor } from './rng.ts';

export interface Review {
  n: 1 | 2 | 3;
  title: TitleId;
  name: string;
  field: FieldId;
  /** The comment's text key. */
  comment: string;
  /** Reviewer 2's method; null for the others. */
  method: MethodId | null;
}

/** The three reviewers for a reference number. */
export function reviewsFor(seed: string): Review[] {
  const r = streamsFor(seed).grant;
  const names: string[] = [];
  /** A name none of the others has. */
  const fresh = () => {
    let name = personName(r);
    for (let i = 0; i < 10 && names.includes(name); i++) name = personName(r);
    names.push(name);
    return name;
  };
  const others = FIELDS.filter((f) => f !== APPLICANT_FIELD);
  const method = pick(r, METHODS);
  return [
    { n: 1, title: pick(r, TITLES), name: fresh(), field: pick(r, others), comment: `papers.reviewer1.${pick(r, REVIEWER1)}`, method: null },
    { n: 2, title: pick(r, TITLES), name: fresh(), field: APPLICANT_FIELD, comment: `papers.reviewer2.${method}`, method },
    { n: 3, title: pick(r, TITLES), name: fresh(), field: pick(r, others), comment: `papers.reviewer3.${pick(r, REVIEWER3)}`, method: null },
  ];
}
