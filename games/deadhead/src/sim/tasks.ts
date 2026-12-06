// Tasks (SPEC 9.2, 9.3, 8.6): a place, a kind, and an amount of work. One at a time per person; starting another
// drops the first, but work done on a repair stays on the fault. Manning a station has no end. A station is a
// fixture used from one of its use spots (SPEC 8.2); a part is worked on at the fixture its fault or tell
// names, an external one from outside it (suited in flight; SPEC 8.6). The four kinds of fixing: repair with a
// spare of a grade, jury-rig, maintain (a lapse task), and the yard's overhaul (sim/yard.ts).

import { gearBonus } from './gear.ts';
import { STATION_KINDS, type ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR, MINUTE, RATE_TENTHS_AT_ZERO, RATE_TENTHS_PER_SKILL } from '../content/tuning.ts';
import { dumpRefused, dumpWork, finishDump, finishStow, stowRefused, stowWork } from './papers.ts';
import { dumped } from './contacts.ts';
import { finishTreat } from './wounds.ts';
import { ACCOUNTS, EVA, GRADE, GRADES, JURY, MAINTAIN, MAKE, SPARE, TELL, WOUNDS, type Grade } from '../content/upkeep.ts';
import { unsorted } from './delivery.ts';
import { beastTons, finishTend, tendRefused, tendStation, tendWork } from './beasts.ts';
import { holdDoors, landed } from './commands.ts';
import { waitRefused } from './port.ts';
import { fittingHolds, fixture, isOutside, outsideSpots, spots, type Plan } from './deck.ts';
import { startFlight } from './flight.ts';
import { courseRefused } from './course.ts';
import { sendTo } from './walk.ts';
import { addLog } from './log.ts';
import { part } from './ship.ts';
import type { ComponentState, GameState, Node, Person, Task } from './state.ts';
import { REPAIR, TALK } from '../content/crew.ts';
import { banter } from './banter.ts';
import { learnFromCheck, skillOf } from './body.ts';
import { clamp } from './math.ts';
import { chance, nextInt, nextRange } from './rng.ts';
import { breachSpot, douseSpot, nearestFire, setDoor } from './hazards.ts';
import { reachable } from './path.ts';
import { brownout, faultKind, onBelly, workFixture } from './upkeep.ts';
import { findAt } from './character.ts';
import { CAPTAIN } from './newGame.ts';

/** SPEC 9.2: work rate in tenths, 6 at skill 0 to 16 at skill 5. */
export function rateTenths(skill: number): number {
  return RATE_TENTHS_AT_ZERO + RATE_TENTHS_PER_SKILL * skill;
}

/** A person's rate at a task now: their skill, the power (a brownout slows everything), their harm, EVA's clumsiness (SPEC 8.3, 8.6, 8.8). */
function workRate(s: GameState, plan: Plan, p: Person, skill: number): number {
  let r = rateTenths(skill) * brownout(s) * (200 - p.hurt);
  if (s.flight && isOutside(plan, p.at)) r = Math.floor((r * EVA.workPercent) / 100);
  return Math.floor(r / 20000);
}

/** Does this task take its person outside the hull? */
function taskOut(t: Task): boolean {
  return (t.kind === 'repair' || t.kind === 'maintain') && t.out;
}

/** Give a person a task and send them to its place. False if there is no way there. */
export function giveTask(plan: Plan, p: Person, task: Task): boolean {
  const at = taskPlace(plan, task);
  if (!at || !sendTo(plan, p, at, taskOut(task))) return false;
  p.task = task;
  return true;
}

/** The suit lockers she has (the first with a use spot), or null. */
export function suitLockers(plan: Plan): string | null {
  return plan.fixtures.find((f) => f.kind === 'suits' && stationSpot(plan, f.id))?.id ?? null;
}

/**
 * Give a task as an order would: outside in flight, a suit first (SPEC 8.6), then the work. False if it can't
 * be got to (the belly in flight, no suits aboard, no way there).
 */
export function assign(s: GameState, plan: Plan, p: Person, task: Task): boolean {
  if (s.flight && taskOut(task) && !p.suit) {
    const lockers = suitLockers(plan);
    if (!lockers) return false;
    return giveTask(plan, p, { kind: 'suit', station: lockers, on: true, left: EVA.suit * 10, doing: false, then: task });
  }
  return giveTask(plan, p, task);
}

/** The tile a task is done on. */
export function taskPlace(plan: Plan, t: Task): Node | null {
  if (t.kind === 'repair' || t.kind === 'maintain' || t.kind === 'door' || t.kind === 'douse' || t.kind === 'treat') return t.at;
  if (t.kind === 'suit' || t.kind === 'make' || t.kind === 'vent' || t.kind === 'stow' || t.kind === 'dump' || t.kind === 'accounts' || t.kind === 'fetch' || t.kind === 'tend') return stationSpot(plan, t.station);
  return stationSpot(plan, t.station, t.kind === 'man' ? t.spot : undefined);
}

/** The use spot a person mans a fixture from: the one asked for, else its first. Null if it has none inside. */
export function stationSpot(plan: Plan, id: string, spot?: number): Node | null {
  const f = fixture(plan, id);
  if (!f || f.external) return null;
  const s = spots(f)[spot ?? 0];
  return s ? { deck: s.deck, x: s.x, y: s.y } : null;
}

/** Tiles reachable from the start by the outside way, per plan. A lookup only. */
const outReach: Record<string, boolean[]> = {};

/**
 * Where a part is worked on (SPEC 8.2, 8.6): a fixture's first use spot inside; for an external fixture, the
 * first outside tile beside it that can be reached; the hull's breach from the floor beside it. With whether it
 * is outside. Null if nowhere.
 */
export function partSpot(s: GameState, plan: Plan, id: ComponentId, fixtureId = workFixture(s, plan, id)): { at: Node; out: boolean } | null {
  if (id === 'hull') {
    const at = part(s, 'hull').fault?.at ?? part(s, 'hull').tell?.at ?? -1;
    const n = at >= 0 ? breachSpot(plan, at) : null;
    return n ? { at: n, out: false } : null;
  }
  const f = fixture(plan, fixtureId);
  if (!f) return null;
  if (!f.external) {
    const sp = spots(f)[0];
    return sp ? { at: { deck: sp.deck, x: sp.x, y: sp.y }, out: false } : null;
  }
  if (!outReach[plan.id]) outReach[plan.id] = reachable(plan, plan.start, true);
  const n = outsideSpots(plan, f).find((m) => outReach[plan.id]![(m.deck * plan.h + m.y) * plan.w + m.x]);
  return n ? { at: n, out: true } : null;
}

/** What there is to fix on a part: a fault, a caught tell, or a jury-rig to make good (SPEC 8.6). */
export function fixable(c: ComponentState): 'fault' | 'tell' | 'jury' | null {
  if (c.fault) return 'fault';
  if (c.tell?.seen) return 'tell';
  if (c.jury >= 0) return 'jury';
  return null;
}

/** The best grade of spare aboard, or null (SPEC 8.6). */
function bestSpare(s: GameState): Grade | null {
  return GRADES.find((g) => s.ship.spares[g] > 0) ?? null;
}

/** The racks that keep the spares (SPEC 8.7) with a spot to take one down from, nearest `from` first (a deck counts as a long way). */
function spareRacks(plan: Plan, from: Node): string[] {
  const far = (id: string) => {
    const n = stationSpot(plan, id)!;
    return Math.abs(n.deck - from.deck) * 100 + Math.abs(n.x - from.x) + Math.abs(n.y - from.y);
  };
  return plan.fixtures
    .filter((f) => fittingHolds(plan, f) === 'spares' && stationSpot(plan, f.id))
    .map((f) => f.id)
    .sort((a, b) => far(a) - far(b) || (a < b ? -1 : 1));
}

/**
 * A repair that fits a spare starts at the racks (SPEC 8.6): the spare is fetched and carried to the part, unless
 * one of the grade is in hand. A jury-rig and a caught tell need none; a ship with no racks fits it from the stores.
 */
export function withSpare(s: GameState, plan: Plan, p: Person, t: Task & { kind: 'repair' }): Task {
  const what = fixable(part(s, t.component));
  if (!(what === 'fault' ? !t.jury : what === 'jury')) return t;
  const grade = t.grade && s.ship.spares[t.grade] > 0 ? t.grade : bestSpare(s);
  if (!grade) return t;
  const task = { ...t, grade };
  const rack = spareRacks(plan, p.at)[0];
  if (p.carry === grade || !rack) return task;
  return { kind: 'fetch', station: rack, grade, left: SPARE.seconds * 10, doing: false, then: task };
}

/** The repair a task is, or is on the way to (the spare fetched, the suit put on first); else null. */
export function repairOf(t: Task | null | undefined): (Task & { kind: 'repair' }) | null {
  if (t?.kind === 'repair') return t;
  if (t?.kind === 'fetch' || t?.kind === 'suit') return repairOf(t.then);
  return null;
}

export function sparesAboard(s: GameState): number {
  return GRADES.reduce((n, g) => n + s.ship.spares[g], 0);
}

/** A fault's difficulty (SPEC 11.2): its kind's; a caught tell one easier. */
function difficultyOf(c: ComponentState): number {
  const what = fixable(c);
  const kind = what === 'fault' ? c.fault!.kind : what === 'tell' ? c.tell!.kind : c.juryKind;
  const d = REPAIR.difficulty[kind] ?? faultKind(kind, c.id).difficulty;
  return what === 'tell' ? Math.max(0, d - 1) : d;
}

/** Someone else at work on the same repair: a second pair of hands (SPEC 11.2). */
function helped(s: GameState, p: Person, id: ComponentId): boolean {
  return s.people.some((q) => q.id !== p.id && q.task?.kind === 'repair' && q.task.component === id && q.task.doing);
}

/** The chance a repair (or jury-rig) holds when its work is done (SPEC 11.2): Mechanics, as tired as they are, against the fault, with help. */
export function repairChance(s: GameState, p: Person, id: ComponentId): number {
  const d = difficultyOf(part(s, id));
  return clamp(50 + 20 * (skillOf(p, 'mechanics') - d) + (helped(s, p, id) ? REPAIR.help : 0) + gearBonus(p, 'mechanics'), 5, 95);
}

/** The work a fix needs, ds x rate tenths: a fault's, a jury-rig's (short), a caught tell's (half), a jury-rig made good. */
export function workNeed(c: ComponentState, jury: boolean): number {
  const what = fixable(c);
  if (what === 'fault') return jury ? JURY.work * 100 : c.fault!.need;
  if (what === 'tell') return Math.floor((faultKind(c.tell!.kind, c.id).work * 100 * TELL.smallWork) / 100);
  return faultKind(c.juryKind, c.id).work * 100;
}

/** Done so far on that fix. */
function workDone(c: ComponentState): number {
  return c.fault?.done ?? c.tell?.done ?? 0;
}

/**
 * How far along someone's timed work is, 0-1, for the mark over their head (SPEC 18.1); null when they are doing
 * nothing that takes a while (walking, or manning a station). Maintenance counts up to the part's ceiling.
 */
export function taskProgress(s: GameState, p: Person): number | null {
  const t = p.task;
  if (!t || !t.doing) return null;
  const of = (left: number, all: number) => clamp(1 - left / Math.max(1, all), 0, 1);
  switch (t.kind) {
    case 'repair': {
      const c = part(s, t.component);
      return fixable(c) ? clamp(workDone(c) / Math.max(1, workNeed(c, !!t.jury)), 0, 1) : null;
    }
    case 'maintain': {
      const c = part(s, t.component);
      return clamp(c.condition / Math.max(1, c.ceiling), 0, 1);
    }
    case 'make':
      return clamp(t.done / (MAKE.hours * HOUR * 10), 0, 1);
    case 'suit':
      return of(t.left, EVA.suit * 10);
    case 'stow':
      return of(t.left, stowWork(s, t.tons));
    case 'dump':
      return of(t.left, dumpWork(s, t.tons));
    case 'treat':
      return of(t.left, WOUNDS.treatMinutes * MINUTE);
    case 'accounts':
      return of(t.left, ACCOUNTS.hours * HOUR);
    case 'fetch':
      return of(t.left, SPARE.seconds * 10);
    case 'tend':
      return of(t.left, tendWork(s));
    case 'man': {
      // A talk asked for (SPEC 12.3): the two at the table, for as long as they sit.
      const k = s.talking;
      return k && !k.quiet && k.since >= 0 && (p.id === CAPTAIN || p.id === k.who) ? clamp(k.since / TALK.ds, 0, 1) : null;
    }
    default:
      return null;
  }
}

function setDone(c: ComponentState, n: number): void {
  if (c.fault) c.fault.done = n;
  else if (c.tell) c.tell.done = n;
}

/** The mechanic's edge (SPEC 11.4): a captain who was one makes jury-rigs that last longer. */
function edge(s: GameState, p: Person): number {
  return p.id === CAPTAIN && s.setup.applicant.background === 'mechanic' ? JURY.edgePercent : 100;
}

/** Back in through the lock and out of the suit, after work outside in flight. */
function stow(_s: GameState, plan: Plan, p: Person): void {
  const lockers = suitLockers(plan);
  if (p.suit && lockers) giveTask(plan, p, { kind: 'suit', station: lockers, on: false, left: EVA.suit * 10, doing: false });
}

function finishRepair(s: GameState, plan: Plan, p: Person, t: Task & { kind: 'repair' }): void {
  const id = t.component;
  const c = part(s, id);
  const what = fixable(c)!;
  const jury = !!t.jury && what === 'fault';
  // The Mechanics check (SPEC 11.2): a failure doesn't take, and half the work is to do again.
  const chance = repairChance(s, p, id);
  const pass = nextInt(s.rng.faults, 100) < chance;
  learnFromCheck(s, p, 'mechanics', difficultyOf(c), pass);
  if (!pass) {
    setDone(c, Math.floor(workNeed(c, jury) / 2));
    addLog(s, 'log.repairSlipped', { person: `#p${p.note}`, part: `@part.${id}`, chance });
    return;
  }
  const slots = { part: `@part.${id}`, person: `#p${p.note}`, chance };
  if (jury) {
    const hours = Math.floor((nextRange(s.rng.faults, JURY.holds[0], JURY.holds[1]) * edge(s, p)) / 100);
    c.juryKind = c.fault!.kind;
    c.fault = null;
    c.jury = s.time + hours * HOUR;
    c.ceiling = Math.max(0, c.ceiling - JURY.ceiling * CONDITION_POINT);
    if (c.condition > c.ceiling) c.condition = c.ceiling;
    addLog(s, 'log.juryRigged', { ...slots, hours });
  } else if (what === 'tell') {
    c.tell = null;
    addLog(s, 'log.tellFixed', slots);
  } else {
    const want = p.carry ?? t.grade;
    const grade = (want && s.ship.spares[want] > 0 ? want : bestSpare(s))!;
    s.ship.spares[grade]--;
    delete p.carry;
    const g = GRADE[grade];
    const cap = Math.min(c.ceiling, g.cap * CONDITION_POINT);
    c.condition = Math.max(c.condition, Math.min(cap, c.condition + g.restore * CONDITION_POINT));
    c.grade = grade;
    c.fault = null;
    c.jury = -1;
    c.juryKind = '';
    c.patches++;
    addLog(s, p.role === 'captain' ? 'log.repaired' : 'log.repairedBy', { ...slots, spares: sparesAboard(s), grade: `@grade.${grade}` });
  }
  s.alerts = s.alerts.filter((a) => a.component !== id);
  p.task = null;
  for (const q of s.people) if (q.task?.kind === 'repair' && q.task.component === id) q.task = null;
  banter(s, plan, 'repaired', { part: `@part.${id}` });
  s.saveMarks++;
  if (s.flight && t.out) stow(s, plan, p);
}

/** Each person's task, in ID order. `free[i]` is the ds person i had left after walking this step. */
export function tasksStep(s: GameState, plan: Plan, free: number[]): void {
  s.people.forEach((p, i) => {
    const t = p.task;
    // A spare in hand goes back on the racks when the repair it was for is dropped (SPEC 8.6).
    if (p.carry !== undefined && !repairOf(t)) delete p.carry;
    if (!t || p.dozing) return;
    if (!t.doing) {
      if (p.path.length > 0) return;
      const at = taskPlace(plan, t);
      if (!at || at.deck !== p.at.deck || at.x !== p.at.x || at.y !== p.at.y) {
        p.task = null;
        return;
      }
      t.doing = true;
      if (t.kind === 'depart') {
        p.task = { kind: 'man', station: t.station, doing: true };
        if (!courseRefused(s, t.to, t.burn, !!t.stops)) startFlight(s, t.to, t.burn, !!t.stops);
        return;
      }
      if (t.kind === 'door') {
        setDoor(s, (t.at.deck * plan.h + t.at.y) * plan.w + t.at.x, t.shut);
        if (!t.quiet) addLog(s, t.shut ? 'log.doorShut' : 'log.doorOpen', { person: `#p${p.note}` });
        p.task = null;
        if (t.back) sendTo(plan, p, t.back);
        return;
      }
      if (t.kind === 'vent') {
        if (t.open && !s.vents.includes(t.room)) s.vents = [...s.vents, t.room].sort((a, b) => a - b);
        if (!t.open) s.vents = s.vents.filter((r) => r !== t.room);
        addLog(s, t.open ? 'log.vented' : 'log.ventShut', { room: `@room.${plan.rooms[t.room]!.kind}` });
        p.task = { kind: 'man', station: t.station, doing: true };
        return;
      }
    }
    const ds = free[i]!;
    if (t.kind === 'suit') {
      t.left -= ds;
      if (t.left > 0) return;
      p.suit = t.on;
      addLog(s, t.on ? 'log.suitOn' : 'log.suitOff', { person: `#p${p.note}` });
      p.task = null;
      if (t.then && !giveTask(plan, p, t.then)) addLog(s, 'log.noWayOut', { person: `#p${p.note}` });
      return;
    }
    if (t.kind === 'fetch') {
      // SPEC 8.6: the spare down from the racks and in hand, then on to the part (by the suit lockers if it is outside).
      t.left -= ds;
      if (t.left > 0) return;
      p.task = null;
      if (s.ship.spares[t.grade] <= 0) return;
      p.carry = t.grade;
      addLog(s, 'log.fetchedSpare', { person: `#p${p.note}`, grade: `@grade.${t.grade}` });
      if (!assign(s, plan, p, t.ordered ? { ...t.then, ordered: true } : t.then)) delete p.carry;
      return;
    }
    if (t.kind === 'douse') {
      // Done when nothing burns within reach: on to the nearest fire still burning in sight, if any.
      const near = s.fires.some((f) => {
        const m = { deck: Math.floor(f.i / (plan.w * plan.h)), x: f.i % plan.w, y: Math.floor((f.i % (plan.w * plan.h)) / plan.w) };
        return m.deck === p.at.deck && Math.abs(m.x - p.at.x) <= 1 && Math.abs(m.y - p.at.y) <= 1;
      });
      if (near) return;
      const next = nearestFire(s, plan, p.at);
      const spot = next >= 0 ? douseSpot(s, plan, next, p.at) : null;
      p.task = null;
      if (spot && (spot.deck !== p.at.deck || spot.x !== p.at.x || spot.y !== p.at.y)) giveTask(plan, p, { kind: 'douse', at: spot, doing: false, ...(t.ordered ? { ordered: true } : {}) });
      return;
    }
    if (t.kind === 'repair') {
      const c = part(s, t.component);
      const what = fixable(c);
      const spare = what === 'fault' && !t.jury ? true : what === 'jury';
      if (!what || (spare && !bestSpare(s)) || (t.jury && what !== 'fault')) {
        p.task = null;
        return;
      }
      const need = workNeed(c, !!t.jury);
      const done = Math.min(need, workDone(c) + ds * workRate(s, plan, p, skillOf(p, 'mechanics')));
      setDone(c, done);
      if (done >= need) finishRepair(s, plan, p, t);
      return;
    }
    if (t.kind === 'maintain') {
      const c = part(s, t.component);
      if (c.condition >= c.ceiling || (t.until >= 0 && s.time >= t.until)) {
        addLog(s, 'log.maintained', { person: `#p${p.note}`, part: `@part.${t.component}`, band: `@band.${bandWord(c)}` });
        p.task = null;
        if (s.flight && t.out) stow(s, plan, p);
        return;
      }
      // A point an hour at an ordinary pace (SPEC 8.6): rate tenths x ds x units a point / (10 x an hour).
      c.condition = Math.min(c.ceiling, c.condition + Math.floor((ds * workRate(s, plan, p, skillOf(p, 'mechanics')) * MAINTAIN.pointsPerHour * CONDITION_POINT) / (10 * HOUR)));
      if (Math.floor((s.time + ds) / HOUR) !== Math.floor(s.time / HOUR) && chance(s.rng.faults, MAINTAIN.findPerHour, 100)) findAt(s, plan, t.fixture, p);
      return;
    }
    if (t.kind === 'stow') {
      // SPEC 13.4: cargo moved at the tie-downs, minutes a ton (sim/papers.ts).
      t.left -= ds;
      if (t.left > 0) return;
      p.task = null;
      if (!stowRefused(s, plan, t.good, t.tons, t.into)) finishStow(s, t.good, t.tons, t.into);
      return;
    }
    if (t.kind === 'dump') {
      // SPEC 10.7: cargo put out of the hatch under way, minutes a ton; pirates may stop for it.
      t.left -= ds;
      if (t.left > 0) return;
      p.task = null;
      if (!dumpRefused(s, t.good, t.tons)) dumped(s, finishDump(s, t.good, t.tons));
      return;
    }
    if (t.kind === 'treat') {
      // SPEC 11.5: beside the patient (still there), the work, then the Medicine check; a failure starts again.
      const patient = s.people.find((q) => q.id === t.who);
      if (!patient || (patient.id !== p.id && (patient.at.deck !== p.at.deck || Math.abs(patient.at.x - p.at.x) > 1 || Math.abs(patient.at.y - p.at.y) > 1))) {
        p.task = null;
        return;
      }
      t.left -= ds;
      if (t.left > 0) return;
      if (finishTreat(s, p, t.who)) p.task = null;
      else t.left = WOUNDS.treatMinutes * MINUTE;
      return;
    }
    if (t.kind === 'tend') {
      // SPEC 8.2: feed and water for the beasts, at the tie-downs.
      t.left -= ds;
      if (t.left > 0) return;
      p.task = null;
      finishTend(s, p);
      return;
    }
    if (t.kind === 'accounts') {
      t.left -= ds;
      if (t.left > 0) return;
      s.ledgerAt = s.time;
      addLog(s, 'log.accounts', { person: `#p${p.note}` });
      p.task = null;
      return;
    }
    if (t.kind === 'make') {
      if (s.ship.spares.salvaged < MAKE.takes) {
        p.task = null;
        return;
      }
      t.done += ds * workRate(s, plan, p, skillOf(p, 'mechanics'));
      if (t.done >= MAKE.hours * HOUR * 10) {
        s.ship.spares.salvaged -= MAKE.takes;
        s.ship.spares.used++;
        addLog(s, 'log.madePart', { person: `#p${p.note}` });
        p.task = null;
      }
    }
  });
  // Someone outside with nothing to do comes back in (SPEC 8.6).
  for (const p of s.people) if (!p.task && p.path.length === 0 && !p.dozing && isOutside(plan, p.at)) (p.suit ? stow(s, plan, p) : sendTo(plan, p, plan.start));
}

function bandWord(c: ComponentState): string {
  const pts = Math.floor(c.condition / CONDITION_POINT);
  return pts >= 75 ? 'good' : pts >= 50 ? 'worn' : pts >= 25 ? 'rough' : pts >= 1 ? 'failing' : 'dead';
}

/** What can be done at a station or a component, for the menu (SPEC 18.3). `why` is a text key. */
export interface Choice {
  act: 'man' | 'depart' | 'read' | 'plot' | 'burn' | 'ashore' | 'make' | 'suit' | 'vent' | 'accounts' | 'tend';
  to?: number;
  ok: boolean;
  why?: string;
  /** The course plotted on the chart. */
  plotted?: boolean;
}

/** What can be done at a fixture (as a station). Nothing for one with no use spot inside. */
export function stationChoices(s: GameState, plan: Plan, id: string): Choice[] {
  const st = fixture(plan, id);
  if (!st || !STATION_KINDS.includes(st.kind) || !stationSpot(plan, id)) return [];
  if (st.kind === 'helm') {
    const out: Choice[] = [{ act: 'man', ok: true }];
    if (s.course && s.ship.docked !== null) {
      const why = courseRefused(s, s.course.to, s.course.burn, !!s.course.stops);
      out.push({ act: 'depart', to: s.course.to, ok: !why, ...(why ? { why } : {}), plotted: true });
    }
    for (const to of destinations(s)) if (to !== s.course?.to) out.push({ act: 'depart', to, ok: !courseRefused(s, to, 'cruise'), ...(courseRefused(s, to, 'cruise') ? { why: courseRefused(s, to, 'cruise')! } : {}) });
    if (s.ship.docked !== null) out.push({ act: 'plot', ok: true });
    if (s.flight) out.push({ act: 'burn', ok: true });
    if (s.ship.docked === null) out.push({ act: 'depart', ok: false, why: 'why.notDocked' });
    return out;
  }
  if (st.kind === 'board' || st.kind === 'breakers') return [{ act: 'man', ok: true }, { act: 'vent', ok: s.flight !== null, ...(s.flight ? {} : { why: 'why.notInFlight' }) }];
  if (st.kind === 'console') return [{ act: 'man', ok: true }];
  // Ashore through the airlock (SPEC 4.2): the port's papers are read standing at the lock.
  if (st.kind === 'lock') return s.ship.docked !== null ? [{ act: 'ashore', ok: true }, { act: 'man', ok: true, why: 'why.nothingYet' }] : [{ act: 'ashore', ok: false, why: 'why.notDocked' }];
  // Landed, the cargo doors stand open: ashore down the ramp from their controls (SPEC 4.2, 8.2).
  if (st.id === holdDoors(plan) && landed(s)) return [{ act: 'ashore', ok: true }, { act: 'man', ok: true, why: 'why.nothingYet' }];
  // The logbook is kept at the captain's desk (SPEC 8.11): reading it means sitting there.
  if (st.kind === 'desk') {
    const why = unsorted(s) === 0 ? 'why.accountsDone' : s.ship.docked !== null ? waitRefused(s, ACCOUNTS.hours) : null;
    return [{ act: 'accounts', ok: !why, ...(why ? { why } : {}) }, { act: 'read', ok: true }];
  }
  if (st.kind === 'bench') {
    const ok = s.ship.spares.salvaged >= MAKE.takes;
    return [{ act: 'make', ok, ...(ok ? {} : { why: 'why.noSalvaged' }) }, { act: 'man', ok: true }];
  }
  if (st.kind === 'suits') return [{ act: 'suit', ok: true }];
  // Beasts in the hold (SPEC 8.2) are fed from where they are tied down.
  if (st.id === tendStation(plan) && beastTons(s) > 0) {
    const why = tendRefused(s, plan);
    return [{ act: 'tend', ok: !why, ...(why ? { why } : {}) }, { act: 'man', ok: true, why: 'why.nothingYet' }];
  }
  return [{ act: 'man', ok: true, why: 'why.nothingYet' }];
}

/** The work a part offers (SPEC 8.6, 9.5), for the menu and the bot: each kind of fixing, with why not. */
export interface PartChoice {
  act: 'repair' | 'jury' | 'fixTell' | 'makeGood' | 'maintain' | 'limp';
  grade?: Grade;
  ok: boolean;
  why?: string;
}

export function partChoices(s: GameState, plan: Plan, id: ComponentId, fixtureId?: string): PartChoice[] {
  const c = part(s, id);
  const fx = fixtureId ?? workFixture(s, plan, id);
  const what = fixable(c);
  const here = what && what !== 'jury' ? workFixture(s, plan, id) : fx;
  const spot = partSpot(s, plan, id, here);
  const belly = s.flight !== null && onBelly(plan, id, here);
  const blocked = !spot ? 'why.noPlace' : belly ? 'why.belly' : s.flight && spot.out && !suitLockers(plan) ? 'why.noSuits' : null;
  const out: PartChoice[] = [];
  const grades = (act: 'repair' | 'makeGood') => {
    const have = GRADES.filter((g) => s.ship.spares[g] > 0);
    if (!have.length) out.push({ act, ok: false, why: 'why.noSpares' });
    for (const g of have) out.push(blocked ? { act, grade: g, ok: false, why: blocked } : { act, grade: g, ok: true });
  };
  if (what === 'fault') {
    grades('repair');
    out.push(blocked ? { act: 'jury', ok: false, why: blocked } : { act: 'jury', ok: true });
    if (id !== 'hull' && !c.fault!.shut) out.push({ act: 'limp', ok: true });
  } else if (what === 'tell') out.push(blocked ? { act: 'fixTell', ok: false, why: blocked } : { act: 'fixTell', ok: true });
  else if (what === 'jury') grades('makeGood');
  if (c.condition < c.ceiling && id !== 'hull') {
    const mspot = partSpot(s, plan, id, fx);
    const mbelly = s.flight !== null && onBelly(plan, id, fx);
    const why = !mspot ? 'why.noPlace' : mbelly ? 'why.belly' : s.flight && mspot.out && !suitLockers(plan) ? 'why.noSuits' : null;
    out.push(why ? { act: 'maintain', ok: false, why } : { act: 'maintain', ok: true });
  }
  return out;
}

/** Where she can sail from where she is docked: the other ports in her system, nearest first (M1a). */
export function destinations(s: GameState): number[] {
  const from = s.ship.docked;
  if (from === null) return [];
  return s.sector.distances
    .filter((d) => d.a === from || d.b === from)
    .sort((a, b) => a.hours - b.hours || Math.min(a.a, a.b) - Math.min(b.a, b.b))
    .map((d) => (d.a === from ? d.b : d.a));
}
