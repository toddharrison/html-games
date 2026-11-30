// People of note (SPEC 5.2.2, 5.2.3 step 2): born into families of note or rising to a place in the
// story, holding offices, marrying, quarrelling, dying, and being succeeded by someone else. A person
// enters the chronicle the first time they act; their birth year is on their record.

import { PEOPLE } from '../../content/sector.ts';
import { chance, nextInt, nextRange, pick } from '../rng.ts';
import { familyName, givenName } from './names.ts';
import { onLeaderLost } from './polities.ts';
import type { Office, PersonOfNote, Trait } from './types.ts';
import { adult, ageOf, alive, hasTrait, parseRef, record, ref, rollTraits, type World } from './world.ts';

export interface NewPerson {
  home: number;
  trade: string;
  culture?: number;
  age?: number;
  family?: string;
  parents?: number[];
  lean?: readonly Trait[];
  org?: number;
}

export function newPerson(w: World, o: NewPerson): number {
  const home = w.s.places[o.home];
  const culture = o.culture ?? home?.culture ?? 0;
  const age = o.age ?? nextRange(w.h, PEOPLE.newAge[0], PEOPLE.newAge[1]);
  const p: PersonOfNote = {
    id: w.s.people.length,
    given: givenName(w, culture),
    family: o.family ?? familyName(w, culture),
    culture,
    born: w.year - age,
    died: -1,
    deathEntry: -1,
    first: -1,
    home: o.home,
    parents: o.parents ? [...o.parents] : [],
    spouse: -1,
    marriage: -1,
    children: [],
    trade: o.trade,
    traits: rollTraits(w, o.lean ?? []),
    offices: [],
    friends: [],
    rivals: [],
    org: o.org ?? -1,
    purse: 0,
  };
  w.s.people.push(p);
  return p.id;
}

/** A living, grown person of this trade at this place who holds no office, or a new one. */
export function someone(w: World, home: number, trade: string, lean: readonly Trait[] = [], reuse = 2): number {
  if (reuse > 0 && nextInt(w.h, 3) < reuse) {
    const free = w.s.people.filter(
      (p) => adult(w, p) && p.home === home && p.trade === trade && ageOf(w, p) < 62 && !p.offices.some((o) => o.to < 0),
    );
    if (free.length) return pick(w.h, free).id;
  }
  return newPerson(w, { home, trade, lean });
}

/** Start an office. The pointer on the polity, org, place, or ship is set by the caller. */
export function takeOffice(w: World, person: number, kind: string, of: string): void {
  w.s.people[person]!.offices.push({ kind, of, from: w.year, to: -1 });
}

export function leaveOffice(w: World, person: number, kind: string, of: string): void {
  const o = w.s.people[person]?.offices.find((x: Office) => x.kind === kind && x.of === of && x.to < 0);
  if (o) o.to = w.year;
}

export function addRival(w: World, a: number, b: number, entry: number): void {
  if (a === b || a < 0 || b < 0) return;
  const pa = w.s.people[a]!;
  const pb = w.s.people[b]!;
  if (!pa.rivals.some((r) => r.who === b)) pa.rivals.push({ who: b, entry });
  if (!pb.rivals.some((r) => r.who === a)) pb.rivals.push({ who: a, entry });
}

/**
 * A death (SPEC 5.2.3 step 2). `how` names the text (`chron.died.<how>`); `cause` is the entry it follows
 * from (old age follows from the person's first entry). Offices fall vacant and are filled.
 */
export function kill(w: World, person: number, how: string, cause: number, fame: 0 | 1 | 2 | 3 = 1, slots: Record<string, string | number> = {}): number {
  const p = w.s.people[person]!;
  if (!alive(p)) return p.deathEntry;
  if (cause < 0 && p.first < 0) {
    // Someone the chronicle never mentioned dies unremarked.
    p.died = w.year;
    return -1;
  }
  const held = p.offices.filter((o) => o.to < 0);
  const f = held.some((o) => o.kind === 'leader') ? Math.max(fame, 2) as 0 | 1 | 2 | 3 : fame;
  const e = record(w, `died.${how}`, { person: ref.person(person), place: ref.place(p.home), age: ageOf(w, p), ...slots }, [cause, p.first], f);
  p.died = w.year;
  p.deathEntry = e;
  for (const o of held) {
    o.to = w.year;
    vacate(w, o.kind, o.of, person, e);
  }
  return e;
}

/** An office has fallen vacant (by death, exile, a coup): its holder pointer is cleared and it is filled. */
export function vacate(w: World, kind: string, of: string, was: number, cause: number): void {
  const r = parseRef(of);
  if (!r) return;
  if (r.kind === 'g') {
    const g = w.s.polities[r.id]!;
    if (kind === 'leader' && g.leader === was) {
      g.leader = -1;
      if (g.fell < 0) onLeaderLost(w, g.id, was, cause);
    }
    if (kind === 'admiral' && g.admiral === was) {
      g.admiral = -1;
      if (g.fell < 0) appointAdmiral(w, g.id, cause);
    }
  } else if (r.kind === 'o') {
    const o = w.s.orgs[r.id]!;
    if (o.head === was) {
      o.head = -1;
      if (o.ended < 0) succeedOrg(w, o.id, was, cause);
    }
  } else if (r.kind === 'l') {
    const p = w.s.places[r.id]!;
    if (p.governor === was) p.governor = -1;
  } else if (r.kind === 's') {
    const s = w.s.ships[r.id]!;
    if (s.captain === was) s.captain = -1;
  }
}

/** An heir: the eldest grown child, else a grown sibling, else any grown member of the family's house. */
export function heirOf(w: World, person: number): number {
  const p = w.s.people[person]!;
  const kids = p.children.map((c) => w.s.people[c]!).filter((c) => adult(w, c)).sort((a, b) => a.born - b.born || a.id - b.id);
  if (kids.length) return kids[0]!.id;
  const sibs = w.s.people.filter(
    (q) => q.id !== person && adult(w, q) && q.parents.length > 0 && q.parents.some((x) => p.parents.includes(x)),
  );
  if (sibs.length) return sibs.sort((a, b) => a.born - b.born || a.id - b.id)[0]!.id;
  if (p.org >= 0) {
    const kin = w.s.people.filter((q) => q.id !== person && q.org === p.org && adult(w, q) && q.family === p.family);
    if (kin.length) return kin.sort((a, b) => a.born - b.born || a.id - b.id)[0]!.id;
  }
  return -1;
}

export function appointAdmiral(w: World, polity: number, cause: number): number {
  const g = w.s.polities[polity]!;
  const who = newPerson(w, { home: g.capital, trade: 'officer', lean: ['brave', 'warlike', 'cautious', 'loyal'] });
  g.admiral = who;
  takeOffice(w, who, 'admiral', ref.polity(polity));
  record(w, 'admiral', { person: ref.person(who), polity: ref.polity(polity) }, [cause], 1, [who]);
  return who;
}

/** The head of an organisation is succeeded according to its kind. */
export function succeedOrg(w: World, org: number, was: number, cause: number): void {
  const o = w.s.orgs[org]!;
  let who = -1;
  let kind = 'headChosen';
  if (o.kind === 'house' || (o.kind === 'company' && chance(w.h, 1, 2)) || o.kind === 'lender') who = was >= 0 ? heirOf(w, was) : -1;
  if (who >= 0) kind = 'headInherited';
  if (who < 0) {
    if (o.kind === 'house') {
      // A house with nobody left of its blood is finished.
      o.ended = w.year;
      o.endEntry = record(w, 'houseExtinct', { org: ref.org(org) }, [cause], 2);
      return;
    }
    const trade = { company: 'merchant', lender: 'banker', congregation: 'preacher', union: 'organiser', band: 'pirate', house: 'noble' }[o.kind];
    const lean: Trait[] = o.kind === 'congregation' ? ['pious', 'honest'] : o.kind === 'band' ? ['cruel', 'reckless', 'brave'] : ['shrewd', 'greedy', 'cautious'];
    who = newPerson(w, { home: o.base, trade, lean, org });
  }
  o.head = who;
  takeOffice(w, who, 'head', ref.org(org));
  o.headEntry = record(w, kind, { person: ref.person(who), org: ref.org(org), was: was >= 0 ? ref.person(was) : '' }, [cause], o.kind === 'house' ? 2 : 1, [who]);
  w.s.people[who]!.org = org;
}

/** Families of note: anyone in a house, or the child of a leader or head. Only their births are followed. */
function ofNote(w: World, p: PersonOfNote): boolean {
  const ruled = (q: PersonOfNote) => q.offices.some((o) => o.kind === 'leader' || (o.kind === 'head' && w.s.orgs[parseRef(o.of)!.id]?.kind === 'house'));
  return ruled(p) || p.parents.some((x) => ruled(w.s.people[x]!));
}

/** SPEC 5.2.3 step 2: the notable age, marry, have children, and die. */
export function peopleYear(w: World): void {
  const s = w.s;
  // Deaths of age, in ID order. A death may fill offices with new people; they are not looked at this year.
  const count = s.people.length;
  for (let i = 0; i < count; i++) {
    const p = s.people[i]!;
    if (!alive(p)) continue;
    const age = ageOf(w, p);
    if (age >= PEOPLE.oldest || (age >= PEOPLE.deathFrom && nextInt(w.h, 1000) < (age - PEOPLE.deathFrom + 1) * PEOPLE.deathRise)) {
      kill(w, p.id, 'age', p.first, 1);
    }
  }
  // Marriages among families of note.
  for (let i = 0; i < count; i++) {
    const p = s.people[i]!;
    if (!adult(w, p) || p.spouse >= 0 || ageOf(w, p) > 40 || !ofNote(w, p) || p.first < 0) continue;
    if (!chance(w.h, PEOPLE.marry, 100)) continue;
    marry(w, p.id);
  }
  // Children.
  for (let i = 0; i < count; i++) {
    const p = s.people[i]!;
    if (!alive(p) || p.spouse < 0 || p.spouse < p.id || p.marriage < 0) continue;
    const q = s.people[p.spouse]!;
    if (!alive(q)) continue;
    const younger = Math.min(ageOf(w, p), ageOf(w, q));
    if (younger > PEOPLE.childUntil || p.children.length >= PEOPLE.maxChildren) continue;
    if (!chance(w.h, 1, PEOPLE.childEvery)) continue;
    const house = p.org >= 0 && s.orgs[p.org]!.kind === 'house' ? p : q.org >= 0 && s.orgs[q.org]!.kind === 'house' ? q : p;
    const child = newPerson(w, { home: p.home, trade: house.org >= 0 && s.orgs[house.org]!.kind === 'house' ? 'noble' : p.trade, age: 0, family: house.family, parents: [p.id, q.id], culture: p.culture, org: house.org >= 0 && s.orgs[house.org]!.kind === 'house' ? house.org : -1 });
    p.children.push(child);
    q.children.push(child);
    record(w, 'born', { person: ref.person(child), a: ref.person(p.id), b: ref.person(q.id), place: ref.place(p.home) }, [p.marriage], 0, [child]);
  }
}

/** A marriage: into another house if there is one with someone free (a political match), else a local match. */
export function marry(w: World, person: number): void {
  const s = w.s;
  const p = s.people[person]!;
  const mine = p.org >= 0 && s.orgs[p.org]!.kind === 'house' ? p.org : -1;
  let spouse = -1;
  let kind = 'married';
  const causes: number[] = [p.first];
  if (mine >= 0) {
    const others = s.people.filter(
      (q) => q.id !== person && adult(w, q) && q.spouse < 0 && q.org >= 0 && q.org !== mine && s.orgs[q.org]!.kind === 'house' && s.orgs[q.org]!.ended < 0 && ageOf(w, q) <= 40 && q.first >= 0,
    );
    if (others.length && chance(w.h, 2, 3)) {
      spouse = pick(w.h, others).id;
      kind = 'marriedHouses';
      causes.push(s.people[spouse]!.first);
    }
  }
  if (spouse < 0) spouse = newPerson(w, { home: p.home, trade: pick(w.h, ['merchant', 'officer', 'clerk', 'doctor', 'settler']), age: ageOf(w, p) + nextRange(w.h, -4, 4) });
  const q = s.people[spouse]!;
  const e = record(w, kind, { a: ref.person(person), b: ref.person(spouse), place: ref.place(p.home) }, causes, kind === 'marriedHouses' ? 2 : 0, [person, spouse]);
  p.spouse = spouse;
  q.spouse = person;
  p.marriage = e;
  q.marriage = e;
  if (kind === 'marriedHouses') improveHouses(w, p.org, q.org, e);
}

/** A match between two ruling houses warms their polities to each other. */
function improveHouses(w: World, a: number, b: number, entry: number): void {
  const ga = w.s.orgs[a]!.polity;
  const gb = w.s.orgs[b]!.polity;
  if (ga < 0 || gb < 0 || ga === gb) return;
  const r = w.s.relations.find((x) => (x.a === Math.min(ga, gb) && x.b === Math.max(ga, gb)));
  if (!r) return;
  r.score = Math.min(100, r.score + 20);
  r.causes.unshift(entry);
  if (r.causes.length > 4) r.causes.length = 4;
}

/** Is a person's temperament the kind that takes this road? Leaders' traits steer their polities. */
export function leans(w: World, person: number, toward: readonly Trait[], against: readonly Trait[] = []): number {
  const p = w.s.people[person];
  if (!p) return 0;
  let n = 0;
  for (const t of toward) if (hasTrait(p, t)) n++;
  for (const t of against) if (hasTrait(p, t)) n--;
  return n;
}
