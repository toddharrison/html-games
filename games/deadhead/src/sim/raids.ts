// Raiders and cutters (SPEC 6.9.7, M5L): a band's raiders work its haven's system and the lanes off it, and
// what they strike is a hull that is there. She may show them her heels, a cutter may come up in time, or she
// is robbed (the cargo lands in the haven's market and the band grows richer) or taken whole (a ship of note
// goes into the chronicle as the history's own raids do; a tramp gets a line; either is news, and overdue
// where she was bound). The record (`GameState.raids`) is what masters shun a lane by, what the board's danger
// money is reckoned from, and what the chart marks. Rolls on the `fleet` stream; `content/fleet.ts` RAIDS.

import { RAIDS } from '../content/fleet.ts';
import { BASE_PRICE, STOCK_PER_TON } from '../content/economy.ts';
import { REGIONS } from '../content/sky.ts';
import { calendar } from './clock.ts';
import { whereNow } from './contacts.ts';
import { convoyed, hullMaster, hullName, hullWhere, mainGood, tonsOf, world, type Whereabouts } from './fleet.ts';
import { robbedOf } from './distress.ts';
import { addLog } from './log.ts';
import { GOOD_INDEX, market } from './market.ts';
import { nextInt } from './rng.ts';
import { takeShip } from './sector/ships.ts';
import type { Org } from './sector/types.ts';
import { alive, record, ref } from './sector/world.ts';
import type { GameState, Hull, Raid } from './state.ts';
import { inField } from './terrain.ts';

/** The living bands with a living haven, in ID order. */
export function bands(s: GameState): Org[] {
  return s.sector.orgs.filter((o) => o.kind === 'band' && o.ended < 0 && (s.sector.places[o.base]?.abandoned ?? 0) < 0);
}

/** Is that water a band's (SPEC 6.9.7)? Its haven's system, and the lanes off it. */
const inWaters = (haven: number, w: Whereabouts) => w.a === haven || w.b === haven;

/** The cover a hull is in, 0-100 (SPEC 5.10.5): the thickest region her stretch of the lane crosses. */
function coverOf(s: GameState, w: Whereabouts): number {
  if (w.lane < 0) return 0;
  const lane = s.sector.lanes[w.lane]!;
  // A lane's stretches are measured from its `a` end, in hundredths.
  const at = Math.floor((lane.a === w.a ? w.along : 1000 - w.along) / 10);
  let most = 0;
  for (const st of lane.stretches ?? []) {
    const g = s.sector.sky?.regions[st.region];
    if (!g || at < st.from || at > st.to) continue;
    most = Math.max(most, Math.floor(((REGIONS.cover[g.kind] ?? 0) * g.density) / 100));
  }
  return most;
}

/** The strictest government with a living port in a system, and how strict: the cutters on that beat. */
function beat(s: GameState, system: number): { polity: number; strict: number } {
  let best = { polity: -1, strict: 0 };
  for (const p of s.sector.places) {
    if (p.system !== system || p.owner < 0 || p.abandoned >= 0) continue;
    if (s.sector.ports.find((x) => x.place === p.id)?.authority !== 'government') continue;
    const strict = s.sector.governments.find((g) => g.polity === p.owner)?.strictness.value ?? 0;
    if (strict > best.strict) best = { polity: p.owner, strict };
  }
  return best;
}

/** The cutters that could come up where she is: in a system its own; on a lane either end's, half as likely. */
function cutters(s: GameState, w: Whereabouts): { polity: number; percent: number } {
  if (w.lane < 0) {
    const b = beat(s, w.a);
    return { polity: b.polity, percent: b.strict * RAIDS.cutterPerStrict };
  }
  const a = beat(s, w.a);
  const b = beat(s, w.b);
  const near = b.strict > a.strict ? b : a;
  return { polity: near.polity, percent: Math.floor((near.strict * RAIDS.cutterPerStrict) / 2) };
}

export function keep(s: GameState, r: Raid): void {
  s.raids.push(r);
  if (s.raids.length > RAIDS.keeps) s.raids.splice(0, s.raids.length - RAIDS.keeps);
}

/** A day of the bands (SPEC 6.9.7): each may strike one laden hull in its waters. */
export function raidDay(s: GameState, now = s.time): void {
  const live = bands(s);
  if (!live.length) return;
  const r = s.rng.fleet;
  const many = s.setup.trouble?.pirates === 'many' ? 2 : 1;
  const under: { h: Hull; w: Whereabouts }[] = [];
  for (const h of s.fleet) {
    if (!h.lots.length) continue;
    const w = hullWhere(s, h, now);
    if (w) under.push({ h, w });
  }
  for (const o of live) {
    const haven = s.sector.places[o.base]!.system;
    // Not a hull in convoy for a front (SPEC 6.9.8): a cutter sails with those.
    const prey = under.filter((p) => inWaters(haven, p.w) && s.fleet.includes(p.h) && p.h.lots.length > 0 && !convoyed(s, p.h));
    if (!prey.length) continue;
    if (nextInt(r, 100) >= RAIDS.perHull * many * Math.min(RAIDS.prey, prey.length)) continue;
    const p = prey[nextInt(r, prey.length)]!;
    strike(s, now, o, p.h, p.w);
  }
}

function strike(s: GameState, now: number, o: Org, h: Hull, w: Whereabouts): void {
  const r = s.rng.fleet;
  const haven = s.sector.places[o.base]!.system;
  const base: Raid = {
    t: now, band: o.id, hull: h.id, name: hullName(s, h), master: hullMaster(s, h), cls: h.cls,
    lane: w.lane, system: w.lane >= 0 ? haven : w.a, what: 'outran', polity: -1, tons: 0, good: null, from: h.at, to: h.to, due: h.due,
  };
  // She shows them her heels: by her class, and less in cover, where they are close before she sees them.
  if (nextInt(r, 100) < Math.floor((RAIDS.outruns[h.cls] * (100 - coverOf(s, w))) / 100)) return heard(s, keep, base);
  // A cutter on that beat comes up in time: the band loses by it.
  const c = cutters(s, w);
  if (c.polity >= 0 && nextInt(r, 100) < c.percent) {
    o.wealth = Math.max(0, o.wealth - RAIDS.drivenOff);
    return heard(s, keep, { ...base, what: 'drivenOff', polity: c.polity });
  }
  const good = mainGood(h);
  if (nextInt(r, RAIDS.takenOneIn) === 0) {
    // Taken whole: her cargo to the haven, her sacks gone, and the sector hears of it.
    const tons = tonsOf(h);
    land(s, o, h.lots);
    o.wealth += RAIDS.wealthTaken;
    chronicle(s, now, o, h);
    s.fleet.splice(s.fleet.indexOf(h), 1);
    return heard(s, keep, { ...base, what: 'taken', tons, good });
  }
  // Robbed: the dearest of what she carries, as much as a raider holds; the freight on it is lost with it.
  const lots = [...h.lots].sort((a, b) => BASE_PRICE[b.good] - BASE_PRICE[a.good] || GOOD_INDEX[a.good] - GOOD_INDEX[b.good]);
  const loot: Hull['lots'] = [];
  let room = RAIDS.takes;
  for (const l of lots) {
    if (room <= 0) break;
    const tons = Math.min(room, l.tons);
    const freight = Math.floor((l.freight * tons) / l.tons);
    loot.push({ good: l.good, tons, freight: 0 });
    l.freight -= freight;
    l.tons -= tons;
    room -= tons;
  }
  h.lots = h.lots.filter((l) => l.tons > 0);
  const taken = RAIDS.takes - room;
  land(s, o, loot);
  o.wealth += Math.floor((taken * RAIDS.wealthPerTenTons) / 10);
  heard(s, keep, { ...base, what: 'robbed', tons: taken, good: loot[0]?.good ?? good });
  // And some they leave without a drive (SPEC 6.9.10).
  robbedOf(s, now, h);
}

/** The loot goes ashore at the haven: its market is the cheaper for it. */
function land(s: GameState, o: Org, lots: Hull['lots']): void {
  const m = market(s, o.base);
  if (!m) return;
  for (const l of lots) m.stock[GOOD_INDEX[l.good]] = m.stock[GOOD_INDEX[l.good]]! + l.tons * STOCK_PER_TON;
}

/** A hull taken goes into the chronicle (a ship of note as the history's own raids do), and the news travels. */
function chronicle(s: GameState, now: number, o: Org, h: Hull): void {
  const sec = s.sector;
  const cal = calendar(now, s.year);
  const w = world(s);
  w.year = cal.year;
  const head = o.head >= 0 && alive(sec.people[o.head]!) ? o.head : -1;
  const who = head >= 0 ? [head] : [];
  const slots: Record<string, string | number> = { org: ref.org(o.id), place: ref.place(h.to) };
  if (head >= 0) slots.person = ref.person(head);
  let e: number;
  if (h.note >= 0) {
    e = record(w, 'raid.ship', { ...slots, ship: ref.ship(h.note) }, [o.entry], 2, who);
    takeShip(w, h.note, o.id, e);
  } else {
    e = record(w, 'raid.hull', { ...slots, name: h.name, cls: `@class.${h.cls}` }, [o.entry], 1, who);
  }
  for (let id = e; id < sec.chronicle.length; id++) {
    sec.chronicle[id]!.month = cal.month;
    if (sec.chronicle[id]!.fame >= 1) s.news.push({ entry: id, system: sec.places[o.base]!.system, t: now });
  }
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
  o.lastAct = cal.year;
}

/** Keep the record; and if she is in that water herself with a radio that works, she hears it. */
export function heard(s: GameState, put: (s: GameState, r: Raid) => void, r: Raid): void {
  put(s, r);
  const at = s.flight ? whereNow(s) : null;
  if (!at || inField(s)) return;
  if (r.lane >= 0 ? at.lane !== r.lane : at.lane >= 0 || at.system !== r.system) return;
  addLog(s, `log.raid.${r.what}`, { ship: r.name, cls: `@class.${r.cls}`, band: r.band >= 0 ? `#o${r.band}` : '', polity: r.polity >= 0 ? `#g${r.polity}` : '' });
}

/** The danger money a haul pays over raided water, percent (SPEC 6.9.7, 7.1). */
export function dangerMoney(raids: number): number {
  return Math.min(RAIDS.dangerMost, raids * RAIDS.danger);
}
