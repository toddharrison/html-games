// Hazards (SPEC 8.8, 8.1): fire tile by tile, air room by room, doors that shut, vents, and the harm they do.
// Both spread in action pace, once a game second; a hazard appearing forces action pace and pauses with an
// alert (SPEC 4.3). Shut doors hold back fire and air, but people still pass them (opening and shutting them
// behind). Rooms share air through open doors, ladders, and open tiles; a breach or an open vent lets it out;
// the plant tops it up, and a dead plant lets it fall. Fire grows, spreads, burns air, dies without it, and
// harms people and parts. Harm heals by the hour; at 100 a person is down until it falls under 80.

import { AIR, EVA, FIRE, HARM, HUNGER } from '../content/upkeep.ts';
import { HOUR, MINUTE } from '../content/tuning.ts';
import { index, inside, isOutside, nodeAt, tileAt, type Plan } from './deck.ts';
import { addLog } from './log.ts';
import { chance } from './rng.ts';
import { part, wear } from './ship.ts';
import type { Alert, GameState, Node, Person } from './state.ts';
import { CONDITION_POINT } from '../content/tuning.ts';
import { faultKind, pastShutdown, perf, tellNode } from './upkeep.ts';
import { healPercent } from './wounds.ts';

/** Air is held in units of 1/10000 of a percent, so a slow fall is a whole number a second. */
export const AIR_POINT = 10000;
const FULL = 100 * AIR_POINT;

/** Links between rooms (SPEC 8.8): through a door tile (open unless shut), or always (a ladder, an open tile). A lookup only. */
interface Link {
  a: number;
  b: number;
  door: number;
}
const linksMade: Record<string, Link[]> = {};

/** The room a tile is in, or of the floor beside it (a door belongs to no room). */
function roomNear(plan: Plan, i: number): number {
  return plan.roomOf[i]!;
}

function roomLinks(plan: Plan): Link[] {
  const hit = linksMade[plan.id];
  if (hit) return hit;
  const out: Link[] = [];
  const add = (a: number, b: number, door: number) => {
    if (a < 0 || b < 0 || a === b) return;
    const [x, y] = a < b ? [a, b] : [b, a];
    if (!out.some((l) => l.a === x && l.b === y && l.door === door)) out.push({ a: x, b: y, door });
  };
  plan.tiles.forEach((t, i) => {
    const n = nodeAt(plan, i);
    if (t === 'door') {
      const rooms: number[] = [];
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
        if (inside(plan, m)) rooms.push(roomNear(plan, index(plan, m)));
      }
      const real = rooms.filter((r) => r >= 0);
      for (let k = 1; k < real.length; k++) add(real[0]!, real[k]!, i);
    }
    if ((t === 'ladder' || t === 'lift' || t === 'open') && n.deck + 1 < plan.decks) {
      const below = { ...n, deck: n.deck + 1 };
      const tb = tileAt(plan, below);
      if (t === 'open' || tb === t) add(roomNear(plan, i), roomNear(plan, index(plan, below)), -1);
    }
    // Rooms that touch floor to floor with no wall between share air too.
    if (plan.roomOf[i]! >= 0) {
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
        if (inside(plan, m)) add(plan.roomOf[i]!, plan.roomOf[index(plan, m)]!, -1);
      }
    }
  });
  out.sort((p, q) => p.a - q.a || p.b - q.b || p.door - q.door);
  linksMade[plan.id] = out;
  return out;
}

export function doorShut(s: GameState, i: number): boolean {
  return s.doors.includes(i);
}

/** Shut or open a door (the task does it standing there). */
export function setDoor(s: GameState, i: number, shut: boolean): void {
  const has = s.doors.includes(i);
  if (shut && !has) {
    s.doors.push(i);
    s.doors.sort((a, b) => a - b);
  } else if (!shut && has) s.doors = s.doors.filter((d) => d !== i);
}

/** The air where a person stands, percent: their room's, full on floor in no room or in port, none outside in flight. */
export function airAt(s: GameState, plan: Plan, n: Node): number {
  if (!inside(plan, n)) return 100;
  if (isOutside(plan, n)) return s.flight ? 0 : 100;
  const r = plan.roomOf[index(plan, n)]!;
  return r < 0 ? 100 : Math.floor((s.air[r] ?? FULL) / AIR_POINT);
}

export function fireAt(s: GameState, i: number): number {
  return s.fires.find((f) => f.i === i)?.n ?? 0;
}

/** Can fire stand on this tile: inside the hull, in a room or an open door. */
function burns(s: GameState, plan: Plan, i: number): boolean {
  const t = plan.tiles[i]!;
  if (t === 'door') return !doorShut(s, i);
  return (t === 'floor' || t === 'catwalk' || t === 'ladder') && plan.roomOf[i]! >= 0;
}

/** Start a fire on a tile beside `near` that can burn (SPEC 8.8). Returns the tile, or -1. */
export function startFire(s: GameState, plan: Plan, near: Node): number {
  const cands: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const m = { deck: near.deck, x: near.x + dx, y: near.y + dy };
      if (inside(plan, m) && burns(s, plan, index(plan, m))) cands.push(index(plan, m));
    }
  }
  const i = cands.sort((a, b) => a - b)[0];
  if (i === undefined || fireAt(s, i) > 0) return i ?? -1;
  s.fires.push({ i, n: FIRE.start });
  s.fires.sort((a, b) => a.i - b.i);
  s.tally.fires++;
  return i;
}

/** The breaches open now: rooms a hull fault past its shutdown lets the air out of (SPEC 8.8). */
export function breaches(s: GameState, plan: Plan): number[] {
  const c = part(s, 'hull');
  if (!c.fault || c.fault.at < 0 || !pastShutdown(c) || faultKind(c.fault.kind, 'hull').worse !== 'breach') return [];
  const n = nodeAt(plan, c.fault.at);
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
    if (inside(plan, m) && plan.roomOf[index(plan, m)]! >= 0) return [plan.roomOf[index(plan, m)]!];
  }
  return [];
}

/** Where a hull breach is worked from: the floor beside it. */
export function breachSpot(plan: Plan, at: number): Node | null {
  const n = nodeAt(plan, at);
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
    if (inside(plan, m) && plan.walkable[index(plan, m)]) return m;
  }
  return null;
}

export function harm(s: GameState, p: Person, n: number): void {
  if (n <= 0) return;
  const was = p.hurt;
  p.hurt = Math.min(HARM.down, p.hurt + n);
  if (was < HARM.down && p.hurt >= HARM.down) {
    p.dozing = true;
    addLog(s, 'log.down', { person: `#p${p.note}` });
  }
}

/** Is anything burning, or is a room's air thin, under way? Such things force action pace. */
function hazardNow(s: GameState, plan: Plan): boolean {
  if (s.fires.length > 0) return true;
  if (!s.flight) return false;
  return s.air.some((a) => a < AIR.thin * AIR_POINT) || breaches(s, plan).length > 0 || s.vents.length > 0;
}

/** Raise or clear the alerts for fire and vacuum (SPEC 9.5); a new one forces action pace and pauses. */
function alertsFor(s: GameState, plan: Plan): void {
  const lit = s.fires.find((f) => plan.roomOf[f.i]! >= 0);
  const fireRoom = s.fires.length ? (lit ? plan.roomOf[lit.i]! : 0) : -1;
  const thin = s.flight ? s.air.findIndex((a) => a < AIR.thin * AIR_POINT) : -1;
  for (const [kind, room] of [['fire', fireRoom], ['vacuum', thin]] as const) {
    const has = s.alerts.find((a) => a.kind === kind);
    if (room >= 0 && !has) {
      s.alerts.push({ id: s.nextId++, kind, component: null, room });
      s.clock.pace = 'action';
      s.clock.paused = true;
      if (s.plan) s.plan.broken = true;
      addLog(s, kind === 'fire' ? 'log.fire' : 'log.vacuum', { room: `@room.${plan.rooms[room]!.kind}` });
    } else if (room < 0 && has) {
      s.alerts = s.alerts.filter((a) => a.kind !== kind);
      addLog(s, kind === 'fire' ? 'log.fireOut' : 'log.airBack');
    }
  }
}

/** Each step time moves: a second's worth of fire and air when a second turns over; harm heals by the hour. */
export function hazardStep(s: GameState, plan: Plan, dt: number): void {
  if (s.air.length !== plan.rooms.length) s.air = plan.rooms.map((_, i) => s.air[i] ?? FULL);
  const seconds = Math.floor((s.time + dt) / 10) - Math.floor(s.time / 10);
  if (seconds > 0 && (hazardNow(s, plan) || s.air.some((a) => a < FULL) || deadPlant(s))) {
    for (let k = 0; k < Math.min(seconds, 60); k++) second(s, plan);
    alertsFor(s, plan);
  } else if (s.alerts.some((a) => a.kind === 'fire' || a.kind === 'vacuum')) alertsFor(s, plan);
  // Outside under way, each minute a slip (SPEC 8.6): the tether holds, but it hurts.
  if (s.flight && Math.floor((s.time + dt) / MINUTE) !== Math.floor(s.time / MINUTE)) {
    for (const p of s.people) {
      if (!p.dozing && isOutside(plan, p.at) && chance(s.rng.hazards, EVA.slip, 100)) {
        harm(s, p, EVA.slipHarm);
        addLog(s, 'log.slip', { person: `#p${p.note}` });
      }
    }
  }
  const hours = Math.floor((s.time + dt) / HOUR) - Math.floor(s.time / HOUR);
  if (hours > 0) {
    for (const p of s.people) {
      // Hungry two days and more, the harm starts (SPEC 8.7).
      if (s.hungry >= 0 && s.time - s.hungry >= HARM.hungerDays * 24 * HOUR) harm(s, p, HARM.hunger * hours);
      else if (p.hurt > 0 && p.dying < 0 && !inHazard(s, plan, p)) {
        const onCot = p.task?.kind === 'man' && p.task.doing && plan.fixtures.find((f) => f.id === (p.task as { station: string }).station)?.kind === 'cot';
        p.hurt = Math.max(0, p.hurt - Math.floor(((onCot ? HARM.cot : HARM.heal) * hours * healPercent(p)) / 100));
      }
      if (s.hungry >= 0) p.fatigue += HUNGER.fatigue * hours * HOUR;
    }
  }
}

function deadPlant(s: GameState): boolean {
  return s.flight !== null && perf(s, 'lifeSupport') <= 0;
}

function inHazard(s: GameState, plan: Plan, p: Person): boolean {
  return airAt(s, plan, p.at) < AIR.thin || fireNear(s, plan, p.at) > 0;
}

/** The fiercest fire on or beside a tile. */
function fireNear(s: GameState, plan: Plan, n: Node): number {
  let most = 0;
  for (const f of s.fires) {
    const m = nodeAt(plan, f.i);
    if (m.deck === n.deck && Math.abs(m.x - n.x) <= 1 && Math.abs(m.y - n.y) <= 1) most = Math.max(most, f.n);
  }
  return most;
}

/** One game second of fire and air (SPEC 8.8). */
function second(s: GameState, plan: Plan): void {
  const r = s.rng.hazards;
  const flying = s.flight !== null;
  // Air out: breaches and vents; in: the plant; shared through what is open.
  const out = breaches(s, plan);
  const plant = perf(s, 'lifeSupport');
  s.air = s.air.map((a, room) => {
    let v = a;
    if (flying && out.includes(room)) v -= AIR.breach * AIR_POINT;
    if (flying && s.vents.includes(room)) v -= AIR.vent * AIR_POINT;
    else if (!out.includes(room)) {
      if (!flying) v += 5 * AIR_POINT;
      else if (plant > 0) v += Math.floor((AIR.plantTenths * AIR_POINT * plant) / 1000);
      else v -= Math.floor(FULL / (AIR.deadHours * 3600));
    }
    return Math.max(0, Math.min(FULL, v));
  });
  for (const l of roomLinks(plan)) {
    if (l.door >= 0 && doorShut(s, l.door)) continue;
    const d = Math.floor(((s.air[l.a]! - s.air[l.b]!) * AIR.share) / 100);
    s.air[l.a]! -= d;
    s.air[l.b]! += d;
  }
  // Fire: dies without air, grows with it, spreads to a neighbour through open doors, burns the air.
  const born: number[] = [];
  for (const f of s.fires) {
    const room = plan.roomOf[f.i]!;
    const air = room >= 0 ? Math.floor(s.air[room]! / AIR_POINT) : 0;
    if (air < FIRE.dieBelowAir || !burns(s, plan, f.i)) {
      f.n -= 10;
      continue;
    }
    f.n = Math.min(100, f.n + FIRE.grow);
    if (room >= 0) s.air[room] = Math.max(0, s.air[room]! - Math.floor((FIRE.airTenthsPerTile * AIR_POINT) / 10));
    if (f.n >= FIRE.spreadAt) {
      const n = nodeAt(plan, f.i);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
        if (!inside(plan, m)) continue;
        const j = index(plan, m);
        if (!burns(s, plan, j) || fireAt(s, j) > 0 || born.includes(j)) continue;
        if (chance(r, FIRE.spread, 100)) born.push(j);
      }
    }
    // The parts it touches burn (SPEC 8.8).
    const fx = plan.fixtureOn[f.i]!;
    const nb = nodeAt(plan, f.i);
    for (const fxi of [fx, ...neighbourFixtures(plan, nb)]) {
      const comp = fxi >= 0 ? plan.fixtures[fxi]!.component : undefined;
      if (comp) wear(part(s, comp), FIRE.partPerSecond * Math.floor(CONDITION_POINT / 10));
    }
  }
  for (const j of born) s.fires.push({ i: j, n: FIRE.start });
  // An extinguisher knocks down the fire round whoever is using it.
  for (const p of s.people) {
    if (p.task?.kind !== 'douse' || !p.task.doing || p.dozing) continue;
    for (const f of s.fires) {
      const m = nodeAt(plan, f.i);
      if (m.deck === p.at.deck && Math.abs(m.x - p.at.x) <= 1 && Math.abs(m.y - p.at.y) <= 1) f.n -= FIRE.douse;
    }
  }
  s.fires = s.fires.filter((f) => f.n > 0).sort((a, b) => a.i - b.i);
  // Harm: on a fire or beside it; thin air without a suit.
  for (const p of s.people) {
    const i = inside(plan, p.at) ? index(plan, p.at) : -1;
    const on = i >= 0 ? fireAt(s, i) : 0;
    const by = on > 0 ? 0 : fireNear(s, plan, p.at);
    const suit = p.suit ? 2 : 1;
    harm(s, p, Math.floor((on > 0 ? FIRE.harmOn : by > 0 ? FIRE.harmBeside : 0) / suit));
    if (!p.suit && airAt(s, plan, p.at) < AIR.thin) harm(s, p, AIR.harm);
  }
}

/** Fixtures beside a tile (their indices), for a fire licking at them. */
function neighbourFixtures(plan: Plan, n: Node): number[] {
  const out: number[] = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
    if (!inside(plan, m)) continue;
    const f = plan.fixtureOn[index(plan, m)]!;
    if (f >= 0 && !out.includes(f)) out.push(f);
  }
  return out;
}

/** The fire nearest a person (for an extinguisher order): a tile index, or -1. */
export function nearestFire(s: GameState, plan: Plan, n: Node): number {
  let best = -1;
  let bd = 1e9;
  for (const f of s.fires) {
    const m = nodeAt(plan, f.i);
    const d = (m.deck === n.deck ? 0 : 50) + Math.abs(m.x - n.x) + Math.abs(m.y - n.y);
    if (d < bd) {
      bd = d;
      best = f.i;
    }
  }
  return best;
}

/** Where to stand to fight a fire at tile `i`: the walkable tile beside it nearest `from`, not burning if it can be helped. */
export function douseSpot(s: GameState, plan: Plan, i: number, from: Node): Node | null {
  const n = nodeAt(plan, i);
  let best: Node | null = null;
  let bd = 1e9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
      if (!inside(plan, m) || !plan.walkable[index(plan, m)]) continue;
      const d = Math.abs(m.x - from.x) + Math.abs(m.y - from.y) + (m.deck === from.deck ? 0 : 50) + (fireAt(s, index(plan, m)) > 0 ? 100 : 0);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
  }
  return best;
}

/** The tile an alert is about (SPEC 9.5), to point at and centre on: the fault's fixture, the fire, the thin room, the helm. */
export function alertNode(s: GameState, plan: Plan, a: Alert): Node | null {
  if (a.kind === 'fault' && a.component) {
    const f = part(s, a.component).fault;
    const n = f ? tellNode(plan, f) : null;
    if (n) return n;
  }
  if (a.kind === 'fire' && s.fires.length) return nodeAt(plan, s.fires[0]!.i);
  if (a.kind === 'dying') {
    const p = s.people.find((q) => q.id === a.who);
    if (p) return p.at;
  }
  if (a.room >= 0) {
    const r = plan.rooms[a.room]!;
    return { deck: r.deck, x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
  }
  const helm = plan.fixtures.find((f) => f.kind === 'helm');
  return helm ? { deck: helm.deck, x: helm.x, y: helm.y } : null;
}
