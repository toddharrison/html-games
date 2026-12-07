// Crew (SPEC 12.1, 12.2, 12.5): hands drawn from the sector, the hiring hall's board, signing on, signing
// off, and leaving. A hand is a person of the port: named in its tongue, born somewhere real, with a service
// book of ships and captains the chronicle knows, and a past tied to a real entry (the war, the wreck, the
// creditor). Rolls only the `crew` stream. Text is in content/text/crew.ts.

import { stowGear } from './gear.ts';
import { firstContact } from './trust.ts';
import { noticeHere } from './law.ts';
import { NOTICES } from '../content/law.ts';
import { moment } from './moments.ts';
import {
  HALL, LINES, LINE_IDS, LOOK, MOOD, PASTS, PAST_IDS, PAY, SEE_SYSTEMS, TRADES, TRAITS, TRAIT_IDS, WANTS, WANT_IDS, LEARN_TO,
  type LineId, type PastId, type TraitId,
} from '../content/crew.ts';
import { SHIP_WORDS } from '../content/names.ts';
import { isGov } from '../content/ships/classes.ts';
import { EDGES, SKILLS } from '../content/start.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from './clock.ts';
import { shipClass } from './course.ts';
import { spots, type Plan as DeckPlan } from './deck.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import { CAPTAIN } from './newGame.ts';
import { planOf } from './plans.ts';
import { portOf } from './port.ts';
import { chance, nextInt, nextRange, pick, type RngState } from './rng.ts';
import { familyName, givenName } from './sector/names.ts';
import { newPerson } from './sector/people.ts';
import { alive, record, ref, type World } from './sector/world.ts';
import type { Book, BookLine, CrewFile, GameState, Hand, Look, Past, Person, Reference, Skill, Want } from './state.ts';
import { stationSpot } from './tasks.ts';

/** The run's sector as a World that rolls the crew stream (names too, so the `names` stream never moves). */
function crewWorld(s: GameState): World {
  return { s: s.sector, geo: s.rng.crew, h: s.rng.crew, n: s.rng.crew, year: calendar(s.time, s.year).year, used: {} };
}

/** The crew aboard, in ID order. */
export function crewOf(s: GameState): Person[] {
  return s.people.filter((p) => p.role === 'crew');
}

export function personById(s: GameState, id: number): Person | null {
  return s.people.find((p) => p.id === id) ?? null;
}

/** A number from the traits: the sum of a point field, or a percent field's product over 100. */
export function traitPoints(traits: readonly TraitId[], k: 'refuse' | 'ask' | 'unpaid' | 'mood' | 'shore' | 'meals' | 'crowd' | 'loyalty' | 'skips'): number {
  return traits.reduce((n, t) => n + (TRAITS[t][k] ?? 0), 0);
}
export function traitPercent(traits: readonly TraitId[], k: 'initiative' | 'learn' | 'tire' | 'talk'): number {
  return traits.reduce((n, t) => Math.floor((n * (TRAITS[t][k] ?? 100)) / 100), 100);
}

export function hasTrait(p: Person, t: TraitId): boolean {
  return p.crew?.traits.includes(t) ?? false;
}

function clashes(a: TraitId, b: TraitId): boolean {
  return (TRAITS[a].clash ?? []).includes(b) || (TRAITS[b].clash ?? []).includes(a);
}

/** Two crew rub along or not, by temperament (SPEC 12.3): -1 a clash, +1 a trait shared, 0 neither. */
export function temperFit(a: readonly TraitId[], b: readonly TraitId[]): number {
  if (a.some((x) => b.some((y) => clashes(x, y)))) return -1;
  return a.some((x) => b.includes(x)) ? 1 : 0;
}

// ---- Drawing a hand ----

function pickTrade(r: RngState): (typeof TRADES)[number] {
  let roll = nextInt(r, TRADES.reduce((n, x) => n + x.weight, 0));
  for (const x of TRADES) {
    if (roll < x.weight) return x;
    roll -= x.weight;
  }
  return TRADES[0]!;
}

function rollSkills(r: RngState, main: Skill): Record<Skill, number> {
  const out = {} as Record<Skill, number>;
  for (const k of SKILLS) out[k] = nextInt(r, 4) === 0 ? 1 : 0;
  out[main] = nextRange(r, 2, nextInt(r, 8) === 0 ? 5 : 4);
  if (chance(r, 1, 2)) {
    const other = pick(r, SKILLS.filter((k) => k !== main));
    out[other] = nextRange(r, 2, 3);
  }
  return out;
}

function rollTraits(r: RngState): TraitId[] {
  const n = nextRange(r, 2, 3);
  const out: TraitId[] = [];
  for (let i = 0; i < 30 && out.length < n; i++) {
    const t = pick(r, TRAIT_IDS);
    if (out.includes(t) || out.some((x) => clashes(x, t))) continue;
    out.push(t);
  }
  return out;
}

function livingGovernments(s: GameState): number[] {
  return s.sector.governments.map((g) => g.polity).filter((p) => s.sector.polities[p]!.fell < 0);
}

function rollLines(s: GameState, r: RngState): { id: LineId; polity: number }[] {
  const n = nextInt(r, 10) < 4 ? 0 : nextInt(r, 10) < 7 ? 1 : 2;
  const out: { id: LineId; polity: number }[] = [];
  for (let i = 0; i < 10 && out.length < n; i++) {
    const id = pick(r, LINE_IDS);
    if (out.some((l) => l.id === id)) continue;
    const govs = livingGovernments(s);
    if (id === 'noGovernment' && !govs.length) continue;
    out.push({ id, polity: id === 'noGovernment' ? pick(r, govs) : -1 });
  }
  return out;
}

/** A past from the chronicle (SPEC 12.2): the template's people and places, and the entry behind it; null if the sector has none. */
function pastOf(s: GameState, r: RngState, id: PastId): Past | null {
  const sec = s.sector;
  const year = calendar(s.time, s.year).year;
  const need = PASTS[id].needs;
  if (need === 'war') {
    const wars = sec.wars.filter((w) => w.entry >= 0);
    if (!wars.length) return null;
    const w = pick(r, wars);
    const side = chance(r, 1, 2) ? w.a : w.b;
    return { id, slots: { war: ref.war(w.id), side: ref.polity(side), other: ref.polity(side === w.a ? w.b : w.a) }, entry: w.entry };
  }
  if (need === 'polity') {
    const govs = livingGovernments(s);
    if (!govs.length) return null;
    const g = sec.polities[pick(r, govs)]!;
    const entry = id === 'informer' && g.smuggling.length ? g.smuggling[g.smuggling.length - 1]! : g.leaderEntry >= 0 ? g.leaderEntry : g.entry;
    return { id, slots: { polity: ref.polity(g.id) }, entry };
  }
  if (need === 'person') {
    const lenders = sec.orgs.filter((o) => o.kind === 'lender' && o.ended < 0 && o.head >= 0 && alive(sec.people[o.head]!) && sec.people[o.head]!.first >= 0);
    if (!lenders.length) return null;
    const o = pick(r, lenders);
    return { id, slots: { person: ref.person(o.head), org: ref.org(o.id), sum: nextRange(r, 8, 40) * 100 }, entry: sec.people[o.head]!.first };
  }
  if (need === 'house' || need === 'congregation') {
    const orgs = sec.orgs.filter((o) => o.kind === need && o.ended < 0 && o.entry >= 0);
    if (!orgs.length) return null;
    const o = pick(r, orgs);
    return { id, slots: { org: ref.org(o.id), person: o.head >= 0 ? ref.person(o.head) : '' }, entry: o.entry };
  }
  if (need === 'plague') {
    const es = sec.chronicle.filter((e) => e.kind === 'plague' || e.kind === 'plague.spread');
    if (!es.length) return null;
    const e = pick(r, es);
    return { id, slots: { where: String(e.slots.place) }, entry: e.id };
  }
  if (need === 'wreck') {
    const lost = sec.ships.filter((sh) => sh.lost >= 0 && sh.lostEntry >= 0 && sh.cls !== 'colony' && year - sh.lost < 40);
    if (!lost.length) return null;
    const sh = pick(r, lost);
    return { id, slots: { ship: ref.ship(sh.id), year: sh.lost }, entry: sh.lostEntry };
  }
  if (need === 'pirate') {
    const bands = sec.orgs.filter((o) => o.kind === 'band' && o.head >= 0 && alive(sec.people[o.head]!) && sec.people[o.head]!.first >= 0);
    if (!bands.length) return null;
    const o = pick(r, bands);
    return { id, slots: { person: ref.person(o.head), org: ref.org(o.id) }, entry: sec.people[o.head]!.first };
  }
  // A ship she lost to a lender, or to the void: the hand was her master once.
  const ships = sec.ships.filter((sh) => !isGov(sh.cls) && sh.cls !== 'colony' && sh.owners.length > 1 && sh.owners[sh.owners.length - 1]!.entry >= 0);
  if (!ships.length) return null;
  const sh = pick(r, ships);
  return { id, slots: { ship: ref.ship(sh.id), year: sh.owners[sh.owners.length - 1]!.from }, entry: sh.owners[sh.owners.length - 1]!.entry };
}

function rollPast(s: GameState, r: RngState): Past {
  const first = nextInt(r, PAST_IDS.length);
  for (let i = 0; i < PAST_IDS.length; i++) {
    const p = pastOf(s, r, PAST_IDS[(first + i) % PAST_IDS.length]!);
    if (p) return p;
  }
  // A sector with nothing at all to hide in: the captain's own signing will do as a cause.
  return { id: 'owes', slots: { person: '', org: '', sum: 1000 }, entry: Math.max(0, s.sector.chronicle.length - 1) };
}

function rollWant(s: GameState, r: RngState, home: number, skills: Record<Skill, number>): Want {
  const id = pick(r, WANT_IDS);
  const w = WANTS[id];
  const sum = w.sum ? nextRange(r, w.sum[0] / 100, w.sum[1] / 100) * 100 : 0;
  let place = -1;
  let person = -1;
  let skill: Skill | '' = '';
  if (id === 'home') place = home;
  if (id === 'findPerson') {
    const people = s.sector.people.filter((p) => alive(p) && p.first >= 0 && s.sector.places[p.home]?.abandoned === -1 && s.sector.ports.some((q) => q.place === p.home));
    if (people.length) {
      const p = pick(r, people);
      person = p.id;
      place = p.home;
    } else place = home;
  }
  if (id === 'learn') skill = pick(r, SKILLS.filter((k) => skills[k] < LEARN_TO));
  return { id, sum, place, person, skill };
}

function rollLook(r: RngState): Look {
  return {
    build: nextInt(r, LOOK.build), skin: nextInt(r, LOOK.skin), hair: nextInt(r, LOOK.hair),
    hairTone: nextInt(r, LOOK.hairTone), mark: nextInt(r, LOOK.mark), wear: nextInt(r, LOOK.wear),
  };
}

/** What a hand is really like, as an honest letter would say (SPEC 12.5). */
function toneOf(traits: readonly TraitId[], skills: Record<Skill, number>): Reference['tone'] {
  const bad = traits.filter((t) => t === 'lazy' || t === 'hotTempered' || t === 'lightFingered' || t === 'drinker' || t === 'slovenly').length;
  const good = traits.filter((t) => t === 'dutiful' || t === 'steady' || t === 'honest').length;
  const best = Math.max(...SKILLS.map((k) => skills[k]));
  if (bad > good) return 'poor';
  return good > 0 && best >= 3 ? 'good' : 'fair';
}

/** The ship and captain of a year of service: a ship of note working then if there is one, else a hauler the chronicle never named. */
function serviceShip(s: GameState, r: RngState, from: number, to: number, cutter: number): { ship: number; name: string; captain: number } {
  const sec = s.sector;
  const fits = sec.ships.filter(
    (sh) => sh.built <= from && (sh.lost < 0 || sh.lost >= to) && (cutter >= 0 ? sh.cls !== 'palfrey' && isGov(sh.cls) && sh.owner === ref.polity(cutter) : !isGov(sh.cls) && sh.cls !== 'colony'),
  );
  if (fits.length && chance(r, 3, 4)) {
    const sh = pick(r, fits);
    const c = [...sh.captains].reverse().find((x) => x.from <= from);
    return { ship: sh.id, name: '', captain: c ? c.who : -1 };
  }
  return { ship: -1, name: `${pick(r, SHIP_WORDS.adjective)} ${pick(r, SHIP_WORDS.noun)}`, captain: -1 };
}

/**
 * A service book (SPEC 12.5): ships served on, newest last, back from this year; a past shows only as a gap
 * in the dates or a struck-out line. A wreck survived is a line that ends the year she was lost.
 */
function rollBook(s: GameState, r: RngState, age: number, trade: string, past: Past, traits: readonly TraitId[], skills: Record<Skill, number>): Book {
  const year = calendar(s.time, s.year).year;
  const n = Math.max(1, Math.min(HALL.serviceMost, nextRange(r, 1, 1 + Math.floor((age - 18) / 8))));
  const lines: BookLine[] = [];
  let to = year - nextInt(r, 2);
  const style = PASTS[past.id].book;
  const gapAt = style === 'gap' ? nextInt(r, n) : -1;
  const struckAt = style === 'struck' ? nextInt(r, n) : -1;
  const war = past.id === 'veteran' || past.id === 'deserter' ? Number(String(past.slots.side).slice(2)) : -1;
  for (let i = 0; i < n && to - 1 > year - age + 16; i++) {
    // A gap on the beach, if it leaves her years to have shipped before it.
    if (i === gapAt) {
      const gap = nextRange(r, 2, 4);
      if (to - gap - 1 > year - age + 16) to -= gap;
    }
    let from = Math.max(year - age + 16, to - nextRange(r, 1, 6));
    let ship = serviceShip(s, r, from, to, i === n - 1 && war >= 0 ? war : -1);
    const wreck = past.id === 'wreck' && i === 0 ? s.sector.ships[Number(String(past.slots.ship).slice(2))]! : null;
    // A wreck from before she could ship isn't in her book.
    if (wreck && wreck.lost > year - age + 16) {
      const sh = wreck;
      to = sh.lost;
      from = Math.max(year - age + 16, to - nextRange(r, 1, 4));
      const c = [...sh.captains].reverse().find((x) => x.from <= from);
      ship = { ship: sh.id, name: '', captain: c ? c.who : -1 };
    }
    if (past.id === 'exCaptain' && i === struckAt) {
      const sh = s.sector.ships[Number(String(past.slots.ship).slice(2))]!;
      ship = { ship: sh.id, name: '', captain: -1 };
    }
    const berth = past.id === 'exCaptain' && i === struckAt ? 'master' : war >= 0 && i === n - 1 ? 'navy' : trade;
    lines.unshift({ ...ship, from, to, berth, struck: i === struckAt });
    to = from - nextInt(r, 2);
  }
  // Letters from the last captains who signed them off: honest, generous, or written to be rid of them.
  const tone = toneOf(traits, skills);
  const refs: Reference[] = [];
  for (const l of [...lines].reverse().slice(0, nextRange(r, 1, 2))) {
    if (l.struck) continue;
    const roll = nextInt(r, 100);
    const kind: Reference['kind'] = tone === 'poor' && roll < 40 ? 'rid' : roll < 65 ? 'honest' : roll < 90 ? 'generous' : 'rid';
    refs.push({ kind, from: l.captain, ship: l.ship, name: l.name, year: l.to, tone });
  }
  void skills;
  return { lines, refs };
}

/** The two best skills, summed (SPEC 12.4). */
export function bestTwo(skills: Record<Skill, number>): number {
  const v = SKILLS.map((k) => skills[k]).sort((a, b) => b - a);
  return v[0]! + v[1]!;
}

/** What a hand asks (SPEC 12.4): a wage and a share, by skill, temperament, and the captain's name (SPEC 7.5). */
export function askFor(s: GameState, skills: Record<Skill, number>, traits: readonly TraitId[]): { wage: number; share: number } {
  const sum = bestTwo(skills);
  const name = s.employer < 0 ? Math.floor((-s.employer * PAY.namePerTen) / 10) : -Math.floor((s.employer * PAY.namePerTen) / 10);
  // Her notice on the board here (SPEC 13.3, 18.6): hands who have seen it ask more.
  const wanted = s.ship.docked !== null && noticeHere(s, s.ship.docked) > 0 ? NOTICES.askPercent : 0;
  const pct = 100 + traitPoints(traits, 'ask') + name + wanted;
  const wage = Math.floor(((PAY.wageBase + PAY.wagePerSkill * sum) * pct) / 1000) * 10;
  const share = Math.max(PAY.shareLeast, Math.min(PAY.shareMost, Math.floor(((sum + PAY.shareFrom) * pct) / 100)));
  return { wage, share };
}

function prefersOf(traits: readonly TraitId[], want: Want): 'wage' | 'share' {
  const w = WANTS[want.id].prefers;
  if (w) return w;
  const shares = traits.filter((t) => TRAITS[t].prefers === 'share').length;
  const wages = traits.filter((t) => TRAITS[t].prefers === 'wage').length;
  return shares > wages ? 'share' : 'wage';
}

/** A hand looking for a berth at `place` (SPEC 12.1): drawn from who would plausibly be there. */
export function makeHand(s: GameState, place: number): Hand {
  const r = s.rng.crew;
  const w = crewWorld(s);
  const pl = s.sector.places[place]!;
  // Most are from the port or its system; some from anywhere settled.
  const settled = s.sector.places.filter((p) => p.abandoned < 0 && p.kind === 'settlement');
  const home = chance(r, 2, 3) || !settled.length ? place : pick(r, settled).id;
  const culture = s.sector.places[home]?.culture ?? pl.culture;
  const t = pickTrade(r);
  const skills = rollSkills(r, t.skill);
  const traits = rollTraits(r);
  const past = rollPast(s, r);
  let age = nextRange(r, 19, 58);
  // Old enough to have been aboard when it happened.
  const then = Number(past.slots.year ?? 0);
  if ((past.id === 'wreck' || past.id === 'exCaptain') && then > 0) age = Math.min(64, Math.max(age, calendar(s.time, s.year).year - then + nextRange(r, 18, 30)));
  let family = familyName(w, culture);
  // An heir runs from a house of their own name; a twin shares one with the infamous.
  if (past.id === 'heir') family = s.sector.orgs[Number(String(past.slots.org).slice(2))]!.family || family;
  if (past.id === 'twin') family = s.sector.people[Number(String(past.slots.person).slice(2))]!.family || family;
  const want = rollWant(s, r, home, skills);
  const ask = askFor(s, skills, traits);
  return {
    id: s.nextId++, note: -1, given: givenName(w, culture), family, culture, age, home, trade: t.trade, look: rollLook(r), skills, traits,
    lines: rollLines(s, r), past, want, book: rollBook(s, r, age, t.trade, past, traits, skills), wage: ask.wage, share: ask.share,
    prefers: prefersOf(traits, want), haggled: false,
  };
}

/** A former hand ashore here, offered again (SPEC 12.5): their book as they left it, asking afresh. */
function againHand(s: GameState, h: Hand): Hand {
  const ask = askFor(s, h.skills, h.traits);
  return { ...JSON.parse(JSON.stringify(h)) as Hand, id: s.nextId++, wage: ask.wage, share: ask.share, haggled: false };
}

/** The hiring hall's board (SPEC 12.5): made at docking, turned over every few days in port; 1-6 by size. */
export function makeHall(s: GameState, fresh: boolean): void {
  const here = s.ship.docked;
  if (here === null) {
    s.hall = [];
    return;
  }
  if (!fresh && s.time - s.hallAt < HALL.turnsDays * DAY) return;
  const size = portOf(s, here)?.size ?? 1;
  const name = s.employer >= 20 ? 1 : s.employer <= -20 ? -1 : 0;
  const n = Math.max(HALL.least, Math.min(HALL.most, size + nextRange(s.rng.crew, -1, 1) + name));
  s.hall = [];
  s.hallAt = s.time;
  for (const f of s.former) if (f.place === here && !f.grudge && s.hall.length < n) s.hall.push(againHand(s, f.hand));
  while (s.hall.length < n) s.hall.push(makeHand(s, here));
}

// ---- Signing on ----

/** The berths the crew sleep in (SPEC 8.9): every bed and bunk spot but the captain's, in plan order. */
export function berthSpots(plan: DeckPlan): { station: string; spot: number }[] {
  const out: { station: string; spot: number }[] = [];
  const captains = captainBed(plan);
  for (const f of plan.fixtures) {
    if (f.kind !== 'bed' && f.kind !== 'bunk') continue;
    if (f.id === captains) continue;
    spots(f).forEach((_, i) => out.push({ station: f.id, spot: i }));
  }
  return out;
}

/** The captain's bed: the first bed with a use spot (the cabin's). */
export function captainBed(plan: DeckPlan): string | null {
  return plan.fixtures.find((f) => f.kind === 'bed' && stationSpot(plan, f.id))?.id ?? null;
}

/** A hand's usual station by trade (SPEC 9.4): the helm, the engine board, the stove, the cot, the console, the lock. */
export function postFor(plan: DeckPlan, skills: Record<Skill, number>): string {
  const best = [...SKILLS].sort((a, b) => skills[b] - skills[a] || SKILLS.indexOf(a) - SKILLS.indexOf(b))[0]!;
  const kind = { piloting: 'helm', mechanics: 'board', cooking: 'stove', medicine: 'cot', talking: 'console', fighting: 'hatch', gunnery: 'hatch' }[best];
  return plan.fixtures.find((f) => f.kind === kind && stationSpot(plan, f.id))?.id ?? 'lock';
}

/** Berths free for a hand or a fare: the class's berths less everyone aboard and the fares. */
export function berthsLeft(s: GameState): number {
  return shipClass(s).berths - s.people.length - s.contracts.filter((j) => j.kind === 'fare').length;
}

export function hireRefused(s: GameState, id: number): string | null {
  const h = s.hall.find((x) => x.id === id);
  if (!h || s.ship.docked === null) return 'why.noHand';
  if (berthsLeft(s) <= 0) return 'why.noBerth';
  const plan = planOf(s);
  if (!berthSpots(plan).some((b) => !crewOf(s).some((p) => p.crew!.berth.station === b.station && p.crew!.berth.spot === b.spot))) return 'why.noBerth';
  return null;
}

/** The terms a hand signs for: what they ask, more if not the terms they prefer (SPEC 12.4). */
export function termsFor(h: Hand, terms: 'wage' | 'share'): { wage: number; share: number } {
  const more = terms === h.prefers ? 100 : 100 + PAY.otherTerms;
  return { wage: Math.floor((h.wage * more) / 1000) * 10, share: Math.min(PAY.shareMost + 3, Math.floor((h.share * more + 50) / 100)) };
}

/** Date an entry the run made in the run's own month (SPEC 5.2.6), never before a cause from the same year. */
function dateNow(s: GameState, id: number): void {
  const e = s.sector.chronicle[id]!;
  let m = calendar(s.time, s.year).month;
  for (const c of e.causes) {
    const ce = s.sector.chronicle[c]!;
    if (ce.year === e.year && ce.month > m) m = ce.month;
  }
  e.month = m;
}

export function signedEntry(s: GameState): number {
  const c = s.sector.people[s.people.find((p) => p.id === CAPTAIN)!.note];
  return c && c.first >= 0 ? c.first : s.sector.chronicle.length - 1;
}

/** Sign a hand on (SPEC 12.5): the captain signs the book's next line, and they come aboard through the lock. */
export function hire(s: GameState, id: number, terms: 'wage' | 'share'): boolean {
  if (hireRefused(s, id) || (terms !== 'wage' && terms !== 'share')) return false;
  const h = s.hall.find((x) => x.id === id)!;
  const plan = planOf(s);
  const w = crewWorld(s);
  const year = w.year;
  let note = h.note;
  if (note < 0) {
    note = newPerson(w, { home: h.home, trade: h.trade, culture: h.culture, age: h.age, family: h.family });
    s.sector.people[note]!.given = h.given;
  }
  const e = record(w, 'signedOn', { person: ref.person(note), ship: ref.ship(s.ship.note), place: ref.place(s.ship.docked!) }, [signedEntry(s), h.past.entry], 1, [note]);
  dateNow(s, e);
  const taken = crewOf(s).map((p) => p.crew!.berth);
  const berth = berthSpots(plan).find((b) => !taken.some((t) => t.station === b.station && t.spot === b.spot))!;
  const t = termsFor(h, terms);
  const captain = s.people.find((p) => p.id === CAPTAIN)!;
  const book: Book = JSON.parse(JSON.stringify(h.book)) as Book;
  book.lines.push({ ship: s.ship.note, name: '', captain: captain.note, from: year, to: -1, berth: h.trade, struck: false });
  const r = s.rng.crew;
  const file: CrewFile = {
    hired: s.time, trade: h.trade, look: h.look, traits: [...h.traits], lines: h.lines.map((l) => ({ ...l })), past: h.past, want: h.want, known: ['trait1'],
    mood: nextRange(r, MOOD.start[0], MOOD.start[1]), loyalty: nextRange(r, MOOD.loyaltyStart[0], MOOD.loyaltyStart[1]),
    terms, wage: t.wage, share: t.share, owed: 0, missed: 0, saved: 0, post: postFor(plan, h.skills), berth, book, leaving: '', talked: -1, opened: -1,
    initiative: -1, seen: [s.sector.places[s.ship.docked!]!.system], hotMeals: 0, ashore: 0,
  };
  if (s.nextId <= CAPTAIN) s.nextId = CAPTAIN + 1;
  const lock = stationSpot(plan, 'lock') ?? captain.at;
  const xp = {} as Record<Skill, number>;
  for (const k of SKILLS) xp[k] = 0;
  const p: Person = { id: s.nextId++, role: 'crew', at: { ...lock }, path: [], along: 0, task: null, skills: { ...h.skills }, xp, fatigue: 0, dozing: false, suit: false, hurt: 0, dying: -1, treated: false, note, crew: file, gear: [] };
  for (const q of crewOf(s)) s.bonds.push({ a: q.id, b: p.id, n: 0 });
  s.people.push(p);
  s.hall = s.hall.filter((x) => x.id !== id);
  s.former = s.former.filter((f) => f.hand.note !== note);
  s.tally.hired++;
  if (s.tally.hired === 1) moment(s, 'moment.firstHire', { person: `#p${note}`, place: `#l${s.ship.docked}` });
  addLog(s, 'log.hired', { person: `#p${note}`, terms: `@terms.${terms}`, wage: t.wage, share: t.share });
  s.saveMarks++;
  return true;
}

/**
 * The captain's background, from the chronicle (SPEC 11.4): a past like a crew member's (which war, which side,
 * who remembers), and a first contact, a living person of the sector at a port in her system. Run once, at the start.
 */
export function captainBackground(s: GameState): void {
  const r = s.rng.crew;
  const edge = EDGES[s.setup.applicant.background];
  const past = pastOf(s, r, edge.past[0]) ?? pastOf(s, r, edge.past[1]);
  const here = s.ship.docked!;
  const ports = [here, ...s.sector.distances.filter((d) => d.a === here || d.b === here).map((d) => (d.a === here ? d.b : d.a))];
  const at = pick(r, ports);
  const w = crewWorld(s);
  const contact = newPerson(w, { home: at, trade: edge.contact });
  const e = record(w, 'knewCaptain', { person: ref.person(contact), captain: ref.person(personById(s, CAPTAIN)!.note), place: ref.place(at), kind: `@contact.${edge.contact}` }, [signedEntry(s), past?.entry ?? -1], 0, [contact]);
  dateNow(s, e);
  s.captain = { past, contact, contactKind: edge.contact };
  // M5a (SPEC 7.2): the first contact is one, with trust to start on.
  firstContact(s, contact);
}

/** Haggle (SPEC 12.5): a Talking check, once a hand; a pass takes something off what they ask. */
export function haggle(s: GameState, id: number, pass: boolean): boolean {
  const h = s.hall.find((x) => x.id === id);
  if (!h || h.haggled) return false;
  h.haggled = true;
  if (pass) {
    h.wage = Math.floor((h.wage * (100 - PAY.haggleOff)) / 1000) * 10;
    h.share = Math.max(PAY.shareLeast, Math.floor((h.share * (100 - PAY.haggleOff)) / 100));
  }
  addLog(s, pass ? 'log.haggled' : 'log.haggleFailed', { given: h.given });
  return true;
}

// ---- Signing off and leaving ----

/** The hand as their book stands now: kept in the sector as a former hand (SPEC 12.5). */
function handOf(s: GameState, p: Person): Hand {
  const c = p.crew!;
  const sp = s.sector.people[p.note]!;
  const ask = askFor(s, p.skills, c.traits);
  return {
    id: -1, note: p.note, given: sp.given, family: sp.family, culture: sp.culture, age: calendar(s.time, s.year).year - sp.born, home: sp.home,
    trade: c.trade, look: c.look, skills: { ...p.skills }, traits: [...c.traits], lines: c.lines, past: c.past, want: c.want, book: c.book,
    wage: ask.wage, share: ask.share, prefers: prefersOf(c.traits, c.want), haggled: false,
  };
}

/** Bonds with someone, by ID: -100 to 100 (0 if none). */
export function bondOf(s: GameState, a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return s.bonds.find((x) => x.a === lo && x.b === hi)?.n ?? 0;
}

/**
 * Someone leaves the ship in port (SPEC 12.5): what they're owed is paid if the cash will run to it, their
 * line in the book is closed, the captain's letter goes in (when signed off), and they stay in the sector.
 * `how`: signed off by the captain, quit (saying why), or left content.
 */
function leaveShip(s: GameState, p: Person, how: 'fired' | 'quit' | 'content', letter: Reference['kind'] | null): void {
  const c = p.crew!;
  const here = s.ship.docked!;
  const year = calendar(s.time, s.year).year;
  const paidUp = c.owed <= s.money;
  if (c.owed > 0 && paidUp) {
    spend(s, 'wages', c.owed);
    c.saved += c.owed;
    c.owed = 0;
  }
  const line = [...c.book.lines].reverse().find((l) => l.ship === s.ship.note && l.to < 0);
  if (line) line.to = year;
  const captain = s.people.find((q) => q.id === CAPTAIN)!;
  if (letter) c.book.refs.push({ kind: letter, from: captain.note, ship: s.ship.note, name: '', year, tone: toneOf(c.traits, p.skills) });
  const decent = (portOf(s, here)?.size ?? 1) >= HALL.decentSize;
  const clean = paidUp && (how !== 'fired' || decent);
  // What it does to the captain's name and to those who watched (SPEC 12.5, 7.5).
  s.employer = Math.max(-100, Math.min(100, s.employer + (how === 'content' ? 3 : how === 'quit' ? -3 : clean ? 1 : -6) + (letter === 'damning' && toneOf(c.traits, p.skills) !== 'poor' ? -3 : 0)));
  for (const q of crewOf(s)) {
    if (q.id === p.id) continue;
    const qc = q.crew!;
    const friend = bondOf(s, p.id, q.id) >= 30;
    if (how === 'fired' && !clean) qc.loyalty = Math.max(0, qc.loyalty - (friend ? 8 : 4));
    if (how === 'fired' && friend) {
      qc.mood = Math.max(0, qc.mood - 10);
      if (qc.lines.some((l) => l.id === 'noAbandon')) crossLine(s, q, 'noAbandon');
    }
  }
  const sp = s.sector.people[p.note];
  if (sp) sp.home = here;
  s.former = s.former.filter((f) => f.hand.note !== p.note);
  s.former.push({ hand: handOf(s, p), place: here, t: s.time, grudge: !clean || letter === 'damning', how, saved: c.saved, want: c.want });
  if (s.former.length > 40) s.former.splice(0, s.former.length - 40);
  // The ship's gear (SPEC 11.6): handed back into the locker by one who goes on fair terms; one who goes owed or
  // on bad terms walks off with what they carry.
  if (clean || how === 'content') stowGear(s, p.gear);
  else if (p.gear.length) addLog(s, 'log.gearGone', { person: `#p${p.note}`, n: p.gear.length });
  s.people = s.people.filter((q) => q.id !== p.id);
  s.bonds = s.bonds.filter((b) => b.a !== p.id && b.b !== p.id);
  if (s.plan) s.plan.rows = s.plan.rows.filter((r) => r.who !== p.id);
  if (s.talking?.who === p.id) s.talking = null;
  if (how === 'fired') s.tally.fired++;
  else s.tally.quit++;
  addLog(s, how === 'fired' ? (clean ? 'log.signedOff' : 'log.signedOffBadly') : how === 'content' ? 'log.leftContent' : 'log.quit', {
    person: `#p${p.note}`, why: c.leaving ? `@${c.leaving}` : '', owed: paidUp ? 0 : c.owed,
  });
  s.saveMarks++;
}

/**
 * A hand taken off the ship without going ashore of their own will (SPEC 13.4, 11.5): arrested (they stay in the
 * sector, in a cell, with a grudge if she gave them up) or dead. Off the roster, the bonds, the watch bill.
 */
export function takeOff(s: GameState, p: Person, how: 'arrested' | 'dead'): void {
  if (how === 'arrested' && s.ship.docked !== null) {
    s.former = s.former.filter((f) => f.hand.note !== p.note);
    s.former.push({ hand: handOf(s, p), place: s.ship.docked, t: s.time, grudge: true, how: 'arrested', saved: p.crew!.saved, want: p.crew!.want });
    if (s.former.length > 40) s.former.splice(0, s.former.length - 40);
  }
  // The dead leave what they carried (SPEC 11.6); the arrested are taken as they stand.
  if (how === 'dead') stowGear(s, p.gear);
  s.people = s.people.filter((q) => q.id !== p.id);
  s.bonds = s.bonds.filter((b) => b.a !== p.id && b.b !== p.id);
  if (s.plan) s.plan.rows = s.plan.rows.filter((r) => r.who !== p.id);
  if (s.talking?.who === p.id) s.talking = null;
  s.saveMarks++;
}

function dischargeRefused(s: GameState, who: number): string | null {
  const p = personById(s, who);
  if (!p || p.role !== 'crew') return 'why.noHand';
  if (s.ship.docked === null) return 'why.notDocked';
  return null;
}

/** Sign a hand off (SPEC 12.5), with the captain's letter: honest, generous, or damning. */
export function discharge(s: GameState, who: number, letter: 'honest' | 'generous' | 'damning'): boolean {
  if (dischargeRefused(s, who) || !['honest', 'generous', 'damning'].includes(letter)) return false;
  leaveShip(s, personById(s, who)!, 'fired', letter);
  return true;
}

/** At docking: anyone who has decided to go goes, saying why (SPEC 12.5); friends who aren't loyal go with them (SPEC 12.3). */
export function leaveAtPort(s: GameState): void {
  for (const p of crewOf(s)) {
    const c = p.crew!;
    if (!c.leaving || c.leaving === 'quit.friend') continue;
    for (const q of crewOf(s)) {
      if (q.id !== p.id && !q.crew!.leaving && bondOf(s, p.id, q.id) >= MOOD.leaveTogether && q.crew!.loyalty < MOOD.loyal) q.crew!.leaving = 'quit.friend';
    }
  }
  for (const p of crewOf(s)) if (p.crew!.leaving) leaveShip(s, p, p.crew!.leaving === 'quit.content' ? 'content' : 'quit', null);
}

/** A line crossed (SPEC 12.2): they take it badly, and say so; loyal or not, they remember. */
export function crossLine(s: GameState, p: Person, line: LineId): void {
  const c = p.crew!;
  c.mood = Math.max(0, c.mood + MOOD.lineMood);
  c.loyalty = Math.max(0, c.loyalty + MOOD.lineLoyalty);
  if (!c.known.includes('lines')) c.known.push('lines');
  addLog(s, 'log.lineCrossed', { person: `#p${p.note}`, line: `@line.${line}.said` });
  if (c.loyalty < MOOD.loyal - 20 && !c.leaving) c.leaving = 'quit.line';
}

/** A job or a deal in a good: anyone aboard with a line against carrying it takes it badly (SPEC 12.2). */
export function goodsCrossLines(s: GameState, good: string): void {
  for (const p of crewOf(s)) for (const l of p.crew!.lines) if ((LINES[l.id].goods as readonly string[] | undefined)?.includes(good)) crossLine(s, p, l.id);
}

/** Working for a government they won't work for: a job to or from one of its ports (SPEC 12.2). */
export function polityCrossLines(s: GameState, places: number[]): void {
  for (const p of crewOf(s)) {
    for (const l of p.crew!.lines) {
      if (l.id === 'noGovernment' && places.some((pl) => s.sector.places[pl]?.owner === l.polity)) crossLine(s, p, l.id);
    }
  }
}

/** A job failed (SPEC 12.2): a hand who keeps their word minds that the ship didn't. */
export function wordBroken(s: GameState): void {
  for (const p of crewOf(s)) if (p.crew!.lines.some((l) => l.id === 'keepsWord')) crossLine(s, p, 'keepsWord');
}

/** Has their want come true (SPEC 12.2)? */
export function wantMet(s: GameState, p: Person): boolean {
  const c = p.crew!;
  const w = WANTS[c.want.id];
  if (w.content === 'saved') return c.saved >= c.want.sum;
  if (w.content === 'atPlace') return s.ship.docked === c.want.place && s.time - c.hired > 30 * DAY;
  if (w.content === 'skill') return c.want.skill !== '' && p.skills[c.want.skill] >= LEARN_TO;
  if (w.content === 'systems') return c.seen.length >= SEE_SYSTEMS;
  return false;
}

