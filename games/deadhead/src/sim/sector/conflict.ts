// Conflict and chance (SPEC 5.2.3 steps 5 and 6, 5.9): quarrels with causes become incidents, then wars;
// wars are campaigns of named battles at places, with named commanders and ships, losses, and terms.
// Places rise against owners who have given them reason. Plague and blight come where crowding and
// monoculture invite them.

import { POLITICS } from '../../content/sector.ts';
import { isGov } from '../../content/ships/classes.ts';
import { chance, nextInt, nextRange, pick } from '../rng.ts';
import { addRival, appointAdmiral, kill, leans, newPerson } from './people.ts';
import { atWar, exile, formPolity, relation, transfer } from './polities.ts';
import { mayTurnPirate } from './orgs.ts';
import { loseShip } from './ships.ts';
import type { PolityKind, War } from './types.ts';
import { cite, holdings, hops, livingPlaces, livingPolities, record, ref, type World } from './world.ts';

/**
 * SPEC 5.2.3 step 5. In play it is the month's (SPEC 5.5, 5.2.6): the same rules, quarrels to incidents to wars,
 * battles, places taken, blockades, peace, risings, at a twelfth of their yearly odds (`w.per`).
 */
export function conflictYear(w: World): void {
  incidents(w);
  for (const war of w.s.wars) if (war.ended < 0) campaign(w, war.id);
  risings(w);
}

/** A yearly chance in 100, taken at the step's grain (SPEC 5.2.6): a twelfth of it a month in play. */
function yearly(w: World, num: number): boolean {
  return chance(w.h, num, 100 * (w.per ?? 1));
}

function incidents(w: World): void {
  const s = w.s;
  const temper = POLITICS.warChance[s.form.temper] ?? POLITICS.warChance.mixed!;
  for (const r of [...s.relations]) {
    const a = s.polities[r.a]!;
    const b = s.polities[r.b]!;
    if (a.fell >= 0 || b.fell >= 0 || atWar(w, a.id, b.id)) continue;
    if (r.score < POLITICS.incidentBelow && yearly(w, POLITICS.incidentChance)) {
      const at = frontier(w, a.id, b.id);
      if (!at) continue;
      const kind = r.embargo >= 0 && chance(w.h, 1, 2) ? 'incident.seizure' : a.claims.some((c) => s.places[c.place]!.owner === b.id) || b.claims.some((c) => s.places[c.place]!.owner === a.id) ? 'incident.border' : 'incident.insult';
      const e = record(w, kind, { a: ref.polity(a.id), b: ref.polity(b.id), place: ref.place(at.place), system: ref.system(at.system) }, [r.causes[0]!], 2);
      r.score -= 12;
      r.incidents++;
      cite(r.causes, e);
    }
    // War: a bad enough quarrel, a cause, and a leader willing.
    const lateBias = lateWarBias(w);
    if (r.score < POLITICS.warBelow && r.incidents >= 2 && yearly(w, temper + lateBias)) {
      const [agg, def] = leans(w, a.leader, ['warlike', 'proud', 'ambitious', 'reckless'], ['peaceable', 'cautious']) >= leans(w, b.leader, ['warlike', 'proud', 'ambitious', 'reckless'], ['peaceable', 'cautious']) ? [a, b] : [b, a];
      if (leans(w, agg.leader, ['warlike', 'proud', 'ambitious', 'reckless'], ['peaceable', 'cautious']) < 0 && lateBias <= 0) continue;
      if (agg.navy * 10 < def.navy * 6 && lateBias <= 0) continue;
      declare(w, agg.id, def.id, r.causes[0]!);
    }
  }
}

/** The setup's state at the start leans the last years of history (SPEC 4.5, 5.9). */
function lateWarBias(w: World): number {
  // In play (SPEC 5.5) the form's wish for the start is long met.
  if ((w.per ?? 1) > 1) return 0;
  const left = w.s.form.years - w.year;
  if (left > 15 && w.year <= w.s.form.years) return 0;
  return w.s.form.start === 'war' ? 30 : w.s.form.start === 'peace' ? -100 : 0;
}

/** Where two polities rub: a place of b's near a's holdings (or the reverse). */
function frontier(w: World, a: number, b: number): { place: number; system: number } | null {
  const s = w.s;
  const ha = holdings(w, a);
  const hb = holdings(w, b);
  for (const q of hb) if (ha.some((p) => p.system === q.system || hops(w, p.system, q.system) === 1)) return { place: q.id, system: q.system };
  for (const q of ha) if (hb.some((p) => p.system === q.system || hops(w, p.system, q.system) === 1)) return { place: q.id, system: q.system };
  const any = hb[0];
  return any ? { place: any.id, system: s.places[any.id]!.system } : null;
}

function declare(w: World, a: number, b: number, cause: number): void {
  const s = w.s;
  const ga = s.polities[a]!;
  const claim = ga.claims.find((c) => s.places[c.place]!.owner === b && s.places[c.place]!.abandoned < 0);
  const goal = claim ? claim.place : frontier(w, a, b)?.place ?? -1;
  if (goal < 0) return;
  const e = record(w, 'warDeclared', { a: ref.polity(a), b: ref.polity(b), place: ref.place(goal), person: ref.person(ga.leader) }, [cause, claim ? claim.entry : -1], 3, ga.leader >= 0 ? [ga.leader] : []);
  const war: War = {
    id: s.wars.length, a, b, started: w.year, entry: e, goal, ended: -1, endEntry: -1, score: 0, battles: [],
    navyA: ga.navy, navyB: s.polities[b]!.navy, blockade: -1,
  };
  s.wars.push(war);
  const r = relation(w, a, b)!;
  r.score = -90;
  cite(r.causes, e);
  for (const g of [a, b]) if (s.polities[g]!.admiral < 0) appointAdmiral(w, g, e);
  // Allies are drawn in: they break off with the enemy.
  for (const al of s.relations) {
    if (al.treaty !== 'alliance') continue;
    const friend = al.a === b ? al.b : al.b === b ? al.a : -1;
    if (friend < 0 || friend === a) continue;
    const rr = relation(w, friend, a);
    if (rr) {
      rr.score = Math.min(rr.score, -50);
      cite(rr.causes, e);
    }
  }
}

/** A warship of a polity's (a cutter, a Mastiff), for a battle to name. */
function cutterOf(w: World, polity: number): number {
  const s = w.s;
  const c = s.ships.filter((sh) => sh.lost < 0 && (sh.cls === 'cutter' || sh.cls === 'mastiff') && sh.owner === ref.polity(polity));
  return c.length ? c[nextInt(w.h, c.length)]!.id : -1;
}

function campaign(w: World, id: number): void {
  const s = w.s;
  const war = s.wars[id]!;
  const ga = s.polities[war.a]!;
  const gb = s.polities[war.b]!;
  if (ga.fell >= 0 || gb.fell >= 0) return;
  const per = w.per ?? 1;
  // A war is fought from the step after it is declared: the next year in the history, the next month in play.
  if (per === 1 ? war.started === w.year : war.entry >= (w.since ?? 0)) return;
  const goal = s.places[war.goal]!;
  // In play, a battle a month as often as the history's yearly count makes, on average.
  const battles = per === 1 ? nextRange(w.h, POLITICS.battles[0], POLITICS.battles[1]) : chance(w.h, POLITICS.battles[0] + POLITICS.battles[1], 2 * per) ? 1 : 0;
  for (let k = 0; k < battles; k++) {
    for (const g of [ga, gb]) if (g.admiral < 0) appointAdmiral(w, g.id, war.entry);
    const atGoal = chance(w.h, 2, 3);
    const where = atGoal ? { place: goal.id, system: goal.system } : frontier(w, war.b, war.a) ?? { place: goal.id, system: goal.system };
    const bonus = (adm: number) => leans(w, adm, ['brave', 'shrewd', 'warlike'], ['reckless', 'vain']) * 8;
    const ra = ga.navy + bonus(ga.admiral) + nextInt(w.h, Math.max(1, ga.navy));
    const rb = gb.navy + bonus(gb.admiral) + nextInt(w.h, Math.max(1, gb.navy)) + (where.place === goal.id ? 10 : 0);
    const [win, lose] = ra >= rb ? [ga, gb] : [gb, ga];
    const cutW = cutterOf(w, win.id);
    const cutL = cutterOf(w, lose.id);
    const prev = war.battles.length ? war.battles[war.battles.length - 1]! : war.entry;
    const e = record(
      w,
      where.place >= 0 ? 'battle' : 'battle.system',
      { war: ref.war(id), place: ref.place(where.place), system: ref.system(where.system), winner: ref.polity(win.id), loser: ref.polity(lose.id), person: ref.person(win.admiral), other: ref.person(lose.admiral), ship: cutW >= 0 ? ref.ship(cutW) : '' },
      [prev, war.entry],
      2,
      [win.admiral, lose.admiral],
      cutL >= 0 ? [ref.ship(cutL)] : [],
    );
    war.battles.push(e);
    addRival(w, win.admiral, lose.admiral, e);
    win.navy = Math.max(5, win.navy - Math.floor((win.navy * nextRange(w.h, 8, 18)) / 100));
    lose.navy = Math.max(5, lose.navy - Math.floor((lose.navy * nextRange(w.h, 25, 40)) / 100));
    war.score += win.id === war.a ? 1 : -1;
    win.treasury -= 40;
    lose.treasury -= 60;
    cite(lose.troubles, e);
    if (cutL >= 0 && chance(w.h, 1, 2)) loseShip(w, cutL, 'battle', e, { system: where.system, place: where.place, lane: -1 });
    if (chance(w.h, 1, 5)) kill(w, lose.admiral, 'battle', e, 2, { war: ref.war(id) });
    else if (chance(w.h, 1, 8)) {
      // A beaten commander deserts, and may turn up later as trouble.
      const des = lose.admiral;
      const d = record(w, 'deserted', { person: ref.person(des), polity: ref.polity(lose.id) }, [e], 1, [des]);
      exile(w, des, d, -1);
      mayTurnPirate(w, des, d, 40);
    }
    // A win at the goal by the side that wants it takes it.
    if (where.place === goal.id && win.id === war.a && goal.owner === war.b && war.score >= 1) {
      const t = record(w, 'taken', { place: ref.place(goal.id), polity: ref.polity(war.a), other: ref.polity(war.b), war: ref.war(id) }, [e], 3);
      transfer(w, goal.id, war.a, t, true);
      cite(gb.troubles, t);
    } else if (win.id === war.b && war.score <= -2) {
      // The defender carries the war to the aggressor's places.
      const counter = holdings(w, war.a).find((p) => p.id !== ga.capital && holdings(w, war.b).some((q) => q.system === p.system || hops(w, p.system, q.system) === 1));
      if (counter && chance(w.h, 1, 2)) {
        const t = record(w, 'taken', { place: ref.place(counter.id), polity: ref.polity(war.b), other: ref.polity(war.a), war: ref.war(id) }, [e], 3);
        transfer(w, counter.id, war.b, t, true);
        cite(ga.troubles, t);
      }
    }
    // A won battle in the enemy's system becomes a blockade, and the enemy goes hungry.
    if (war.blockade < 0 && holdings(w, lose.id).some((p) => p.system === where.system) && chance(w.h, 1, 2)) {
      war.blockade = where.system;
      record(w, 'blockade', { system: ref.system(where.system), polity: ref.polity(win.id), other: ref.polity(lose.id), war: ref.war(id) }, [e], 2);
      blockadeRunner(w, where.system, e);
    }
  }
  // Peace, when the war has gone on long enough and one side has had enough.
  const years = w.year - war.started;
  const tiredA = ga.navy * 100 < war.navyA * 35 || ga.debt > 400;
  const tiredB = gb.navy * 100 < war.navyB * 35 || gb.debt > 400;
  const newLeader = [ga, gb].some((g) => w.s.chronicle[g.leaderEntry]!.year === w.year && leans(w, g.leader, ['peaceable', 'cautious', 'shrewd']) > 0);
  const late = lateWarBias(w);
  if (years >= POLITICS.warMin && (tiredA || tiredB || newLeader || Math.abs(war.score) >= 3 || late < 0) && yearly(w, late < 0 ? 80 : POLITICS.peaceChance) && !(late > 0 && w.year >= w.s.form.years - 2)) {
    makePeace(w, id);
  }
}

function blockadeRunner(w: World, system: number, cause: number): void {
  const s = w.s;
  const runners = s.ships.filter((sh) => sh.lost < 0 && !isGov(sh.cls) && sh.captain >= 0 && s.places[sh.at] && hops(w, s.places[sh.at]!.system, system) === 1);
  if (!runners.length || !chance(w.h, 1, 2)) return;
  const sh = pick(w.h, runners);
  record(w, 'ranBlockade', { ship: ref.ship(sh.id), person: ref.person(sh.captain), system: ref.system(system) }, [cause], 2, [sh.captain]);
}

function makePeace(w: World, id: number): void {
  const s = w.s;
  const war = s.wars[id]!;
  const ga = s.polities[war.a]!;
  const gb = s.polities[war.b]!;
  const [win, lose] = war.score >= 0 ? [ga, gb] : [gb, ga];
  const held = s.places[war.goal]!.owner;
  const e = record(
    w,
    held === war.a ? 'peace.ceded' : 'peace',
    { war: ref.war(id), a: ref.polity(war.a), b: ref.polity(war.b), winner: ref.polity(win.id), place: ref.place(war.goal), person: ref.person(win.leader), other: ref.person(lose.leader) },
    [war.battles[war.battles.length - 1] ?? war.entry],
    3,
    [win.leader, lose.leader].filter((x) => x >= 0),
  );
  war.ended = w.year;
  war.endEntry = e;
  war.blockade = -1;
  const r = relation(w, war.a, war.b)!;
  r.score = -35;
  r.incidents = 0;
  cite(r.causes, e);
  // The loser pays: an indemnity, owed to the winner's lenders, and remembered.
  lose.debt += 120;
  cite(lose.debtCauses, e);
  cite(lose.troubles, e);
  // A crushed polity left with little becomes the winner's protectorate.
  if (holdings(w, lose.id).length >= 1 && holdings(w, lose.id).length <= 2 && lose.navy * 100 < (lose.id === war.a ? war.navyA : war.navyB) * 25 && chance(w.h, 1, 2) && lose.kind !== 'protectorate') {
    const places = holdings(w, lose.id).map((p) => p.id);
    const f = record(w, 'fell.protectorate', { polity: ref.polity(lose.id), other: ref.polity(win.id) }, [e], 3);
    lose.fell = w.year;
    lose.fellEntry = f;
    const who = newPerson(w, { home: lose.capital, trade: 'officer', lean: ['loyal', 'cautious'] });
    const nid = formPolity(w, { kind: 'protectorate', capital: places.includes(lose.capital) ? lose.capital : places[0]!, leader: who, how: 'formed.protectorate', causes: [f], places, parent: win.id, slots: { other: ref.polity(win.id) } });
    s.relations.push({ a: Math.min(nid, win.id), b: Math.max(nid, win.id), score: 40, causes: [s.polities[nid]!.entry], treaty: 'alliance', treatyEntry: s.polities[nid]!.entry, embargo: -1, incidents: 0 });
    s.relations.sort((x, y) => x.a - y.a || x.b - y.b);
  }
}

/** Places with reason rise (SPEC 5.2.3 step 5): crushed, or free and a polity of their own. */
function risings(w: World): void {
  const s = w.s;
  for (const p of livingPlaces(w)) {
    if (p.owner < 0 || p.mood > POLITICS.riseMood || p.pop < POLITICS.risePop || p.moodCauses.length === 0) continue;
    if (!yearly(w, POLITICS.riseChance)) continue;
    const g = s.polities[p.owner]!;
    if (g.capital === p.id) continue;
    const union = s.orgs.find((o) => o.ended < 0 && o.kind === 'union' && o.base === p.id);
    const cong = s.orgs.find((o) => o.ended < 0 && o.kind === 'congregation' && o.base === p.id);
    const leader = union ? union.head : cong && cong.strength > 40 ? cong.head : newPerson(w, { home: p.id, trade: 'organiser', lean: ['brave', 'stubborn', 'ambitious', 'proud'] });
    const e = record(w, 'rising', { place: ref.place(p.id), polity: ref.polity(g.id), person: ref.person(leader) }, p.moodCauses.slice(0, 2), 2, [leader]);
    const far = Math.max(0, hops(w, s.places[g.capital]!.system, p.system));
    const rebels = Math.floor(p.pop / 1000) + far * 12 + (union ? union.strength / 3 : 0) + (cong ? cong.strength / 4 : 0) + nextInt(w.h, 30);
    // A sector already in pieces holds new ones together less: each small polity is easy prey.
    const crowdedSky = Math.max(0, livingPolities(w).length - 4) * 15;
    const loyal = Math.floor(g.navy / 2) + 20 + crowdedSky + nextInt(w.h, 30) + (s.wars.some((x) => x.ended < 0 && (x.a === g.id || x.b === g.id)) ? -15 : 0);
    if (rebels <= loyal) {
      const c = record(w, 'crushed', { place: ref.place(p.id), polity: ref.polity(g.id), person: ref.person(leader), other: g.admiral >= 0 ? ref.person(g.admiral) : '' }, [e], 2, g.admiral >= 0 ? [g.admiral] : []);
      cite(g.troubles, c);
      p.mood = Math.min(p.mood, -30);
      cite(p.moodCauses, c);
      if (leans(w, g.leader, ['cruel']) > 0 || chance(w.h, 1, 3)) kill(w, leader, 'executed', c, 2, { by: ref.person(g.leader) });
      else {
        const x = exile(w, leader, c, g.leader);
        mayTurnPirate(w, leader, x, 35);
      }
      continue;
    }
    const sec = record(w, 'seceded', { place: ref.place(p.id), polity: ref.polity(g.id), person: ref.person(leader) }, [e], 3, [leader]);
    cite(g.troubles, sec);
    // Its system's other unhappy holdings go with it.
    const places = holdings(w, g.id).filter((q) => q.id === p.id || (q.system === p.system && q.mood < 0 && q.id !== g.capital)).map((q) => q.id);
    const kind: PolityKind = union ? 'commune' : cong && cong.strength > 40 ? 'congregation' : p.kind === 'station' ? 'league' : leans(w, leader, ['proud', 'ambitious'], ['honest', 'generous']) > 1 ? 'house' : 'federation';
    for (const q of places) {
      if (q !== p.id) transfer(w, q, -1, sec, false);
    }
    const nid = formPolity(w, { kind, capital: p.id, leader, how: 'formed.secession', causes: [sec], places, slots: { other: ref.polity(g.id) } });
    for (const q of places) g.claims.push({ place: q, entry: sec });
    s.relations.push({ a: Math.min(nid, g.id), b: Math.max(nid, g.id), score: -60, causes: [sec], treaty: 'none', treatyEntry: -1, embargo: -1, incidents: 1 });
    s.relations.sort((x, y) => x.a - y.a || x.b - y.b);
  }
}

/** Free places threatened by raiders or a polity's claims band together as a league of free ports. */
export function leagues(w: World): void {
  const s = w.s;
  const free = livingPlaces(w).filter((p) => p.owner < 0 && p.role !== 'haven' && p.pop >= 300);
  if (free.length < 2 || !chance(w.h, 1, 8)) return;
  for (const p of free) {
    const threat = s.chronicle.slice(-500).reverse().find((e) => e.year >= w.year - 8 && (e.kind.startsWith('raid') || e.kind === 'claim' || e.kind.startsWith('annexed')) && (e.refs.includes(ref.place(p.id)) || free.some((q) => q.system === p.system && e.refs.includes(ref.place(q.id)))));
    if (!threat) continue;
    const near = free.filter((q) => q.system === p.system || hops(w, q.system, p.system) === 1);
    // Some free ports stay out of any league.
    if (near.length < 3) continue;
    near.sort((a, b) => b.pop - a.pop || a.id - b.id);
    near.length = near.length - 1;
    const cap = near.sort((a, b) => b.pop - a.pop || a.id - b.id)[0]!;
    const leader = newPerson(w, { home: cap.id, trade: 'merchant', lean: ['shrewd', 'stubborn', 'honest'] });
    formPolity(w, { kind: 'league', capital: cap.id, leader, how: 'formed.league', causes: [threat.id], places: near.map((q) => q.id) });
    return;
  }
}

/** SPEC 5.2.3 step 6: plague and blight, weighted by crowding, trade, and monoculture. */
export function chanceYear(w: World): void {
  const s = w.s;
  const last = s.chronicle.filter((e) => e.kind === 'plague' && e.year === w.year - 1);
  for (const p of livingPlaces(w)) {
    if (p.pop < 1500) continue;
    // Plague spreads along lanes from last year's, or starts where people are crowded.
    const source = last.find((e) => {
      const at = s.places[Number(String(e.slots.place).slice(2))]!;
      return at.id !== p.id && (at.system === p.system || hops(w, at.system, p.system) === 1);
    });
    const odds = source ? 18 : p.crowded >= 0 ? 2 : 0;
    if (odds === 0 || nextInt(w.h, 100) >= odds) continue;
    const e = record(w, source ? 'plague.spread' : 'plague', { place: ref.place(p.id), from: source ? String(source.slots.place) : '' }, [source ? source.id : p.crowded], 2);
    p.plague = e;
    p.pop -= Math.floor((p.pop * nextRange(w.h, 8, 22)) / 100);
    for (const q of s.people) if (q.died < 0 && q.home === p.id && q.first >= 0 && chance(w.h, 1, 6)) kill(w, q.id, 'plague', e, 1);
    if (p.owner >= 0) {
      const g = s.polities[p.owner]!;
      if (leans(w, g.leader, ['generous', 'honest', 'pious'], ['greedy', 'cruel']) > 0 && g.treasury > 60) {
        const r = record(w, 'relief', { place: ref.place(p.id), polity: ref.polity(g.id), person: ref.person(g.leader) }, [e], 1, [g.leader]);
        g.treasury -= 60;
        cite(g.debtCauses, r);
        p.mood += 10;
        cite(p.moodCauses, r);
      } else {
        p.mood -= 10;
        cite(p.moodCauses, e);
      }
    }
  }
  for (const p of livingPlaces(w)) {
    const farm = p.industries.find((i) => i.kind === 'farm' && i.size >= 3);
    if (!farm || p.blight > 0 || nextInt(w.h, 1000) >= 12) continue;
    p.blight = nextRange(w.h, 1, 3);
    p.blightEntry = record(w, 'blight', { place: ref.place(p.id), years: p.blight }, [farm.entry], 2);
  }
}

