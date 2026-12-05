// Places and the coarse economy (SPEC 5.2.3 steps 1 and 3, 5.4, 6.2): people, food, industries from what
// the ground holds, wealth and tax; lanes charted and bodies surveyed; colonies and stations founded for a
// reason by a named person or organisation; booms, busts, hunger, and abandonment.

import { INDUSTRIES, INDUSTRY_ORDER, type IndustryKind } from '../../content/goods.ts';
import { HISTORY } from '../../content/sector.ts';
import { chance, nextRange, pick } from '../rng.ts';
import { hoursBetween } from './geography.ts';
import { daughterCulture, placeName as namePlace, regionName, systemName } from './names.ts';
import { someone } from './people.ts';
import { formPolity, relation } from './polities.ts';
import { findCarrier } from './ships.ts';
import type { Place, PlaceKind, StationRole } from './types.ts';
import { across, capacity, cite, hops, lanesOf, livingPlaces, placeName, record, ref, type World } from './world.ts';

const FARM_FEEDS = 9000;

export function newPlace(w: World, o: { kind: PlaceKind; role: StationRole; system: number; body: number; x: number; y: number; culture: number; parent: number; founder: number; org: number; pop: number; owner: number }): Place {
  const p: Place = {
    id: w.s.places.length, names: [], system: o.system, body: o.body, kind: o.kind, role: o.role, x: o.x, y: o.y,
    founded: w.year, entry: -1, founder: o.founder, org: o.org, parent: o.parent, culture: o.culture, pop: o.pop, wealth: 50,
    industries: [], owner: o.owner, ownerEntry: -1, mood: 20, moodCauses: [], hunger: 0, hungerCause: -1, blight: 0,
    blightEntry: -1, plague: -1, crowded: -1, lastColony: w.year, boom: -1, boomUntil: -1, bust: -1, income: 0, governor: -1,
    abandoned: -1, abandonedEntry: -1,
  };
  w.s.places.push(p);
  return p;
}

/** Chart a lane (SPEC 5.2.2): the far system takes its name from the charter's culture if it has none. */
export function chartLane(w: World, lane: number, by: number, from: number, causes: number[], ship = -1): number {
  const s = w.s;
  const l = s.lanes[lane]!;
  const far = across(l, from);
  const sys = s.systems[far]!;
  const person = s.people[by]!;
  const fresh = sys.charted < 0;
  if (fresh) nameSystem(w, far, person.culture, person.family);
  const e = record(w, fresh ? 'charted' : 'chartedLane', { person: ref.person(by), from: ref.system(from), system: ref.system(far), days: l.days, ship: ship >= 0 ? ref.ship(ship) : '' }, causes, fresh ? 2 : 1, [by]);
  l.charted = e;
  if (fresh) sys.charted = e;
  // SPEC 5.10.4: the regions the lane crosses, named by the first to chart a way across them.
  for (const st of l.stretches ?? []) {
    const g = s.sky!.regions[st.region]!;
    if (g.charted >= 0) continue;
    g.name = regionName(w, person.culture, g.kind, person.family);
    g.charted = record(w, `charted${g.kind[0]!.toUpperCase()}${g.kind.slice(1)}`, { person: ref.person(by), system: ref.system(far), region: g.name }, [e], 1, [by]);
  }
  return e;
}

export function nameSystem(w: World, system: number, culture: number, family: string): void {
  const sys = w.s.systems[system]!;
  sys.name = systemName(w, culture, family);
  sys.bodies.forEach((b, i) => (w.s.bodies[b]!.name = `${sys.name} ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i]}`));
}

/** A settlement on a body. Returns its ID, or -1 if there was nowhere to put it. */
export function foundSettlement(w: World, body: number, parent: number, who: number, reason: string, causes: number[], org: number): number {
  const s = w.s;
  const b = s.bodies[body]!;
  const from = parent >= 0 ? s.places[parent]! : null;
  let culture = from ? from.culture : s.people[who]!.culture;
  // Settlers far from their culture's hearth drift into a culture of their own (SPEC 5.2.2).
  const hearth = s.cultures[culture]!.hearth;
  // The landing carried more than one people; the others make homes of their own in its colonies.
  const waiting = from ? s.cultures.find((c) => c.hearth < 0 && c.parent < 0) : undefined;
  const homeOf = waiting && chance(w.h, 1, 2) ? waiting : undefined;
  if (homeOf) {
    culture = homeOf.id;
    homeOf.hearth = b.system;
  }
  const drift = !homeOf && from && hearth >= 0 && hops(w, hearth, b.system) >= 2 && w.year > 50 && chance(w.h, 1, 3);
  const taking = from ? Math.max(250, Math.floor((from.pop * HISTORY.colonyShare) / 100)) : 1000;
  if (from) from.pop = Math.max(200, from.pop - taking);
  if (drift) culture = daughterCulture(w, culture, b.system);
  const p = newPlace(w, { kind: 'settlement', role: 'town', system: b.system, body, x: b.x, y: b.y, culture, parent, founder: who, org, pop: taking, owner: from && reason !== 'exile' ? from.owner : -1 });
  p.names.push({ name: namePlace(w, culture, 'settlement', { founder: s.people[who]!.family, parent: from ? placeName(w, from.id) : '', system: s.systems[b.system]!.name }), from: w.year });
  const ship = from ? findCarrier(w, from.id, b.system) : -1;
  p.entry = record(
    w,
    ship >= 0 ? 'founded.ship' : 'founded',
    { place: ref.place(p.id), parent: from ? ref.place(from.id) : '', person: ref.person(who), body: ref.body(body), reason: `@reason.${reason}`, ship: ship >= 0 ? ref.ship(ship) : '', org: org >= 0 ? ref.org(org) : '' },
    causes,
    2,
    [who],
  );
  p.ownerEntry = p.entry;
  p.moodCauses = [p.entry];
  if (ship >= 0) {
    s.ships[ship]!.at = p.id;
  }
  if (homeOf) homeOf.entry = record(w, 'cultureHome', { culture: ref.culture(homeOf.id), place: ref.place(p.id) }, [p.entry], 1);
  if (drift) {
    const c = s.cultures[culture]!;
    c.entry = record(w, 'culture', { culture: ref.culture(culture), parent: ref.culture(c.parent), place: ref.place(p.id) }, [p.entry], 1);
  }
  if (b.arable > 0) openIndustry(w, p, 'farm', [p.entry], -1);
  return p.id;
}

/** A station (SPEC 5.4): a fuel depot, a mining platform, a trade hub, a customs post, a yard, or a haven. */
export function foundStation(w: World, role: StationRole, system: number, body: number, who: number, causes: number[], org: number, owner = -1, at: { x: number; y: number } | null = null): number {
  const s = w.s;
  const b = body >= 0 ? s.bodies[body]! : null;
  const person = s.people[who]!;
  const x = at ? at.x : b ? b.x + 40 : 0;
  const y = at ? at.y : b ? b.y + 40 : 0;
  const p = newPlace(w, { kind: 'station', role, system, body, x, y, culture: person.culture, parent: -1, founder: who, org, pop: role === 'haven' ? 120 : 300, owner });
  p.names.push({ name: namePlace(w, person.culture, role === 'town' ? 'settlement' : role, { founder: person.family, parent: '', system: s.systems[system]!.name }), from: w.year });
  p.entry = record(w, `station.${role}`, { place: ref.place(p.id), person: ref.person(who), system: ref.system(system), body: body >= 0 ? ref.body(body) : '', org: org >= 0 ? ref.org(org) : '' }, causes, 2, [who]);
  p.ownerEntry = p.entry;
  p.moodCauses = [p.entry];
  const works: Partial<Record<StationRole, IndustryKind>> = { depot: 'refinery', platform: b && b.ore > 0 ? 'mine' : 'iceWorks', yard: 'shipyard' };
  const k = works[role];
  if (k) openIndustry(w, p, k, [p.entry], org);
  return p.id;
}

function openIndustry(w: World, p: Place, kind: IndustryKind, causes: number[], org: number): number {
  const e = record(w, 'industry', { place: ref.place(p.id), industry: `@industry.${kind}`, org: org >= 0 ? ref.org(org) : '' }, causes, kind === 'shipyard' ? 2 : 0);
  p.industries.push({ kind, size: 1, since: w.year, entry: e, org });
  return e;
}

/** The latest entry for an industry of a kind in a system (or its lane neighbours), or -1. */
function industryNear(w: World, system: number, kind: IndustryKind, reach: number): number {
  let best = -1;
  for (const q of w.s.places) {
    if (q.abandoned >= 0) continue;
    const d = q.system === system ? 0 : hops(w, q.system, system);
    if (d < 0 || d > reach) continue;
    for (const i of q.industries) if (i.kind === kind && i.entry > best) best = i.entry;
  }
  return best;
}

/** SPEC 5.2.3 step 1: food, growth, industries, depletion, wealth, tax. */
export function economyYear(w: World): void {
  const s = w.s;
  const live = livingPlaces(w);
  // Food by system: farms feed their own first, then lane neighbours not cut off by a blockade or embargo.
  const n = s.systems.length;
  const supply: number[] = new Array<number>(n).fill(0);
  const demand: number[] = new Array<number>(n).fill(0);
  for (const p of live) {
    demand[p.system]! += p.pop;
    if (p.blight === 0) for (const i of p.industries) if (i.kind === 'farm') supply[p.system]! += i.size * FARM_FEEDS;
  }
  const net = supply.map((x, i) => x - demand[i]!);
  const blockaded = (sys: number) => s.wars.find((x) => x.ended < 0 && x.blockade === sys);
  /** The main owner of a system's places, or -1. */
  const ownerOf = (sys: number) => live.filter((p) => p.system === sys).sort((a, b) => b.pop - a.pop || a.id - b.id)[0]?.owner ?? -1;
  const fed: number[] = [...net];
  /** Why each short system went short: an embargo or a blockade that cut an import, or blight. */
  const cut: number[] = new Array<number>(n).fill(-1);
  const cutKind: string[] = new Array<string>(n).fill('');
  for (let i = 0; i < n; i++) {
    if (net[i]! >= 0) continue;
    const block = blockaded(i);
    if (block) {
      cut[i] = s.chronicle.slice().reverse().find((e) => e.kind === 'blockade' && e.refs.includes(ref.system(i)))?.id ?? block.entry;
      cutKind[i] = 'blockade';
      continue;
    }
    for (const l of lanesOf(w, i)) {
      if (l.charted < 0) continue;
      const j = across(l, i);
      if (net[j]! <= 0 || blockaded(j)) continue;
      const a = ownerOf(i);
      const b = ownerOf(j);
      const r = a >= 0 && b >= 0 && a !== b ? relation(w, a, b) : null;
      if (r && r.embargo >= 0) {
        cut[i] = r.embargo;
        cutKind[i] = 'embargo';
        continue;
      }
      fed[i] = Math.min(0, fed[i]! + Math.floor(net[j]! / 2));
    }
  }
  for (const p of live) {
    const cap = capacity(w, p);
    const ownFarm = p.blight === 0 && p.industries.some((i) => i.kind === 'farm');
    const short = fed[p.system]! < 0 && !ownFarm;
    if (short) {
      if (p.hunger === 0) {
        const blight = live.find((q) => q.blight > 0 && (q.system === p.system || hops(w, q.system, p.system) === 1));
        const kind = cutKind[p.system] || (blight ? 'blight' : 'crowding');
        const why = cut[p.system]! >= 0 ? cut[p.system]! : blight ? blight.blightEntry : p.crowded >= 0 ? p.crowded : p.entry;
        // A famine is an entry once in a while; hungry years between cite the last one.
        const last = s.chronicle.length && p.hungerCause >= 0 && s.chronicle[p.hungerCause]!.kind === 'famine' && s.chronicle[p.hungerCause]!.year >= w.year - 10;
        if (!last) p.hungerCause = p.pop >= 600 ? record(w, 'famine', { place: ref.place(p.id), cause: `@why.${kind}` }, [why], 2) : why;
      }
      p.hunger = 1;
      p.pop -= Math.floor((p.pop * HISTORY.hungerLoss) / 1000);
      if (p.owner >= 0 && p.hungerCause >= 0) {
        p.mood -= 6;
        cite(p.moodCauses, p.hungerCause);
      }
    } else {
      p.hunger = 0;
      if (p.pop < cap) {
        const boom = p.boomUntil >= w.year ? 20 : 0;
        p.pop += Math.max(5, Math.floor((p.pop * (HISTORY.growth + boom)) / 1000));
        if (p.pop > cap) p.pop = cap;
      }
    }
    if (p.blight > 0) p.blight--;
    p.plague = -1;
    // Crowding: the first time a place passes its share of its room is an entry colonies cite.
    if (p.crowded < 0 && p.pop * 100 > cap * HISTORY.crowded) {
      p.crowded = record(w, 'crowded', { place: ref.place(p.id) }, [p.boom >= 0 ? p.boom : p.entry], 0);
    } else if (p.crowded >= 0 && p.pop * 2 < cap) p.crowded = -1;
    industriesYear(w, p);
    // Wealth: works and trade; the owner taxes it.
    let income = 0;
    for (const i of p.industries) income += i.size * HISTORY.industryIncome;
    income += lanesOf(w, p.system).filter((l) => l.charted >= 0).length * HISTORY.tradeIncomePerLane;
    if (p.role === 'hub') income += 80;
    income += Math.floor(p.pop / 400);
    p.income = income;
    p.wealth = Math.floor((p.wealth * HISTORY.wealthKeep) / 100) + income;
    // Mood rests toward content, and sours with distance from a capital that ignores it.
    if (p.owner >= 0) {
      const g = s.polities[p.owner]!;
      const far = hops(w, s.places[g.capital]!.system, p.system);
      if (far > 1) p.mood -= (far - 1) * HISTORY.neglect;
      if (p.mood < HISTORY.moodRest) p.mood += 2;
      else if (p.mood > HISTORY.moodRest) p.mood -= 1;
      p.mood = Math.max(-100, Math.min(100, p.mood));
    }
  }
  for (const g of s.polities) g.income = 0;
  for (const p of live) if (p.owner >= 0) s.polities[p.owner]!.income += Math.floor((p.income * s.polities[p.owner]!.tax) / 100);
  // Abandonment: too few people left.
  for (const p of live) {
    if (p.pop >= 120 || p.role === 'haven') continue;
    const why = p.bust >= 0 ? p.bust : p.hungerCause >= 0 ? p.hungerCause : p.entry;
    p.abandoned = w.year;
    p.abandonedEntry = record(w, 'abandoned', { place: ref.place(p.id) }, [why], 2);
    rehouse(w, p.id);
  }
}

/** Ships and people of note whose place is abandoned move to the nearest living place. */
export function rehouse(w: World, place: number): void {
  const s = w.s;
  const gone = s.places[place]!;
  const others = livingPlaces(w);
  if (!others.length) return;
  const score = (q: Place) => (q.system === gone.system ? 0 : 100 + Math.max(0, hops(w, q.system, gone.system, true)) * 10) - Math.floor(q.pop / 10000);
  const to = others.sort((a, b) => score(a) - score(b) || a.id - b.id)[0]!.id;
  for (const sh of s.ships) if (sh.lost < 0 && sh.at === place) sh.at = to;
  for (const g of s.polities) {
    if (g.fell >= 0 || g.capital !== place) continue;
    const left = s.places.filter((q) => q.abandoned < 0 && q.owner === g.id).sort((a, b) => b.pop - a.pop || a.id - b.id);
    if (left.length) g.capital = left[0]!.id;
  }
  for (const p of s.people) if (p.died < 0 && p.home === place) p.home = to;
  for (const o of s.orgs) if (o.ended < 0 && o.base === place) o.base = to;
}

function industriesYear(w: World, p: Place): void {
  const s = w.s;
  const b = p.body >= 0 ? s.bodies[p.body]! : null;
  for (const kind of INDUSTRY_ORDER) {
    const d = INDUSTRIES[kind];
    const have = p.industries.find((i) => i.kind === kind);
    if (have) continue;
    if (!chance(w.h, 1, 5)) continue;
    let cause = -1;
    if (kind === 'farm') continue; // farms come with the founding
    if (kind === 'ranch' && b && b.arable >= 2 && p.pop >= d.minPop) cause = p.industries.find((i) => i.kind === 'farm')?.entry ?? -1;
    if ((kind === 'mine' || kind === 'iceWorks') && b && b.surveyed >= 0 && p.kind === 'settlement' && (kind === 'mine' ? b.ore > 0 : b.ice > 0)) cause = b.surveyed;
    if (kind === 'refinery') continue; // refineries come with depots
    if (d.needs === 'people' && p.pop >= d.minPop) {
      if (kind === 'foundry') cause = industryNear(w, p.system, 'mine', 1);
      else if (kind === 'mill' || kind === 'distillery') cause = industryNear(w, p.system, 'farm', 1);
      else if (kind === 'laboratory') cause = industryNear(w, p.system, 'refinery', 1);
      else if (kind === 'factory') cause = industryNear(w, p.system, 'foundry', 1);
      else if (kind === 'shipyard') cause = industryNear(w, p.system, 'foundry', 1) >= 0 ? industryNear(w, p.system, 'foundry', 1) : p.crowded;
    }
    if (cause < 0) continue;
    const e = openIndustry(w, p, kind, [cause], -1);
    // A rich vein makes a boom.
    if ((kind === 'mine' && b && b.ore >= 260) || kind === 'shipyard') {
      p.boom = record(w, 'boom', { place: ref.place(p.id), industry: `@industry.${kind}` }, [e], 2);
      p.boomUntil = w.year + 12;
    }
    break;
  }
  // Works grow with the place, and draw down what the ground holds.
  for (const i of [...p.industries]) {
    const target = Math.max(1, Math.min(i.kind === 'farm' && b ? b.arable : 5, 1 + Math.floor(p.pop / 6000)));
    if (i.size < target && chance(w.h, 1, 4)) i.size++;
    if (i.size > target) i.size = target;
    if (!b) continue;
    const res = i.kind === 'mine' ? 'ore' : i.kind === 'iceWorks' ? 'ice' : i.kind === 'refinery' ? 'gas' : null;
    if (!res) continue;
    b[res] -= i.size;
    if (b[res] <= 0) {
      b[res] = 0;
      const e = record(w, 'depleted', { place: ref.place(p.id), industry: `@industry.${i.kind}`, body: ref.body(b.id) }, [i.entry], 2);
      p.industries = p.industries.filter((x) => x !== i);
      p.bust = e;
      p.mood -= 12;
      cite(p.moodCauses, e);
      p.boomUntil = -1;
    }
  }
  // A place whose works have all closed, on ground that can't feed it, empties out.
  if (p.bust >= 0 && p.industries.length === 0 && (!b || b.arable === 0)) p.pop -= Math.floor(p.pop / 6);
}

/** SPEC 5.2.3 step 3: charting, surveys, colonies and stations. */
export function placesYear(w: World): void {
  const s = w.s;
  const settled = (sys: number) => s.places.some((p) => p.abandoned < 0 && p.system === sys);
  // Charting the lanes out of settled systems, by captains and prospectors who live there.
  for (const l of s.lanes) {
    if (l.charted >= 0) continue;
    for (const from of [l.a, l.b]) {
      if (s.systems[from]!.charted < 0 || !settled(from)) continue;
      const home = s.places.filter((p) => p.abandoned < 0 && p.system === from).sort((a, b) => b.pop - a.pop || a.id - b.id)[0]!;
      const pressure = home.crowded >= 0 ? 2 : 1;
      if (!chance(w.h, HISTORY.chart * pressure, 100)) continue;
      const ship = s.ships.find((sh) => sh.lost < 0 && sh.at === home.id && sh.captain >= 0 && sh.cls !== 'colony');
      const by = ship ? ship.captain : someone(w, home.id, 'captain', ['reckless', 'brave', 'ambitious']);
      chartLane(w, l.id, by, from, [home.crowded >= 0 ? home.crowded : home.entry], ship ? ship.id : -1);
      break;
    }
  }
  // Surveys in charted systems.
  for (const sys of s.systems) {
    if (sys.charted < 0 || !chance(w.h, HISTORY.survey, 100)) continue;
    const left = sys.bodies.filter((b) => s.bodies[b]!.surveyed < 0);
    if (!left.length) continue;
    const b = s.bodies[pick(w.h, left)]!;
    const home = s.places.filter((p) => p.abandoned < 0 && (p.system === sys.id || hops(w, p.system, sys.id) === 1)).sort((a, c) => c.pop - a.pop || a.id - c.id)[0];
    if (!home) continue;
    const by = someone(w, home.id, 'prospector', ['shrewd', 'reckless', 'stubborn']);
    const found = b.gas > 0 ? 'gas' : b.ore >= 150 ? 'ore' : b.ice >= 120 ? 'ice' : b.arable >= 4 ? 'arable' : b.ore > 0 ? 'someOre' : 'nothing';
    b.surveyed = record(w, found === 'nothing' ? 'surveyed' : 'found', { person: ref.person(by), body: ref.body(b.id), system: ref.system(sys.id), what: `@found.${found}` }, [sys.charted], found === 'nothing' || found === 'someOre' ? 0 : 1, [by]);
  }
  // Colonies from crowded places.
  const rate = HISTORY.colonyChance[w.s.form.settled] ?? HISTORY.colonyChance.standard!;
  for (const p of livingPlaces(w)) {
    if (p.crowded < 0 || w.year - p.lastColony < HISTORY.colonyGap || !chance(w.h, rate, 100)) continue;
    const target = bestBody(w, p);
    if (target < 0) continue;
    p.lastColony = w.year;
    const company = s.orgs.find((o) => o.ended < 0 && o.kind === 'company' && o.base === p.id && s.bodies[target]!.ore > 0);
    const who = company ? company.head : someone(w, p.id, 'settler', ['ambitious', 'brave', 'stubborn'], 1);
    const colony = foundSettlement(w, target, p.id, who, company ? 'company' : 'crowding', [p.crowded, s.bodies[target]!.surveyed], company ? company.id : -1);
    // A company that settles a system its polity doesn't hold governs it under charter.
    const tsys = s.bodies[target]!.system;
    if (colony >= 0 && company && company.polity >= 0 && s.polities[company.polity]!.fell < 0) {
      // A company that already governs a charter adds the new place to it.
      const c = s.places[colony]!;
      c.owner = company.polity;
    } else if (colony >= 0 && company && !s.places.some((q) => q.id !== colony && q.abandoned < 0 && q.system === tsys && q.owner >= 0 && q.owner === p.owner)) {
      const c = s.places[colony]!;
      c.owner = -1;
      const g = formPolity(w, { kind: 'charter', capital: colony, leader: company.head, how: 'formed.charter', causes: [c.entry], places: [colony], company: company.id, slots: { org: ref.org(company.id) } });
      company.polity = g;
    }
  }
  // Stations where there is reason for one.
  for (const b of s.bodies) {
    if (b.surveyed < 0 || s.places.some((p) => p.body === b.id && p.abandoned < 0)) continue;
    const sys = b.system;
    const nearPlace = s.places.filter((p) => p.abandoned < 0 && (p.system === sys || hops(w, p.system, sys) === 1)).sort((a, c) => c.pop - a.pop || a.id - c.id)[0];
    if (!nearPlace || nearPlace.pop < 2000 || !chance(w.h, HISTORY.workFind * (b.gas > 0 ? 3 : 1), 100)) continue;
    const role: StationRole | null = b.gas > 0 ? 'depot' : (b.kind !== 'world' || b.quality === 'hostile') && (b.ore >= 150 || b.ice >= 150) ? 'platform' : null;
    if (!role) continue;
    // A system keeps two works stations at most, and one depot.
    const works = s.places.filter((q) => q.abandoned < 0 && q.system === sys && (q.role === 'depot' || q.role === 'platform'));
    if (works.length >= 2 || (role === 'depot' && works.some((q) => q.role === 'depot'))) continue;
    const company = s.orgs.find((o) => o.ended < 0 && o.kind === 'company' && (o.trade === 'mining' || o.trade === 'trading') && (s.places[o.base]!.system === sys || hops(w, s.places[o.base]!.system, sys) === 1));
    const who = company ? company.head : someone(w, nearPlace.id, role === 'depot' ? 'engineer' : 'prospector', ['shrewd', 'ambitious']);
    const owner = s.places.find((q) => q.abandoned < 0 && q.system === sys && q.owner >= 0)?.owner ?? (nearPlace.system === sys ? nearPlace.owner : -1);
    foundStation(w, role, sys, b.id, who, [b.surveyed], company ? company.id : -1, owner);
  }
  // A trade hub where lanes meet among settled systems.
  for (const sys of s.systems) {
    if (sys.charted < 0 || s.places.some((p) => p.system === sys.id && p.role === 'hub' && p.abandoned < 0)) continue;
    const lanes = lanesOf(w, sys.id).filter((l) => l.charted >= 0);
    const settledAround = lanes.filter((l) => settled(across(l, sys.id))).length;
    if (lanes.length < 2 || settledAround < 2 || !chance(w.h, 1, 25)) continue;
    const latest = lanes.sort((a, b) => b.charted - a.charted)[0]!;
    const home = s.places.filter((p) => p.abandoned < 0 && (p.system === sys.id || hops(w, p.system, sys.id) === 1)).sort((a, c) => c.wealth - a.wealth || a.id - c.id)[0];
    if (!home) continue;
    const company = s.orgs.find((o) => o.ended < 0 && o.kind === 'company' && (o.trade === 'trading' || o.trade === 'shipping') && o.base === home.id);
    const who = company ? company.head : someone(w, home.id, 'merchant', ['shrewd', 'ambitious', 'greedy']);
    const owner = s.places.find((q) => q.abandoned < 0 && q.system === sys.id && q.owner >= 0)?.owner ?? -1;
    foundStation(w, 'hub', sys.id, -1, who, [latest.charted], company ? company.id : -1, owner, { x: nextRange(w.h, -200, 200), y: nextRange(w.h, -200, 200) });
  }
  // A customs post at a polity's border beacon, after it licensed a good.
  for (const g of s.polities) {
    if (g.fell >= 0) continue;
    const lic = g.laws.filter((l) => l.status !== 'legal' && l.subject !== 'gaming' && l.entry !== g.entry).sort((a, b) => b.entry - a.entry)[0];
    if (!lic || w.year - lic.since > 3 || !chance(w.h, 1, 3)) continue;
    const border = s.places.filter((p) => p.abandoned < 0 && p.owner === g.id).flatMap((p) =>
      lanesOf(w, p.system).filter((l) => l.charted >= 0 && s.places.some((q) => q.abandoned < 0 && q.system === across(l, p.system) && q.owner !== g.id && q.owner >= 0)).map((l) => ({ sys: p.system, lane: l.id, p })),
    )[0];
    if (!border || s.places.some((p) => p.abandoned < 0 && p.role === 'customs' && p.system === border.sys)) continue;
    const beacon = s.systems[border.sys]!.beacons.find((bc) => bc.lane === border.lane)!;
    const who = someone(w, border.p.id, 'clerk', ['stubborn', 'honest', 'greedy']);
    foundStation(w, 'customs', border.sys, -1, who, [lic.entry], -1, g.id, { x: beacon.x, y: beacon.y });
  }
}

/** The best unsettled body for a crowded place's colony: fair ground first, near home first. */
function bestBody(w: World, p: Place): number {
  const s = w.s;
  let best = -1;
  let bestScore = 0;
  for (const b of s.bodies) {
    const sys = s.systems[b.system]!;
    if (sys.charted < 0) continue;
    const d = b.system === p.system ? 0 : hops(w, p.system, b.system);
    if (d < 0 || d > 1) continue;
    if (s.places.some((q) => q.body === b.id && q.abandoned < 0 && q.kind === 'settlement')) continue;
    // No ground to settle: a giant, rocks, a disc, comets (stations only, SPEC 5.10.3).
    if (b.gas > 0 || (b.kind !== 'world' && b.kind !== 'moon')) continue;
    let score = b.kind === 'world' ? (b.quality === 'fair' ? 100 : b.quality === 'marginal' ? 55 : 15) : 20;
    if (b.ore >= 150 && b.surveyed >= 0) score += 20;
    if (b.surveyed < 0) score -= 10;
    score -= d * 25;
    // A body someone else holds the system of is less welcoming.
    if (s.places.some((q) => q.abandoned < 0 && q.system === b.system && q.owner >= 0 && q.owner !== p.owner)) {
      const r = p.owner >= 0 ? relation(w, p.owner, s.places.find((q) => q.system === b.system && q.owner >= 0)!.owner) : null;
      score -= r && r.score < 0 ? 60 : 25;
    }
    if (score > bestScore) {
      best = b.id;
      bestScore = score;
    }
  }
  return bestScore > 10 ? best : -1;
}

/** In-system distances between every pair of living ports (SPEC 5.1). */
export function distances(w: World): { a: number; b: number; hours: number }[] {
  const live = livingPlaces(w);
  const out: { a: number; b: number; hours: number }[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (a.system !== b.system) continue;
      out.push({ a: a.id, b: b.id, hours: hoursBetween(a.x, a.y, b.x, b.y) });
    }
  }
  return out;
}

