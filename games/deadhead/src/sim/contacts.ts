// Other ships on the scope (SPEC 10.7), M4b. Contacts come by the hour under way from what is in the system she is
// crossing: its governments' patrols, the pirate bands with a haven there or a lane off, a defaulted creditor's
// people, hunters after a captain who is hunted, and background traffic. Each comes on far out, having seen her,
// and closes at its speed less hers. The sensors see it at a range set by its class, their condition, and who
// is watching them; it is made out (patrol, pirate, ...) at half that. Seen hours out, the contact report
// pauses the lapse with a choice (carry on, burn hard, turn back, heave to); seen late, it is an incident. Within
// the chase's range it hails her, and the last minutes are played in action pace: a pilot at the helm gains a
// little each minute, an overburn from the engine board more (for heavy wear and a fault's risk), cargo put out
// of the hatch lightens her (and pirates may stop for it). She gets away by outlasting their patience, opening
// the range past their sensors, or reaching a port's approach; caught (or hove to), they come alongside.

import { checkRumours } from './rumours.ts';
import { BOARD, CHASE, COMES, PATROL, SEEN, SPEED } from '../content/trouble.ts';
import { isGov } from '../content/ships/classes.ts';
import { nameAt } from './sector/tell.ts';
import { LAW } from '../content/law.ts';
import { BASE_PRICE } from '../content/economy.ts';
import { FAULTS } from '../content/upkeep.ts';
import { CONDITION_POINT, DAY, HOUR, MINUTE } from '../content/tuning.ts';
import { learnFromCheck, skillOf } from './body.ts';
import { fixture, fixturesOf, type Plan } from './deck.ts';
import { manned, progressRate } from './flight.ts';
import { hullName, hullOf, hullsNear } from './fleet.ts';
import { addCharge, standingAt } from './law.ts';
import { addLog } from './log.ts';
import { moment } from './moments.ts';
import { planOf } from './plans.ts';
import { portOf } from './port.ts';
import { chance, nextInt, nextRange } from './rng.ts';
import { alive, nameOf, ref } from './sector/world.ts';
import { part, wear } from './ship.ts';
import type { Contact, GameState, Person } from './state.ts';
import { perf, raiseFault } from './upkeep.ts';
import { startBoarding } from './boarding.ts';
import { inspectInTransit, customsChance } from './inspection.ts';
import { coverNow, legNow } from './terrain.ts';
import { DISTRESS } from '../content/distress.ts';
import { lureCall } from './distress.ts';
import type { Org } from './sector/types.ts';

const KM = 1000;

/** Where she is under way (SPEC 5.1): the system she is crossing, and the lane if it is a crossing. */
export function whereNow(s: GameState): { system: number; lane: number } | null {
  const f = s.flight;
  if (!f) return null;
  const now = legNow(s);
  if (!now) return { system: s.sector.places[f.to]!.system, lane: -1 };
  const { leg: l, at } = now;
  if (l.kind === 'system') return { system: l.system, lane: -1 };
  const lane = s.sector.lanes[l.lane]!;
  const other = lane.a === l.system ? lane.b : lane.a;
  return { system: at * 2 < l.hours ? l.system : other, lane: l.lane };
}

/** Her speed now, km an hour: a Dray at cruise with the helm manned makes 100; nothing hove to or while docking. */
export function ourSpeed(s: GameState): number {
  const f = s.flight;
  if (!f || f.stage !== 'way') return 0;
  return Math.floor(progressRate(s) / SPEED.ours);
}

/** Who is watching the sensors (SPEC 9.3): someone awake at the sensors' console, the best pilot of them. */
function sensorWatch(s: GameState, plan: Plan): Person | null {
  const on = s.people.filter((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'console');
  return on.sort((a, b) => b.skills.piloting - a.skills.piloting || a.id - b.id)[0] ?? null;
}

/** SPEC 10.7, 9.3, 8.3: how far off a ship of this class is seen now, metres. Weak sensors see her later; dead, only by eye. */
export function sightRange(s: GameState, cls: Contact['cls']): number {
  const p = perf(s, 'sensors');
  if (p <= 0) return SEEN.visual * KM;
  let r = Math.floor((SEEN.at[cls] * KM * p) / 100);
  const w = sensorWatch(s, planOf(s));
  if (w) r = Math.floor((r * 2 * (100 + SEEN.perPiloting * skillOf(w, 'piloting'))) / 100);
  // Cover cuts the scope's sight (SPEC 5.10.5), though not below what the eye sees.
  r = Math.floor((r * (100 - coverNow(s))) / 100);
  return Math.max(SEEN.visual * KM, r);
}

/** How fast she is closing, km an hour (negative: opening): a pursuer's speed less hers; a ship passing by, half its speed. */
export function closing(s: GameState, c: Contact): number {
  if (c.wants === 'pass') return s.time < (c.t + c.until) / 2 ? Math.floor(c.speed / 2) : -Math.floor(c.speed / 2);
  if (c.stage === 'alongside') return 0;
  return c.speed - ourSpeed(s);
}

/** Hours to contact at the present closing, or -1 if she is opening. */
export function hoursOut(s: GameState, c: Contact): number {
  const v = closing(s, c);
  return v > 0 ? Math.floor((c.range * 10) / (v * KM)) / 10 : -1;
}

/** The trouble on the scope: the one contact that isn't a ship passing by, or null. */
export function trouble(s: GameState): Contact | null {
  return s.scope.contacts.find((c) => c.kind !== 'trader' && c.stage !== 'gone') ?? null;
}

/** A port of `polity` in `system` where a patrol takes her (and whose law it reads): the first in place order, or -1. */
export function lawPort(s: GameState, system: number, polity: number): number {
  const p = [...s.sector.ports].sort((a, b) => a.place - b.place).find((x) => x.authority === 'government' && s.sector.places[x.place]!.system === system && s.sector.places[x.place]!.owner === polity && s.sector.places[x.place]!.abandoned < 0);
  return p ? p.place : -1;
}

/** A new contact on the scope: far out, having seen her, coming on. */
function comeOn(s: GameState, kind: Contact['kind'], more: Partial<Contact>): Contact {
  const r = s.rng.contacts;
  const cls = more.cls ?? 'dray';
  const c: Contact = {
    id: s.nextId++, kind, who: '', head: -1, reason: -1, polity: -1, loan: -1, cls, range: SPEED.eye * KM - nextInt(r, 40) * KM, speed: SPEED.of[cls] + nextRange(r, -5, 5),
    wants: 'pass', seen: false, known: false, stage: 'closing', t: s.time, until: s.time + CHASE.patience[kind === 'trader' ? 'trader' : kind] * HOUR, hailed: -1, ran: false, crew: 0, quality: 0,
    ...more,
  };
  s.scope.contacts.push(c);
  return c;
}

/**
 * The hull a band's raiders come in (SPEC 8.9.1: a band flies what it took): the fastest it holds that can run
 * a freighter down, of the chronicle's ships that are its own and the fleet's hulls it has taken in play; a
 * boat of its own with none.
 */
export function raiderHull(s: GameState, o: Org): { cls: Contact['cls']; name?: string } {
  const held: { cls: Contact['cls']; name: string }[] = [
    ...s.sector.ships.filter((sh) => sh.lost < 0 && sh.owner === ref.org(o.id) && sh.cls !== 'colony').map((sh) => ({ cls: sh.cls as Contact['cls'], name: nameOf(sh) })),
    ...s.raids.filter((r) => r.band === o.id && r.what === 'taken' && !s.sector.ships.some((sh) => nameOf(sh) === r.name)).map((r) => ({ cls: r.cls as Contact['cls'], name: r.name })),
  ].filter((x) => SPEED.of[x.cls] > PATROL.raiderOver);
  // Stable: the fastest, and of equals the first held.
  const best = held.reduce<(typeof held)[number] | null>((b, x) => (!b || SPEED.of[x.cls] > SPEED.of[b.cls] ? x : b), null);
  return best ?? { cls: 'whippet' };
}

/** A band's raiders come on (SPEC 10.7): after her cargo, unless she has none and no money. */
function raiders(s: GameState, o: Org, more: Partial<Contact> = {}): void {
  const head = o.head >= 0 && alive(s.sector.people[o.head]!) ? o.head : -1;
  const wants = s.ship.cargo.length === 0 && s.money < 500 ? 'pass' : 'cargo';
  const hands = 3 + Math.min(3, Math.floor(o.wealth / 120));
  comeOn(s, 'pirate', { ...raiderHull(s, o), who: `#o${o.id}`, head, reason: o.entry, wants, crew: hands, quality: 2, ...more });
}

/** Today's pick of a list that is the same all day: which of a navy's hulls has the beat. */
const ofTheDay = <T>(s: GameState, xs: T[]): T | undefined => xs[Math.floor(s.time / DAY) % Math.max(1, xs.length)];

/**
 * The hull a government's patrol comes in (SPEC 8.9.1): one of its navy's ships of note where it has any, a
 * Mastiff in a system its war is fought over (the blockade's, or the place the war is for), else a cutter; a
 * cutter the chronicle never named where it has none of note.
 */
export function patrolHull(s: GameState, polity: number, system: number): { cls: 'cutter' | 'mastiff'; name?: string } {
  const sec = s.sector;
  const navy = sec.ships.filter((sh) => sh.lost < 0 && sh.owner === ref.polity(polity));
  const front = sec.wars.some((w) => w.ended < 0 && (w.a === polity || w.b === polity) && (w.blockade === system || sec.places[w.goal]?.system === system));
  const gun = front ? ofTheDay(s, navy.filter((sh) => sh.cls === 'mastiff')) : undefined;
  const sh = gun ?? ofTheDay(s, navy.filter((x) => x.cls === 'cutter'));
  return sh ? { cls: sh.cls as 'cutter' | 'mastiff', name: nameOf(sh) } : { cls: 'cutter' };
}

/**
 * The government that struck her off its lists (SPEC 8.9.1, 8.11): its patrols know her lines. With the name
 * she had and the year it let her go; null if she never was a government's, or it has fallen.
 */
export function oldNavy(s: GameState): { polity: number; was: string; year: number } | null {
  const sec = s.sector;
  const sh = sec.start ? sec.ships[sec.start.ship] : undefined;
  if (!sh || !isGov(sh.cls)) return null;
  const i = sh.owners.map((o) => o.ref.startsWith('#g')).lastIndexOf(true);
  const next = sh.owners[i + 1];
  if (i < 0 || !next) return null;
  const polity = Number(sh.owners[i]!.ref.slice(2));
  if (sec.polities[polity]!.fell >= 0) return null;
  return { polity, was: nameAt(sec, ref.ship(sh.id), next.from), year: next.from };
}

/** She stood to a false call (SPEC 6.9.10): the band's raiders are close, lying dark where the hull should be. */
export function springLure(s: GameState, band: number): void {
  const o = s.sector.orgs[band];
  if (o) raiders(s, o, { range: DISTRESS.lureRange * KM, known: true });
}

/**
 * Each hour under way (never on the first trip, adrift, or with trouble already on the scope): what is in this
 * system may come. Rolled on `contacts`, every source each hour whether or not one comes, so the roll is no tell.
 */
function rollContacts(s: GameState): void {
  const f = s.flight!;
  const at = whereNow(s);
  if (!at) return;
  const r = s.rng.contacts;
  const sec = s.sector;
  const day = (pct: number) => chance(r, Math.max(0, Math.floor(pct * 100)), 24 * 100 * 100);
  // Nobody new comes up while she lies at a way station's pumps (SPEC 10.10).
  const busy = !!trouble(s) || !!s.boarding || !!s.fight || !!s.law.inspection || f.stage !== 'way' || s.adrift !== null || !!f.along;
  const lane = at.lane >= 0 ? COMES.onLane : 100;
  const found: (() => void)[] = [];
  // Patrols: each government with a living port in the system (SPEC 13.1: the system's authority).
  const govs: number[] = [];
  for (const p of sec.places) if (p.system === at.system && p.owner >= 0 && p.abandoned < 0 && portOf(s, p.id)?.authority === 'government' && !govs.includes(p.owner)) govs.push(p.owner);
  govs.sort((a, b) => a - b);
  for (const pol of govs) {
    const g = sec.governments.find((x) => x.polity === pol);
    if (!g) continue;
    const port = lawPort(s, at.system, pol);
    // Cover hides her from a patrol as it hides them from her (SPEC 5.10.5): not from the navy she was struck
    // off, which knows her lines (SPEC 8.9.1).
    const hidden = oldNavy(s)?.polity === pol ? 0 : coverNow(s);
    const comes = day(((COMES.patrol + COMES.patrolPerStrict * g.strictness.value) * (100 - hidden)) / 100);
    const stops = nextInt(r, 100);
    if (!comes || port < 0) continue;
    found.push(() => {
      const sum = s.law.registry > 0 ? 0 : standingAt(s, port).sum;
      const wants = sum >= LAW.wantedAt ? 'arrest' : stops < customsChance(s, g, port) ? 'inspect' : 'pass';
      const hull = patrolHull(s, pol, at.system);
      comeOn(s, 'patrol', { ...hull, who: `#g${pol}`, polity: pol, head: sec.polities[pol]!.admiral, wants, ...PATROL[hull.cls] });
    });
  }
  // Pirates: a living band whose haven is here, or a lane off (SPEC 5.2.2: people the sector wronged).
  for (const o of sec.orgs) {
    if (o.kind !== 'band' || o.ended >= 0) continue;
    const haven = sec.places[o.base];
    if (!haven || haven.abandoned >= 0) continue;
    const near = haven.system === at.system ? COMES.pirates : sec.lanes.some((l) => l.charted >= 0 && ((l.a === haven.system && l.b === at.system) || (l.b === haven.system && l.a === at.system))) ? COMES.piratesNear : 0;
    // The form's many pirates (SPEC 4.5, unlocked at M5b): twice as often.
    const many = s.setup.trouble?.pirates === 'many' ? 2 : 1;
    if (!near || !day((near * lane * many) / 100)) continue;
    // Some days they call her to them instead (SPEC 6.9.10): rolled apart, so the scope's own dice are as they were.
    found.push(() => {
      if (nextInt(s.rng.distress, 100) >= DISTRESS.lure || !lureCall(s, o)) raiders(s, o);
    });
  }
  // A defaulted creditor's people (SPEC 7.3.1, Q39): based in this system.
  for (const l of s.credit.loans) {
    if (l.closed || !l.collect || l.due <= 0 || sec.places[l.base]?.system !== at.system) continue;
    if (!day(COMES.collectors)) continue;
    found.push(() => comeOn(s, 'collector', { cls: 'dray', who: l.creditor, loan: l.id, wants: 'collect', crew: 2, quality: 2 }));
  }
  // Hunters (SPEC 13.3): hunted by a government over this system, its bounty draws them.
  for (const pol of govs) {
    const port = lawPort(s, at.system, pol);
    if (port < 0 || s.law.registry > 0 || standingAt(s, port).sum < LAW.huntedAt || !day(COMES.hunters)) continue;
    found.push(() => comeOn(s, 'hunter', { cls: 'whippet', who: `#g${pol}`, polity: pol, wants: 'arrest', crew: 3, quality: 3 }));
  }
  // Traders are the fleet's own hulls under way where she is (SPEC 6.9.5): the more of them, the likelier one passes in sight.
  const passing = hullsNear(s, at);
  // And a government's Palfrey about its business where its capital is (SPEC 8.9.1).
  const yachts = sec.ships.filter((sh) => sh.lost < 0 && sh.cls === 'palfrey' && sh.owner.startsWith('#g') && sec.places[sec.polities[Number(sh.owner.slice(2))]!.capital]?.system === at.system);
  const trader = day(COMES.traders * Math.min(3, passing.length + yachts.length));
  if (busy) return;
  // One at a time: the first that came (patrols, then pirates, collectors, hunters).
  const first = found[0];
  if (first) first();
  else if (trader && !s.scope.contacts.some((c) => c.stage !== 'gone')) {
    const i = nextInt(r, passing.length + yachts.length);
    const h = passing[i];
    const y = yachts[i - passing.length];
    if (h) comeOn(s, 'trader', { cls: h.cls, hull: h.id });
    else if (y) comeOn(s, 'trader', { cls: 'palfrey', who: y.owner, name: nameOf(y) });
  }
}

/** The report of a contact seen hours out (SPEC 10.7): the lapse stops, the paper waits (SPEC 18.6). */
function report(s: GameState, c: Contact): void {
  s.scope.slip = c.id;
  stop(s);
}

/** Action pace, paused, the plan broken (SPEC 4.3, 10.4). */
function stop(s: GameState): void {
  s.wait = null;
  s.clock.pace = 'action';
  s.clock.paused = true;
  if (s.plan) s.plan.broken = true;
}

function alertFor(s: GameState, c: Contact): void {
  if (s.alerts.some((a) => a.kind === 'contact')) return;
  s.alerts.push({ id: s.nextId++, kind: 'contact', component: null, room: -1, who: c.id });
  stop(s);
}

function clearAlert(s: GameState): void {
  s.alerts = s.alerts.filter((a) => a.kind !== 'contact');
}

/** Gone: given up, outrun, or left behind at a port's approach. A chase she got out of is an escape (a notable moment). */
export function goneFrom(s: GameState, c: Contact, why: 'patience' | 'range' | 'approach' | 'station' | 'cargo' | 'done'): void {
  const chased = c.stage === 'chase' || c.hailed >= 0;
  // Got away from a patrol that hailed her: running, either way (SPEC 13.5).
  if (why !== 'done' && why !== 'cargo' && c.kind === 'patrol' && c.hailed >= 0 && c.wants !== 'pass') ran(s, c);
  c.stage = 'gone';
  clearAlert(s);
  if (s.scope.slip === c.id) s.scope.slip = -1;
  if (s.flight) {
    s.flight.overburn = false;
    if (why !== 'done') s.flight.hove = false;
  }
  if (c.kind === 'trader' || !c.seen) return;
  if (why !== 'done') {
    addLog(s, `log.contact.gone.${why}`, { who: whoSlot(c) });
    if (chased) {
      s.tally.escapes++;
      moment(s, 'moment.escaped', { who: whoSlot(c) });
    }
  }
}

/** How the text names a contact: its owner once made out, else its class. */
export function whoSlot(c: Contact): string {
  if (!c.known || !c.who) return `@contact.cls.${c.cls}`;
  return c.who;
}

/** She ran from the law (SPEC 13.5): a severity 3 charge on the system's sheet, either way; they come to arrest her now. */
function ran(s: GameState, c: Contact): void {
  if (c.ran || c.kind !== 'patrol') return;
  c.ran = true;
  c.wants = 'arrest';
  const at = whereNow(s);
  const port = at ? lawPort(s, at.system, c.polity) : -1;
  if (at && port >= 0) addCharge(s, `s${at.system}:${c.polity}`, 'ran', port);
  addLog(s, 'log.contact.ran', { who: c.who });
}

/** Caught, or hove to and come alongside (SPEC 10.7): an inspection, an arrest, pirates, collectors, hunters. */
function alongside(s: GameState, c: Contact): void {
  c.stage = 'alongside';
  c.range = 0;
  clearAlert(s);
  if (s.scope.slip === c.id) s.scope.slip = -1;
  const f = s.flight!;
  f.hove = true;
  f.overburn = false;
  addLog(s, `log.contact.alongside.${c.kind}`, { who: c.who });
  if (c.kind === 'patrol' && c.wants === 'inspect') inspectInTransit(s, c);
  else startBoarding(s, c);
}

/** Each step under way (sim/step.ts): contacts come, close, are seen and made out, hail, chase, and catch her or give up. */
export function contactStep(s: GameState, plan: Plan, dt: number): void {
  const f = s.flight;
  if (!f) {
    if (s.scope.contacts.length || s.scope.slip >= 0) {
      s.scope.contacts = [];
      s.scope.slip = -1;
      clearAlert(s);
    }
    return;
  }
  if (s.time >= s.scope.next) {
    s.scope.next = (Math.floor(s.time / HOUR) + 1) * HOUR;
    if (s.flights > 1 && f.stage === 'way') rollContacts(s);
  }
  const minute = Math.floor((s.time + dt) / MINUTE) !== Math.floor(s.time / MINUTE);
  for (const c of s.scope.contacts) {
    if (c.stage === 'gone' || c.stage === 'alongside') continue;
    // A port's approach: nobody follows her in (SPEC 10.7).
    if (f.stage === 'dock') {
      goneFrom(s, c, 'approach');
      continue;
    }
    // Raiders and hunters won't come at her under a way station's lamps (SPEC 10.10): the law and collectors will.
    if (s.flight?.along && (c.kind === 'pirate' || c.kind === 'hunter')) {
      goneFrom(s, c, 'station');
      continue;
    }
    const v = closing(s, c);
    // Metres this step, from the time she has been on the scope, so action pace's tenths of a second add up.
    const since = s.time - c.t;
    const moved = Math.floor((v * KM * (since + dt)) / 36000) - Math.floor((v * KM * since) / 36000);
    c.range = Math.max(0, c.range - moved);
    if (c.stage === 'chase' && minute) chaseMinute(s, plan, c);
    const sight = sightRange(s, c.cls);
    if (!c.seen && c.range <= sight) seen(s, c);
    if (c.seen && !c.known && c.range <= Math.floor((sight * SEEN.knownPercent) / 100)) {
      c.known = true;
      madeOut(s, c);
      // A pirate who sees an empty hull up close goes back to waiting (SPEC 10.7): not worth the fuel.
      if (c.kind === 'pirate' && s.ship.cargo.length === 0 && s.money < 500) c.wants = 'pass';
    }
    if (c.wants === 'pass') {
      if (c.range >= SPEED.eye * KM || s.time >= c.until) goneFrom(s, c, 'done');
      else if (c.kind !== 'trader' && c.stage === 'chase') {
        c.stage = 'closing';
        clearAlert(s);
      }
      continue;
    }
    if (c.stage === 'closing' && c.range <= CHASE.km * KM) {
      c.stage = 'chase';
      c.hailed = s.time;
      s.tally.chases++;
      c.seen = true;
      c.known = true;
      addLog(s, `log.contact.hail.${c.kind}`, { who: c.who });
      alertFor(s, c);
    } else if (c.stage === 'chase' && c.range > CHASE.km * 2 * KM) {
      c.stage = 'closing';
      clearAlert(s);
      f.overburn = false;
    }
    // Hailed by the law and still making way with someone at the helm: that is running (SPEC 13.5).
    if (c.kind === 'patrol' && c.hailed >= 0 && !c.ran && !f.hove && manned(s, 'helm') && s.time - c.hailed >= CHASE.hailMinutes * MINUTE) ran(s, c);
    if (c.range <= 0) alongside(s, c);
    else if (s.time >= c.until) goneFrom(s, c, 'patience');
    else if (c.range > SPEED.eye * KM + 20 * KM) goneFrom(s, c, 'range');
  }
  s.scope.contacts = s.scope.contacts.filter((c) => c.stage !== 'gone');
  // The overburn needs someone at the engine board (SPEC 9.3); it wears the drive hard and may throw a fault.
  if (f.overburn && !atBoard(s, plan)) f.overburn = false;
  if (f.overburn) {
    wear(part(s, 'drive'), Math.floor((CHASE.wearPerHour * CONDITION_POINT * dt) / HOUR));
    if (minute && !part(s, 'drive').fault && chance(s.rng.contacts, CHASE.faultPercent, 100)) overburnFault(s, plan);
  }
}

/** Made out (SPEC 10.7): whose she is, and her name where she has one; and whether they know her (SPEC 8.9.1). */
function madeOut(s: GameState, c: Contact): void {
  if (c.kind === 'trader') return;
  const named = c.name && (c.kind === 'patrol' || c.kind === 'pirate');
  addLog(s, `log.contact.known.${c.kind}${named ? '.named' : ''}`, { who: c.who, ship: c.name ?? '', cls: `@contact.cls.${c.cls}` });
  const old = c.kind === 'patrol' ? oldNavy(s) : null;
  if (old && old.polity === c.polity) addLog(s, 'log.contact.remembered', { who: c.who, was: old.was, year: old.year });
}

/** A contact seen (SPEC 10.7): planning time if it is hours out, an incident if late; a ship passing by is only noted. */
function seen(s: GameState, c: Contact): void {
  c.seen = true;
  if (c.kind === 'trader') {
    const h = c.hull === undefined ? null : hullOf(s, c.hull);
    if (h && h.to >= 0) addLog(s, h.lots.length ? 'log.contact.hull' : 'log.contact.hullLight', { ship: hullName(s, h), cls: `@class.${h.cls}`, from: `#l${h.at}`, to: `#l${h.to}`, good: h.lots.length ? `@good.${[...h.lots].sort((a, b) => b.tons - a.tons)[0]!.good}` : '' });
    else if (c.name && c.who) addLog(s, 'log.contact.dispatch', { ship: c.name, who: c.who });
    else addLog(s, 'log.contact.trader', { who: whoSlot(c) });
    return;
  }
  s.tally.contacts++;
  if (coverNow(s) > 0) addLog(s, 'log.contact.cover');
  if (c.kind === 'patrol') s.tally.patrols++;
  if (c.kind === 'pirate') {
    s.tally.pirates++;
    // What she heard of a band working these parts is settled (SPEC 14.2, M5a).
    const base = s.sector.orgs[Number(c.who.slice(2))]?.base ?? -1;
    if (base >= 0) checkRumours(s, { pirates: s.sector.places[base]!.system });
  }
  const h = hoursOut(s, c);
  addLog(s, 'log.contact.seen', { who: whoSlot(c), km: Math.floor(c.range / KM), hours: h < 0 ? '?' : h.toFixed(1) });
  if (h >= SPEED.lateHours) report(s, c);
  else if (c.wants !== 'pass') alertFor(s, c);
}

/** A minute of the chase: a pilot at the helm makes a Piloting check, and a made one gains a little (SPEC 10.7). */
function chaseMinute(s: GameState, plan: Plan, c: Contact): void {
  const pilot = s.people.find((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'helm');
  if (!pilot) return;
  const odds = Math.max(5, Math.min(95, 50 + 20 * (skillOf(pilot, 'piloting') - CHASE.difficulty)));
  const pass = nextInt(s.rng.contacts, 100) < odds;
  learnFromCheck(s, pilot, 'piloting', CHASE.difficulty, pass);
  if (pass) c.range += CHASE.gainM;
}

/** The drive gives under an overburn (SPEC 10.7): a fault of the drive's, at one of its fixtures. */
function overburnFault(s: GameState, plan: Plan): void {
  const have = fixturesOf(plan, 'drive');
  const k = FAULTS.find((x) => x.component === 'drive' && have.some((fx) => !x.at || x.at.includes(fx.kind)));
  const fx = k ? have.find((x) => !k.at || k.at.includes(x.kind)) : undefined;
  if (!k || !fx) return;
  raiseFault(s, plan, part(s, 'drive'), k.id, fx.id, -1);
  addLog(s, 'log.overburnFault');
}

/** Why the contact report can't be answered so (a text key), or null. Burning or turning needs someone at the helm. */
export function contactRefused(s: GameState, answer: string): string | null {
  const f = s.flight;
  const c = trouble(s) ?? s.scope.contacts.find((x) => x.id === s.scope.slip) ?? null;
  if (!f || !c || c.stage === 'alongside') return 'why.noContact';
  if (!['carryOn', 'run', 'turnBack', 'heaveTo'].includes(answer)) return 'why.badSum';
  if (answer !== 'carryOn' && !manned(s, 'helm')) return 'why.notAtHelm';
  if (answer === 'run' && f.burn === 'hard') return 'why.burning';
  return null;
}

/** The answer to a contact (SPEC 10.7): carry on (or make way again), burn hard, turn back for the port she left, heave to. */
export function answerContact(s: GameState, answer: 'carryOn' | 'run' | 'turnBack' | 'heaveTo'): boolean {
  if (contactRefused(s, answer)) return false;
  const f = s.flight!;
  const c = trouble(s) ?? s.scope.contacts.find((x) => x.id === s.scope.slip)!;
  s.scope.slip = -1;
  s.clock.paused = false;
  if (answer === 'heaveTo') {
    f.hove = true;
    f.overburn = false;
    addLog(s, 'log.contact.heaveTo', { who: whoSlot(c) });
    return true;
  }
  f.hove = false;
  if (answer === 'run') {
    f.burn = 'hard';
    addLog(s, 'log.contact.run', { who: whoSlot(c) });
    if (c.hailed >= 0) ran(s, c);
  } else if (answer === 'turnBack') {
    const was = f.to;
    f.to = f.from;
    f.from = was;
    f.done = Math.max(0, f.need - f.done);
    f.faultAt = -1;
    addLog(s, 'log.contact.turnBack', { place: `#l${f.to}` });
    if (c.hailed >= 0) ran(s, c);
  } else addLog(s, 'log.contact.carryOn', { who: whoSlot(c) });
  return true;
}

/** Someone awake at the engine board (SPEC 9.3: the overburn is set there). */
function atBoard(s: GameState, plan: Plan): boolean {
  return s.people.some((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'board');
}

/** Why the overburn can't be set so: someone at the engine board, under way, in a chase or not. */
export function overburnRefused(s: GameState, on: boolean): string | null {
  const f = s.flight;
  if (!f || f.stage !== 'way' || f.hove) return 'why.notUnderWay';
  if (f.overburn === on) return 'why.badSum';
  if (on && !atBoard(s, planOf(s))) return 'why.notAtBoard';
  return null;
}

export function setOverburn(s: GameState, on: boolean): boolean {
  if (overburnRefused(s, on)) return false;
  s.flight!.overburn = on;
  addLog(s, on ? 'log.overburn' : 'log.overburnOff');
  return true;
}

/** Cargo put out of the hatch (SPEC 10.7): a lighter ship; pirates after her may stop for it if it is worth enough. */
export function dumped(s: GameState, value: number): void {
  const c = trouble(s);
  if (!c || c.kind !== 'pirate' || c.stage === 'alongside') return;
  if (value * 100 >= pirateWant(s) * CHASE.dumpPercent) {
    addLog(s, 'log.contact.pickedUp', { who: c.who });
    goneFrom(s, c, 'cargo');
  }
}

/** What pirates want of her: a share of her cash, at least so much (content/trouble.ts BOARD). */
export function pirateWant(s: GameState): number {
  return Math.max(BOARD.pirateLeast, Math.floor((s.money * BOARD.pirateCash) / 100));
}

/** Cargo's worth at the base price (pirates and collectors don't haggle). */
export function cargoValue(s: GameState, lots = s.ship.cargo): number {
  return lots.reduce((n, l) => n + l.tons * BASE_PRICE[l.good], 0);
}
