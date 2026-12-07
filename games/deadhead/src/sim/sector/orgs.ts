// Organisations (SPEC 5.2.2, 5.2.3 step 4): companies, lenders, congregations, unions, and pirate bands.
// Each is founded by a person for a reason in the chronicle (a find, a boom, a hardship, a wage cut, an
// exile), grows or goes broke, feuds, buys officials, and is outlawed or crushed.

import { ORGS } from '../../content/sector.ts';
import { isGov } from '../../content/ships/classes.ts';
import { chance, pick } from '../rng.ts';
import { orgName } from './names.ts';
import { addRival, kill, leans, newPerson, takeOffice } from './people.ts';
import { foundSettlement, foundStation, rehouse } from './places.ts';
import { takeShip } from './ships.ts';
import { exile, formPolity } from './polities.ts';
import type { Org, OrgKind, Trait } from './types.ts';
import { alive, cite, hasTrait, hops, livingPlaces, record, ref, type World } from './world.ts';
import { coverAt } from './sky.ts';

const HIDING: readonly string[] = ['comets', 'cluster', 'disc', 'belt', 'moon'];

export function foundOrg(
  w: World,
  kind: OrgKind,
  o: { base: number; founder: number; causes: number[]; trade?: Org['trade']; how?: string; fame?: 0 | 1 | 2 | 3; slots?: Record<string, string | number> },
): number {
  const s = w.s;
  const f = s.people[o.founder]!;
  const id = s.orgs.length;
  const patternKind = kind === 'company' ? o.trade || 'trading' : kind;
  const org: Org = {
    id, names: [{ name: orgName(w, patternKind, f.culture, { family: f.family, given: f.given }), from: w.year }], kind,
    trade: o.trade ?? '', founded: w.year, entry: -1, founder: o.founder, head: o.founder, headEntry: -1, base: o.base,
    wealth: kind === 'lender' ? 300 : 100, family: f.family, polity: -1, ended: -1, endEntry: -1, outlawed: -1, rival: -1,
    rivalEntry: -1, strength: 10, lastAct: w.year,
  };
  s.orgs.push(org);
  const e = record(w, o.how ?? `org.${kind}`, { org: ref.org(id), person: ref.person(o.founder), place: ref.place(o.base), ...(o.slots ?? {}) }, o.causes, o.fame ?? 2, [o.founder]);
  org.entry = e;
  org.headEntry = e;
  f.org = id;
  takeOffice(w, o.founder, 'head', ref.org(id));
  return id;
}

export function endOrg(w: World, org: number, how: string, causes: number[], fame: 0 | 1 | 2 | 3 = 2, slots: Record<string, string | number> = {}): number {
  const o = w.s.orgs[org]!;
  const e = record(w, how, { org: ref.org(org), ...slots }, causes, fame);
  o.ended = w.year;
  o.endEntry = e;
  if (o.head >= 0) {
    const h = w.s.people[o.head]!.offices.find((x) => x.kind === 'head' && x.of === ref.org(org) && x.to < 0);
    if (h) h.to = w.year;
  }
  // Its works go back to the places' own people.
  for (const p of w.s.places) for (const i of p.industries) if (i.org === org) i.org = -1;
  return e;
}

/** Is there room for another of this kind? */
function room(w: World, kind: OrgKind): boolean {
  return livingOrgs(w, kind).length < (ORGS.most[kind] ?? 3);
}

export function livingOrgs(w: World, kind?: OrgKind): Org[] {
  return w.s.orgs.filter((o) => o.ended < 0 && (!kind || o.kind === kind));
}

/** The entry of a hardship at a place in the last few years (plague, famine, a bust), or -1. */
function hardship(w: World, place: number, years: number): number {
  const tag = ref.place(place);
  for (let i = w.s.chronicle.length - 1; i >= 0; i--) {
    const e = w.s.chronicle[i]!;
    if (e.year < w.year - years) break;
    if ((e.kind === 'plague' || e.kind === 'famine' || e.kind === 'depleted' || e.kind === 'taken' || e.kind.startsWith('raid')) && e.refs.includes(tag)) return e.id;
  }
  return -1;
}

/** SPEC 5.2.3 step 4, for organisations. */
export function orgsYear(w: World): void {
  const s = w.s;
  // Founding, place by place in ID order.
  for (const p of livingPlaces(w)) {
    // A lender where money gathers.
    if (p.wealth >= ORGS.lenderWealth && p.pop >= ORGS.lenderPop && livingOrgs(w, 'lender').length < ORGS.maxLenders && !s.orgs.some((o) => o.kind === 'lender' && o.ended < 0 && o.base === p.id) && chance(w.h, 1, 8)) {
      const why = p.boom >= 0 ? p.boom : p.industries.length ? p.industries[p.industries.length - 1]!.entry : p.entry;
      foundOrg(w, 'lender', { base: p.id, founder: newPerson(w, { home: p.id, trade: 'banker', lean: ['shrewd', 'greedy', 'cautious'] }), causes: [why] });
    }
    // A company for a works that nobody owns yet.
    const works = p.industries.find((i) => i.org < 0 && i.since >= w.year - 6 && ['mine', 'refinery', 'iceWorks', 'shipyard', 'foundry', 'factory'].includes(i.kind));
    if (works && room(w, 'company') && chance(w.h, ORGS.company, 100)) {
      const trade = works.kind === 'shipyard' ? 'yards' : works.kind === 'foundry' || works.kind === 'factory' ? 'trading' : 'mining';
      const id = foundOrg(w, 'company', { base: p.id, founder: newPerson(w, { home: p.id, trade: 'merchant', lean: ['shrewd', 'ambitious', 'greedy'] }), causes: [works.entry], trade, slots: { industry: `@industry.${works.kind}` } });
      works.org = id;
      for (const q of s.places) for (const i of q.industries) if (i.org < 0 && i.kind === works.kind && q.system === p.system) i.org = id;
    }
    // A shipping company where lanes meet and money is made.
    if (p.wealth >= 1200 && room(w, 'company') && s.systems[p.system]!.beacons.length >= 2 && !s.orgs.some((o) => o.ended < 0 && o.trade === 'shipping' && o.base === p.id) && chance(w.h, 1, 40)) {
      const why = p.boom >= 0 ? p.boom : p.entry;
      foundOrg(w, 'company', { base: p.id, founder: newPerson(w, { home: p.id, trade: 'merchant', lean: ['shrewd', 'ambitious'] }), causes: [why], trade: 'shipping', slots: { industry: '' } });
    }
    // A congregation after hard times.
    const hard = hardship(w, p.id, 3);
    if (hard >= 0 && room(w, 'congregation') && !s.orgs.some((o) => o.ended < 0 && o.kind === 'congregation' && o.base === p.id) && chance(w.h, ORGS.congregation, 100)) {
      foundOrg(w, 'congregation', { base: p.id, founder: newPerson(w, { home: p.id, trade: 'preacher', lean: ['pious', 'stubborn', 'honest'] }), causes: [hard] });
    }
  }
  for (const o of livingOrgs(w)) orgYear(w, o.id);
}

function orgYear(w: World, id: number): void {
  const s = w.s;
  const o = s.orgs[id]!;
  if (o.head < 0 || !alive(s.people[o.head]!)) return;
  const base = s.places[o.base]!;
  if (base.abandoned >= 0) {
    const moved = livingPlaces(w).filter((p) => p.system === base.system || hops(w, p.system, base.system) === 1);
    if (!moved.length) {
      endOrg(w, id, 'orgScattered', [base.abandonedEntry]);
      return;
    }
    o.base = moved.sort((a, b) => b.pop - a.pop || a.id - b.id)[0]!.id;
  }
  if (o.kind === 'company') companyYear(w, id);
  else if (o.kind === 'lender') o.wealth += 20 + Math.floor(s.places[o.base]!.wealth / 200);
  else if (o.kind === 'congregation') congregationYear(w, id);
  else if (o.kind === 'union') unionYear(w, id);
  else if (o.kind === 'band') bandYear(w, id);
}

function companyYear(w: World, id: number): void {
  const s = w.s;
  const o = s.orgs[id]!;
  let income = 0;
  for (const p of s.places) for (const i of p.industries) if (i.org === id && p.abandoned < 0) income += i.size * 25;
  if (o.trade === 'shipping') income += 20 + s.ships.filter((x) => x.lost < 0 && x.owner === ref.org(id)).length * 15;
  o.wealth += income - 40;
  // A company that has fallen on hard times cuts wages, and that makes unions.
  if (income < 40 && o.wealth < 150 && w.year - o.lastAct >= 8 && chance(w.h, 1, 3)) {
    o.lastAct = w.year;
    const at = s.places.find((p) => p.abandoned < 0 && p.industries.some((i) => i.org === id)) ?? s.places[o.base]!;
    const why = at.bust >= 0 ? at.bust : o.entry;
    const e = record(w, 'wageCut', { org: ref.org(id), place: ref.place(at.id), person: ref.person(o.head) }, [why], 1, [o.head]);
    at.mood -= 8;
    cite(at.moodCauses, e);
    if (room(w, 'union') && !s.orgs.some((u) => u.kind === 'union' && u.ended < 0 && u.base === at.id) && chance(w.h, ORGS.union, 100)) {
      const u = foundOrg(w, 'union', { base: at.id, founder: newPerson(w, { home: at.id, trade: 'organiser', lean: ['stubborn', 'brave', 'honest'] }), causes: [e] });
      s.orgs[u]!.rival = id;
      s.orgs[u]!.rivalEntry = e;
    }
  }
  if (o.wealth < -200) {
    const why = s.chronicle.slice(-300).reverse().find((e) => e.refs.includes(ref.org(id)) && ['wageCut', 'strike', 'sabotage', 'raid.ship', 'shipLost', 'depleted'].some((k) => e.kind.startsWith(k)));
    endOrg(w, id, 'bankrupt', [why ? why.id : o.entry], 2, { person: ref.person(o.head) });
    return;
  }
  // Feuds between companies in the same trade and the same system.
  if (o.rival < 0 && chance(w.h, 1, 10)) {
    const sys = s.places[o.base]!.system;
    const other = livingOrgs(w, 'company').find((c) => c.id !== id && c.trade === o.trade && c.rival < 0 && s.places[c.base]!.system === sys);
    if (other) {
      const e = record(w, 'feud', { a: ref.org(id), b: ref.org(other.id), person: ref.person(o.head), other: ref.person(other.head) }, [Math.max(o.entry, other.entry)], 2, [o.head, other.head]);
      o.rival = other.id;
      o.rivalEntry = e;
      other.rival = id;
      other.rivalEntry = e;
      addRival(w, o.head, other.head, e);
    }
  } else if (o.rival >= 0) {
    const r = s.orgs[o.rival]!;
    if (r.ended >= 0) {
      o.rival = -1;
    } else if (chance(w.h, 1, 12)) {
      const e = record(w, 'feudEnded', { a: ref.org(id), b: ref.org(r.id) }, [o.rivalEntry], 1);
      o.rival = -1;
      r.rival = -1;
      o.rivalEntry = e;
    } else if (chance(w.h, 1, 8)) {
      if (hasTrait(s.people[o.head], 'cruel') && chance(w.h, 1, 3) && r.head >= 0) {
        const e = record(w, 'murder', { person: ref.person(o.head), other: ref.person(r.head), org: ref.org(id) }, [o.rivalEntry], 2, [o.head]);
        kill(w, r.head, 'murdered', e, 2, { by: ref.person(o.head) });
      } else if (o.wealth > r.wealth * 2 && r.wealth < 300) {
        const e = endOrg(w, r.id, 'takeover', [o.rivalEntry], 2, { by: ref.org(id) });
        for (const p of s.places) for (const i of p.industries) if (i.org < 0 && i.entry >= 0 && s.chronicle[i.entry] && p.system === s.places[r.base]!.system) i.org = id;
        for (const sh of s.ships) if (sh.lost < 0 && sh.owner === ref.org(r.id)) {
          sh.owner = ref.org(id);
          sh.owners.push({ ref: sh.owner, from: w.year, entry: e });
        }
        o.rival = -1;
      } else {
        const e = record(w, 'sabotage', { a: ref.org(id), b: ref.org(r.id) }, [o.rivalEntry], 1);
        r.wealth -= 120;
        r.rivalEntry = e;
      }
    }
  }
  // Buying officials: a rich company and a greedy governor.
  const g = s.places[o.base]!.owner;
  if (g >= 0 && o.wealth > 600 && !s.polities[g]!.bought.some((b) => b.org === id) && chance(w.h, 1, 12)) {
    const pol = s.polities[g]!;
    if (hasTrait(s.people[pol.leader], 'greedy') || hasTrait(s.people[pol.leader], 'vain') || chance(w.h, 1, 6)) {
      const e = record(w, 'bribed', { org: ref.org(id), polity: ref.polity(g), person: ref.person(o.head), other: ref.person(pol.leader) }, [o.entry, pol.leaderEntry], 1, [o.head, pol.leader]);
      pol.bought.push({ org: id, entry: e });
      o.wealth -= 200;
    }
  } else if (g >= 0) {
    // An honest leader finds out.
    const pol = s.polities[g]!;
    const b = pol.bought.find((x) => x.org === id);
    if (b && hasTrait(s.people[pol.leader], 'honest') && chance(w.h, 1, 4)) {
      const e = record(w, 'scandal', { org: ref.org(id), polity: ref.polity(g), person: ref.person(pol.leader), other: ref.person(o.head) }, [b.entry, pol.leaderEntry], 2, [pol.leader]);
      pol.bought = pol.bought.filter((x) => x.org !== id);
      exile(w, o.head, e, pol.leader);
      o.head = -1;
      const succ = newPerson(w, { home: o.base, trade: 'merchant', lean: ['cautious', 'shrewd'] });
      o.head = succ;
      takeOffice(w, succ, 'head', ref.org(id));
      o.headEntry = record(w, 'headChosen', { person: ref.person(succ), org: ref.org(id), was: '' }, [e], 1, [succ]);
    }
  }
}

function congregationYear(w: World, id: number): void {
  const s = w.s;
  const o = s.orgs[id]!;
  const base = s.places[o.base]!;
  o.strength = Math.min(100, o.strength + 1 + (base.hunger > 0 || base.plague >= 0 ? 4 : 0));
  if (o.outlawed >= 0) return;
  const g = base.owner;
  if (g < 0) return;
  const pol = s.polities[g]!;
  // Persecution: a cruel or proud leader of another faith outlaws a strong congregation; the faithful leave.
  if (pol.kind !== 'congregation' && o.polity < 0 && o.strength >= 35 && leans(w, pol.leader, ['cruel', 'proud', 'stubborn'], ['generous', 'pious']) > 0 && chance(w.h, 1, 6)) {
    const e = record(w, 'outlawed.congregation', { org: ref.org(id), polity: ref.polity(g), person: ref.person(pol.leader) }, [o.entry, pol.leaderEntry], 2, [pol.leader]);
    o.outlawed = e;
    exodus(w, id, e);
  }
}

/** The faithful leave to found a place of their own, beyond the reach of the polity that drove them out. */
function exodus(w: World, org: number, cause: number): void {
  const s = w.s;
  const o = s.orgs[org]!;
  const from = s.places[o.base]!;
  const free = s.bodies.filter(
    (b) => s.systems[b.system]!.charted >= 0 && (b.kind === 'world' ? b.quality !== 'hostile' || b.gas === 0 : b.kind === 'moon') &&
      !s.places.some((p) => p.body === b.id && p.abandoned < 0 && p.kind === 'settlement') &&
      !s.places.some((p) => p.system === b.system && p.abandoned < 0 && p.owner === from.owner),
  );
  if (!free.length) return;
  free.sort((a, b) => (a.quality === 'fair' ? 0 : a.quality === 'marginal' ? 1 : 2) - (b.quality === 'fair' ? 0 : b.quality === 'marginal' ? 1 : 2) || a.id - b.id);
  const body = free[0]!;
  const place = foundSettlement(w, body.id, from.id, o.head, 'exile', [cause], org);
  if (place < 0) return;
  const p = s.places[place]!;
  p.owner = -1;
  if (p.pop >= 300) {
    formPolity(w, { kind: 'congregation', capital: place, leader: o.head, how: 'formed.exodus', causes: [p.entry], places: [place], company: -1, slots: { org: ref.org(org) } });
    o.polity = s.polities.length - 1;
  }
  // The congregation goes with its faithful; it stays outlawed where it was driven out.
  o.base = place;
}

function unionYear(w: World, id: number): void {
  const s = w.s;
  const o = s.orgs[id]!;
  o.strength = Math.min(100, o.strength + 2);
  const boss = o.rival >= 0 ? s.orgs[o.rival]! : null;
  if (!boss || boss.ended >= 0) {
    if (chance(w.h, 1, 10)) endOrg(w, id, 'unionDissolved', [boss && boss.endEntry >= 0 ? boss.endEntry : o.entry], 1);
    return;
  }
  if (!chance(w.h, 1, 6)) return;
  const at = s.places[o.base]!;
  const e = record(w, 'strike', { org: ref.org(id), other: ref.org(boss.id), place: ref.place(at.id), person: ref.person(o.head) }, [o.rivalEntry, o.entry], 2, [o.head]);
  boss.wealth -= 100;
  if (hasTrait(s.people[boss.head], 'cruel') || (boss.wealth > 300 && chance(w.h, 1, 2))) {
    const broke = record(w, 'strikeBroken', { org: ref.org(id), other: ref.org(boss.id), place: ref.place(at.id), person: ref.person(boss.head) }, [e], 2, [boss.head]);
    at.mood -= 15;
    cite(at.moodCauses, broke);
    addRival(w, o.head, boss.head, broke);
    if (hasTrait(s.people[boss.head], 'cruel') && chance(w.h, 1, 3)) kill(w, o.head, 'strike', broke, 2);
  } else {
    const won = record(w, 'strikeWon', { org: ref.org(id), other: ref.org(boss.id), place: ref.place(at.id) }, [e], 1);
    at.mood += 6;
    cite(at.moodCauses, won);
  }
}

/** A pirate band (SPEC 5.2.2): founded by someone the sector wronged or ruined, at a haven out of reach. */
export function foundBand(w: World, person: number, cause: number): number {
  const s = w.s;
  const p = s.people[person]!;
  if (!alive(p)) return -1;
  // Out of the way: a charted system no polity holds, or failing that the one with fewest holdings.
  const systems = s.systems.filter((y) => y.charted >= 0);
  // Where they can't be seen counts for something too (SPEC 5.10.4): cover is worth up to two holdings.
  const score = (y: number) =>
    s.places.filter((q) => q.abandoned < 0 && q.system === y && q.owner >= 0).length * 10 +
    (hops(w, y, s.places[p.home]!.system) < 0 ? 50 : hops(w, y, s.places[p.home]!.system)) -
    Math.floor(coverAt(s.sky, s.systems[y]!.x, s.systems[y]!.y) / 4);
  const sys = systems.sort((a, b) => score(a.id) - score(b.id) || a.id - b.id)[0];
  if (!sys) return -1;
  const id = foundOrg(w, 'band', { base: p.home, founder: person, causes: [cause], how: 'org.band', fame: 2 });
  // Rocks to hide among first: comets at the edge, a giant's trojans, a disc, a belt; a moon last.
  const body = s.bodies
    .filter((b) => b.system === sys.id && b.kind !== 'world' && !s.places.some((q) => q.body === b.id && q.abandoned < 0))
    .sort((a, b) => HIDING.indexOf(a.kind) - HIDING.indexOf(b.kind) || a.id - b.id)[0];
  const haven = foundStation(w, 'haven', sys.id, body ? body.id : -1, person, [s.orgs[id]!.entry], id);
  if (haven >= 0) s.orgs[id]!.base = haven;
  p.trade = 'pirate';
  p.home = s.orgs[id]!.base;
  return id;
}

function bandYear(w: World, id: number): void {
  const s = w.s;
  const o = s.orgs[id]!;
  const haven = s.places[o.base]!;
  // Navies that have outlawed it hunt it.
  for (const g of s.polities) {
    if (g.fell >= 0 || !g.smuggling.length) continue;
    const outlawry = s.chronicle[o.outlawed];
    if (o.outlawed < 0 || !outlawry || !outlawry.refs.includes(ref.polity(g.id))) continue;
    if (hops(w, s.places[g.capital]!.system, haven.system) < 0) continue;
    if (!chance(w.h, Math.min(40, Math.floor(g.navy / 4)), 100)) continue;
    const e = record(w, 'bandCrushed', { org: ref.org(id), polity: ref.polity(g.id), place: ref.place(haven.id), person: g.admiral >= 0 ? ref.person(g.admiral) : '' }, [o.outlawed], 2, g.admiral >= 0 ? [g.admiral] : []);
    if (o.head >= 0 && alive(s.people[o.head]!)) kill(w, o.head, 'hanged', e, 2, { polity: ref.polity(g.id) });
    endOrg(w, id, 'bandEnded', [e], 1);
    if (haven.role === 'haven' && haven.abandoned < 0) {
      haven.abandoned = w.year;
      haven.abandonedEntry = record(w, 'havenCleared', { place: ref.place(haven.id), polity: ref.polity(g.id) }, [e], 1);
      rehouse(w, haven.id);
    }
    // Its ships are taken as prizes and sold.
    for (const sh of s.ships) {
      if (sh.lost >= 0 || sh.owner !== ref.org(id)) continue;
      sh.owner = ref.polity(g.id);
      sh.owners.push({ ref: sh.owner, from: w.year, entry: e });
      sh.at = g.capital;
    }
    return;
  }
  if (!chance(w.h, ORGS.raid, 100)) return;
  const reach = livingPlaces(w).filter((p) => p.id !== haven.id && p.role !== 'haven' && (p.system === haven.system || hops(w, p.system, haven.system) === 1));
  if (!reach.length) return;
  const target = pick(w.h, reach);
  // Anything but a government's kind of hull or another band's ship.
  const ships = s.ships.filter((sh) => sh.lost < 0 && sh.at === target.id && !isGov(sh.cls) && !(sh.owner.startsWith('#o') && s.orgs[Number(sh.owner.slice(2))]!.kind === 'band'));
  const owner = target.owner;
  if (ships.length && chance(w.h, 1, 2)) {
    const sh = pick(w.h, ships);
    const e = record(w, 'raid.ship', { org: ref.org(id), ship: ref.ship(sh.id), place: ref.place(target.id), person: ref.person(o.head) }, [o.entry, o.lastAct > o.founded ? o.headEntry : o.entry], 2, [o.head]);
    takeShip(w, sh.id, id, e);
    if (owner >= 0) cite(s.polities[owner]!.smuggling, e);
  } else {
    const e = record(w, 'raid.place', { org: ref.org(id), place: ref.place(target.id), person: ref.person(o.head) }, [o.entry], 2, [o.head]);
    target.wealth = Math.floor((target.wealth * 3) / 4);
    o.wealth += 60;
    if (owner >= 0) {
      target.mood -= 10;
      cite(target.moodCauses, e);
      cite(s.polities[owner]!.smuggling, e);
    }
  }
  o.lastAct = w.year;
  // A polity raided twice outlaws the band.
  if (owner >= 0 && o.outlawed < 0 && s.polities[owner]!.smuggling.length >= 2) {
    o.outlawed = record(w, 'outlawed.band', { org: ref.org(id), polity: ref.polity(owner) }, [s.polities[owner]!.smuggling[0]!], 2);
  }
}

/** People who might turn to piracy: the exiled, the ruined, the deserters. Called with their entry. */
export function mayTurnPirate(w: World, person: number, cause: number, odds: number): void {
  if (person < 0 || !alive(w.s.people[person]!)) return;
  const lean: Trait[] = ['reckless', 'cruel', 'proud', 'ambitious', 'brave'];
  const n = leans(w, person, lean, ['honest', 'loyal', 'cautious', 'pious']);
  if (n < 0 || !chance(w.h, odds + n * 10, 100)) return;
  if (!room(w, 'band')) return;
  foundBand(w, person, cause);
}

