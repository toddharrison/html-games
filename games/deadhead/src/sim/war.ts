// War on the lanes (SPEC 6.9.8, M5L): what a war (5.9) does to the hulls. A blockade is cutters on the lanes
// into a system: a hull crossing is met once a voyage, and slips through, is turned back the way she came, or
// is made a prize. Hulls carrying for a port at a front that is a belligerent's sail in convoy, and raiders let
// them be. A government at war takes up ships of note of its own ports for a season. Rolls on the `fleet`
// stream; `content/fleet.ts` WAR. A blockade's work is kept with the raids (`GameState.raids`).

import { STOCK_PER_TON } from '../content/economy.ts';
import { FLEET, WAR } from '../content/fleet.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from './clock.ts';
import { hullMaster, hullName, hullWhere, mainGood, newMaster, tonsOf, world, type Whereabouts } from './fleet.ts';
import { GOOD_INDEX, market } from './market.ts';
import { nextInt } from './rng.ts';
import { heard, keep } from './raids.ts';
import { changeHands } from './sector/ships.ts';
import { record, ref } from './sector/world.ts';
import type { GameState, Hull, Raid } from './state.ts';

/** A system under blockade (SPEC 5.9): the war, who keeps it (`by`), and whose ports it starves (`other`). */
export interface Blockade {
  war: number;
  system: number;
  by: number;
  other: number;
}

/** The blockades now, in the wars' order. The blockaded side is the one holding more living places there. */
export function blockades(s: GameState): Blockade[] {
  const sec = s.sector;
  const out: Blockade[] = [];
  for (const w of sec.wars) {
    if (w.ended >= 0 || w.blockade < 0) continue;
    const held = (g: number) => sec.places.filter((p) => p.system === w.blockade && p.owner === g && p.abandoned < 0).length;
    const other = held(w.a) > held(w.b) ? w.a : w.b;
    out.push({ war: w.id, system: w.blockade, by: other === w.a ? w.b : w.a, other });
  }
  return out;
}

/** A day of the blockades: each hull on a lane into or out of a blockaded system is met, once a voyage. */
export function warDay(s: GameState, now = s.time): void {
  const live = blockades(s);
  if (!live.length) return;
  const sec = s.sector;
  for (const b of live) {
    for (const h of [...s.fleet]) {
      if (h.to < 0 || h.stop !== undefined || h.tow !== undefined) continue;
      const from = sec.places[h.at]!;
      const to = sec.places[h.to]!;
      // The blockade's own side comes and goes; so does a hull that only passes its own ports.
      if (from.system !== b.system && to.system !== b.system) continue;
      if ((from.system === b.system ? from.owner : to.owner) === b.by) continue;
      const w = hullWhere(s, h, now);
      if (!w || w.lane < 0 || (w.a !== b.system && w.b !== b.system)) continue;
      if (s.raids.some((x) => x.hull === h.id && x.band < 0 && x.t >= h.left)) continue;
      meet(s, now, b, h, w);
    }
  }
}

function meet(s: GameState, now: number, b: Blockade, h: Hull, w: Whereabouts): void {
  const r = s.rng.fleet;
  const base: Raid = {
    t: now, band: -1, hull: h.id, name: hullName(s, h), master: hullMaster(s, h), cls: h.cls,
    lane: w.lane, system: b.system, what: 'ran', polity: b.by, tons: tonsOf(h), good: mainGood(h), from: h.at, to: h.to, due: h.due,
  };
  if (nextInt(r, 100) < WAR.runs[h.cls]) return heard(s, keep, base);
  if (nextInt(r, WAR.prizeOneIn) === 0) {
    // A prize: hull and cargo to the blockader's capital. The cargo is sold there; so is she, once the prize
    // court has sat, to work out of that port under a new master. Her sacks go no further.
    const capital = s.sector.polities[b.by]!.capital;
    const m = market(s, capital);
    if (m) for (const l of h.lots) m.stock[GOOD_INDEX[l.good]] = m.stock[GOOD_INDEX[l.good]]! + l.tons * STOCK_PER_TON;
    prize(s, now, b, h);
    heard(s, keep, { ...base, what: 'prize' });
    if (!m) {
      s.fleet.splice(s.fleet.indexOf(h), 1);
      return;
    }
    if (h.note < 0) h.master = newMaster(s, capital);
    Object.assign(h, { home: capital, at: capital, from: -1, to: -1, lots: [], sacks: [], left: now, due: now + WAR.prizeCourtDays * DAY, idle: 0, month: 0, months: [] });
    return;
  }
  // Turned back: the same water the other way, home as long after as she has been out; no freight for it.
  const gone = now - h.left - (h.lost ?? 0);
  const whole = h.due - h.left - (h.lost ?? 0);
  delete h.lost;
  [h.at, h.to] = [h.to, h.at];
  h.left = now - (whole - gone);
  h.due = now + gone;
  for (const l of h.lots) l.freight = 0;
  heard(s, keep, { ...base, what: 'turned', due: h.due });
}

/** A prize goes into the chronicle and the news: a ship of note changes hands, a tramp gets a line. */
function prize(s: GameState, now: number, b: Blockade, h: Hull): void {
  const sec = s.sector;
  const cal = calendar(now, s.year);
  const w = world(s);
  w.year = cal.year;
  const war = sec.wars[b.war]!;
  const slots = { polity: ref.polity(b.by), other: ref.polity(b.other), system: ref.system(b.system), war: ref.war(b.war) };
  const first = sec.chronicle.length;
  if (h.note >= 0) {
    const e = record(w, 'prize.ship', { ...slots, ship: ref.ship(h.note) }, [war.entry], 1);
    changeHands(w, h.note, ref.polity(b.by), e, sec.polities[b.by]!.capital, false);
  } else {
    record(w, 'prize.hull', { ...slots, name: h.name, cls: `@class.${h.cls}` }, [war.entry], 1);
  }
  tell(s, first, cal.month, b.system, now);
}

/** New chronicle entries from play are dated this month, and the ones worth telling are news from `system`. */
function tell(s: GameState, first: number, month: number, system: number, now: number): void {
  const sec = s.sector;
  for (let id = first; id < sec.chronicle.length; id++) {
    sec.chronicle[id]!.month = month;
    if (sec.chronicle[id]!.fame >= 1) s.news.push({ entry: id, system, t: now });
  }
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
}

/** The month's requisitions (SPEC 6.9.8): each government at war may take up a hull of its own lying in its own port. */
export function warMonth(s: GameState, now = s.time): void {
  const sec = s.sector;
  const r = s.rng.fleet;
  const sides: { polity: number; war: number }[] = [];
  for (const w of sec.wars) {
    if (w.ended >= 0) continue;
    for (const g of [w.a, w.b]) if (!sides.some((x) => x.polity === g)) sides.push({ polity: g, war: w.id });
  }
  for (const side of sides) {
    // A hull of its own ports lying in one of them: a ship of note before a tramp.
    const own = s.fleet.filter((h) => h.cls !== FLEET.tender && !h.laid && !h.req && h.to < 0 && sec.places[h.at]!.owner === side.polity && sec.places[h.home]!.owner === side.polity);
    const lying = own.some((h) => h.note >= 0) ? own.filter((h) => h.note >= 0) : own;
    if (!lying.length || nextInt(r, WAR.requisitionOneIn) !== 0) continue;
    const h = lying[nextInt(r, lying.length)]!;
    h.req = { polity: side.polity, until: now + WAR.requisitionDays * DAY };
    // A tramp taken up is on the harbour's board and no more; a ship of note is in the chronicle and the news.
    if (h.note < 0) continue;
    const cal = calendar(now, s.year);
    const w = world(s);
    w.year = cal.year;
    const first = sec.chronicle.length;
    record(w, 'requisition', { polity: ref.polity(side.polity), ship: ref.ship(h.note), place: ref.place(h.at), war: ref.war(side.war) }, [sec.wars[side.war]!.entry], 1);
    tell(s, first, cal.month, sec.places[h.at]!.system, now);
  }
}
