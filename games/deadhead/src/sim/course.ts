// Courses (SPEC 5.1, 10.1, 10.2): in a system, port to port; between systems, beacon to beacon along charted
// lanes. The shortest by hours at a Dray's cruise, then scaled by her class, the burn, the autopilot, and the
// load. What the course slip shows comes from here.

import { BURNS, DOCKING_DS, FULL_HOLD_SLOWER_PERCENT, FUEL_UNIT, type Burn } from '../content/economy.ts';
import { CLASSES, type ClassData } from '../content/ships/classes.ts';
import { MAIL } from '../content/mail.ts';
import { AUTOPILOT_EXTRA_PERCENT, DAY, HOUR } from '../content/tuning.ts';
import { hoursBetween } from './sector/geography.ts';
import type { Sector } from './sector/types.ts';
import type { GameState } from './state.ts';
import { approachRefused, fuelPercent } from './upkeep.ts';
import { isOutside } from './deck.ts';
import { getPlan } from './plans.ts';

export interface Leg {
  /** A run across a system, or a lane crossing. */
  kind: 'system' | 'lane';
  system: number;
  lane: number;
  hours: number;
}

export interface Route {
  from: number;
  to: number;
  /** Hours at a Dray's cruise, under way (docking and undocking are on top). */
  hours: number;
  legs: Leg[];
  /** Systems passed through, in order. */
  systems: number[];
}

interface GNode {
  system: number;
  x: number;
  y: number;
  /** A port's place, or -1 for a beacon. */
  place: number;
  lane: number;
}

/** The graph: every port, then every beacon of a charted lane. */
function graph(sec: Sector): GNode[] {
  const nodes: GNode[] = [];
  for (const port of [...sec.ports].sort((a, b) => a.place - b.place)) {
    const p = sec.places[port.place]!;
    nodes.push({ system: p.system, x: p.x, y: p.y, place: p.id, lane: -1 });
  }
  for (const sys of sec.systems) {
    for (const b of sys.beacons) if (sec.lanes[b.lane]!.charted >= 0) nodes.push({ system: sys.id, x: b.x, y: b.y, place: -1, lane: b.lane });
  }
  return nodes;
}

/** The shortest route from one port to another, or null if none (no charted lanes between them). */
export function routeBetween(sec: Sector, from: number, to: number): Route | null {
  if (from === to) return null;
  const nodes = graph(sec);
  const start = nodes.findIndex((n) => n.place === from);
  const end = nodes.findIndex((n) => n.place === to);
  if (start < 0 || end < 0) return null;
  const inSystem = sec.distances.find((d) => (d.a === from && d.b === to) || (d.a === to && d.b === from));
  const n = nodes.length;
  const best: number[] = new Array<number>(n).fill(-1);
  const prev: number[] = new Array<number>(n).fill(-1);
  const done: boolean[] = new Array<boolean>(n).fill(false);
  best[start] = 0;
  const edge = (i: number, j: number): number => {
    const a = nodes[i]!;
    const b = nodes[j]!;
    if (a.system === b.system) {
      // A port isn't a way through: the trip starts and ends at ports, and passes beacon to beacon.
      if (a.place >= 0 && i !== start) return -1;
      if (b.place >= 0 && j !== end) return -1;
      if (a.place >= 0 && b.place >= 0) {
        const d = sec.distances.find((x) => (x.a === a.place && x.b === b.place) || (x.a === b.place && x.b === a.place));
        return d ? d.hours : -1;
      }
      return hoursBetween(a.x, a.y, b.x, b.y);
    }
    if (a.place < 0 && b.place < 0 && a.lane === b.lane) return sec.lanes[a.lane]!.days * 24;
    return -1;
  };
  for (;;) {
    let at = -1;
    for (let i = 0; i < n; i++) if (!done[i] && best[i]! >= 0 && (at < 0 || best[i]! < best[at]!)) at = i;
    if (at < 0 || at === end) break;
    done[at] = true;
    for (let j = 0; j < n; j++) {
      if (done[j]) continue;
      const w = edge(at, j);
      if (w < 0) continue;
      if (best[j]! < 0 || best[at]! + w < best[j]!) {
        best[j] = best[at]! + w;
        prev[j] = at;
      }
    }
  }
  if (best[end]! < 0) return null;
  const path: number[] = [];
  for (let i = end; i >= 0; i = prev[i]!) path.unshift(i);
  const legs: Leg[] = [];
  for (let k = 1; k < path.length; k++) {
    const a = nodes[path[k - 1]!]!;
    const b = nodes[path[k]!]!;
    const hours = edge(path[k - 1]!, path[k]!);
    const kind = a.system === b.system ? 'system' : 'lane';
    const last = legs[legs.length - 1];
    if (last && kind === 'system' && last.kind === 'system' && last.system === a.system) last.hours += hours;
    else legs.push({ kind, system: a.system, lane: kind === 'lane' ? a.lane : -1, hours });
  }
  const systems: number[] = [];
  for (const i of path) if (systems[systems.length - 1] !== nodes[i]!.system) systems.push(nodes[i]!.system);
  const hours = inSystem && inSystem.hours <= best[end]! ? inSystem.hours : best[end]!;
  return { from, to, hours, legs, systems };
}

export function shipClass(s: GameState): ClassData {
  return CLASSES[s.setup.applicant.shipClass];
}

/** Tons aboard. */
/** Tons in the hold: the cargo's, and the mail's (SPEC 7.6: a part-ton of sacks takes the ton's room). */
export function cargoTons(s: GameState): number {
  return s.ship.cargo.reduce((n, l) => n + l.tons, 0) + mailTons(s.ship.mail.reduce((n, b) => n + b.n, 0));
}

/** The hold's tons a number of sacks takes. */
export function mailTons(sacks: number): number {
  return Math.ceil(sacks / MAIL.perTon);
}

/** The speed a ds under way, before the pilot and the drive: class, burn, and load (SPEC 10.2). */
export function wayRate(s: GameState, burn: Burn, tons = cargoTons(s)): number {
  const c = shipClass(s);
  const slow = Math.floor((FULL_HOLD_SLOWER_PERCENT * Math.min(tons, c.hold) * 100) / c.hold);
  return Math.floor((c.speed * BURNS[burn].speed * 10000) / (10000 + slow));
}

/** What the course slip says (SPEC 10.1): time at the helm and on the autopilot, fuel, rations. */
export interface Estimate {
  route: Route;
  burn: Burn;
  /** ds under way at the helm and on the autopilot; the whole trip adds docking at each end. */
  helmDs: number;
  autoDs: number;
  totalDs: number;
  /** Fuel units needed at the autopilot's time, and aboard. */
  fuel: number;
  fuelAboard: number;
  /** Person-days of rations needed, and aboard. */
  rations: number;
  rationsAboard: number;
  /** Governments whose space it crosses. */
  authorities: number[];
  deadhead: boolean;
}

export function estimate(s: GameState, from: number, to: number, burn: Burn, tons = cargoTons(s)): Estimate | null {
  const route = routeBetween(s.sector, from, to);
  if (!route) return null;
  const rate = wayRate(s, burn, tons);
  const helmDs = Math.ceil((route.hours * HOUR * 100 * 100) / rate);
  const autoDs = Math.ceil((helmDs * (100 + AUTOPILOT_EXTRA_PERCENT)) / 100);
  const c = shipClass(s);
  const fuel = Math.ceil((autoDs * c.fuelPerDay * BURNS[burn].fuel * fuelPercent(s)) / (DAY * 10000));
  const totalDs = autoDs + 2 * DOCKING_DS;
  const aboard = 1 + s.contracts.filter((j) => j.kind === 'fare').length;
  const rations = Math.ceil((totalDs * aboard) / DAY);
  const authorities: number[] = [];
  const sec = s.sector;
  for (const sys of route.systems) {
    for (const p of sec.places) {
      if (p.system !== sys || p.abandoned >= 0 || p.owner < 0 || authorities.includes(p.owner)) continue;
      if (sec.governments.some((g) => g.polity === p.owner)) authorities.push(p.owner);
    }
  }
  authorities.sort((a, b) => a - b);
  return {
    route, burn, helmDs, autoDs, totalDs, fuel, fuelAboard: Math.floor(s.ship.fuel / FUEL_UNIT), rations,
    rationsAboard: Math.floor(s.ship.rations / DAY), authorities, deadhead: tons === 0 && s.contracts.length === 0,
  };
}

/** Why she can't go on this course, as a text key, or null. */
export function courseRefused(s: GameState, to: number, burn: Burn): string | null {
  if (s.ship.docked === null) return 'why.notDocked';
  if (s.ending && !s.ending.flyOn) return 'why.ended';
  // Held in port until the fine is paid (SPEC 13.6).
  if (s.law.held >= 0) return 'why.held';
  // Impounded for a lien until what is due is paid (SPEC 7.3).
  if (s.law.impounded >= 0) return 'why.impounded';
  // Yard work under way (SPEC 8.10); someone outside; a part she can't come in without (SPEC 8.3).
  if (s.yardUntil > s.time) return 'why.inYard';
  const plan = getPlan(s.ship.plan);
  if (s.people.some((p) => isOutside(plan, p.at) || p.path.some((n) => isOutside(plan, n)))) return 'why.someoneOutside';
  const land = approachRefused(s, to);
  if (land) return land;
  const e = estimate(s, s.ship.docked, to, burn);
  if (!e) return 'why.noRoute';
  if (e.fuel > e.fuelAboard) return 'why.fuelShort';
  return null;
}
