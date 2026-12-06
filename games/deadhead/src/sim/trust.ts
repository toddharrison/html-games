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
import { keyEntries, life, tell } from './sector/tell.ts';
import type { Acquaintance, Charge, GameState, Job } from './state.ts';
import { startWait, waitRefused } from './port.ts';
import { skillOf } from './body.ts';
import { gearBonus } from './gear.ts';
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

/** Do these two know each other well enough to drink together: friends or kin in the chronicle, either way round. */
function together(s: GameState, a: number, b: number): boolean {
  const one = (x: number, y: number) => linksOf(s, x).friends.includes(y);
  const rivals = (x: number, y: number) => linksOf(s, x).rivals.includes(y);
  return (one(a, b) || one(b, a)) && !rivals(a, b) && !rivals(b, a);
}

/**
 * The bar's tables (SPEC 7.2; the user, 2026-12-05): the people of note here, those who know each other already
 * at one table (friends and kin of one another, and theirs), everyone else alone. Tables in the order of their
 * first sitter, sitters in ID order.
 */
export function barTables(s: GameState, place: number): number[][] {
  const tables: number[][] = [];
  for (const n of peopleHere(s, place)) {
    const at = tables.filter((t) => t.some((m) => together(s, n, m)));
    if (!at.length) tables.push([n]);
    else {
      // They join the first table they know someone at; any others they know are one party with it.
      at[0]!.push(n);
      for (const t of at.slice(1)) {
        at[0]!.push(...t);
        tables.splice(tables.indexOf(t), 1);
      }
      at[0]!.sort((a, b) => a - b);
    }
  }
  return tables;
}

/** The others at someone's table here. */
export function tableOf(s: GameState, note: number): number[] {
  const p = s.sector.people[note];
  return p ? (barTables(s, p.home).find((t) => t.includes(note)) ?? [note]) : [note];
}

/** Does someone at their table already think well of her (SPEC 7.2)? A stranger met there starts warmer. */
export function vouchedFor(s: GameState, note: number): boolean {
  return tableOf(s, note).some((m) => m !== note && (contactOf(s, m)?.trust ?? 0) >= TRUST.vouchAt && !contactOf(s, m)!.burned);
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
    note, kind, place: p.home, trust: Math.max(0, (trust ?? TRUST.start[how] + (how === 'bar' && vouchedFor(s, note) ? TRUST.vouched : 0)) + memory), met: s.time, how, by, burned: false, done: 0, failed: 0, drank: -1, chatted: -1, told: 0, nature: 0, offered: -1, intro: -1, word: -1, wreck: -1,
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

// ---- Drinks and talk (SPEC 7.2; the user, 2026-12-05) ----

/** Who a drink would be stood for: them, or everyone at their table she can still buy for. */
function drinkers(s: GameState, note: number, table: boolean): number[] {
  return (table ? tableOf(s, note) : [note]).filter((m) => !contactOf(s, m)?.burned && !drankToday(s, m));
}

const drankToday = (s: GameState, note: number) => {
  const a = contactOf(s, note);
  return !!a && a.drank >= 0 && s.time - a.drank < DAY;
};

/** What standing them a drink costs: a head, or the table's. */
export function standCost(s: GameState, note: number, table = false): number {
  return TRUST.drink.cost * Math.max(1, drinkers(s, note, table).length);
}

/** The chance a drink warms them, percent (SPEC 7.2): her Talking and their nature. */
export function drinkChance(s: GameState, note: number): number {
  const p = s.sector.people[note]!;
  const me = s.people[0]!;
  const n = TRUST.drink;
  return clamp(n.base + n.perTalking * skillOf(me, 'talking') + gearBonus(me, 'talking') + p.traits.reduce((sum, t) => sum + (n.nature[t] ?? 0), 0), p.traits.includes('pious') ? 0 : n.least, n.most);
}

/** Why she can't stand them a drink (a text key), or null: here, not burned, once a day each, and the price. */
export function standRefused(s: GameState, note: number, table = false): string | null {
  const why = sitRefused(s, note);
  if (why) return why;
  if (!drinkers(s, note, table).length) return 'contact.why.drank';
  if (s.money < standCost(s, note, table)) return 'why.short';
  return null;
}

/**
 * A drink stood for someone, or a round for their table (SPEC 7.2). A stranger is met by it. It may warm them
 * or not: some are glad of it, some can't be bought, and the pious and the proud may take it amiss.
 */
export function stand(s: GameState, note: number, table = false): boolean {
  if (standRefused(s, note, table)) return false;
  const who = drinkers(s, note, table);
  spend(s, 'favours', TRUST.drink.cost * who.length);
  for (const m of who) {
    const a = contactOf(s, m) ?? meet(s, m, 'bar');
    if (!a) continue;
    a.drank = s.time;
    const p = s.sector.people[m]!;
    const worked = chance(s.rng.trust, drinkChance(s, m), 100);
    const amiss = !worked && p.traits.some((t) => TRUST.drink.touchy.includes(t));
    if (worked && a.trust < TRUST.drink.cap) moveTrust(s, a, Math.min(TRUST.drink.warm, TRUST.drink.cap - a.trust));
    else if (amiss) moveTrust(s, a, TRUST.drink.amiss);
    addLog(s, worked ? 'log.contact.drinkTaken' : amiss ? (p.traits.includes('pious') ? 'log.contact.drinkPious' : 'log.contact.drinkAmiss') : 'log.contact.drinkNothing', { person: `#p${m}` });
  }
  return true;
}

/** What an hour's talk would tell her next of someone: one of their traits, a piece of their life, or nothing left. */
export function nextTold(s: GameState, a: Acquaintance): { trait?: string; entry?: number } | null {
  const p = s.sector.people[a.note]!;
  const trait = p.traits[a.nature];
  const entry = life(s.sector, `#p${a.note}`).find((e) => e.fame < 2 && !s.learned.includes(e.id))?.id;
  // Turn about: their nature first, then something of their life.
  const first = a.nature <= a.told - a.nature ? 'trait' : 'entry';
  if (first === 'trait' && trait) return { trait };
  if (entry !== undefined) return { entry };
  return trait ? { trait } : null;
}

/** Will they say more of themselves yet? One thing for nothing, and one more for every `TRUST.chat.per` of trust. */
export function opensUp(a: Acquaintance): boolean {
  return a.told < 1 + Math.floor(a.trust / TRUST.chat.per);
}

/** Their traits as she knows them. */
export function natureKnown(s: GameState, a: Acquaintance): string[] {
  return s.sector.people[a.note]!.traits.slice(0, a.nature);
}

/** Why she can't pass an hour with them (a text key), or null: here, not burned, once a day each. */
export function chatRefused(s: GameState, note: number): string | null {
  const why = sitRefused(s, note);
  if (why) return why;
  const a = contactOf(s, note);
  if (a && a.chatted >= 0 && s.time - a.chatted < DAY) return 'contact.why.chatted';
  return waitRefused(s, TRUST.sitHours);
}

/**
 * An hour passed with someone at the bar, as with a shipmate (SPEC 7.2): not business. A stranger is met by it.
 * They warm a little (never past fair company), and tell her something of themselves if they know her well
 * enough for the next thing: what they are like, or a piece of their life the gazetteer doesn't have.
 */
export function chat(s: GameState, note: number): boolean {
  if (chatRefused(s, note)) return false;
  const a = contactOf(s, note) ?? meet(s, note, 'bar');
  if (!a) return false;
  a.chatted = s.time;
  if (a.trust < TRUST.chat.cap) moveTrust(s, a, TRUST.chat.warm);
  const next = opensUp(a) ? nextTold(s, a) : null;
  if (next?.trait) {
    a.nature++;
    a.told++;
    addLog(s, 'log.contact.chatNature', { person: `#p${note}`, nature: `@nature.${next.trait}` });
  } else if (next?.entry !== undefined) {
    learn(s, next.entry);
    a.told++;
    addLog(s, 'log.contact.chatLife', { person: `#p${note}`, entry: tell(s.sector, s.sector.chronicle[next.entry]!) });
  } else addLog(s, nextTold(s, a) ? 'log.contact.chatNotYet' : 'log.contact.chatNothing', { person: `#p${note}` });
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
