// Signs (SPEC 11.3): how each principle, each modifier, and each thing a feed raises shows itself, and what reads
// it. The notebook tallies signs, never principles; a page inks with what its sign belongs to, by the page's role:
// a core's or a pairing's with a principle, a modifier's with a modifier, a feed's with what it raises (two steps
// or more stronger than predicted is amplify's sign on a modifier's page and the amount's on a feed's). Drawing follows the same
// thresholds, so a body is drawn changed exactly where the eye would see it (render/ may read this file).
//
// The instruments of this build are the eye and the scale (SPEC 11.2), and outside the chamber the eye alone (SPEC
// 11.6). A sign neither reads is not written: the trial says no effect was seen. The eye sees a sign only if what it
// shows changed: wounds closed or opened only if harm moved (written with the body's state in words), sparks always,
// minds exchanged only when the two minds' wits differ by 3 or more (else it is the puzzle box's, not built).

import type { QualityId } from './bench.ts';
import type { ModifierId } from './modifiers.ts';
import type { PrincipleId } from './principles.ts';

export const SIGN_IDS = [
  // Principles' signs, in the deck's order.
  'larger',
  'smaller',
  'lighter',
  'heavier',
  'faster',
  'slower',
  'healed',
  'wounded',
  'becameMore',
  'joined',
  'warmer',
  'colder',
  'passedThrough',
  'heldFast',
  'sparked',
  'fellAsleep',
  'lostFromSight',
  'drewEyes',
  'agitated',
  'placid',
  'witsUp',
  'witsDown',
  'loyaltyUp',
  'loyaltyDown',
  'mindsExchanged',
  // Modifiers' signs: what a trial showed that the inked parts don't predict.
  'stronger',
  'weaker',
  'late',
  'touchingToo',
  'kinToo',
  'wallUntouched',
  'subjectUntouched',
  'stayed',
  'woreOff',
  // Feeds' signs (the amount's is `stronger`).
  'woreOffLate',
  'beyondReach',
  'didNotWearOff',
] as const;
export type SignId = (typeof SIGN_IDS)[number];

export interface PrincipleSign {
  sign: SignId;
  /** The least steps at which the eye sees it; null: never (an instrument only). */
  eye: number | null;
  /** The scale reads it (mass, in grams under 10 kg and kilograms above). */
  scale: boolean;
}

const S = (sign: SignId, eye: number | null, scale = false): PrincipleSign => ({ sign, eye, scale });

/** Each principle's sign and what reads it (SPEC 11.3's first table). */
export const PRINCIPLE_SIGNS: Readonly<Record<PrincipleId, PrincipleSign>> = {
  growth: S('larger', 1, true),
  shrink: S('smaller', 1, true),
  lighten: S('lighter', null, true),
  weigh: S('heavier', null, true),
  haste: S('faster', 3),
  slow: S('slower', 3),
  mend: S('healed', 1),
  wither: S('wounded', 1),
  duplicate: S('becameMore', 1),
  fuse: S('joined', 1),
  heat: S('warmer', 3),
  freeze: S('colder', 3),
  phase: S('passedThrough', 1),
  set: S('heldFast', 1),
  spark: S('sparked', 1),
  drain: S('fellAsleep', 1),
  hide: S('lostFromSight', 1),
  beacon: S('drewEyes', 1),
  enrage: S('agitated', 2),
  pacify: S('placid', 2),
  sharpen: S('witsUp', null),
  dull: S('witsDown', null),
  devotion: S('loyaltyUp', null),
  spite: S('loyaltyDown', null),
  // Seen only when the two minds' wits differ by 3 or more (HOOK.swapSeen, sim/hook/effect.ts).
  swap: S('mindsExchanged', 1),
};

/**
 * Each modifier's sign (SPEC 11.3's second table), and when it can be seen in this build: amplify and damp only
 * where the scale reads the core's sign; delay, fix, and fade only with the subject kept in and watched; kin only
 * with others of the subject's kind near (the rack's rats).
 */
export const MODIFIER_SIGNS: Readonly<Record<ModifierId, SignId>> = {
  amplify: 'stronger',
  damp: 'weaker',
  delay: 'late',
  widen: 'touchingToo',
  kin: 'kinToo',
  livingOnly: 'wallUntouched',
  matterOnly: 'subjectUntouched',
  fix: 'stayed',
  fade: 'woreOff',
};

/**
 * The sign of each thing a feed raises (SPEC 11.3's third table), each written only when what was seen can mean
 * nothing else (sim/hook/trial.ts): the amount where the scale reads the principle's sign; how long it holds with the
 * subject watched as the effect wears off; the reach with a body struck beyond what the inked parts reach; whether
 * it lasts with the subject watched past the longest any other feed could hold it.
 */
export const FEED_SIGNS: Readonly<Record<QualityId, SignId>> = {
  amount: 'stronger',
  holds: 'woreOffLate',
  reach: 'beyondReach',
  lasts: 'didNotWearOff',
};

/** Does the eye see this principle's sign at this many steps? */
export function eyeSees(p: PrincipleId, steps: number): boolean {
  const e = PRINCIPLE_SIGNS[p].eye;
  return e !== null && steps >= e;
}
