// Contacts and trust (SPEC 7.2, M5a). A contact is one of the sector's living people of note, at home at a
// port, whose trade makes them someone a captain deals with (content/living.ts CONTACT_KINDS): so each has a
// past, kin, friends, and grudges of their own in the chronicle. She meets them through her background (the
// first contact, SPEC 11.4), an introduction from another contact (the chronicle's friends and kin), or by
// sitting down with them at the bar. Trust (0-100) rises with their jobs done and falls with failures; their
// friends warm to her and their rivals cool; fallen under a line they are burned, and some inform. Trust opens
// what they offer: talk, jobs, market reports, forgeries, a loan, an introduction, a quiet word.

import { CONTACT_KINDS, CONTACT_ORDER, OFFER_TRUST, TRUST, type ContactKind, type Offer } from '../content/living.ts';
import { DAY } from '../content/tuning.ts';
import { EDGES } from '../content/start.ts';
import { REMEMBERED } from '../content/legacy.ts';
import { addLog } from './log.ts';
import { learn } from './learned.ts';
import { clamp } from './math.ts';
import { spend } from './money.ts';
import { rememberAt } from './market.ts';
import { chance, pick } from './rng.ts';
import { checkRumours, hear, keep, wreckLies } from './rumours.ts';
import { alive, hops, type World } from './sector/world.ts';
import { keyEntries } from './sector/tell.ts';
import type { Acquaintance, Charge, GameState, Job } from './state.ts';
import { startWait } from './port.ts';
import { authoritiesAt } from './law.ts';
import { contactJobs } from './work.ts';

/** The kind of contact a trade makes (SPEC 7.2), or null for one nobody deals with. */
export function contactKindOf(trade: string): ContactKind | null {
  return CONTACT_ORDER.find((k) => CONTACT_KINDS[k].trades.includes(trade)) ?? null;
}

export function contactOf(s: GameState, note: number): Acquaintance | null {
  return s.contacts.find((c) => c.note === note) ?? null;
}

/** Trust as a word (SPEC 7.2): what the notebook pencils beside a name. */
export function trustWord(a: Acquaintance): 'burned' | 'wary' | 'fair' | 'warm' | 'trusting' | 'close' {
  if (a.burned) return 'burned';
  return a.trust < 20 ? 'wary' : a.trust < 40 ? 'fair' : a.trust < 60 ? 'warm' : a.trust < 80 ? 'trusting' : 'close';
}

/**
 * People of note who can't sit at a bar or deal with her: the captain and her crew (aboard), anyone who died
 * aboard (the sector's record doesn't know yet), and former hands taken off to a cell.
 */
export function unavailable(s: GameState, note: number): boolean {
  return s.people.some((q) => q.note === note) || s.deaths.some((d) => d.note === note) || s.former.some((f) => f.hand.note === note && f.how === 'arrested');
}

/** The people of note at home here who deal with captains (SPEC 7.2): who might be at the bar. In ID order. */
export function peopleHere(s: GameState, place: number): number[] {
  return s.sector.people.filter((p) => alive(p) && p.home === place && contactKindOf(p.trade) !== null && !unavailable(s, p.id)).map((p) => p.id);
}

/** Meet someone (SPEC 7.2): they go in the notebook, with their life as she now knows it. */
export function meet(s: GameState, note: number, how: Acquaintance['how'], by = -1, trust?: number): Acquaintance | null {
  const p = s.sector.people[note];
  const kind = p ? contactKindOf(p.trade) : null;
  if (!p || !kind || unavailable(s, note) || contactOf(s, note)) return contactOf(s, note);
  // Flying the old ship (SPEC 16.3, M5b), those who knew her remember: warmer, or cold.
  const rem = s.sector.remembered && s.sector.remembered.ship === s.ship.note ? s.sector.remembered.contacts.find((c) => c.note === note) : undefined;
  const memory = rem ? (rem.burned ? REMEMBERED.burned : REMEMBERED.warm) : 0;
  const a: Acquaintance = {
    note, kind, place: p.home, trust: Math.max(0, (trust ?? TRUST.start[how]) + memory), met: s.time, how, by, burned: false, done: 0, failed: 0, offered: -1, intro: -1, word: -1, wreck: -1,
  };
  s.contacts.push(a);
  learn(s, ...keyEntries(s.sector, `#p${note}`));
  s.tally.met++;
  addLog(s, 'log.contact.met', { person: `#p${note}`, kind: `@contact.${kind}`, place: `#l${p.home}` });
  checkRumours(s, { place: p.home });
  return a;
}

/** The friends, kin, and rivals the chronicle gives a person of note, for trust to ripple through. */
function linksOf(s: GameState, note: number): { friends: number[]; rivals: number[] } {
  const p = s.sector.people[note]!;
  const kin = [...p.parents, ...p.children, ...(p.spouse >= 0 ? [p.spouse] : [])];
  return { friends: [...p.friends, ...kin], rivals: p.rivals.map((r) => r.who) };
}

/**
 * Trust moves (SPEC 7.2): kept 0-100; a job's outcome reaches their friends (warmer) and rivals (cooler) among her
 * contacts too. Fallen under the line, they are burned.
 */
export function moveTrust(s: GameState, a: Acquaintance, n: number, ripple = false): void {
  if (a.burned) return;
  a.trust = clamp(a.trust + n, 0, 100);
  if (n < 0 && a.trust < TRUST.burnedBelow) burn(s, a);
  if (!ripple || n <= 0) return;
  const { friends, rivals } = linksOf(s, a.note);
  for (const c of s.contacts) {
    if (c === a || c.burned) continue;
    if (friends.includes(c.note)) moveTrust(s, c, TRUST.friend);
    else if (rivals.includes(c.note)) moveTrust(s, c, TRUST.rival);
  }
}

/** Burned (SPEC 7.2): they deal no more; some tell the law where they are; a loan of theirs she owes is called in. */
function burn(s: GameState, a: Acquaintance): void {
  a.burned = true;
  const owner = s.sector.places[a.place]?.owner ?? -1;
  const informs = owner >= 0 && chance(s.rng.trust, TRUST.informPercent, 100);
  if (informs && !s.law.tips.includes(owner)) s.law.tips.push(owner);
  for (const l of s.credit.loans) if (!l.closed && l.creditor === `#p${a.note}`) l.collect = true;
  addLog(s, informs ? 'log.contact.informed' : 'log.contact.burned', { person: `#p${a.note}` });
}

/** What a contact offers her now: each of their kind's offers, and why one is shut (a text key), or ''. */
export function offersOf(s: GameState, a: Acquaintance): { offer: Offer; why: string }[] {
  return CONTACT_KINDS[a.kind].offers.map((offer) => {
    if (a.burned) return { offer, why: 'contact.why.burned' };
    // The lawyer's edge (SPEC 11.4, M5b): a quiet word sooner.
    const need = OFFER_TRUST[offer] - (offer === 'word' ? EDGES[s.setup.applicant.background].word : 0);
    if (a.trust < need) return { offer, why: 'contact.why.trust' };
    if (offer === 'intro' && a.intro >= 0 && s.time - a.intro < TRUST.introEveryDays * DAY) return { offer, why: 'contact.why.lately' };
    if (offer === 'word' && a.word >= 0 && s.time - a.word < TRUST.wordEveryDays * DAY) return { offer, why: 'contact.why.lately' };
    if (offer === 'wreck' && a.wreck >= 0 && s.time - a.wreck < TRUST.wreckEveryDays * DAY) return { offer, why: 'contact.why.lately' };
    return { offer, why: '' };
  });
}

/** Does this contact offer `offer` now? */
export function offers(s: GameState, a: Acquaintance, offer: Offer): boolean {
  return offersOf(s, a).some((o) => o.offer === offer && !o.why);
}

/** Why she can't sit with someone here (a text key), or null. */
export function sitRefused(s: GameState, note: number): string | null {
  const here = s.ship.docked;
  if (here === null) return 'why.notDocked';
  if (!peopleHere(s, here).includes(note)) return 'contact.why.notHere';
  if (contactOf(s, note)?.burned) return 'contact.why.burned';
  return null;
}

/**
 * Sit with someone at the bar (SPEC 7.2): an hour ashore; met if not yet; they tell her what they have heard,
 * and put their jobs on the table (turned over every TRUST.offerEveryDays).
 */
export function sit(s: GameState, note: number): boolean {
  if (sitRefused(s, note)) return false;
  const a = contactOf(s, note) ?? meet(s, note, 'bar');
  if (!a) return false;
  hear(s, 'contact', `#p${note}`, a.place, { trust: a.trust, lanes: 1 });
  if (a.offered < 0 || s.time - a.offered >= TRUST.offerEveryDays * DAY) {
    a.offered = s.time;
    s.board = s.board.filter((j) => j.contact !== note);
    for (const j of contactJobs(s, a)) s.board.push(j);
  }
  addLog(s, 'log.contact.sat', { person: `#p${note}` });
  startWait(s, TRUST.sitHours);
  return true;
}

// ---- What they do for her ----

/** Ports a contact's market reports cover: their system and the next (SPEC 14.2: bought, accurate, dated). */
export function reportPlaces(s: GameState, a: Acquaintance): number[] {
  const sec = s.sector;
  const w: World = { s: sec, geo: s.rng.trust, h: s.rng.trust, n: s.rng.trust, year: sec.year, used: {} };
  const home = sec.places[a.place]!.system;
  return s.markets.map((m) => m.place).filter((p) => {
    const d = hops(w, home, sec.places[p]!.system);
    return d >= 0 && d <= TRUST.reportLanes;
  });
}

/** Someone of note a contact could introduce her to (SPEC 7.2): their friends and kin in the chronicle, alive, at a port, in trade. */
export function introductions(s: GameState, a: Acquaintance): number[] {
  const { friends } = linksOf(s, a.note);
  const sec = s.sector;
  const p = sec.people[a.note]!;
  // Their concern's people too: the head of the house or company they belong to.
  const org = p.org >= 0 ? sec.orgs[p.org] : undefined;
  const near = [...friends, ...(org && org.head >= 0 ? [org.head] : [])];
  return near
    .filter((n, i) => near.indexOf(n) === i && n !== a.note)
    .filter((n) => {
      const q = sec.people[n];
      return q && alive(q) && contactKindOf(q.trade) !== null && sec.ports.some((x) => x.place === q.home) && !contactOf(s, n) && !unavailable(s, n);
    })
    .sort((x, y) => x - y);
}

/** The charges a contact's quiet word could clear (SPEC 7.2): open, of at most TRUST.wordMost, on a sheet over their port. */
export function wordCharges(s: GameState, a: Acquaintance): Charge[] {
  // A fixer's word reaches their government; a clerk's only the port and its system.
  const auths = authoritiesAt(s, a.place).filter((x) => a.kind === 'fixer' || !x.startsWith('g'));
  const out: Charge[] = [];
  for (const sh of s.sheets) {
    if (!auths.includes(sh.auth)) continue;
    for (const c of sh.charges) if (!c.cleared && c.severity <= TRUST.wordMost) out.push(c);
  }
  return out.sort((x, y) => x.severity - y.severity || x.id - y.id);
}

/** A wreck a contact knows of (SPEC 7.1): in their system or the next, never stripped, the oldest loss first. */
function wreckKnown(s: GameState, a: Acquaintance): number | null {
  const sec = s.sector;
  const w: World = { s: sec, geo: s.rng.trust, h: s.rng.trust, n: s.rng.trust, year: sec.year, used: {} };
  const home = sec.places[a.place]!.system;
  const told = s.rumours.filter((r) => r.claim.k === 'wreck').map((r) => (r.claim as { ship: number }).ship);
  const sh = sec.ships.find((x) => x.wreck && wreckLies(s, x.id, x.wreck.system) && !told.includes(x.id) && hops(w, home, x.wreck.system) >= 0 && hops(w, home, x.wreck.system) <= 1);
  return sh ? sh.id : null;
}

/** Why a contact can't do `what` for her now (a text key), or null. */
export function askRefused(s: GameState, note: number, what: 'report' | 'intro' | 'word' | 'wreck' | 'credit', place?: number): string | null {
  const a = contactOf(s, note);
  if (!a || s.ship.docked !== a.place) return 'contact.why.notHere';
  if (!offers(s, a, what === 'credit' ? 'credit' : what)) return a.burned ? 'contact.why.burned' : 'contact.why.trust';
  if (what === 'report') {
    if (place === undefined || !reportPlaces(s, a).includes(place)) return 'contact.why.noReport';
    if (s.money < TRUST.reportFee) return 'why.short';
  }
  if (what === 'intro' && !introductions(s, a).length) return 'contact.why.nobody';
  if (what === 'word') {
    const c = wordCharges(s, a)[0];
    if (!c) return 'contact.why.noCharge';
    if (s.money < TRUST.wordFee * c.severity) return 'why.short';
  }
  if (what === 'wreck' && wreckKnown(s, a) === null) return 'contact.why.noWreck';
  return null;
}

/** A contact does something for her (SPEC 7.2). A loan's form is credit.ts's (`contactLoan`). */
export function ask(s: GameState, note: number, what: 'report' | 'intro' | 'word' | 'wreck', place?: number): boolean {
  if (askRefused(s, note, what, place)) return false;
  const a = contactOf(s, note)!;
  const p = { person: `#p${note}` };
  if (what === 'report') {
    spend(s, 'favours', TRUST.reportFee);
    rememberAt(s, place!);
    addLog(s, 'log.contact.report', { ...p, place: `#l${place}`, fee: TRUST.reportFee });
  } else if (what === 'intro') {
    const who = pick(s.rng.trust, introductions(s, a));
    a.intro = s.time;
    meet(s, who, 'introduced', note, TRUST.start.introduced + Math.floor(a.trust / 10));
    addLog(s, 'log.contact.intro', { ...p, other: `#p${who}`, place: `#l${s.sector.people[who]!.home}` });
  } else if (what === 'word') {
    const c = wordCharges(s, a)[0]!;
    spend(s, 'favours', TRUST.wordFee * c.severity);
    for (const sh of s.sheets) for (const x of sh.charges) if (x.root === c.root && !x.cleared) x.cleared = 'word';
    a.word = s.time;
    moveTrust(s, a, TRUST.wordTrust);
    addLog(s, 'log.contact.word', { ...p, charge: `@charge.${c.offence}`, fee: TRUST.wordFee * c.severity });
  } else {
    const ship = wreckKnown(s, a)!;
    const sys = s.sector.ships[ship]!.wreck!.system;
    a.wreck = s.time;
    keep(s, { id: s.nextId++, t: s.time, place: a.place, via: 'contact', source: `#p${note}`, told: 'true', claim: { k: 'wreck', ship, system: sys }, from: s.time, entry: s.sector.ships[ship]!.lostEntry, checked: '' });
  }
  s.saveMarks++;
  return true;
}

/** A contact's job settled (jobs.ts `settle`, SPEC 7.2): trust by how it went, felt by their friends and rivals. */
export function contactJobSettled(s: GameState, j: Job, r: { pay: number; penalty: number; late: boolean }): void {
  const a = j.contact === undefined ? null : contactOf(s, j.contact);
  if (!a) return;
  const idea = j.idea !== undefined;
  if (r.penalty || r.pay === 0) {
    a.failed++;
    moveTrust(s, a, idea ? TRUST.ideaFailed : TRUST.failed);
    return;
  }
  a.done++;
  s.tally.contactJobs++;
  if (j.smuggle) s.tally.smuggled++;
  if (idea) s.tally.ideas++;
  moveTrust(s, a, r.late ? TRUST.late : idea ? TRUST.ideaDone : TRUST.done, true);
}

/** The first contact (SPEC 11.4), made by the background: in her notebook from the start, trusting her somewhat. */
export function firstContact(s: GameState, note: number): void {
  meet(s, note, 'background');
}
