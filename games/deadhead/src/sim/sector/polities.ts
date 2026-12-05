// Polities (SPEC 5.2.3 step 4, 5.3): how they form, choose leaders, tax, build navies, legislate, claim,
// annex, deal with each other, and fall. Each act cites the state it answers: a tax cites the debt, a law
// the rising or the plague or the movement behind it, a claim the founding of the place it wants back.

import { GOODS } from '../../content/goods.ts';
import { PEOPLE, POLITICS, POLITY_KINDS } from '../../content/sector.ts';
import { chance, nextInt, pick } from '../rng.ts';
import { polityName, root } from './names.ts';
import { addRival, appointAdmiral, heirOf, kill, leans, leaveOffice, newPerson, someone, takeOffice, vacate } from './people.ts';
import type { Law, Polity, PolityKind, Relation } from './types.ts';
import { adult, alive, cite, hasTrait, holdings, hops, livingPolities, nameOf, record, ref, type World } from './world.ts';

export interface FormPolity {
  kind: PolityKind;
  capital: number;
  leader: number;
  /** The record kind, e.g. 'formed.landing'. */
  how: string;
  causes: number[];
  places: number[];
  parent?: number;
  company?: number;
  slots?: Record<string, string | number>;
}

/** A new polity: its name, its founding laws (each citing its founding), its places, its leader. */
export function formPolity(w: World, o: FormPolity): number {
  const s = w.s;
  const cap = s.places[o.capital]!;
  const sys = s.systems[cap.system]!;
  const leader = s.people[o.leader]!;
  const company = o.company !== undefined && o.company >= 0 ? nameOf(s.orgs[o.company]!).replace(/^the /, '') : '';
  const rootWord = sys.name && !sys.name.includes("'") && !sys.name.includes(' ') ? sys.name : root(w, cap.culture);
  const id = s.polities.length;
  const g: Polity = {
    id, names: [{ name: polityName(w, o.kind, { root: rootWord, family: leader.family, company }), from: w.year }],
    kind: o.kind, founded: w.year, entry: -1, fell: -1, fellEntry: -1, capital: o.capital, culture: cap.culture,
    leader: o.leader, leaderEntry: -1, admiral: -1, house: -1, parent: o.parent ?? -1, treasury: 100, debt: 0, debtTo: -1,
    debtCauses: [], tax: POLITY_KINDS[o.kind]!.tax, taxEntry: -1, navy: 20, laws: [], claims: [], bought: [], smuggling: [],
    lastLaw: w.year, troubles: [], income: 0,
  };
  s.polities.push(g);
  const e = record(w, o.how, { polity: ref.polity(id), place: ref.place(o.capital), person: ref.person(o.leader), ...(o.slots ?? {}) }, o.causes, 3, [o.leader]);
  g.entry = e;
  g.leaderEntry = e;
  g.taxEntry = e;
  const k = POLITY_KINDS[o.kind]!;
  for (const good of GOODS) g.laws.push({ subject: good, status: k.goods[good] ?? 'legal', since: w.year, entry: e });
  g.laws.push({ subject: 'carry', status: k.arms, since: w.year, entry: e });
  g.laws.push({ subject: 'guns', status: k.guns, since: w.year, entry: e });
  g.laws.push({ subject: 'gaming', status: k.gaming, since: w.year, entry: e });
  takeOffice(w, o.leader, 'leader', ref.polity(id));
  for (const pl of o.places) {
    const p = s.places[pl]!;
    p.owner = id;
    p.ownerEntry = e;
    p.mood = 30;
    p.moodCauses = [e];
  }
  if (o.kind === 'house') {
    const h = s.orgs.length;
    s.orgs.push({
      id: h, names: [{ name: `House ${leader.family}`, from: w.year }], kind: 'house', trade: '', founded: w.year, entry: e,
      founder: o.leader, head: o.leader, headEntry: e, base: o.capital, wealth: 200, family: leader.family, polity: id,
      ended: -1, endEntry: -1, outlawed: -1, rival: -1, rivalEntry: -1, strength: 10, lastAct: w.year,
    });
    g.house = h;
    leader.org = h;
    takeOffice(w, o.leader, 'head', ref.org(h));
    for (const c of leader.children) if (alive(s.people[c]!)) s.people[c]!.org = h;
  }
  return id;
}

export function fallPolity(w: World, polity: number, how: string, causes: number[], slots: Record<string, string | number> = {}): number {
  const g = w.s.polities[polity]!;
  const e = record(w, how, { polity: ref.polity(polity), ...slots }, causes, 3);
  g.fell = w.year;
  g.fellEntry = e;
  if (g.leader >= 0) leaveOffice(w, g.leader, 'leader', ref.polity(polity));
  if (g.admiral >= 0) leaveOffice(w, g.admiral, 'admiral', ref.polity(polity));
  for (const r of w.s.relations) if ((r.a === polity || r.b === polity) && r.treaty !== 'none') r.treaty = 'none';
  for (const war of w.s.wars) if (war.ended < 0 && (war.a === polity || war.b === polity)) {
    war.ended = w.year;
    war.endEntry = e;
  }
  return e;
}

/** A place changes hands: its mood toward the new owner starts low if taken, and the old owner wants it back. */
export function transfer(w: World, place: number, to: number, entry: number, taken: boolean): void {
  const p = w.s.places[place]!;
  const from = p.owner;
  p.owner = to;
  p.ownerEntry = entry;
  p.mood = taken ? -45 : 15;
  p.moodCauses = [entry];
  if (p.governor >= 0) {
    leaveOffice(w, p.governor, 'governor', ref.place(place));
    p.governor = -1;
  }
  if (taken && from >= 0 && w.s.polities[from]!.fell < 0) w.s.polities[from]!.claims.push({ place, entry });
  if (to >= 0) w.s.polities[to]!.claims = w.s.polities[to]!.claims.filter((c) => c.place !== place);
  for (const g of w.s.polities) if (g.id !== from) g.claims = g.claims.filter((c) => !(c.place === place && g.id === to));
  // The capital lost: the next-largest holding takes its place.
  if (from >= 0 && w.s.polities[from]!.capital === place) {
    const left = holdings(w, from);
    if (left.length) w.s.polities[from]!.capital = left.sort((a, b) => b.pop - a.pop || a.id - b.id)[0]!.id;
  }
}

export function relation(w: World, a: number, b: number): Relation | null {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return w.s.relations.find((r) => r.a === lo && r.b === hi) ?? null;
}

/** Does a polity hold anything in, or next to, this system? */
function near(w: World, polity: number, system: number): boolean {
  return holdings(w, polity).some((p) => p.system === system || hops(w, p.system, system) === 1);
}

export function neighbours(w: World, a: number, b: number): boolean {
  const ha = holdings(w, a);
  return ha.some((p) => near(w, b, p.system));
}

export function atWar(w: World, a: number, b: number): boolean {
  return w.s.wars.some((x) => x.ended < 0 && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
}

/** A leader is gone: their successor is chosen as the polity's kind chooses (SPEC 5.2.3 step 2). */
export function onLeaderLost(w: World, polity: number, was: number, cause: number): void {
  const g = w.s.polities[polity]!;
  const how = POLITY_KINDS[g.kind]!.succession;
  if (how === 'heir') {
    const heir = was >= 0 ? heirOf(w, was) : -1;
    if (heir < 0) {
      // No heir: the house is finished, and the polity with it. Its officers or its assembly take over.
      const e = record(w, 'noHeir', { polity: ref.polity(polity), person: was >= 0 ? ref.person(was) : '' }, [cause], 3);
      if (g.house >= 0) {
        w.s.orgs[g.house]!.ended = w.year;
        w.s.orgs[g.house]!.endEntry = e;
      }
      replacePolity(w, polity, g.admiral >= 0 && leans(w, g.admiral, ['ambitious', 'warlike']) > 0 ? 'junta' : 'federation', e);
      return;
    }
    setLeader(w, polity, heir, 'heir', [cause], { was: was >= 0 ? ref.person(was) : '' });
    // A younger sibling passed over may contest it, and take part of the domain with them.
    const sibs = w.s.people.filter((p) => p.id !== heir && adult(w, p) && p.parents.length > 0 && p.parents.some((x) => w.s.people[heir]!.parents.includes(x)));
    const rival = sibs.find((p) => hasTrait(p, 'ambitious') || hasTrait(p, 'proud'));
    if (rival && holdings(w, polity).length >= 3 && chance(w.h, 1, 3)) splitHouse(w, polity, rival.id, g.leaderEntry);
    return;
  }
  if (how === 'officer') {
    if (g.admiral >= 0 && g.admiral !== was && alive(w.s.people[g.admiral]!)) {
      const adm = g.admiral;
      leaveOffice(w, adm, 'admiral', ref.polity(polity));
      g.admiral = -1;
      setLeader(w, polity, adm, 'juntaSucceeded', [cause]);
      if (leans(w, adm, ['peaceable', 'honest', 'cautious'], ['ambitious', 'cruel']) > 0 && chance(w.h, 1, 2)) {
        replacePolity(w, polity, 'federation', g.leaderEntry);
        return;
      }
      appointAdmiral(w, polity, g.leaderEntry);
      return;
    }
    setLeader(w, polity, newPerson(w, { home: g.capital, trade: 'officer', lean: ['warlike', 'cruel', 'ambitious'] }), 'juntaSucceeded', [cause]);
    return;
  }
  if (how === 'board') {
    const company = w.s.orgs.find((o) => o.polity === polity && o.kind === 'company');
    if (!company || company.ended >= 0) {
      replacePolity(w, polity, 'federation', company && company.endEntry >= 0 ? company.endEntry : cause);
      return;
    }
    setLeader(w, polity, newPerson(w, { home: g.capital, trade: 'merchant', lean: ['shrewd', 'greedy', 'cautious'] }), 'appointedBy', [cause, company.headEntry], { org: ref.org(company.id) });
    return;
  }
  if (how === 'appointed') {
    const p = g.parent >= 0 ? w.s.polities[g.parent]! : null;
    if (!p || p.fell >= 0) {
      replacePolity(w, polity, 'federation', p && p.fellEntry >= 0 ? p.fellEntry : cause);
      return;
    }
    setLeader(w, polity, newPerson(w, { home: g.capital, trade: 'officer', lean: ['loyal', 'cautious', 'cruel'] }), 'appointedBy', [cause, p.leaderEntry], { org: ref.polity(p.id) });
    return;
  }
  if (how === 'elders') {
    setLeader(w, polity, someone(w, g.capital, 'preacher', ['pious', 'honest', 'stubborn']), 'chosen', [cause]);
    return;
  }
  election(w, polity, -1, cause);
}

function setLeader(w: World, polity: number, who: number, how: string, causes: number[], slots: Record<string, string | number> = {}): void {
  const g = w.s.polities[polity]!;
  g.leader = who;
  takeOffice(w, who, 'leader', ref.polity(polity));
  g.leaderEntry = record(w, how, { person: ref.person(who), polity: ref.polity(polity), ...slots }, causes, 2, [who]);
  if (g.house >= 0) {
    const h = w.s.orgs[g.house]!;
    if (h.head !== who) {
      if (h.head >= 0) leaveOffice(w, h.head, 'head', ref.org(h.id));
      h.head = who;
      h.headEntry = g.leaderEntry;
      takeOffice(w, who, 'head', ref.org(h.id));
    }
    w.s.people[who]!.org = h.id;
  }
}

/** An election: the incumbent (if standing) against a challenger, or two new candidates. The loser bears a grudge. */
function election(w: World, polity: number, incumbent: number, cause: number): void {
  const g = w.s.polities[polity]!;
  const a = incumbent >= 0 ? incumbent : someone(w, g.capital, 'politician', ['ambitious', 'shrewd', 'honest']);
  let b = someone(w, g.capital, 'politician', ['ambitious', 'proud', 'generous']);
  if (b === a) b = newPerson(w, { home: g.capital, trade: 'politician', lean: ['ambitious'] });
  const score = (p: number) => 2 + leans(w, p, ['shrewd', 'ambitious', 'generous', 'honest'], ['cruel', 'vain']) + (p === incumbent ? 1 : 0) + nextInt(w.h, 4);
  const [win, lose] = score(a) >= score(b) ? [a, b] : [b, a];
  if (incumbent >= 0 && win !== incumbent) leaveOffice(w, incumbent, 'leader', ref.polity(polity));
  if (incumbent >= 0 && win === incumbent) {
    g.leaderEntry = record(w, 'reelected', { person: ref.person(win), other: ref.person(lose), polity: ref.polity(polity) }, [cause], 1, [win, lose]);
  } else {
    g.leader = win;
    takeOffice(w, win, 'leader', ref.polity(polity));
    g.leaderEntry = record(w, 'elected', { person: ref.person(win), other: ref.person(lose), polity: ref.polity(polity), was: incumbent >= 0 ? ref.person(incumbent) : '' }, [cause], 2, [win, lose]);
  }
  addRival(w, win, lose, g.leaderEntry);
}

/** One polity ends and another takes its places, treasury, and debts (a coup, a restoration, a lapse). */
export function replacePolity(w: World, polity: number, kind: PolityKind, cause: number, leader = -1): number {
  const g = w.s.polities[polity]!;
  const places = holdings(w, polity).map((p) => p.id);
  const how = kind === 'junta' ? 'formed.coup' : kind === 'federation' ? 'formed.restored' : 'formed.replaced';
  const fell = fallPolity(w, polity, 'fell.replaced', [cause]);
  if (places.length === 0) return -1;
  let who = leader;
  if (who < 0) who = kind === 'junta' && g.admiral >= 0 && alive(w.s.people[g.admiral]!) ? g.admiral : someone(w, g.capital, kind === 'junta' ? 'officer' : 'politician', ['ambitious', 'honest', 'shrewd']);
  const capital = places.includes(g.capital) ? g.capital : places[0]!;
  const id = formPolity(w, { kind, capital, leader: who, how, causes: [fell, cause], places, parent: g.parent, slots: { was: ref.polity(polity) } });
  const n = w.s.polities[id]!;
  n.treasury = g.treasury;
  n.debt = g.debt;
  n.debtTo = g.debtTo;
  n.debtCauses = [...g.debtCauses];
  n.navy = g.navy;
  n.claims = [...g.claims];
  n.troubles = [...g.troubles];
  if (who === g.admiral) n.admiral = -1;
  // It inherits its predecessor's quarrels and friendships.
  for (const r of [...w.s.relations]) {
    if (r.a !== polity && r.b !== polity) continue;
    const other = r.a === polity ? r.b : r.a;
    if (w.s.polities[other]!.fell >= 0) continue;
    w.s.relations.push({ a: Math.min(id, other), b: Math.max(id, other), score: r.score, causes: [n.entry, ...r.causes].slice(0, 4), treaty: 'none', treatyEntry: -1, embargo: r.embargo, incidents: r.incidents });
  }
  w.s.relations.sort((x, y) => x.a - y.a || x.b - y.b);
  for (const war of w.s.wars) {
    if (war.endEntry !== fell) continue;
    // A war the old government was fighting goes on under the new one.
    war.ended = -1;
    war.endEntry = -1;
    if (war.a === polity) war.a = id;
    if (war.b === polity) war.b = id;
  }
  return id;
}

/** A passed-over sibling takes part of the domain and declares their own house. */
function splitHouse(w: World, polity: number, rival: number, cause: number): void {
  const g = w.s.polities[polity]!;
  const away = holdings(w, polity).filter((p) => p.id !== g.capital).sort((a, b) => b.pop - a.pop || a.id - b.id);
  const seat = away[0];
  if (!seat) return;
  const e = record(w, 'contested', { person: ref.person(rival), other: ref.person(g.leader), polity: ref.polity(polity), place: ref.place(seat.id) }, [cause], 3, [rival, g.leader]);
  addRival(w, rival, g.leader, e);
  const places = away.filter((p) => p.system === seat.system).map((p) => p.id);
  const id = formPolity(w, { kind: 'house', capital: seat.id, leader: rival, how: 'formed.split', causes: [e], places, parent: polity, slots: { was: ref.polity(polity) } });
  w.s.relations.push({ a: Math.min(polity, id), b: Math.max(polity, id), score: -55, causes: [e], treaty: 'none', treatyEntry: -1, embargo: -1, incidents: 0 });
  w.s.relations.sort((x, y) => x.a - y.a || x.b - y.b);
  g.claims.push({ place: seat.id, entry: e });
}

function law(g: Polity, subject: string): Law {
  return g.laws.find((l) => l.subject === subject)!;
}

/** A law's subject that isn't a good: named by `lawSubject.<subject>`. `carry` and `guns` have statuses of their own. */
const NAMED = ['carry', 'guns', 'gaming'];

/**
 * A law changed, and the entry that says so. `month`: given, nothing is rolled for the entry (the card tables'
 * law in the history, which follows its causes and leaves every other roll where it was).
 */
export function setLaw(w: World, polity: number, subject: string, status: string, why: string, causes: number[], month = 0): number {
  const g = w.s.polities[polity]!;
  const l = law(g, subject);
  const own = subject === 'carry' || subject === 'guns';
  const e = record(w, `law.${why}`, { polity: ref.polity(polity), subject: NAMED.includes(subject) ? `@lawSubject.${subject}` : `@good.${subject}`, status: `@status.${own ? subject + '.' : ''}${status}`, person: g.leader >= 0 ? ref.person(g.leader) : '' }, causes, 2, g.leader >= 0 ? [g.leader] : [], [], month);
  l.status = status;
  l.since = w.year;
  l.entry = e;
  // The tables' law keeps its own time (`POLITICS.gaming.years`): it doesn't hold up the laws on goods.
  if (subject !== 'gaming') g.lastLaw = w.year;
  return e;
}

/** The latest entry of a kind about a polity's holdings within some years, or -1. */
function recent(w: World, polity: number, kinds: string[], years: number): number {
  const places = holdings(w, polity).map((p) => ref.place(p.id));
  const tag = ref.polity(polity);
  for (let i = w.s.chronicle.length - 1; i >= 0; i--) {
    const e = w.s.chronicle[i]!;
    if (e.year < w.year - years) break;
    if (!kinds.some((k) => e.kind === k || e.kind.startsWith(k + '.'))) continue;
    if (e.refs.includes(tag) || e.refs.some((r) => places.includes(r))) return e.id;
  }
  return -1;
}

/** SPEC 5.2.3 step 4, for polities: money, navy, laws, claims, dealings with others, coups, and falls. */
export function politiesYear(w: World): void {
  const s = w.s;
  for (const g of livingPolities(w)) {
    const held = holdings(w, g.id);
    if (held.length === 0) {
      const last = s.chronicle.filter((e) => e.refs.includes(ref.polity(g.id))).pop();
      fallPolity(w, g.id, 'fell.lost', [last ? last.id : g.entry]);
      continue;
    }
    if (g.leader < 0 || !alive(s.people[g.leader]!)) onLeaderLost(w, g.id, -1, g.leaderEntry);
    if (g.fell >= 0) continue;
    money(w, g.id);
    if (POLITY_KINDS[g.kind]!.succession === 'election' && w.year - s.chronicle[g.leaderEntry]!.year >= PEOPLE.term && g.leader >= 0) election(w, g.id, g.leader, g.leaderEntry);
    legislate(w, g.id);
    gamingLaw(w, g.id);
    claims(w, g.id);
    annex(w, g.id);
    coup(w, g.id);
  }
  dealings(w);
}

function money(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  g.treasury += g.income;
  g.treasury -= Math.floor((g.navy * POLITICS.navyUpkeep) / 10);
  if (g.debt > 0) {
    g.debt += Math.floor(g.debt / 20);
    const pay = Math.min(g.debt, Math.max(0, Math.floor(g.treasury / 2)));
    g.debt -= pay;
    g.treasury -= pay;
    if (g.debt === 0) {
      const e = record(w, 'debtPaid', { polity: ref.polity(polity), org: g.debtTo >= 0 ? ref.org(g.debtTo) : '' }, [g.debtCauses[0] ?? g.entry], 1);
      g.debtCauses = [];
      g.debtTo = -1;
      if (g.tax > POLITY_KINDS[g.kind]!.tax && leans(w, g.leader, ['generous', 'honest', 'cautious'], ['greedy']) >= 0) {
        g.tax = Math.max(POLITY_KINDS[g.kind]!.tax, g.tax - 4);
        g.taxEntry = record(w, 'taxLowered', { polity: ref.polity(polity), tax: g.tax, person: ref.person(g.leader) }, [e, g.leaderEntry], 1, [g.leader]);
        for (const p of holdings(w, polity)) {
          p.mood = Math.min(100, p.mood + 8);
          cite(p.moodCauses, g.taxEntry);
        }
      }
    }
  }
  if (g.treasury < 0) {
    const lenders = s.orgs.filter((o) => o.kind === 'lender' && o.ended < 0).sort((a, b) => b.wealth - a.wealth || a.id - b.id);
    const why = g.debtCauses[0] ?? g.troubles[0] ?? recent(w, polity, ['warDeclared', 'battle', 'famine', 'admiral'], 10);
    const lender = g.debtTo >= 0 && s.orgs[g.debtTo]!.ended < 0 ? s.orgs[g.debtTo]! : lenders[0];
    if (lender) {
      const need = -g.treasury + 60;
      const e = record(w, 'borrowed', { polity: ref.polity(polity), org: ref.org(lender.id), sum: need * 100 }, [why >= 0 ? why : g.entry], 1);
      g.debt += need;
      g.debtTo = lender.id;
      cite(g.debtCauses, e);
      lender.wealth += Math.floor(need / 10);
      g.treasury = 60;
    } else {
      g.treasury = 0;
    }
  }
  if (g.debt > Math.max(60, g.income * 3) && g.tax < 32) {
    g.tax += 4;
    g.taxEntry = record(w, 'taxRaised', { polity: ref.polity(polity), tax: g.tax, person: ref.person(g.leader) }, [g.debtCauses[0] ?? g.entry], 2, [g.leader]);
    for (const p of holdings(w, polity)) {
      p.mood -= 10;
      cite(p.moodCauses, g.taxEntry);
    }
  } else if (g.debt === 0 && hasTrait(s.people[g.leader], 'greedy') && g.tax < 26 && chance(w.h, 1, 12)) {
    g.tax += 3;
    g.taxEntry = record(w, 'taxGreed', { polity: ref.polity(polity), tax: g.tax, person: ref.person(g.leader) }, [g.leaderEntry], 1, [g.leader]);
    for (const p of holdings(w, polity)) {
      p.mood -= 6;
      cite(p.moodCauses, g.taxEntry);
    }
  }
  // Navy: built when threatened, at war, or under a warlike leader; it costs, and it wears out.
  const threat = s.relations.some((r) => (r.a === polity || r.b === polity) && r.score < -25) || s.wars.some((x) => x.ended < 0 && (x.a === polity || x.b === polity));
  const want = threat || leans(w, g.leader, ['warlike', 'ambitious', 'proud'], ['peaceable']) > 0;
  if (want && g.treasury > POLITICS.buildCost && chance(w.h, POLITICS.build, 100)) {
    g.treasury -= POLITICS.buildCost;
    g.navy += 10;
  }
  g.navy = Math.max(5, g.navy - (g.navy > 60 ? 2 : 0));
}

/** SPEC 5.3: laws come from the polity's kind at its founding, and change with what happens to it. */
function legislate(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  if (w.year - g.lastLaw < 4 || !chance(w.h, POLITICS.legislate, 100)) return;
  const held = holdings(w, polity);
  const leader = g.leader;
  // A temperance movement: a congregation strong in its places bans liquor.
  const cong = s.orgs.find((o) => o.kind === 'congregation' && o.ended < 0 && o.outlawed < 0 && held.some((p) => p.id === o.base) && o.strength >= 30);
  if (cong && law(g, 'liquor').status !== 'banned' && leans(w, leader, ['pious', 'stubborn', 'honest'], ['greedy']) >= 0) {
    setLaw(w, polity, 'liquor', 'banned', 'temperance', [cong.lastAct > 0 ? cong.headEntry : cong.entry, cong.entry]);
    return;
  }
  // After a rising, private arms.
  const rising = recent(w, polity, ['crushed'], 12);
  if (rising >= 0 && law(g, 'carry').status !== 'none') {
    setLaw(w, polity, 'carry', law(g, 'carry').status === 'open' ? 'concealed' : 'none', 'afterRising', [rising]);
    return;
  }
  // After plague, livestock needs papers.
  const plague = recent(w, polity, ['plague'], 6);
  if (plague >= 0 && law(g, 'livestock').status === 'legal') {
    setLaw(w, polity, 'livestock', 'licensed', 'quarantine', [plague]);
    return;
  }
  // A laboratory's product in the streets.
  const lab = held.flatMap((p) => p.industries.filter((i) => i.kind === 'laboratory')).sort((a, b) => b.since - a.since)[0];
  if (lab && law(g, 'narcotics').status !== 'banned' && leans(w, leader, ['pious', 'cautious', 'honest', 'cruel'], ['greedy']) > 0) {
    setLaw(w, polity, 'narcotics', 'banned', 'narcotics', [lab.entry]);
    return;
  }
  // At war, ship guns are let loose; after the peace, reined in.
  const war = s.wars.find((x) => x.ended < 0 && (x.a === polity || x.b === polity));
  if (war && law(g, 'guns').status !== 'free') {
    setLaw(w, polity, 'guns', 'free', 'war', [war.entry]);
    return;
  }
  const peace = recent(w, polity, ['peace'], 10);
  if (!war && peace >= 0 && law(g, 'guns').status === 'free' && g.kind !== 'league') {
    setLaw(w, polity, 'guns', 'permit', 'peace', [peace]);
    return;
  }
  // Smuggling through its space: a banned good is licensed instead, or a licensed one banned outright.
  if (g.smuggling.length >= 2) {
    const banned = g.laws.find((l) => l.status === 'banned' && l.subject !== 'carry' && l.subject !== 'guns' && l.subject !== 'gaming' && l.subject !== 'arms' && l.subject !== 'narcotics');
    if (banned && leans(w, leader, ['shrewd', 'greedy'], ['pious', 'stubborn']) > 0) {
      setLaw(w, polity, banned.subject, 'licensed', 'smuggling', [g.smuggling[0]!, banned.entry]);
      g.smuggling = [];
      return;
    }
  }
  // A greedy leader licenses a legal good for the tariff; an honest or generous one repeals a licence.
  if (hasTrait(s.people[leader], 'greedy')) {
    const legal = g.laws.filter((l) => l.status === 'legal' && ['luxuries', 'liquor', 'electronics', 'medicine', 'fuel', 'machinery'].includes(l.subject));
    if (legal.length) {
      setLaw(w, polity, pick(w.h, legal).subject, 'licensed', 'tariff', [g.leaderEntry]);
      return;
    }
  }
  if (leans(w, leader, ['generous', 'honest', 'shrewd'], ['greedy', 'pious', 'cruel']) > 0) {
    const lic = g.laws.filter((l) => l.status === 'licensed' && l.subject !== 'carry' && l.subject !== 'guns' && l.subject !== 'arms' && l.subject !== 'narcotics');
    if (lic.length) {
      const l = pick(w.h, lic);
      setLaw(w, polity, l.subject, 'legal', 'repeal', [g.leaderEntry, l.entry]);
      return;
    }
  }
  // A pious leader bans what the congregation preaches against.
  if (hasTrait(s.people[leader], 'pious') && law(g, 'liquor').status === 'legal') {
    setLaw(w, polity, 'liquor', 'licensed', 'piety', [g.leaderEntry]);
  }
}

/**
 * The card tables (SPEC 5.3, 7.7): shut by a congregation that has already shut the bars, by a pious leader, or
 * after a rising put down (no rooms where people gather at night); opened again by a leader who wants the
 * house's share for a treasury in debt, or by one who came in since and has no quarrel with them. Nothing is
 * rolled, here or for the entry's month: each change follows its cause, and every other roll in the history
 * falls where it would have without this law.
 */
function gamingLaw(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  const l = law(g, 'gaming');
  const n = POLITICS.gaming;
  if (!l || g.leader < 0 || w.year - l.since < n.years) return;
  const leader = s.people[g.leader];
  const month = 1 + ((polity * 5 + w.year * 7) % 12);
  if (l.status !== 'banned') {
    const liquor = law(g, 'liquor');
    const held = holdings(w, polity);
    const cong = s.orgs.find((o) => o.kind === 'congregation' && o.ended < 0 && o.outlawed < 0 && held.some((p) => p.id === o.base) && o.strength >= n.congregation);
    if (cong && liquor.status === 'banned' && w.year - liquor.since >= n.afterLiquor && leans(w, g.leader, ['pious', 'stubborn', 'honest'], ['greedy', 'reckless']) > 0) {
      setLaw(w, polity, 'gaming', 'banned', 'gaming.temperance', [liquor.entry, cong.entry], month);
      return;
    }
    if (hasTrait(leader, 'pious') && !hasTrait(leader, 'greedy')) {
      setLaw(w, polity, 'gaming', 'banned', 'gaming.piety', [g.leaderEntry], month);
      return;
    }
    const rising = recent(w, polity, ['crushed'], n.afterRising);
    if (rising >= 0) setLaw(w, polity, 'gaming', 'banned', 'gaming.afterRising', [rising], month);
    return;
  }
  if (g.debt > 0 && leans(w, g.leader, ['greedy', 'shrewd', 'ambitious'], ['pious']) > 0) {
    setLaw(w, polity, 'gaming', 'legal', 'gaming.revenue', [g.debtCauses[0] ?? g.leaderEntry, l.entry], month);
    return;
  }
  // A leader who came in since the tables were shut, and isn't one to keep them so.
  if (g.leaderEntry > l.entry && leans(w, g.leader, ['generous', 'reckless', 'greedy', 'vain'], ['pious', 'stubborn', 'cautious']) > 0) {
    setLaw(w, polity, 'gaming', 'legal', 'gaming.repeal', [g.leaderEntry, l.entry], month);
  }
}

/** Claims on places of the polity's own people held by others, and on places taken from it (kept by transfer). */
function claims(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  if (!chance(w.h, 1, 10) || leans(w, g.leader, ['ambitious', 'proud', 'warlike'], ['peaceable', 'cautious']) <= 0) return;
  // It wants places its own people founded, or its own folk held by another folk.
  const want = s.places.filter(
    (p) => p.abandoned < 0 && p.owner >= 0 && p.owner !== polity && near(w, polity, p.system) && !g.claims.some((c) => c.place === p.id) &&
      ((p.parent >= 0 && s.places[p.parent]!.owner === polity) || (p.culture === g.culture && s.polities[p.owner]!.culture !== g.culture)),
  );
  if (!want.length) return;
  const p = want.sort((a, b) => b.pop - a.pop || a.id - b.id)[0]!;
  const e = record(w, 'claim', { polity: ref.polity(polity), place: ref.place(p.id), other: ref.polity(p.owner), person: ref.person(g.leader) }, [p.entry, g.leaderEntry], 2, [g.leader]);
  g.claims.push({ place: p.id, entry: e });
  const r = relation(w, polity, p.owner);
  if (r) {
    r.score -= 15;
    cite(r.causes, e);
  }
}

/** Free places near a polity join it: asking for protection after raids, or pressed by its claim. */
function annex(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  for (const p of s.places) {
    if (p.abandoned >= 0 || p.owner >= 0 || p.role === 'haven' || !near(w, polity, p.system)) continue;
    // A league's members keep to themselves.
    const raid = s.chronicle.slice(-400).reverse().find((e) => e.kind.startsWith('raid') && e.refs.includes(ref.place(p.id)) && e.year >= w.year - 6);
    const claim = g.claims.find((c) => c.place === p.id);
    if (!raid && !claim) continue;
    if (!chance(w.h, 1, raid ? 5 : 10)) continue;
    const cause = raid ? raid.id : claim ? claim.entry : p.entry;
    const e = record(w, raid ? 'annexed.protection' : 'annexed', { place: ref.place(p.id), polity: ref.polity(polity) }, [cause, g.entry], 2);
    transfer(w, p.id, polity, e, false);
    return;
  }
}

/** A coup (SPEC 5.2.3 step 4): a government in trouble, an ambitious commander. */
function coup(w: World, polity: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  if (g.kind === 'junta' || g.admiral < 0 || g.troubles.length === 0) return;
  const trouble = s.chronicle[g.troubles[0]!]!;
  if (trouble.year < w.year - 4) return;
  if (leans(w, g.admiral, ['ambitious', 'warlike', 'cruel', 'proud'], ['loyal', 'honest', 'cautious']) <= 0 || !chance(w.h, 1, 4)) return;
  const adm = g.admiral;
  const old = g.leader;
  const e = record(w, 'coup', { person: ref.person(adm), other: old >= 0 ? ref.person(old) : '', polity: ref.polity(polity) }, [trouble.id, s.people[adm]!.first], 3, [adm]);
  leaveOffice(w, adm, 'admiral', ref.polity(polity));
  g.admiral = -1;
  if (old >= 0) {
    leaveOffice(w, old, 'leader', ref.polity(polity));
    g.leader = -1;
    if (hasTrait(s.people[adm], 'cruel')) kill(w, old, 'executed', e, 2, { by: ref.person(adm) });
    else exile(w, old, e, adm);
  }
  replacePolity(w, polity, 'junta', e, adm);
}

/** Sent away: they may come back as trouble (a band, a grudge). */
export function exile(w: World, person: number, cause: number, by: number): number {
  const p = w.s.people[person]!;
  const e = record(w, 'exiled', { person: ref.person(person), by: by >= 0 ? ref.person(by) : '', place: ref.place(p.home) }, [cause], 2, by >= 0 ? [person, by] : [person]);
  for (const o of p.offices) {
    if (o.to >= 0) continue;
    o.to = w.year;
    vacate(w, o.kind, o.of, person, e);
  }
  addRival(w, person, by, e);
  const away = w.s.places.filter((x) => x.abandoned < 0 && x.owner !== w.s.places[p.home]!.owner);
  if (away.length) p.home = away[nextInt(w.h, away.length)]!.id;
  p.trade = p.trade === 'officer' ? 'officer' : 'exile';
  return e;
}

/** Contact, drift, treaties, embargoes between every pair of living polities, in ID order. */
function dealings(w: World): void {
  const s = w.s;
  const live = livingPolities(w);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      let r = relation(w, a.id, b.id);
      if (!r) {
        // First contact: when charted lanes join their holdings.
        const joined = holdings(w, a.id).some((p) => holdings(w, b.id).some((q) => hops(w, p.system, q.system) >= 0));
        if (!joined) continue;
        const e = record(w, 'contact', { a: ref.polity(a.id), b: ref.polity(b.id) }, [Math.max(a.entry, b.entry)], 1);
        const start = (a.culture === b.culture ? 15 : 0) + (a.kind === b.kind ? 10 : -5);
        r = { a: a.id, b: b.id, score: start, causes: [e], treaty: 'none', treatyEntry: -1, embargo: -1, incidents: 0 };
        s.relations.push(r);
        s.relations.sort((x, y) => x.a - y.a || x.b - y.b);
        continue;
      }
      if (atWar(w, a.id, b.id)) continue;
      // Drift: borders rub, claims rankle, kinship and treaties warm, leaders' tempers tell.
      let d = 0;
      if (neighbours(w, a.id, b.id)) d -= POLITICS.borderFriction;
      if (a.claims.some((c) => s.places[c.place]!.owner === b.id) || b.claims.some((c) => s.places[c.place]!.owner === a.id)) d -= 4;
      if (a.culture === b.culture) d += 1;
      if (r.treaty === 'pact') d += 2;
      if (r.treaty === 'alliance') d += 3;
      d += leans(w, a.leader, ['peaceable', 'generous', 'shrewd'], ['warlike', 'proud', 'cruel']) + leans(w, b.leader, ['peaceable', 'generous', 'shrewd'], ['warlike', 'proud', 'cruel']);
      if (r.score < 0 && d > 0 && r.score + d >= 0) d = 0;
      r.score = Math.max(-100, Math.min(100, r.score + d));
      // Treaties and embargoes are acts, with their causes.
      if (r.treaty === 'none' && r.score > 35 && chance(w.h, 1, 8)) {
        const common = live.find((c) => c.id !== a.id && c.id !== b.id && (atWar(w, c.id, a.id) || atWar(w, c.id, b.id) || ((relation(w, c.id, a.id)?.score ?? 0) < -40 && (relation(w, c.id, b.id)?.score ?? 0) < -40)));
        const kind = common ? 'alliance' : 'pact';
        const cause = common ? (s.wars.find((x) => x.ended < 0 && (x.a === common.id || x.b === common.id))?.entry ?? relation(w, common.id, a.id)!.causes[0]!) : r.causes[0]!;
        const e = record(w, kind, { a: ref.polity(a.id), b: ref.polity(b.id), other: common ? ref.polity(common.id) : '' }, [cause, a.leaderEntry, b.leaderEntry], 2, [a.leader, b.leader].filter((x) => x >= 0));
        r.treaty = kind;
        r.treatyEntry = e;
        cite(r.causes, e);
      } else if (r.treaty !== 'none' && r.score < 0) {
        const e = record(w, 'treatyLapsed', { a: ref.polity(a.id), b: ref.polity(b.id) }, [r.causes[0]!, r.treatyEntry], 1);
        r.treaty = 'none';
        r.treatyEntry = -1;
        cite(r.causes, e);
      }
      if (r.embargo < 0 && r.score < -35 && chance(w.h, 1, 6)) {
        const by = leans(w, a.leader, ['proud', 'greedy', 'stubborn']) >= leans(w, b.leader, ['proud', 'greedy', 'stubborn']) ? a : b;
        const other = by === a ? b : a;
        const e = record(w, 'embargo', { a: ref.polity(by.id), b: ref.polity(other.id), person: ref.person(by.leader) }, [r.causes[0]!], 2, [by.leader]);
        r.embargo = e;
        cite(r.causes, e);
      } else if (r.embargo >= 0 && r.score > -10) {
        const e = record(w, 'embargoLifted', { a: ref.polity(a.id), b: ref.polity(b.id) }, [r.causes[0]!, r.embargo], 1);
        r.embargo = -1;
        cite(r.causes, e);
      }
    }
  }
}
