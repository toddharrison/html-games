// Upkeep (SPEC 8.3-8.6): what a weakened part does, wear by use, ceilings falling, faults and their tells, and
// jury-rigs giving out. A fault names one fixture (SPEC 8.2). A tell comes first: seen, heard, or smelled at
// the fixture, caught by a mechanic on the engine board or by someone near it; caught, it is a small job, and
// uncaught it arrives as an incident. The first trip keeps its one scripted fault and nothing else (SPEC 9.5).

import { BURNS, FUEL_UNIT } from '../content/economy.ts';
import { COMPONENTS } from '../content/ships/components.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR, MINUTE } from '../content/tuning.ts';
import {
  APPROACH_WEAR, BAND_PERF, BELLY, CEILING, DRIVE_TRAIN, EVENT_FAULT, FAULT_ODDS, FAULTS, GRADE, QUIRKS, TELL, WEAR_PER_DAY, type FaultKind,
} from '../content/upkeep.ts';
import { banter, say } from './banter.ts';
import { shipClass } from './course.ts';
import { fixture, fixturesOf, index, inside, nodeAt, spots, type Plan } from './deck.ts';
import { addLog } from './log.ts';
import { chance, nextRange, pick } from './rng.ts';
import { band, part, wear } from './ship.ts';
import type { ComponentState, GameState, Person } from './state.ts';

/** A fault kind by id; an event's fault (or one unknown) is a middling one of its part (SPEC 14.1). */
export function faultKind(id: string, component: ComponentId = 'drive'): FaultKind {
  return FAULTS.find((f) => f.id === id) ?? { id, component, ...EVENT_FAULT };
}

/** A quirk's percent for one number, multiplied over the part's quirks (SPEC 8.11). */
function quirkPercent(c: ComponentState, key: 'odds' | 'wear' | 'speed' | 'fuel'): number {
  let pct = 100;
  for (const q of c.quirks) {
    const v = QUIRKS.find((x) => x.id === q.id)?.[key];
    if (v !== undefined) pct = Math.floor((pct * v) / 100);
  }
  return pct;
}

/** Has the fault gone past its shutdown (SPEC 8.5)? */
export function pastShutdown(c: ComponentState): boolean {
  const f = c.fault;
  return !!f && f.age >= faultKind(f.kind, c.id).shutdown * MINUTE;
}

/** What a part still gives, percent (SPEC 8.3, 8.4): its band, less a fault running; nothing dead, shut down, or past shutdown. */
export function perf(s: GameState, id: ComponentId): number {
  const c = part(s, id);
  if (c.condition <= 0) return 0;
  const base = BAND_PERF[band(c.condition)];
  const f = c.fault;
  if (!f) return base;
  if (f.shut || pastShutdown(c)) return 0;
  return Math.min(base, faultKind(f.kind, id).perf);
}

/** Power for the ship (SPEC 8.3): the reactor and the power both; under 85 it browns out. */
function powerPerf(s: GameState): number {
  return Math.min(perf(s, 'reactor'), perf(s, 'power'));
}

/** Work goes slower in a brownout (SPEC 8.3): percent. */
export function brownout(s: GameState): number {
  const p = powerPerf(s);
  return p >= 85 ? 100 : Math.max(40, p);
}

/**
 * The drive's thrust, percent (SPEC 8.3): its own state, the power, cooling's throttle on a reactor running hot,
 * a quirk's speed; nothing without fuel.
 */
export function driveThrust(s: GameState): number {
  if (s.ship.fuel <= 0) return 0;
  const cool = perf(s, 'cooling');
  const cap = cool >= 85 ? 100 : Math.max(30, cool);
  const t = Math.min(perf(s, 'drive'), powerPerf(s), cap);
  return t <= 0 ? 0 : Math.floor((t * quirkPercent(part(s, 'drive'), 'speed')) / 100);
}

/** What the drive burns, percent (SPEC 8.3): thirstier as it weakens, and a quirk. */
export function fuelPercent(s: GameState): number {
  return Math.floor(((100 + Math.floor((100 - perf(s, 'drive')) / 2)) * quirkPercent(part(s, 'drive'), 'fuel')) / 100);
}

/** The autopilot wanders as the helm weakens (SPEC 8.3): percent added to the autopilot's time. */
export function helmWander(s: GameState): number {
  return Math.floor((100 - perf(s, 'helm')) / 2);
}

/** Docking, landing, or casting off takes longer with weak thrusters, collar, or lift engines (SPEC 8.3), percent. */
export function approachPercent(s: GameState, approach: 'entry' | 'powered' | 'dock'): number {
  const parts: ComponentId[] = approach === 'dock' ? ['thrusters', 'dockingCollar'] : approach === 'powered' ? ['thrusters', 'liftEngines'] : ['thrusters', 'liftEngines', 'airframe'];
  return 100 + Math.max(...parts.map((p) => 100 - Math.max(perf(s, p), 25)));
}

/** Why she can't come in at a port by its approach (SPEC 8.3, 5.4), a text key, or null. */
export function approachRefused(s: GameState, place: number): string | null {
  const a = s.sector.ports.find((p) => p.place === place)?.approach ?? 'dock';
  if (a === 'entry' && perf(s, 'heatShield') <= 0) return 'why.noShield';
  if (a !== 'dock' && (perf(s, 'landingGear') <= 0 || perf(s, 'liftEngines') <= 0)) return 'why.cantLand';
  if (a === 'dock' && perf(s, 'dockingCollar') <= 0) return 'why.noCollar';
  return null;
}

/** Stale air (SPEC 8.3): life support under 85. */
export function staleAir(s: GameState): boolean {
  return perf(s, 'lifeSupport') < 85;
}

/** The parts in use under way, which wear by the hour and fault by the hour (the approach's parts fault at docking). */
const UNDER_WAY: ComponentId[] = ['drive', 'reactor', 'power', 'cooling', 'fuel', 'helm', 'thrusters', 'lifeSupport', 'sensors', 'comms', 'hull'];

/** SPEC 8.4: tenths of a point a day as units of condition an hour. */
export const UNITS_PER_TENTH_DAY = CONDITION_POINT / 10 / 24;

/** Keep a part under its ceiling. */
function capped(c: ComponentState): void {
  if (c.condition > c.ceiling) c.condition = c.ceiling;
}

/** The first trip has its one scripted fault and nothing else (SPEC 9.5, 4.5.1). */
export function firstTrip(s: GameState): boolean {
  return s.flights <= 1;
}

/**
 * Under way, each hour run (SPEC 8.4): every part in use wears by its rate, the class's upkeep, the burn for the
 * drive train, and its quirks; the ceilings fall with age; the fuel system leaks as it weakens.
 */
export function wearHours(s: GameState, plan: Plan, hours: number): void {
  const f = s.flight;
  if (!f || f.stage !== 'way' || hours <= 0) return;
  const upkeep = shipClass(s).upkeep;
  for (const c of s.ship.components) {
    const rate = WEAR_PER_DAY[c.id];
    let units = Math.floor((hours * rate * UNITS_PER_TENTH_DAY * upkeep) / 100);
    if (DRIVE_TRAIN.includes(c.id)) units = Math.floor((units * BURNS[f.burn].wear) / 100);
    if (rate > 0) wear(c, Math.floor((units * quirkPercent(c, 'wear')) / 100));
    c.ceiling = Math.max(0, c.ceiling - Math.floor((hours * CONDITION_POINT) / (CEILING.daysPerPoint * 24)));
    capped(c);
  }
  // A weak fuel system leaks (SPEC 8.3, tuning): a quarter of a unit an hour failing, half with a fault running.
  const fp = perf(s, 'fuel');
  const fuel = part(s, 'fuel');
  const leak = fuel.fault && !fuel.fault.shut ? 2 : fp < 70 ? 1 : 0;
  if (leak > 0 && s.ship.fuel > 0) {
    s.ship.fuel = Math.max(0, s.ship.fuel - Math.floor((leak * hours * FUEL_UNIT) / 4));
  }
  for (let h = 0; h < hours; h++) faultHour(s, plan);
}

/** Each docking wears the approach's parts (SPEC 8.3, 5.4); rough entries wear more with a weak airframe; the approach's parts may fault. */
export function approachWear(s: GameState, plan: Plan, place: number): void {
  const a = s.sector.ports.find((p) => p.place === place)?.approach ?? 'dock';
  const rough = a === 'entry' ? 200 - Math.max(perf(s, 'airframe'), 0) : 100;
  for (const [id, tenths] of Object.entries(APPROACH_WEAR[a]) as [ComponentId, number][]) {
    const c = part(s, id);
    wear(c, Math.floor((tenths * (CONDITION_POINT / 10) * rough * shipClass(s).upkeep) / 10000));
  }
  if (firstTrip(s)) return;
  // A part strained by the landing may start to go: a day's odds at once, noticed as it comes in (SPEC 8.4).
  for (const id of Object.keys(APPROACH_WEAR[a]) as ComponentId[]) {
    const c = part(s, id);
    if (c.fault || c.tell || c.condition <= 0) continue;
    if (chance(s.rng.faults, Math.min(100000, oddsOf(c) * 24), 100000)) startTell(s, plan, c, true);
  }
}

/** A part's fault odds an hour, per 100,000: its band, the grade fitted, its quirks (SPEC 8.5, 8.6, 8.11). */
export function oddsOf(c: ComponentState): number {
  return Math.floor((((FAULT_ODDS[band(c.condition)] * GRADE[c.grade].odds) / 100) * quirkPercent(c, 'odds')) / 100);
}

/** Hull tiles a breach can open (SPEC 8.8): the outer skin beside a room's floor, per plan. A lookup only. */
const skins: Record<string, number[]> = {};
export function hullSkin(plan: Plan): number[] {
  const hit = skins[plan.id];
  if (hit) return hit;
  const out: number[] = [];
  plan.tiles.forEach((t, i) => {
    if (t !== 'wall') return;
    const n = nodeAt(plan, i);
    let room = false;
    let space = false;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
      if (!inside(plan, m)) {
        space = true;
        continue;
      }
      const j = index(plan, m);
      if (plan.outside[j] || plan.tiles[j] === 'void') space = true;
      if (plan.walkable[j] && plan.roomOf[j]! >= 0) room = true;
    }
    if (room && space) out.push(i);
  });
  skins[plan.id] = out;
  return out;
}

/** A fault coming: its kind and fixture chosen, its tell started (SPEC 8.2, 8.4). `landed`: noticed at once, due at the next docking. */
function startTell(s: GameState, plan: Plan, c: ComponentState, landed: boolean): void {
  const r = s.rng.faults;
  if (c.id === 'hull') {
    const skin = hullSkin(plan);
    if (!skin.length) return;
    const k = faultKind('weepingSeam', 'hull');
    c.tell = { kind: k.id, fixture: '', at: pick(r, skin), due: s.time + nextRange(r, TELL.hours[0], TELL.hours[1]) * HOUR, seen: false, done: 0, need: 0 };
    return;
  }
  const have = fixturesOf(plan, c.id);
  const kinds = FAULTS.filter((k) => k.component === c.id && have.some((f) => !k.at || k.at.includes(f.kind)));
  if (!kinds.length) return;
  const k = pick(r, kinds);
  const fx = pick(r, have.filter((f) => !k.at || k.at.includes(f.kind)));
  c.tell = { kind: k.id, fixture: fx.id, at: -1, due: landed ? -1 : s.time + nextRange(r, TELL.hours[0], TELL.hours[1]) * HOUR, seen: landed, done: 0, need: 0 };
  // Heard before it is placed (SPEC 18.5): the caption says only that there is something, not where.
  if (!landed && k.sense === 'sound' && s.people.some((p) => !p.dozing)) addLog(s, c.id === 'drive' ? 'hear.hum' : 'hear.knock');
  if (landed) addLog(s, 'log.tell.landed', { part: `@part.${c.id}`, fixture: `@fixture.${fx.kind}`, tell: `@tell.${k.id}` });
}

/** Where a fault or tell is: its fixture's tile, or the hull's. */
export function tellNode(plan: Plan, t: { fixture: string; at: number }): { deck: number; x: number; y: number } | null {
  if (t.fixture) {
    const f = fixture(plan, t.fixture);
    if (!f) return null;
    return { deck: f.deck, x: f.x, y: f.y };
  }
  return t.at >= 0 ? nodeAt(plan, t.at) : null;
}

/** Is a person awake and near a tile (SPEC 8.4: seen, heard, or smelled at the fixture)? */
function near(p: Person, n: { deck: number; x: number; y: number }, by: number): boolean {
  return !p.dozing && p.at.deck === n.deck && Math.abs(p.at.x - n.x) <= by && Math.abs(p.at.y - n.y) <= by;
}

/** A mechanic on the engine board (SPEC 9.3): the best there, or null. */
function boardWatch(s: GameState, plan: Plan): Person | null {
  const on = s.people.filter((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'board');
  return on.sort((a, b) => b.skills.mechanics - a.skills.mechanics || a.id - b.id)[0] ?? null;
}

/** A tell caught: said in the log by its sense, and by whoever caught it (SPEC 8.4, 12.6). */
function catchTell(s: GameState, plan: Plan, c: ComponentState, by: Person): void {
  const t = c.tell!;
  t.seen = true;
  const k = faultKind(t.kind, c.id);
  const f = t.fixture ? fixture(plan, t.fixture) : null;
  addLog(s, `log.tell.${k.sense}`, { person: `#p${by.note}`, part: `@part.${c.id}`, fixture: f ? `@fixture.${f.kind}` : '@tell.skin', tell: `@tell.${k.id}` });
  if (by.crew) say(s, by, 'say.tell', { part: `@part.${c.id}`, tell: `@tell.${k.id}` });
}

/** Each hour under way (SPEC 8.4, 8.5): a fault may start on each part in use; tells may be caught. */
function faultHour(s: GameState, plan: Plan): void {
  if (firstTrip(s)) return;
  for (const id of COMPONENTS) {
    if (!UNDER_WAY.includes(id)) continue;
    const c = part(s, id);
    if (c.fault || c.tell || c.jury >= 0 || c.condition <= 0) continue;
    if (chance(s.rng.faults, oddsOf(c), 100000)) startTell(s, plan, c, false);
  }
  const watch = boardWatch(s, plan);
  for (const c of s.ship.components) {
    const t = c.tell;
    if (!t || t.seen) continue;
    if (watch && chance(s.rng.faults, TELL.board + TELL.perSkill * watch.skills.mechanics, 100)) {
      catchTell(s, plan, c, watch);
      continue;
    }
    const at = tellNode(plan, t);
    const by = at ? s.people.find((p) => near(p, at, TELL.near)) : undefined;
    if (by && chance(s.rng.faults, TELL.nearChance, 100)) catchTell(s, plan, c, by);
  }
}

/** The captain looking at a part (SPEC 8.4): standing by it awake, they catch its tell at once. */
export function lookStep(s: GameState, plan: Plan): void {
  const me = s.people[0];
  if (!me || me.dozing || me.path.length > 0) return;
  for (const c of s.ship.components) {
    const t = c.tell;
    if (!t || t.seen) continue;
    const at = tellNode(plan, t);
    if (at && near(me, at, 2)) catchTell(s, plan, c, me);
  }
}

/** A fault arrives (SPEC 8.5, 9.5): an incident in flight (action pace, paused, the plan broken); in port only a line. */
export function raiseFault(s: GameState, plan: Plan, c: ComponentState, kind: string, fixtureId: string, at: number, back = false): void {
  const k = faultKind(kind, c.id);
  c.fault = { kind, fixture: fixtureId, at, age: back ? Math.floor((k.shutdown * MINUTE) / 2) : 0, done: 0, need: k.work * 10 * 10, shut: false, back };
  c.tell = null;
  s.tally.faults++;
  const f = fixtureId ? fixture(plan, fixtureId) : null;
  const slots = { part: `@part.${c.id}`, fault: `@fault.${kind}`, fixture: f ? `@fixture.${f.kind}` : '@tell.skin' };
  if (s.flight) {
    s.alerts.push({ id: s.nextId++, kind: 'fault', component: c.id, room: -1 });
    s.clock.pace = 'action';
    s.clock.paused = true;
    if (s.plan) s.plan.broken = true;
    addLog(s, back ? 'log.juryGone' : 'log.faultAt', slots);
    banter(s, plan, 'fault', { part: `@part.${c.id}` });
  } else addLog(s, 'log.faultPort', slots);
}

/** Tells come due and jury-rigs give out (SPEC 8.4, 8.6): checked each step time moves. A landed tell waits for the next docking. */
export function dueStep(s: GameState, plan: Plan): void {
  for (const c of s.ship.components) {
    if (c.tell && c.tell.due >= 0 && s.time >= c.tell.due && !c.fault) raiseFault(s, plan, c, c.tell.kind, c.tell.fixture, c.tell.at);
    if (c.jury >= 0 && s.time >= c.jury && !c.fault) {
      const kind = c.juryKind;
      c.jury = -1;
      c.juryKind = '';
      const k = faultKind(kind, c.id);
      const fx = fixturesOf(plan, c.id).find((f) => !k.at || k.at.includes(f.kind));
      raiseFault(s, plan, c, kind, fx?.id ?? '', c.id === 'hull' ? (hullSkin(plan)[0] ?? -1) : -1, true);
    }
  }
}

/** At a docking a landed tell's fault arrives (SPEC 8.4): what was noticed coming in and left alone. */
export function landedFaults(s: GameState, plan: Plan): void {
  for (const c of s.ship.components) if (c.tell && c.tell.due < 0 && !c.fault) raiseFault(s, plan, c, c.tell.kind, c.tell.fixture, c.tell.at);
}

/** Which fixture of a component work is done at: the fault's or tell's, else the first one reachable (inside first). */
export function workFixture(s: GameState, plan: Plan, id: ComponentId): string {
  const c = part(s, id);
  if (c.fault) return c.fault.fixture;
  if (c.tell?.seen) return c.tell.fixture;
  const fs = fixturesOf(plan, id);
  return (fs.find((f) => !f.external && spots(f).length > 0) ?? fs[0])?.id ?? '';
}

/** Is a part on the belly (SPEC 8.6): reached only landed or docked? */
export function onBelly(plan: Plan, id: ComponentId, fixtureId: string): boolean {
  return BELLY.includes(id) && !!fixture(plan, fixtureId)?.external;
}
