// Generated names (SPEC 3.4): an initial and a two-syllable surname from content/names.ts, checked against the deny
// list (content/deny.ts) as a name. The applicant's is rolled on the `names` stream; others (the reviewers) on the
// stream their system rolls.

import { pick, type RngState } from '@html-games/core';
import { denied } from '../content/deny.ts';
import { INITIALS, SURNAME_HEADS, SURNAME_TAILS } from '../content/names.ts';
import { say } from '../content/text/index.ts';
import { streamsFor } from './rng.ts';

/** Tries before giving up on the tables and using the stand-in (never reached with the tables as they are). */
const TRIES = 20;

/** A person's name ("E. Lundmere"), rolled on `r`, never one the deny list names. */
export function personName(r: RngState): string {
  for (let i = 0; i < TRIES; i++) {
    const name = `${pick(r, INITIALS)}. ${pick(r, SURNAME_HEADS)}${pick(r, SURNAME_TAILS)}`;
    if (!denied(name, true)) return name;
  }
  return say('core.name.standIn');
}

/** The applicant's name when the form's is left blank: the same for the same reference number. */
export function applicantName(seed: string): string {
  return personName(streamsFor(seed).names);
}
