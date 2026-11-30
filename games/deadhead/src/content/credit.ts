// New debt (SPEC 7.3, 20 "new debt"): the creditors a captain can borrow from besides the mortgage's lender,
// by kind, and what each kind asks. Every number here is *(tuning)*, the builder's provisional values (SPEC 20,
// "made while building new debt"): build as written, report the bot's numbers, change only when asked.

/** Who lends (SPEC 7.3): each is a real entity of the sector (an org of that kind, or a private person of note). */
const CREDITOR_KINDS = ['lender', 'company', 'house', 'congregation', 'contact', 'shark', 'band'] as const;
export type CreditorKind = (typeof CREDITOR_KINDS)[number];

/** What is put up (SPEC 7.3): nothing, a share of every job's pay, her own cargo, or a second claim on the ship. */
export type Pledge = 'none' | 'share' | 'cargo' | 'ship';

/** What they want besides money (SPEC 7.3, 7.1): a job of theirs run each month, through the job system. */
export type Favour = 'none' | 'haul' | 'courier' | 'fare' | 'backroom';

interface CreditorTerms {
  /** Interest a month on what is owed, hundredths of a percent. */
  rateBp: number;
  /** Months to pay it back in. */
  months: number;
  /** The most they lend at once. */
  most: number;
  pledge: Pledge;
  favour: Favour;
  /** Her name with lenders (SPEC 7.5's credit, -100 to 100) must be at least this. */
  minName: number;
  /** They won't lend on top of a mortgage in arrears (a missed payment) or under a lien. */
  minds: 'missed' | 'lien' | 'nothing';
  /** Falling behind: the rate goes up this much a missed payment. */
  worseBp: number;
  /** Systems away they lend over (0: hers only; 1: the next as well). */
  reach: number;
}

/** SPEC 7.3 (tuning, provisional): the reputable lend cheaply to the reputable; the rest lend to anyone, dearly. */
export const CREDITORS: Record<CreditorKind, CreditorTerms> = {
  lender: { rateBp: 200, months: 6, most: 8000, pledge: 'ship', favour: 'none', minName: 0, minds: 'missed', worseBp: 100, reach: 1 },
  company: { rateBp: 300, months: 4, most: 6000, pledge: 'share', favour: 'haul', minName: -15, minds: 'lien', worseBp: 150, reach: 0 },
  house: { rateBp: 250, months: 6, most: 10000, pledge: 'ship', favour: 'courier', minName: -25, minds: 'lien', worseBp: 150, reach: 0 },
  congregation: { rateBp: 100, months: 6, most: 3000, pledge: 'none', favour: 'fare', minName: -40, minds: 'nothing', worseBp: 50, reach: 0 },
  /** M5a (SPEC 7.2, 7.3): a contact who trusts her, at steep interest, collected personally; nothing put up, their word against hers. */
  contact: { rateBp: 400, months: 4, most: 3000, pledge: 'none', favour: 'none', minName: -100, minds: 'nothing', worseBp: 200, reach: 0 },
  shark: { rateBp: 600, months: 3, most: 4000, pledge: 'cargo', favour: 'courier', minName: -100, minds: 'nothing', worseBp: 200, reach: 0 },
  band: { rateBp: 800, months: 3, most: 6000, pledge: 'cargo', favour: 'backroom', minName: -100, minds: 'nothing', worseBp: 300, reach: 1 },
};

/** The order the form lists them in: the reputable first. */
export const CREDITOR_ORDER: readonly CreditorKind[] = CREDITOR_KINDS;

/** SPEC 7.3 (tuning): a creditor's head colours its terms (SPEC 5.2.6 traits). Rate and the most as percent changes. */
export const CHARACTER: Record<string, { rate?: number; most?: number; worse?: number }> = {
  greedy: { rate: 30 },
  generous: { rate: -25 },
  shrewd: { most: -20 },
  cautious: { most: -40 },
  reckless: { most: 30 },
  cruel: { worse: 100 },
  pious: { rate: -10 },
  honest: { worse: -50 },
};

/** SPEC 7.3 (tuning): the rest of new debt. */
export const CREDIT = {
  /** A form's sum: what she is short, rounded up to this, at least `least`; at a desk, one of `asks`. */
  roundTo: 100,
  least: 500,
  asks: [1000, 2500, 5000] as const,
  /** The most open at once across every creditor. */
  mostOwed: 20000,
  /** At most this many offers on a form. */
  offers: 4,
  /** A private lender: a living merchant or banker of note, at home in her system, not a concern's head. */
  sharkTrades: ['merchant', 'banker'] as const,
  /** Her name with lenders: each point under 0 adds this to every rate, bp. */
  namePerPointBp: 5,
  /** Her name moves: a loan paid off, a missed payment, a default (three behind), the tow's men unpaid (SPEC 8.7). */
  name: { paidOff: 10, missed: -8, defaulted: -20, tow: -10, mortgageMissed: -5 },
  /** The form's rates option (SPEC 4.5 Terms): a multiplier on every creditor's rate, percent. */
  rates: { kind: 75, usual: 100, hard: 150 } as Record<'kind' | 'usual' | 'hard', number>,
  /** A late fee on what was due, percent, at least `lateLeast`. */
  latePercent: 10,
  lateLeast: 50,
  /** Missed payments: a job demanded from the second; at the third she is in default (collectors: M4). */
  demandAt: 2,
  defaultAt: 3,
  /** A share-pledged loan takes this percent of every job's pay toward it. */
  sharePercent: 15,
  /** A favour refused (their slip left on the board): the rate goes up by this share of the late step, percent. */
  refusedPercent: 50,
  /** The creditor's haul: tons of their goods, at most, and the backroom's load. */
  haulTons: 15,
  backroomTons: 4,
  /** A signed loan's first bill: the next 1st, unless that is closer than this many days (then the one after). */
  graceDays: 10,
};
