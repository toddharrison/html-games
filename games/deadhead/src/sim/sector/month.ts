// History in play (SPEC 5.5, 5.2.6): on the 1st of each month the sector's own model takes a step. People of
// note grow old and die, and their offices pass on; relations drift; and 0-2 notable events happen, each
// with its causes in the present: an embargo or its lifting, a tariff, a crackdown or an amnesty, a strike,
// a border incident. Then (M5a) the history's own conflict rules at a monthly grain: wars declared and fought,
// places taken, blockades, peace, risings. Their effects reach the markets (traffic cut, works stopped, a war
// economy at a front) and the law. Rolls on the `politics` stream. Entries are dated in the run's own month,
// and the news of them travels.

import { MONTHLY, PEOPLE } from '../../content/sector.ts';
import { calendar } from '../clock.ts';
import { DAY } from '../../content/tuning.ts';
import { nextInt, nextRange, pick } from '../rng.ts';
import type { GameState } from '../state.ts';
import { conflictYear } from './conflict.ts';
import { LIVING_POLITICS } from '../../content/living.ts';
import { kill } from './people.ts';
import { neighbours, setLaw } from './polities.ts';
import { governments } from './present.ts';
import { ageOf, alive, cite, holdings, hops, livingPlaces, livingPolities, record, ref, type World } from './world.ts';

type Act = { weight: number; run: () => number };

/** The system an entry happened in: its place's, else its first polity's capital's, else -1. */
export function systemOf(s: GameState, entry: number): number {
  const sec = s.sector;
  const e = sec.chronicle[entry]!;
  for (const r of e.refs) {
    if (r.startsWith('#l')) return sec.places[Number(r.slice(2))]!.system;
  }
  for (const r of e.refs) {
    if (r.startsWith('#g')) return sec.places[sec.polities[Number(r.slice(2))]!.capital]!.system;
  }
  return -1;
}

export function monthStep(s: GameState): void {
  const sec = s.sector;
  const cal = calendar(s.time, s.year);
  sec.year = cal.year;
  const w: World = { s: sec, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: cal.year, used: {} };
  for (const sh of sec.ships) for (const n of sh.names) w.used[n.name.toLowerCase()] = 1;
  const first = sec.chronicle.length;
  const captain = s.people.map((p) => p.note);

  // The old die; their offices pass on as the history's rules say.
  const count = sec.people.length;
  for (let i = 0; i < count; i++) {
    const p = sec.people[i]!;
    if (!alive(p) || captain.includes(p.id)) continue;
    const age = ageOf(w, p);
    if (age >= PEOPLE.deathFrom && nextInt(w.h, 10000) < (age - PEOPLE.deathFrom + 1) * MONTHLY.deathPerYearPast) kill(w, p.id, 'age', p.first, 1);
  }

  // Relations drift; hostile neighbours rub harder.
  const live = livingPolities(w);
  for (const r of sec.relations) {
    if (!live.some((g) => g.id === r.a) || !live.some((g) => g.id === r.b)) continue;
    let d = nextRange(w.h, -1, 1);
    if (r.score < 0 && neighbours(w, r.a, r.b)) d -= MONTHLY.hostileDrift;
    r.score = Math.max(-100, Math.min(100, r.score + d));
  }

  // What could happen this month, each only where its cause is.
  const acts: Act[] = [];
  const atWar = (a: number, b: number) => sec.wars.some((x) => x.ended < 0 && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
  for (const r of sec.relations) {
    const a = sec.polities[r.a]!;
    const b = sec.polities[r.b]!;
    if (a.fell >= 0 || b.fell >= 0 || atWar(r.a, r.b)) continue;
    if (r.embargo < 0 && r.score < -35) {
      acts.push({ weight: 3, run: () => {
        const e = record(w, 'embargo', { a: ref.polity(a.id), b: ref.polity(b.id), person: a.leader >= 0 ? ref.person(a.leader) : '' }, [r.causes[0]!], 2, a.leader >= 0 ? [a.leader] : []);
        r.embargo = e;
        cite(r.causes, e);
        return e;
      } });
    } else if (r.embargo >= 0 && r.score > -20) {
      acts.push({ weight: 3, run: () => {
        const e = record(w, 'embargoLifted', { a: ref.polity(a.id), b: ref.polity(b.id) }, [r.causes[0]!, r.embargo], 2);
        r.embargo = -1;
        cite(r.causes, e);
        return e;
      } });
    }
    if (r.score < -10 && neighbours(w, r.a, r.b)) {
      const where = holdings(w, r.b).filter((p) => holdings(w, r.a).some((q) => q.system === p.system));
      if (where.length) acts.push({ weight: 2, run: () => {
        const place = pick(w.h, where);
        const e = record(w, 'incident.border', { a: ref.polity(a.id), b: ref.polity(b.id), place: ref.place(place.id) }, [r.causes[0]!], 2);
        r.score = Math.max(-100, r.score - 8);
        r.incidents++;
        cite(r.causes, e);
        return e;
      } });
    }
  }
  for (const g of live) {
    if (!holdings(w, g.id).length) continue;
    const trouble = g.debt > 0 ? g.debtCauses[0] : g.troubles[0];
    const legal = MONTHLY.tariffGoods.filter((good) => (g.laws.find((l) => l.subject === good)?.status ?? 'legal') === 'legal');
    if (trouble !== undefined && legal.length) {
      acts.push({ weight: 2, run: () => {
        const good = pick(w.h, legal);
        if (!g.laws.some((l) => l.subject === good)) g.laws.push({ subject: good, status: 'legal', since: w.year, entry: g.entry });
        return setLaw(w, g.id, good, 'licensed', 'tariff', [trouble, g.leaderEntry]);
      } });
    }
    const licensed = g.laws.filter((l) => l.status === 'licensed' && l.subject !== 'carry' && l.subject !== 'guns' && !MONTHLY.necessities.includes(l.subject));
    if (licensed.length && g.smuggling.length) {
      acts.push({ weight: 1, run: () => {
        const l = pick(w.h, licensed);
        return setLaw(w, g.id, l.subject, 'banned', 'crackdown', [g.smuggling[0]!, l.entry]);
      } });
    }
    const banned = g.laws.filter((l) => l.status === 'banned' && l.subject !== 'carry' && l.subject !== 'guns' && l.subject !== 'gaming');
    if (banned.length && g.leaderEntry >= 0 && sec.chronicle[g.leaderEntry]!.year >= w.year - 2) {
      acts.push({ weight: 1, run: () => {
        const l = pick(w.h, banned);
        return setLaw(w, g.id, l.subject, 'licensed', 'amnesty', [g.leaderEntry, l.entry]);
      } });
    }
  }
  // The card tables (SPEC 5.3, 7.7): opened for the house's share by a government in trouble, shut by a pious
  // leader new to the chair. The yearly rule (polities.ts `gamingLaw`) holds in play too.
  for (const g of live) {
    const tables = g.laws.find((l) => l.subject === 'gaming');
    if (!tables || !holdings(w, g.id).length || w.year - tables.since < MONTHLY.gamingYears) continue;
    const trouble = g.debt > 0 ? g.debtCauses[0] : g.troubles[0];
    const leader = g.leader >= 0 ? sec.people[g.leader] : undefined;
    if (tables.status === 'banned' && trouble !== undefined && g.kind !== 'congregation') {
      acts.push({ weight: 1, run: () => setLaw(w, g.id, 'gaming', 'legal', 'gaming.revenue', [trouble, tables.entry]) });
    } else if (tables.status !== 'banned' && leader && leader.traits.includes('pious') && !leader.traits.includes('greedy') && g.leaderEntry >= 0 && sec.chronicle[g.leaderEntry]!.year >= w.year - 2) {
      acts.push({ weight: 1, run: () => setLaw(w, g.id, 'gaming', 'banned', 'gaming.piety', [g.leaderEntry]) });
    }
  }
  for (const p of livingPlaces(w)) {
    if (p.mood >= 0 || !p.industries.length || !p.moodCauses.length) continue;
    if (s.strikes.some((x) => x.place === p.id && x.until > s.time)) continue;
    acts.push({ weight: 1, run: () => {
      const ind = pick(w.h, p.industries);
      const e = record(w, 'walkout', { place: ref.place(p.id), industry: `@industry.${ind.kind}` }, [p.moodCauses[0]!], 2);
      s.strikes.push({ place: p.id, kind: ind.kind, until: s.time + nextRange(w.h, MONTHLY.strikeDays[0], MONTHLY.strikeDays[1]) * DAY, entry: e });
      return e;
    } });
  }

  const n = nextRange(w.h, MONTHLY.events[0], MONTHLY.events[1]);
  for (let k = 0; k < n && acts.length; k++) {
    let total = 0;
    for (const a of acts) total += a.weight;
    let roll = nextInt(w.h, total);
    const i = acts.findIndex((a) => (roll -= a.weight) < 0);
    acts.splice(i, 1)[0]!.run();
  }
  s.strikes = s.strikes.filter((x) => x.until > s.time);

  // M5a: the history's conflict at a monthly grain (SPEC 5.5, 5.9): wars begin and are fought, places change
  // hands, blockades start and end, peace is made, places rise. Ports taken answer to their new owners.
  w.per = LIVING_POLITICS.perYear;
  w.since = first;
  conflictYear(w);
  for (const port of sec.ports) {
    const p = sec.places[port.place]!;
    if (p.abandoned >= 0) continue;
    const g = p.owner >= 0 ? sec.polities[p.owner]! : null;
    port.authority = g ? 'government' : p.role === 'haven' || p.pop < 400 ? 'none' : 'local';
    port.authorityEntry = p.ownerEntry;
    port.farFromCapital = g && hops(w, sec.places[g.capital]!.system, p.system) >= 2 ? 1 : 0;
  }

  // Everything written this month is dated this month, and its news starts to travel.
  for (let id = first; id < sec.chronicle.length; id++) {
    const e = sec.chronicle[id]!;
    e.month = cal.month;
    if (e.fame >= 1) s.news.push({ entry: id, system: systemOf(s, id), t: s.time });
  }
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
  sec.governments = governments(w);
}
