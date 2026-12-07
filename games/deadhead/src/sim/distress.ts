// Distress (SPEC 6.9.10): a hull of the fleet comes to trouble on her way for a cause that is there (her years
// and her class's upkeep, a flaring star, a port that sent her out short of fuel, a band that left her without
// a drive, a fire), stops where she is, and calls. A port in the radio's reach hears her and the nearest yard's
// Mule puts out, takes the hours the way takes, and tows her in for a fee; a hull passing on that water may
// stand by first; else she is overdue, then missing, and a wreck. The captain hears a call in her own water as
// a slip off the comms' printer (an event, SPEC 14.1): stand to her or carry on. Alongside, what she can give is
// what she has: fuel, a spare and a hand's hours, rations, a berth for people taken off, and in a Mule the tow.
// A call may be a band's. Rolls on the `distress` stream; numbers in `content/distress.ts`.

import { DISTRESS } from '../content/distress.ts';
import { BASE_PRICE, FUEL_UNIT, FUEL_UNITS_PER_TON, RATION_UNIT } from '../content/economy.ts';
import { FLEET, RAIDS } from '../content/fleet.ts';
import { CLASSES } from '../content/ships/classes.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { canCall } from './adrift.ts';
import { calendar } from './clock.ts';
import { springLure, trouble, whereNow } from './contacts.ts';
import { signedEntry } from './crew.ts';
import { eventById, fire, loseHours } from './events.ts';
import { bringIn, hullMaster, hullName, hullOf, hullsNear, hullWhere, requisitioned, tugForHull, wayHours, world, type Whereabouts } from './fleet.ts';
import { berthsFree } from './jobs.ts';
import { addLog } from './log.ts';
import { GOOD_INDEX, market } from './market.ts';
import { moment } from './moments.ts';
import { earn } from './money.ts';
import { CAPTAIN } from './newGame.ts';
import { nextInt } from './rng.ts';
import { leaveOffice } from './sector/people.ts';
import { loseShip } from './sector/ships.ts';
import type { Org } from './sector/types.ts';
import { alive, record, ref } from './sector/world.ts';
import type { Call, EventNow, GameState, Hull } from './state.ts';
import { legNow } from './terrain.ts';
import { contactOf, meet, moveTrust } from './trust.ts';
import { flareIn } from './weather.ts';
import { TRUST } from '../content/living.ts';

/** What the captain may do about a call (the events' conditions and effects, SPEC 14.1). */
export type Aid = 'standTo' | 'pass' | 'fix' | 'fixed' | 'notFixed' | 'fuel' | 'rations' | 'off' | 'tow' | 'leave';

/** The people in a hull: her master and hands by her class, and a packet's fares. */
export function soulsOf(h: Hull): number {
  const hands = (FLEET.packets as readonly string[]).includes(h.cls) ? FLEET.packetCrew : Math.max(2, Math.floor(CLASSES[h.cls].berths / 2));
  return hands + (h.fares ?? 0);
}

function callOf(s: GameState, id: number | undefined): Call | null {
  return s.calls.find((c) => c.id === id) ?? null;
}

/** Fuel units that see a hull to a port: some days of her burn. */
export function fuelNeed(h: Hull): number {
  return CLASSES[h.cls].fuelPerDay * DISTRESS.fuelDays;
}

/** What a master pays for each thing given (SPEC 6.9.10). */
export function payFor(h: Hull, what: 'fuel' | 'fix' | 'rations'): number {
  if (what === 'fuel') return Math.floor((fuelNeed(h) * Math.ceil(BASE_PRICE.fuel / FUEL_UNITS_PER_TON) * DISTRESS.fuelPercent) / 100);
  if (what === 'fix') return DISTRESS.spare + DISTRESS.hand;
  return DISTRESS.ration * DISTRESS.rationDays * soulsOf(h);
}

/** Is the captain in that water with a radio that works? Then what happens there is on her log. */
function hears(s: GameState, w: Whereabouts | null): boolean {
  const at = s.flight ? whereNow(s) : null;
  if (!w || !at || !canCall(s)) return false;
  return w.lane >= 0 ? at.lane === w.lane : at.lane < 0 && at.system === w.a;
}

// ---- Trouble comes ----

/** The chances in 10,000 that each cause stops her today (SPEC 6.9.10): each is something that is there. */
function odds(s: GameState, h: Hull, w: Whereabouts, now: number): { breakdown: number; flare: number; dry: number } {
  const year = calendar(now, s.year).year;
  const built = h.note >= 0 ? s.sector.ships[h.note]!.built : year;
  const years = Math.min(DISTRESS.yearsMost, Math.max(0, year - built) * DISTRESS.perYear);
  const m = market(s, h.at);
  const FUEL = GOOD_INDEX.fuel;
  const short = !!m && (m.target[FUEL] ?? 0) > 0 && m.stock[FUEL]! * 100 < m.target[FUEL]! * DISTRESS.shortFuel;
  return {
    breakdown: Math.floor((DISTRESS.breakdown * CLASSES[h.cls].upkeep * (100 + years)) / 10000),
    flare: w.lane < 0 && flareIn(s, w.a, now) ? DISTRESS.flare : 0,
    dry: short ? DISTRESS.dry : 0,
  };
}

/** She stops where she is and calls. */
export function stopHull(s: GameState, now: number, h: Hull, cause: Call['cause']): Call {
  h.stop = now;
  const c: Call = {
    id: s.nextId++, hull: h.id, t: now, cause, need: cause === 'fire' ? 'off' : cause === 'dry' ? 'fuel' : 'spares',
    heard: false, tug: -1, tugAt: 0, until: now + (cause === 'fire' ? DISTRESS.fireLasts : DISTRESS.lasts) * DAY,
  };
  s.calls.push(c);
  return c;
}

/** Can a hull come to trouble today? Under way, making way, no tug, not a navy's. */
const working = (s: GameState, h: Hull, now: number) => h.to >= 0 && h.stop === undefined && h.tow === undefined && h.cls !== FLEET.tender && !requisitioned(s, h, now);

/** A band robbed her (SPEC 6.9.7): one in some is left without a drive. */
export function robbedOf(s: GameState, now: number, h: Hull): void {
  if (!working(s, h, now) || nextInt(s.rng.distress, DISTRESS.robbedOneIn) !== 0) return;
  stopHull(s, now, h, 'robbed');
}

// ---- The call, day by day ----

/** Does a port hear her (SPEC 6.9.10)? Not through a field or a flare; within the radio's reach of a system with a living port. */
function heardAshore(s: GameState, w: Whereabouts, now: number): boolean {
  const sec = s.sector;
  const port = (system: number) => !flareIn(s, system, now) && s.markets.some((m) => sec.places[m.place]!.system === system && sec.places[m.place]!.abandoned < 0);
  if (w.lane < 0) return port(w.a);
  const lane = sec.lanes[w.lane]!;
  // A lane's stretches are measured from its `a` end, in hundredths.
  const at = Math.floor((lane.a === w.a ? w.along : 1000 - w.along) / 10);
  for (const st of lane.stretches ?? []) if (at >= st.from && at <= st.to && sec.sky?.regions[st.region]?.kind === 'field') return false;
  const hours = lane.days * 24;
  const out = Math.floor((hours * w.along) / 1000);
  return (out <= DISTRESS.radioHours && port(w.a)) || (hours - out <= DISTRESS.radioHours && port(w.b));
}

/** A day of the hulls in trouble (SPEC 6.9.10): new trouble, then each call in the order it came. */
export function distressDay(s: GameState, now = s.time): void {
  const r = s.rng.distress;
  for (const h of [...s.fleet]) {
    if (!working(s, h, now)) continue;
    const w = hullWhere(s, h, now);
    if (!w) continue;
    // Two numbers for every hull every day, whether or not anything comes of them.
    const roll = nextInt(r, 10000);
    const kind = nextInt(r, DISTRESS.fireOneIn);
    const o = odds(s, h, w, now);
    if (roll < o.breakdown) stopHull(s, now, h, kind === 0 ? 'fire' : 'breakdown');
    else if (roll < o.breakdown + o.flare) stopHull(s, now, h, 'flare');
    else if (roll < o.breakdown + o.flare + o.dry) stopHull(s, now, h, 'dry');
  }
  for (const c of [...s.calls]) callDay(s, now, c);
}

function callDay(s: GameState, now: number, c: Call): void {
  const r = s.rng.distress;
  const h = hullOf(s, c.hull);
  // Gone some other way (a band took her where she lay, a blockade's prize).
  if (!h || h.stop === undefined) return drop(s, c, now);
  if (c.mine) {
    // In tow behind the captain: hers to bring in, unless her own flight has ended some other way.
    if (s.flight?.tow?.call === c.id) return;
    c.mine = false;
  }
  const w = hullWhere(s, h, now)!;
  if (c.tug >= 0 && now >= c.tugAt) return tugUp(s, now, c, h, w);
  // The hulls making way on that water: any of them passes her call on to a port, and one may stand by.
  const passing = hullsNear(s, { system: w.a, lane: w.lane }).filter((x) => x.cls !== FLEET.tender);
  if (c.tug < 0) {
    if (!c.heard && (passing.length > 0 || heardAshore(s, w, now))) c.heard = true;
    const t = c.heard ? tugForHull(s, h) : null;
    if (t && t.hours <= DISTRESS.tugReach) {
      const hours = Math.max(DISTRESS.tugLeast, t.hours);
      c.tug = t.tug.id;
      c.tugAt = now + hours * HOUR;
      t.tug.out = c.tugAt + hours * HOUR;
      if (hears(s, w)) addLog(s, 'log.distress.tugOut', { ship: hullName(s, h), tug: hullName(s, t.tug), place: `#l${t.tug.at}`, hours });
    }
  }
  // The custom of the lanes, tug or no tug.
  const stands = nextInt(r, 100);
  const who = nextInt(r, Math.max(1, passing.length));
  if (passing.length && stands < DISTRESS.standsBy * Math.min(DISTRESS.passingMost, passing.length)) return stoodBy(s, now, c, h, w, passing[who]!);
  if (now >= c.until) lose(s, now, c, h, w, null);
}

/** The call is done with. A tug still on her way out turns for home: back as long after as she has been out. */
function drop(s: GameState, c: Call, now = s.time): void {
  const i = s.calls.indexOf(c);
  if (i >= 0) s.calls.splice(i, 1);
  const tug = c.tug >= 0 && now < c.tugAt ? hullOf(s, c.tug) : null;
  if (tug?.out !== undefined) tug.out = Math.max(now, tug.out - 2 * (c.tugAt - now));
}

/** Under way again under her own power: the time she lay stopped is no way made, and her day moves on by it. */
function release(h: Hull, now: number): void {
  const held = now - (h.stop ?? now);
  h.lost = (h.lost ?? 0) + held;
  h.due += held;
  delete h.stop;
}

/**
 * The tug is alongside (SPEC 6.9.10): she tows her in to whichever end of her voyage is the nearer, slower than
 * the way's own hours, for a fee off the master's purse; back where she sailed from, her cargo goes ashore again
 * and earns nothing. A hull on fire she can only take the people off.
 */
function tugUp(s: GameState, now: number, c: Call, h: Hull, w: Whereabouts): void {
  const tug = hullOf(s, c.tug);
  const name = tug ? hullName(s, tug) : '';
  if (c.need === 'off') {
    if (tug) tug.out = now + (c.tugAt - c.t);
    return lose(s, now, c, h, w, name);
  }
  const hours = takeInTow(h, now, w.done < 500);
  h.tow = tug ? tug.id : -1;
  h.month -= DISTRESS.towFee + DISTRESS.towPerHour * hours;
  if (tug) tug.out = h.due + Math.max(0, wayHours(s, h.to, tug.at)) * HOUR;
  if (hears(s, w)) addLog(s, 'log.distress.towed', { ship: hullName(s, h), tug: name, place: `#l${h.to}` });
  saved(s, c, h, now);
}

/**
 * A stopped hull taken in tow, on or back: her way from here at the tow's pace, her place on the chart kept.
 * The hours of the way the tow is (at the way's own pace): what its fee is reckoned on.
 */
function takeInTow(h: Hull, now: number, back: boolean): number {
  const made = Math.max(0, (h.stop ?? now) - h.left - (h.lost ?? 0));
  const whole = Math.max(1, h.due - h.left - (h.lost ?? 0));
  const rest = Math.max(1, whole - made);
  delete h.stop;
  delete h.lost;
  if (back) {
    [h.at, h.to] = [h.to, h.at];
    for (const l of h.lots) l.freight = 0;
  }
  const toGo = back ? Math.max(1, made) : rest;
  const behind = back ? rest : made;
  const slow = Math.floor((toGo * 100) / DISTRESS.towSpeed);
  h.left = now - Math.floor((behind * slow) / toGo);
  h.due = now + slow;
  return Math.ceil(toGo / HOUR);
}

/** A passing hull stands by (SPEC 6.9.10): gives her what she needs for what it is worth, or takes her people off. */
function stoodBy(s: GameState, now: number, c: Call, h: Hull, w: Whereabouts, by: Hull): void {
  const lost = DISTRESS.stoodHours * HOUR;
  by.lost = (by.lost ?? 0) + lost;
  by.due += lost;
  if (c.need === 'off') return lose(s, now, c, h, w, hullName(s, by));
  const pay = payFor(h, c.need === 'fuel' ? 'fuel' : 'fix');
  h.month -= pay;
  by.month += pay;
  release(h, now);
  if (hears(s, w)) addLog(s, 'log.distress.stoodBy', { ship: hullName(s, h), by: hullName(s, by) });
  saved(s, c, h, now);
}

/** She lived (SPEC 6.9.10): the call is done, and if the captain passed her by her master says so. */
function saved(s: GameState, c: Call, h: Hull, now: number): void {
  drop(s, c, now);
  if (!c.passed) return;
  thank(s, h, DISTRESS.passedBy);
  addLog(s, 'log.distress.word', { ship: hullName(s, h), master: hullMaster(s, h) });
}

/**
 * The hull is lost where she lies (SPEC 6.9.10): posted missing with all hands (`by` null), or burned with her
 * people taken off by `by`. A ship of note goes into the chronicle with a wreck to be found; a tramp gets a
 * line; her port has her overdue and then missing; the news travels.
 */
function lose(s: GameState, now: number, c: Call, h: Hull, w: Whereabouts, by: string | null, n = soulsOf(h)): void {
  const sec = s.sector;
  const cal = calendar(now, s.year);
  const wd = world(s);
  wd.year = cal.year;
  const where = { system: w.a, place: -1, lane: w.lane };
  // How the chronicle says she was lost: burned with her people taken off, burned with all hands, broken down and missing.
  const how = by !== null ? 'burned' : c.cause === 'fire' ? 'fire' : 'adrift';
  const first = sec.chronicle.length;
  if (h.note >= 0) {
    const sh = sec.ships[h.note]!;
    if (by === null) loseShip(wd, h.note, how, sh.entry, where, { to: ref.place(h.to) });
    else {
      const e = record(wd, 'lost.burned', { ship: ref.ship(h.note), system: ref.system(w.a), by, n }, [sh.entry], 2);
      sh.lost = wd.year;
      sh.lostEntry = e;
      sh.wreck = where;
      sh.at = -1;
      if (sh.captain >= 0 && alive(sec.people[sh.captain]!)) {
        leaveOffice(wd, sh.captain, 'captain', ref.ship(h.note));
        sh.captain = -1;
      }
    }
  } else record(wd, `hull.${how}`, { name: h.name, cls: `@class.${h.cls}`, system: ref.system(w.a), to: ref.place(h.to), by: by ?? '', n }, [sec.places[h.home]!.entry], 1);
  for (let id = first; id < sec.chronicle.length; id++) {
    sec.chronicle[id]!.month = cal.month;
    if (sec.chronicle[id]!.fame >= 1) s.news.push({ entry: id, system: w.a, t: now });
  }
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
  // Her port still expects her until her day, and has her overdue after it (SPEC 6.9.7's board).
  s.raids.push({
    t: now, band: -1, hull: h.id, name: hullName(s, h), master: hullMaster(s, h), cls: h.cls, lane: w.lane, system: w.a,
    what: 'missing', polity: -1, tons: 0, good: null, from: h.at, to: h.to, due: h.due,
  });
  if (s.raids.length > RAIDS.keeps) s.raids.splice(0, s.raids.length - RAIDS.keeps);
  if (hears(s, w)) addLog(s, by === null ? 'log.distress.silent' : 'log.distress.burned', { ship: hullName(s, h), by: by ?? '' });
  s.fleet.splice(s.fleet.indexOf(h), 1);
  drop(s, c, now);
}

/** Trust with a hull's master, where he is someone of note she can know (SPEC 7.2): met by it if he wasn't. */
function thank(s: GameState, h: Hull, n: number): void {
  const master = h.note >= 0 ? s.sector.ships[h.note]!.captain : -1;
  if (master < 0) return;
  const a = contactOf(s, master) ?? meet(s, master, 'bar', -1, Math.max(0, TRUST.start.bar + n));
  if (a && a.met !== s.time) moveTrust(s, a, n);
}

// ---- The captain ----

/** How far off her course a call is: the hours standing to her costs, how far she lies, and which way. Null out of hearing. */
export function offCourse(s: GameState, c: Call): { hours: number; off: number; where: 'ahead' | 'astern' | 'system' } | null {
  const h = hullOf(s, c.hull);
  const w = h ? hullWhere(s, h) : null;
  const now = legNow(s);
  if (!w || !now) return null;
  const { leg, at } = now;
  if (leg.kind === 'system') return w.lane < 0 && w.a === leg.system ? { hours: DISTRESS.inSystem + DISTRESS.alongside, off: DISTRESS.inSystem, where: 'system' } : null;
  if (w.lane !== leg.lane) return null;
  const theirs = Math.floor(((w.a === leg.system ? w.along : 1000 - w.along) * leg.hours) / 1000);
  const d = theirs - at;
  if (Math.abs(d) > DISTRESS.hearHours) return null;
  return d >= 0 ? { hours: DISTRESS.alongside, off: d, where: 'ahead' } : { hours: 2 * -d + DISTRESS.alongside, off: -d, where: 'astern' };
}

/** Can a call reach her now (SPEC 6.9.10)? Under way and making way, nothing else on her hands, a radio that works. */
function listening(s: GameState): boolean {
  const f = s.flight;
  return !!f && f.stage === 'way' && s.flights > 1 && !s.event && !trouble(s) && !s.boarding && !s.fight && !s.law.inspection && s.adrift === null && !f.along && f.tow === undefined && canCall(s);
}

/**
 * What the board at the port she sailed from said of a hull by that name when she left (SPEC 6.9.10): the way she
 * tells a true call from a false one. Slots for the call's text.
 */
function boardSaid(s: GameState, name: string): Record<string, string | number> {
  const f = s.flight!;
  const days = (t: number) => Math.max(0, Math.floor((s.time - t) / DAY));
  const gone = s.raids.find((r) => r.name === name && r.to === f.from && (r.what === 'taken' || r.what === 'prize' || r.what === 'missing') && r.due <= f.left);
  if (gone) return { board: '@distress.board.overdue', bplace: `#l${f.from}` };
  const m = [...s.shipping].reverse().find((x) => x.name === name && x.place === f.from && x.t <= f.left && (x.kind === 'in' || x.kind === 'out'));
  if (!m) return { board: '@distress.board.none', bplace: `#l${f.from}` };
  return { board: `@distress.board.${m.kind}`, bplace: `#l${f.from}`, bother: `#l${m.other}`, bdays: days(m.t) };
}

/** Each hour under way (SPEC 6.9.10): the oldest call in her water that she hasn't had comes off the printer. */
export function distressHour(s: GameState): void {
  if (!s.calls.length || !listening(s)) return;
  for (const c of s.calls) {
    if (c.told || c.mine) continue;
    const h = hullOf(s, c.hull);
    const o = h ? offCourse(s, c) : null;
    if (!h || !o) continue;
    c.told = true;
    fire(s, eventById('distress.call')!, {}, {
      ship: hullName(s, h), master: hullMaster(s, h), cls: `@class.${h.cls}`, cause: `@distress.cause.${c.cause}`, from: `#l${h.at}`, to: `#l${h.to}`,
      where: `@distress.where.${o.where}`, off: o.off, hours: o.hours, ...boardSaid(s, hullName(s, h)),
    });
    s.event!.call = c.id;
    return;
  }
}

/**
 * A band's false call (SPEC 6.9.10): in the name of a hull it took, or of one that lies in a port somewhere, a few
 * hours ahead of her. True if it went out (she had a radio to hear it and nothing else on her hands).
 */
export function lureCall(s: GameState, o: Org): boolean {
  const now = legNow(s);
  if (!listening(s) || !now) return false;
  const r = s.rng.distress;
  const taken = [...s.raids].reverse().find((x) => x.band === o.id && x.what === 'taken');
  const lying = s.fleet.filter((h) => h.to < 0 && h.cls !== FLEET.tender && !h.laid);
  const pick = nextInt(r, Math.max(1, lying.length));
  const off = 2 + nextInt(r, DISTRESS.hearHours / 2);
  const cause = nextInt(r, 2) === 0 ? 'breakdown' : 'dry';
  const h = lying[pick];
  const told = taken ? { name: taken.name, master: taken.master, cls: taken.cls, from: taken.from, to: taken.to } : h ? { name: hullName(s, h), master: hullMaster(s, h), cls: h.cls, from: h.from >= 0 ? h.from : h.home, to: h.at } : null;
  if (!told) return false;
  const system = now.leg.kind === 'system';
  fire(s, eventById('distress.call')!, {}, {
    ship: told.name, master: told.master, cls: `@class.${told.cls}`, cause: `@distress.cause.${cause}`, from: `#l${told.from}`, to: `#l${told.to}`,
    where: system ? '@distress.where.system' : '@distress.where.ahead', off: system ? DISTRESS.inSystem : off, hours: (system ? DISTRESS.inSystem : 0) + DISTRESS.alongside, ...boardSaid(s, told.name),
  });
  s.event!.lure = o.id;
  return true;
}

/** Why she can't give that (a text key), or null (SPEC 6.9.10): what she has, and someone to carry it. */
export function aidRefused(s: GameState, ev: EventNow | null, what: Aid): string | null {
  const c = callOf(s, ev?.call);
  const h = c ? hullOf(s, c.hull) : null;
  if (what === 'standTo' || what === 'pass' || what === 'leave') return null;
  if (!c || !h) return 'why.noCall';
  const spares = s.ship.spares.new + s.ship.spares.used + s.ship.spares.salvaged;
  switch (what) {
    case 'fix':
    case 'fixed':
    case 'notFixed':
      return spares > 0 ? null : 'why.noSpares';
    case 'fuel':
      return s.ship.fuel >= fuelNeed(h) * FUEL_UNIT ? null : 'why.noFuelToGive';
    case 'rations':
      return s.ship.rations >= DISTRESS.rationDays * soulsOf(h) * RATION_UNIT ? null : 'why.noRationsToGive';
    case 'off':
      return berthsFree(s) > 0 ? null : 'why.noBerth';
    case 'tow':
      return s.ship.plan === FLEET.tender ? null : 'why.notATug';
  }
}

/** The slots the alongside papers read: what she needs, what each thing given comes to, and who is aboard. */
function alongsideSlots(s: GameState, c: Call, h: Hull): Record<string, string | number> {
  const f = s.flight!;
  // What is left of her course, in hours at the way's own pace.
  const rest = Math.ceil(((f.need - f.done) * Math.max(1, wayHours(s, f.from, f.to))) / Math.max(1, f.need));
  return {
    ship: hullName(s, h), master: hullMaster(s, h), cls: `@class.${h.cls}`, cause: `@distress.cause.${c.cause}`, to: `#l${h.to}`, souls: soulsOf(h),
    units: fuelNeed(h), fuelPay: payFor(h, 'fuel'), fixPay: payFor(h, 'fix'), repair: DISTRESS.repairHours,
    rations: DISTRESS.rationDays * soulsOf(h), rationsPay: payFor(h, 'rations'), days: DISTRESS.rationDays,
    berths: Math.min(Math.max(0, berthsFree(s)), soulsOf(h)), head: DISTRESS.head,
    port: `#l${f.to}`, towPay: DISTRESS.towFee + DISTRESS.towPerHour * rest, towHours: Math.ceil((rest * 100) / DISTRESS.towSpeed),
    tug: c.tug >= 0 && hullOf(s, c.tug) ? '@distress.tug.out' : c.heard ? '@distress.tug.none' : '@distress.tug.unheard', tugName: c.tug >= 0 ? hullName(s, hullOf(s, c.tug) ?? h) : '',
  };
}

/** One spare off her racks, the roughest first. */
function spendSpare(s: GameState): void {
  const sp = s.ship.spares;
  if (sp.salvaged > 0) sp.salvaged--;
  else if (sp.used > 0) sp.used--;
  else if (sp.new > 0) sp.new--;
}

/** She stood by and it answered (SPEC 6.9.10): the master's thanks, a notable moment, and a line in the chronicle that is news. */
function stoodByHer(s: GameState, h: Hull, key: 'stoodBy' | 'towedIn' | 'tookOff'): void {
  thank(s, h, DISTRESS.thanks);
  moment(s, `moment.${key}`, { ship: hullName(s, h) });
  s.tally.stoodBy = (s.tally.stoodBy ?? 0) + 1;
  const sec = s.sector;
  const cal = calendar(s.time, s.year);
  const w = world(s);
  w.year = cal.year;
  const me = s.people.find((p) => p.id === CAPTAIN)!.note;
  const at = whereNow(s);
  const slots = { person: ref.person(me), system: ref.system(at?.system ?? sec.places[h.at]!.system), how: `@distress.how.${key}` };
  const e = h.note >= 0 ? record(w, 'stoodBy.ship', { ...slots, ship: ref.ship(h.note) }, [signedEntry(s), sec.ships[h.note]!.entry], 1, [me]) : record(w, 'stoodBy.hull', { ...slots, name: h.name, cls: `@class.${h.cls}` }, [signedEntry(s)], 1, [me]);
  sec.chronicle[e]!.month = cal.month;
  s.news.push({ entry: e, system: at?.system ?? sec.places[h.at]!.system, t: s.time });
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
}

/** What she does about a call (an event's effect, SPEC 14.1). */
export function aid(s: GameState, ev: EventNow, what: Aid): void {
  const c = callOf(s, ev.call);
  const h = c ? hullOf(s, c.hull) : null;
  const name = String(ev.slots.ship ?? '');
  if (what === 'pass') {
    if (c) c.passed = true;
    s.tally.passedBy = (s.tally.passedBy ?? 0) + 1;
    addLog(s, 'log.distress.passed', { ship: name });
    return;
  }
  // A call is answered under way, and only there.
  if (!s.flight) return;
  if (what === 'standTo') {
    loseHours(s, Number(ev.slots.hours ?? 0));
    if (ev.lure !== undefined) {
      addLog(s, 'log.distress.lure', { ship: name, band: `#o${ev.lure}` });
      s.tally.lured = (s.tally.lured ?? 0) + 1;
      springLure(s, ev.lure);
      return;
    }
    if (!c || !h || h.stop === undefined) {
      addLog(s, 'log.distress.gone', { ship: name });
      return;
    }
    addLog(s, 'log.distress.alongside', { ship: name });
    fire(s, eventById(`distress.${c.need}`)!, {}, alongsideSlots(s, c, h));
    s.event!.call = c.id;
    return;
  }
  if (!c || !h || aidRefused(s, ev, what)) return;
  const w = hullWhere(s, h)!;
  switch (what) {
    case 'fixed':
    case 'notFixed':
      spendSpare(s);
      loseHours(s, DISTRESS.repairHours);
      if (what === 'notFixed') {
        thank(s, h, DISTRESS.tried);
        addLog(s, 'log.distress.notFixed', { ship: name });
        return;
      }
      earn(s, 'event', payFor(h, 'fix'));
      h.month -= payFor(h, 'fix');
      addLog(s, 'log.distress.fixed', { ship: name, pay: payFor(h, 'fix') });
      release(h, s.time);
      drop(s, c);
      stoodByHer(s, h, 'stoodBy');
      return;
    case 'fuel':
      s.ship.fuel -= fuelNeed(h) * FUEL_UNIT;
      earn(s, 'event', payFor(h, 'fuel'));
      h.month -= payFor(h, 'fuel');
      addLog(s, 'log.distress.fuelled', { ship: name, units: fuelNeed(h), pay: payFor(h, 'fuel') });
      release(h, s.time);
      drop(s, c);
      stoodByHer(s, h, 'stoodBy');
      return;
    case 'rations':
      s.ship.rations -= DISTRESS.rationDays * soulsOf(h) * RATION_UNIT;
      c.until += DISTRESS.rationDays * DAY;
      earn(s, 'event', payFor(h, 'rations'));
      h.month -= payFor(h, 'rations');
      thank(s, h, DISTRESS.tried);
      addLog(s, 'log.distress.rations', { ship: name, days: DISTRESS.rationDays, pay: payFor(h, 'rations') });
      return;
    case 'off': {
      // As many as she has berths for, each a fare to where she is bound, paid for when landed.
      const n = Math.min(berthsFree(s), soulsOf(h));
      const to = s.flight!.to;
      for (let i = 0; i < n; i++) {
        s.contracts.push({
          id: s.nextId++, kind: 'fare', giver: `#l${h.home}`, from: h.at, to, good: null, tons: 0, pay: DISTRESS.head, penalty: 0,
          deadline: s.time + DISTRESS.landDays * DAY, expires: s.time, who: 'fare.takenOff',
        });
      }
      addLog(s, 'log.distress.tookOff', { ship: name, n, souls: soulsOf(h), place: `#l${to}` });
      stoodByHer(s, h, 'tookOff');
      lose(s, s.time, c, h, w, s.ship.name, n);
      return;
    }
    case 'tow': {
      // In a Mule (SPEC 8.9.1): she takes her on to her own port, at the tow's pace, for the tow's fee when they are in.
      c.mine = true;
      s.flight!.tow = { call: c.id, fee: Number(ev.slots.towPay ?? 0) };
      addLog(s, 'log.distress.inTow', { ship: name, place: `#l${s.flight!.to}` });
      return;
    }
    case 'leave':
      addLog(s, 'log.distress.left', { ship: name });
      return;
  }
}

/**
 * In with a hull in tow (SPEC 6.9.10): she is the port's, the fee is the captain's, and the master's thanks.
 * `tow` is the flight's that has just ended (her arrival comes after it is over).
 */
export function towedIn(s: GameState, place: number, tow = s.flight?.tow): void {
  const c = callOf(s, tow?.call);
  const h = c ? hullOf(s, c.hull) : null;
  if (!tow || !c || !h) return;
  const fee = tow.fee;
  takeInTow(h, s.time, false);
  h.tow = -1;
  for (const l of h.lots) if (h.to !== place) l.freight = 0;
  h.month -= fee;
  earn(s, 'event', fee);
  addLog(s, 'log.distress.towedIn', { ship: hullName(s, h), place: `#l${place}`, pay: fee });
  drop(s, c);
  stoodByHer(s, h, 'towedIn');
  bringIn(s, s.time, h, place);
}
