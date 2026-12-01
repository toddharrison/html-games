// Rumours (SPEC 14.2, M5a). What is going round the sector is made each day from the real state, at the place
// where its cause is, and citing it: a port short of something, a government searching hard, a band working a
// system, a wreck never stripped, someone with work, trouble between two governments. It travels along the
// lanes (RUMOUR.daysPerLane). Heard at the bar, from a contact, from a hand with the right past, or on a former
// hand's postcard, it is told as it is, exaggerated, or wrong, by who tells it; and what was so may no longer be
// (stale) when she acts on it. The notebook keeps each with its source and date, and how it turned out once
// she has seen for herself. The truth is never shown.

import { RUMOUR, SUBJECTS, type Subject } from '../content/living.ts';
import { GOODS } from '../content/goods.ts';
import { POLITICS } from '../content/sector.ts';
import { DAY } from '../content/tuning.ts';
import { addLog } from './log.ts';
import { learn } from './learned.ts';
import { GOOD_INDEX, market, sellPrice } from './market.ts';
import { chance, nextInt, nextRange, pick } from './rng.ts';
import { alive, hops, type World } from './sector/world.ts';
import { postLetter } from './debt.ts';
import { spend } from './money.ts';
import { startWait } from './port.ts';
import { tellStory } from './stories.ts';
import type { Claim, GameState, Rumour, Talk } from './state.ts';
import { contactKindOf, unavailable } from './trust.ts';

/** A world over the run's sector for its lookups (no rolls are taken from it). */
function lookups(s: GameState): World {
  return { s: s.sector, geo: s.rng.rumours, h: s.rng.rumours, n: s.rng.rumours, year: s.sector.year, used: {} };
}

/** Living ports in a system, in place order. */
function portsIn(s: GameState, system: number): number[] {
  return s.sector.ports.map((p) => p.place).filter((id) => s.sector.places[id]!.system === system && s.sector.places[id]!.abandoned < 0).sort((a, b) => a - b);
}

/** A wreck worth the going: a ship of note lost where she can be found, not stripped by her. */
export function wreckLies(s: GameState, ship: number, system: number): boolean {
  const sh = s.sector.ships[ship];
  return !!sh && sh.lost >= 0 && !!sh.wreck && sh.wreck.system === system && !s.salvage.stripped.includes(ship);
}

/** What could be going round now, by subject: a claim, the port it starts at, and the entry behind it. */
function candidates(s: GameState, subject: Subject): { claim: Claim; origin: number; entry: number }[] {
  const sec = s.sector;
  const out: { claim: Claim; origin: number; entry: number }[] = [];
  switch (subject) {
    case 'price':
      for (const m of s.markets) {
        const p = sec.places[m.place]!;
        for (let i = 0; i < GOODS.length; i++) {
          if (!m.target[i] || m.stock[i]! * 2 >= m.target[i]!) continue;
          // Why it is short: a stopped works, hunger, blight, plague, else how the place came to be what it is.
          const strike = s.strikes.find((x) => x.place === p.id && x.until > s.time);
          const entry = strike?.entry ?? (p.hunger > 0 ? p.hungerCause : p.blight > 0 ? p.blightEntry : p.plague >= 0 ? p.plague : p.moodCauses[0] ?? p.entry);
          out.push({ claim: { k: 'price', place: p.id, good: GOODS[i]!, price: sellPrice(s, m, i) }, origin: p.id, entry });
        }
      }
      return out;
    case 'patrol':
      for (const g of sec.governments) {
        if (g.strictness.value < 3) continue;
        for (const sys of sec.systems) {
          const at = portsIn(s, sys.id).find((id) => sec.places[id]!.owner === g.polity);
          if (at !== undefined) out.push({ claim: { k: 'patrol', polity: g.polity, system: sys.id }, origin: at, entry: g.strictness.causes[0] ?? sec.polities[g.polity]!.entry });
        }
      }
      return out;
    case 'pirates':
      for (const o of sec.orgs) {
        if (o.kind !== 'band' || o.ended >= 0 || o.base < 0) continue;
        const sys = sec.places[o.base]!.system;
        const at = portsIn(s, sys)[0];
        if (at !== undefined) out.push({ claim: { k: 'pirates', band: o.id, system: sys }, origin: at, entry: o.entry });
      }
      return out;
    case 'wreck':
      for (const sh of sec.ships) {
        if (!sh.wreck || !wreckLies(s, sh.id, sh.wreck.system) || sh.lostEntry < 0) continue;
        const at = portsIn(s, sh.wreck.system)[0];
        if (at !== undefined) out.push({ claim: { k: 'wreck', ship: sh.id, system: sh.wreck.system }, origin: at, entry: sh.lostEntry });
      }
      return out;
    case 'work':
      for (const p of sec.people) {
        // Never the captain, her crew, or anyone else who can't deal with her (trust.ts `unavailable`).
        if (!alive(p) || !contactKindOf(p.trade) || unavailable(s, p.id) || !s.sector.ports.some((x) => x.place === p.home) || s.contacts.some((c) => c.note === p.id)) continue;
        out.push({ claim: { k: 'work', person: p.id, place: p.home }, origin: p.home, entry: p.first });
      }
      return out;
    case 'politics':
      for (const r of sec.relations) {
        const a = sec.polities[r.a]!;
        const b = sec.polities[r.b]!;
        if (a.fell >= 0 || b.fell >= 0 || sec.wars.some((x) => x.ended < 0 && ((x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a)))) continue;
        const what = r.score < POLITICS.warBelow && r.incidents >= 2 ? 'war' : r.score < -35 && r.embargo < 0 ? 'embargo' : null;
        if (what) out.push({ claim: { k: 'politics', a: r.a, b: r.b, what }, origin: a.capital, entry: r.causes[0] ?? a.entry });
      }
      return out;
  }
}

/**
 * A day of talk (SPEC 14.2): the old forgotten, and something new going round, more often than not. `daysAgo`
 * dates it back (the talk that was going round before she came, at the start).
 */
export function rumourDay(s: GameState, daysAgo = 0): void {
  const now = s.time - daysAgo * DAY;
  s.talk = s.talk.filter((t) => now - t.t < RUMOUR.forgetDays * DAY);
  const r = s.rng.rumours;
  if (!chance(r, RUMOUR.perDay, 100)) return;
  const subjects = SUBJECTS.map((k) => ({ k, c: candidates(s, k) })).filter((x) => x.c.length);
  if (!subjects.length) return;
  let roll = nextInt(r, subjects.reduce((n, x) => n + RUMOUR.weights[x.k], 0));
  const got = subjects.find((x) => (roll -= RUMOUR.weights[x.k]) < 0)!;
  const c = pick(r, got.c);
  // The same thing going round already is only the talk going on.
  if (s.talk.some((t) => sameClaim(t.claim, c.claim))) return;
  s.talk.push({ t: now, origin: c.origin, claim: c.claim, entry: c.entry });
  if (s.talk.length > RUMOUR.most) s.talk.splice(0, s.talk.length - RUMOUR.most);
}

function sameClaim(a: Claim, b: Claim): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Has this reached a port yet: as many days as the lanes between, `lanes` more for someone who hears further (a contact). */
function reached(s: GameState, w: World, t: Talk, place: number, lanes: number): boolean {
  const d = hops(w, s.sector.places[t.origin]!.system, s.sector.places[place]!.system);
  return d >= 0 && (d - lanes) * RUMOUR.daysPerLane * DAY <= s.time - t.t;
}

/** The claim as someone tells it (SPEC 14.2): as it is, made more of, or wrong in a detail. */
function distort(s: GameState, c: Claim, how: Rumour['told']): Claim {
  if (how === 'true') return { ...c };
  const r = s.rng.rumours;
  const sec = s.sector;
  const neighbour = (sys: number) => {
    const ls = sec.lanes.filter((l) => l.a === sys || l.b === sys);
    return ls.length ? (ls[0]!.a === sys ? ls[0]!.b : ls[0]!.a) : sys;
  };
  switch (c.k) {
    case 'price':
      if (how === 'exaggerated') return { ...c, price: Math.floor((c.price * nextRange(r, RUMOUR.exaggerate[0], RUMOUR.exaggerate[1])) / 100) };
      return { ...c, good: GOODS[(GOOD_INDEX[c.good] + 1 + nextInt(r, GOODS.length - 1)) % GOODS.length]! };
    case 'patrol':
    case 'pirates':
    case 'wreck':
      // Made more of, it is the same claim told louder (the text says so); wrong, it is the system next door.
      return how === 'exaggerated' ? { ...c } : { ...c, system: neighbour(c.system) };
    case 'work':
      if (how === 'exaggerated') return { ...c };
      return { ...c, place: sec.ports[nextInt(r, sec.ports.length)]!.place };
    case 'politics':
      return how === 'exaggerated' ? { ...c, what: 'war' } : { ...c, a: c.b, b: c.a, what: c.what === 'war' ? 'embargo' : 'war' };
  }
}

/** How someone tells what they heard, by who they are (a contact's trust makes them truer). */
function toldBy(s: GameState, via: Rumour['via'], trust: number): Rumour['told'] {
  const [asIs, more] = RUMOUR.told[via]!;
  const roll = nextInt(s.rng.rumours, 100);
  const straight = Math.min(95, asIs + (via === 'contact' ? Math.floor(trust / 2) : 0));
  return roll < straight ? 'true' : roll < straight + more ? 'exaggerated' : 'false';
}

/**
 * Hear something (SPEC 14.2): the newest thing going round that has reached `place` and she hasn't heard, of
 * `subject` if one is given; told by `via` (`source` who). Null when there is nothing new to tell.
 */
export function hear(s: GameState, via: Rumour['via'], source: string, place: number, o: { trust?: number; subject?: Subject; lanes?: number } = {}): Rumour | null {
  const w = lookups(s);
  const fresh = s.talk
    .filter((t) => (!o.subject || t.claim.k === o.subject) && reached(s, w, t, place, o.lanes ?? 0) && !s.rumours.some((x) => x.from === t.t && x.entry === t.entry && x.claim.k === t.claim.k))
    // Someone with work who has since come aboard (or can't deal) is no longer talked of.
    .filter((t) => t.claim.k !== 'work' || !unavailable(s, t.claim.person))
    .sort((a, b) => b.t - a.t || a.origin - b.origin || a.entry - b.entry);
  const t = fresh[0];
  if (!t) return null;
  const told = toldBy(s, via, o.trust ?? 0);
  return keep(s, { id: s.nextId++, t: s.time, place, via, source, told, claim: distort(s, t.claim, told), from: t.t, entry: t.entry, checked: '' });
}

/** Into the notebook: kept, its cause learned, noted in the log. */
export function keep(s: GameState, r: Rumour): Rumour {
  s.rumours.push(r);
  if (s.rumours.length > RUMOUR.kept) s.rumours.splice(0, s.rumours.length - RUMOUR.kept);
  learn(s, r.entry);
  s.tally.heard++;
  addLog(s, 'log.rumour', { via: `@rumour.via.${r.via}`, source: r.source });
  return r;
}

/** Is what a claim says so now (SPEC 14.2)? Read off the world, never off how it was told. */
function stillSo(s: GameState, c: Claim): boolean {
  const sec = s.sector;
  switch (c.k) {
    case 'price': {
      const m = market(s, c.place);
      return !!m && sellPrice(s, m, GOOD_INDEX[c.good]) * 100 >= c.price * (100 - RUMOUR.within);
    }
    case 'patrol':
      return (sec.governments.find((g) => g.polity === c.polity)?.strictness.value ?? 0) >= 3;
    case 'pirates': {
      const o = sec.orgs[c.band];
      return !!o && o.ended < 0 && o.base >= 0 && sec.places[o.base]!.system === c.system;
    }
    case 'wreck':
      return wreckLies(s, c.ship, c.system);
    case 'work': {
      const p = sec.people[c.person];
      return !!p && alive(p) && p.home === c.place;
    }
    case 'politics': {
      const lo = Math.min(c.a, c.b);
      const hi = Math.max(c.a, c.b);
      const r = sec.relations.find((x) => x.a === lo && x.b === hi);
      const war = sec.wars.some((x) => x.ended < 0 && ((x.a === lo && x.b === hi) || (x.a === hi && x.b === lo)));
      return c.what === 'war' ? war : !!r && (r.embargo >= 0 || war);
    }
  }
}

/** She has seen for herself: right if it is so, else stale (it was), overblown, or wrong, by how it was told. */
function settleRumour(s: GameState, r: Rumour): void {
  r.checked = stillSo(s, r.claim) ? 'right' : r.told === 'true' ? 'stale' : r.told === 'exaggerated' ? 'overblown' : 'wrong';
  addLog(s, `log.rumourChecked.${r.checked}`);
}

/**
 * What she has seen for herself settles a rumour (SPEC 14.2): docked at a port, its prices (and the work its
 * people have, and a band based there); a berth under a government in a system, its searches; an outing to a
 * wreck; pirates met; trouble between governments when the news comes, or after the talk would have come true.
 */
export function checkRumours(s: GameState, seen: { place?: number; patrol?: { polity: number; system: number }; wreck?: { system: number }; pirates?: number; news?: boolean }): void {
  const sec = s.sector;
  for (const r of s.rumours) {
    if (r.checked) continue;
    const c = r.claim;
    const at = seen.place !== undefined ? sec.places[seen.place]! : null;
    if (c.k === 'price' && seen.place === c.place) settleRumour(s, r);
    else if (c.k === 'work' && seen.place === c.place) settleRumour(s, r);
    else if (c.k === 'pirates' && ((at && sec.orgs[c.band]?.base === seen.place) || seen.pirates === c.system)) settleRumour(s, r);
    else if (c.k === 'patrol' && seen.patrol && seen.patrol.polity === c.polity && seen.patrol.system === c.system) settleRumour(s, r);
    else if (c.k === 'wreck' && seen.wreck && seen.wreck.system === c.system) settleRumour(s, r);
    else if (c.k === 'politics' && seen.news && (stillSo(s, c) || s.time - r.from > RUMOUR.forgetDays * DAY)) settleRumour(s, r);
  }
}

/** A hand's talk (SPEC 14.2, 12.2): one with a past that knows a subject may tell what they heard of it. */
export function crewRumour(s: GameState, note: number, past: string, place: number): Rumour | null {
  const subject = (RUMOUR.pastSubjects as Record<string, Subject | undefined>)[past];
  return subject ? hear(s, 'crew', `#p${note}`, place, { subject, lanes: 1 }) : null;
}

/**
 * The 1st (SPEC 14.2, 18.6): a former hand who bears no grudge may send a postcard from where they went ashore,
 * with what they hear there. It waits at her next port.
 */
export function postcards(s: GameState): void {
  for (const f of s.former) {
    if (f.grudge || f.how === 'arrested' || !alive(s.sector.people[f.hand.note]!) || !chance(s.rng.rumours, RUMOUR.postcard, 100)) continue;
    const r = hear(s, 'post', `#p${f.hand.note}`, f.place);
    if (r) postLetter(s, 'letter.postcard', { person: `#p${f.hand.note}`, place: `#l${f.place}`, rumour: r.id }, f.place);
  }
}

/** Why she can't stand a drink at the bar (a text key), or null. */
export function drinkRefused(s: GameState): string | null {
  if (s.ship.docked === null) return 'why.notDocked';
  if (s.money < RUMOUR.drink) return 'why.short';
  return null;
}

/** An hour and a drink at the bar (SPEC 14.2, 14.3): what is going round here, told by whoever is drinking; sometimes a tale. */
export function drink(s: GameState): boolean {
  if (drinkRefused(s)) return false;
  const here = s.ship.docked!;
  spend(s, 'favours', RUMOUR.drink);
  const r = hear(s, 'bar', '', here);
  const told = chance(s.rng.rumours, RUMOUR.storyChance, 100) ? tellStory(s, '', here) : null;
  if (!r && !told) addLog(s, 'log.barQuiet');
  startWait(s, RUMOUR.drinkHours);
  return true;
}
