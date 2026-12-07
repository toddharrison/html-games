// The event engine's vocabulary (SPEC 14.1): conditions and effects are small tagged records, never
// functions. A new kind is added here and in sim/events.ts once, then used as data.

import type { LineId, PastId, TraitId } from '../crew.ts';
import type { Good } from '../goods.ts';
import type { ComponentId } from '../ships/format.ts';
import type { SKILLS } from '../start.ts';
import type { Offence } from '../law.ts';

export type Where = 'transit' | 'arrival' | 'port' | 'chain';

export type Cond =
  | { k: 'money'; min?: number; max?: number }
  | { k: 'cargoTons'; min?: number; max?: number }
  | { k: 'carrying'; good: Good }
  | { k: 'fuelBelow'; units: number }
  | { k: 'fuelAbove'; units: number }
  | { k: 'rationsBelow'; days: number }
  | { k: 'rationsAbove'; days: number }
  | { k: 'conditionBelow'; part: ComponentId; points: number }
  | { k: 'spares'; min: number }
  | { k: 'flag'; flag: string }
  | { k: 'noFlag'; flag: string }
  | { k: 'missed'; min: number }
  | { k: 'portSize'; min: number }
  | { k: 'fares'; min: number }
  | { k: 'deadhead' }
  | { k: 'trips'; min: number }
  | { k: 'crew'; min: number }
  /** A crew role is owed wages (SPEC 12.4); is on wage or share terms. */
  | { k: 'owed'; role: string }
  | { k: 'terms'; role: string; terms: 'wage' | 'share' }
  | { k: 'docked' }
  /** Comms work (SPEC 8.3); she is adrift (SPEC 8.7). */
  | { k: 'comms' }
  | { k: 'adrift' }
  // M5b (SPEC 14.1 on M5a's vocabulary): where she is (docked, or the system she left): a contact who trusts her
  // this much (under way, anywhere: they call); someone of note she hasn't met; a front; a war anywhere; a strike,
  // plague, or hunger here; wanted here; cargo in a compartment; a former hand ashore here; a wreck in this
  // system she has no word of; the month the place was founded; rumours heard.
  | { k: 'contactHere'; min: number }
  | { k: 'strangerHere' }
  | { k: 'front' }
  | { k: 'war' }
  | { k: 'trouble'; what: 'strike' | 'plague' | 'hunger' }
  | { k: 'wanted' }
  | { k: 'hidden' }
  | { k: 'formerHere' }
  | { k: 'wreckNear' }
  | { k: 'founding' }
  | { k: 'heard'; min: number }
  // M5+ (SPEC 7.6): sacks of mail aboard; goods put in one.
  | { k: 'mail'; min: number }
  | { k: 'mailHidden' }
  // SPEC 6.9.10: she has what that help takes (fuel, a spare, rations, a berth, a tug of her own).
  | { k: 'aid'; what: 'fix' | 'fuel' | 'rations' | 'off' | 'tow' };

export type Effect =
  | { k: 'money'; n: number }
  | { k: 'cargo'; good: Good | 'aboard'; tons: number }
  | { k: 'fuel'; units: number }
  | { k: 'rations'; days: number }
  | { k: 'spares'; n: number }
  | { k: 'condition'; part: ComponentId; points: number }
  | { k: 'hours'; n: number }
  | { k: 'flag'; flag: string }
  | { k: 'unflag'; flag: string }
  | { k: 'log'; key: string }
  | { k: 'chain'; id: string; at: 'now' | 'arrival' | 'transit' }
  | { k: 'fault'; part: ComponentId }
  // Adrift (SPEC 8.7): call a tow at a percent of the fee, wait for a passing ship, buy its fuel.
  | { k: 'tow'; percent: number }
  | { k: 'adriftWait' }
  | { k: 'buyFuel' }
  // Crew (SPEC 12.3, 14.1): a role's mood or loyalty, a bond between two roles, everyone's mood, a hidden
  // part told, leaving at the next port, experience, wages deferred, terms switched, a raise, the captain's name.
  | { k: 'mood'; role: string; n: number }
  | { k: 'loyalty'; role: string; n: number }
  | { k: 'bond'; a: string; b: string; n: number }
  | { k: 'crewMood'; n: number }
  | { k: 'reveal'; role: string }
  | { k: 'leave'; role: string; why: string }
  | { k: 'learn'; role: string; skill: (typeof SKILLS)[number]; hours: number }
  | { k: 'defer'; role: string }
  | { k: 'switch'; role: string }
  | { k: 'raise'; role: string }
  | { k: 'employer'; n: number }
  // M4b: gear found (SPEC 11.6), to the captain or a role; a fight (SPEC 15.1): an event turned violent.
  | { k: 'gear'; kind: string; quality: number; role?: string }
  | { k: 'fight'; foe: 'thugs'; n: number; quality: number; sum: number }
  // M5a: a bad idea moves on (SPEC 7.1); a charge laid here (SPEC 13.3); the captain or a role hurt (SPEC 8.8); a
  // wreck stripped, a share of what she yields and whether her hold's goods too (SPEC 7.1); the job's contact's trust (SPEC 7.2).
  | { k: 'idea'; then: 'next' | 'done' | 'fail' }
  | { k: 'charge'; offence: Offence; on?: 'here' | 'idea' }
  | { k: 'hurt'; n: number; role?: string }
  | { k: 'salvage'; share: number; goods: boolean }
  | { k: 'trust'; n: number }
  // M5b: she hears something (SPEC 14.2), is told a tale (SPEC 14.3), meets the stranger (SPEC 7.2), the contact's
  // trust moves, she has word of the wreck near, or the law here has a tip-off (SPEC 13.4).
  | { k: 'rumour'; via: 'bar' | 'crew' | 'contact'; subject?: 'price' | 'patrol' | 'pirates' | 'wreck' | 'work' | 'politics' }
  | { k: 'story' }
  | { k: 'meet' }
  | { k: 'trustHere'; n: number }
  | { k: 'wreckWord' }
  | { k: 'tip' }
  // M5+ (SPEC 7.6): sacks lost from the biggest bag (ruined, burned, gone over the side); her name with its post.
  | { k: 'sacks'; n: number }
  | { k: 'postName'; n: number }
  // SPEC 6.9.10: what she does about a call for help (sim/distress.ts).
  | { k: 'aid'; what: 'standTo' | 'pass' | 'fixed' | 'notFixed' | 'fuel' | 'rations' | 'off' | 'tow' | 'leave' };

/**
 * Who a role is (SPEC 14.1): the captain, a fare aboard, an official of the port, the lender, a crew member
 * (chosen by the filter), or the one the captain is talking with.
 */
export type CastFrom = 'captain' | 'fare' | 'official' | 'lender' | 'crew' | 'talk';

/** Which crew member may play a role (SPEC 14.1): all that are given must hold. */
export interface CrewFilter {
  trait?: TraitId;
  /** At least 2 in this skill. */
  skill?: (typeof SKILLS)[number];
  past?: readonly PastId[];
  line?: LineId;
  moodBelow?: number;
  moodAbove?: number;
  loyaltyBelow?: number;
  loyaltyAbove?: number;
  /** A bond with an earlier role: friction (-30 or worse) or friends (30 or better). */
  friction?: string;
  friend?: string;
  owed?: boolean;
}

export interface Check {
  skill: (typeof SKILLS)[number];
  /** 0-5 (SPEC 11.2). */
  difficulty: number;
  /** Who rolls: the captain, the best aboard, or a cast role. */
  who: 'captain' | 'best' | string;
  /** A role whose loyalty colours it (SPEC 12.4): +2% for every 10 points over 50, less under. */
  loyalty?: string;
}

export interface EventChoice {
  label: string;
  /** The choice is shown but can't be taken unless these hold. */
  needs?: Cond[];
  check?: Check;
  /** Choosing it crosses this line for anyone aboard who holds it (SPEC 12.2). */
  crosses?: LineId;
  pass: Effect[];
  /** With a check, what a failure does. */
  fail?: Effect[];
}

export interface EventData {
  id: string;
  where: Where;
  when: Cond[];
  cast: { role: string; from: CastFrom; filter?: CrewFilter }[];
  weight: number;
  /** Days before it can come again. */
  cooldown: number;
  once: boolean;
  /** A key into the text table; its slots are the cast's roles and `place`, `good`, `tons`, and the effects' sums. */
  text: string;
  /** M5a: slots whoever fires it fills (a bad idea's people and places, a wreck's), for an event only fired so. */
  given?: readonly string[];
  choices: EventChoice[];
}
