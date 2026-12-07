// A refit at a yard (SPEC 8.12): her own plan changed inside her class's hull. A refit is a list of changes
// (a bulkhead or a door, a fitting moved, fitted, or taken out, a room drawn or struck out) drawn onto a copy
// of her plan; the plan checks (plan.ts) and the yard's own rules say what is wrong with it (the red pencil);
// the estimate prices what differs between the plan she has and the plan drawn, so pencilling a wall in and
// rubbing it out costs nothing. Signed, she is paid for, changed, and held in the yard for the hours, and
// whatever in the save points into her plan is settled onto the new one.

import { RATION_UNIT } from '../content/economy.ts';
import { FIT, FIXED_KINDS, FIXED_ROOMS, PATTERNS, REFIT, ROOM_KINDS, SKIN, type Work } from '../content/refit.ts';
import type { ClassData, OwnClass } from '../content/ships/classes.ts';
import type { DeckPlanData, Facing, FixtureData, RoomData, UseSpot } from '../content/ships/format.ts';
import { HOUR } from '../content/tuning.ts';
import { clone, freshId, setTile, tileChar } from './builder.ts';
import { calendar } from './clock.ts';
import { cargoTons } from './course.ts';
import { berthSpots, captainBed, crewOf, postFor, signedEntry } from './crew.ts';
import { compilePlan, fixture, fixtureCells, index, inside, isHull, nodeAt, tileAt, type Plan, type Problem } from './deck.ts';
import { AIR_POINT, breachSpot } from './hazards.ts';
import { addLog } from './log.ts';
import { earn, spend } from './money.ts';
import { checkPlan } from './plan.ts';
import { CARRIED, planKey, planOf, setPlan, statsFor } from './plans.ts';
import { startWait } from './port.ts';
import { record, ref, type World } from './sector/world.ts';
import type { GameState, Node, RefitChange } from './state.ts';
import { stationSpot } from './tasks.ts';
import { hullSkin } from './upkeep.ts';
import { yardHere } from './yard.ts';

/** A line of the yard's estimate: a text key and its slots, how many, and what it costs in marks and hours. */
export interface RefitLine {
  key: string;
  slots: Record<string, string | number>;
  n: number;
  price: number;
  hours: number;
}

export interface Estimate {
  lines: RefitLine[];
  price: number;
  hours: number;
}

/** A refit drawn and looked over: the plan it makes, what is wrong with it, what it costs, and her numbers after. */
export interface RefitPlan {
  decks: DeckPlanData;
  plan: Plan;
  problems: Problem[];
  estimate: Estimate;
  stats: ClassData;
}

const TILE_CHAR: Record<string, string> = { wall: '#', floor: '.', door: '+' };
const CW: Record<Facing, Facing> = { n: 'e', e: 's', s: 'w', w: 'n' };
const whole = (...ns: unknown[]): boolean => ns.every((n) => Number.isInteger(n));
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A fitting's shape and use spots turned clockwise by quarter turns: a spot keeps its place against the shape. */
export function turned(f: { shape: string[]; use: UseSpot[] }, quarters: number): { shape: string[]; use: UseSpot[] } {
  let shape = [...f.shape];
  let use = f.use.map((u) => ({ ...u }));
  for (let q = 0; q < quarters; q++) {
    const w = Math.max(1, ...shape.map((r) => r.length));
    const h = shape.length;
    const rows = shape.map((r) => r.padEnd(w, '.'));
    shape = Array.from({ length: w }, (_, y) => Array.from({ length: h }, (_, x) => rows[h - 1 - x]![y]!).join(''));
    use = use.map((u) => ({ x: h - 1 - u.y, y: u.x, facing: CW[u.facing] }));
  }
  return { shape, use };
}

/**
 * The hull's skin (SPEC 8.12): every tile of the hull within the class's depth of the outside, on its own deck.
 * The class keeps it as drawn.
 */
export function skinOf(cls: string, plan: Plan): boolean[] {
  const depth = SKIN[cls as OwnClass] ?? 1;
  return plan.tiles.map((t, i) => {
    if (!isHull(t)) return false;
    const n = nodeAt(plan, i);
    for (let dy = -depth; dy <= depth; dy++) {
      for (let dx = -depth; dx <= depth; dx++) {
        if (!isHull(tileAt(plan, { deck: n.deck, x: n.x + dx, y: n.y + dy }))) return true;
      }
    }
    return false;
  });
}

/** May the yard move this fitting (SPEC 8.12)? Not one outside the hull, nor one that goes through it. */
export function movable(f: FixtureData): boolean {
  return !f.external && !FIXED_KINDS.includes(f.kind);
}

/**
 * A refit's changes drawn onto a copy of a plan's data. A change the yard won't make (the skin, a ladder, a
 * fitting through the hull, anything off the plan) is left out and listed as a problem (`refit.*`).
 */
export function drawRefit(cls: string, data: DeckPlanData, changes: readonly RefitChange[], before = compilePlan(data)): { decks: DeckPlanData; problems: Problem[] } {
  const d = clone(data);
  const skin = skinOf(cls, before);
  const problems: Problem[] = [];
  const bad = (rule: string, n: Node, slots?: Problem['slots']) => {
    const at = inside(before, n) ? { deck: n.deck, x: n.x, y: n.y } : { ...before.start };
    problems.push(slots ? { rule: `refit.${rule}`, ...at, slots } : { rule: `refit.${rule}`, ...at });
  };
  /** Does every square of a fitting lie on the plan? One off it would move the frame under everything else. */
  const onPlan = (f: FixtureData) => f.deck >= 0 && f.deck < before.decks && fixtureCells(f).every((c) => inside(before, { deck: f.deck, x: c.x, y: c.y }));
  const turns = (t: unknown): number | null => (t === undefined ? 0 : t === 0 || t === 1 || t === 2 || t === 3 ? t : null);

  for (const c of changes) {
    if (typeof c !== 'object' || c === null) {
      bad('off', before.start);
      continue;
    }
    switch (c.k) {
      case 'tile': {
        const n = { deck: c.deck, x: c.x, y: c.y };
        const ch = TILE_CHAR[c.to];
        if (!whole(c.deck, c.x, c.y) || !inside(before, n) || !ch) {
          bad('off', n);
          break;
        }
        const now = tileChar(d, c.deck, c.x, c.y);
        if (skin[index(before, n)]) bad('skin', n);
        else if (now !== '#' && now !== '.' && now !== '+') bad('fixedTile', n);
        else setTile(d, c.deck, c.x, c.y, ch);
        break;
      }
      case 'move': {
        const f = d.fixtures.find((x) => x.id === c.id);
        const t = turns(c.turn);
        if (!f) bad('noFixture', before.start);
        else if (!movable(f)) bad('fixedFixture', f, { fixture: `@fixture.${f.kind}` });
        else if (!whole(c.deck, c.x, c.y) || t === null) bad('off', f);
        else {
          const moved: FixtureData = { ...f, deck: c.deck, x: c.x, y: c.y, ...turned(f, t) };
          if (onPlan(moved)) Object.assign(f, moved);
          else bad('off', f);
        }
        break;
      }
      case 'remove': {
        const f = d.fixtures.find((x) => x.id === c.id);
        if (!f) bad('noFixture', before.start);
        else if (!movable(f)) bad('fixedFixture', f, { fixture: `@fixture.${f.kind}` });
        // A system is moved, never taken out: nothing fits one new (Q86).
        else if (f.component) bad('system', f, { fixture: `@fixture.${f.kind}` });
        else d.fixtures = d.fixtures.filter((x) => x !== f);
        break;
      }
      case 'add': {
        const pat = PATTERNS[c.kind];
        const t = turns(c.turn);
        const n = { deck: c.deck, x: c.x, y: c.y };
        if (!pat) bad('noPattern', n);
        else if (!whole(c.deck, c.x, c.y) || t === null) bad('off', n);
        else {
          const f: FixtureData = { id: freshId(d, c.kind), kind: c.kind, deck: c.deck, x: c.x, y: c.y, ...turned(pat, t) };
          if (onPlan(f)) d.fixtures.push(f);
          else bad('off', n);
        }
        break;
      }
      case 'room': {
        const n = { deck: c.deck, x: c.x, y: c.y };
        const fits = whole(c.deck, c.x, c.y, c.w, c.h) && c.w >= 1 && c.h >= 1 && inside(before, n) && c.x + c.w <= before.w && c.y + c.h <= before.h;
        const r = d.rooms.find((x) => x.id === c.id);
        if (!fits || typeof c.id !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(c.id)) bad('off', n);
        else if (!ROOM_KINDS.includes(c.kind) || (r && FIXED_ROOMS.includes(r.kind))) bad('fixedRoom', r ?? n);
        else {
          const room: RoomData = { id: c.id, kind: c.kind, deck: c.deck, x: c.x, y: c.y, w: c.w, h: c.h };
          if (r) Object.assign(r, room);
          else d.rooms.push(room);
        }
        break;
      }
      case 'unroom': {
        const r = d.rooms.find((x) => x.id === c.id);
        if (!r) bad('off', before.start);
        else if (FIXED_ROOMS.includes(r.kind)) bad('fixedRoom', r);
        else d.rooms = d.rooms.filter((x) => x !== r);
        break;
      }
      default:
        bad('off', before.start);
    }
  }
  return { decks: d, problems };
}

const share = (w: Work, percent: number): Work => ({ price: Math.ceil((w.price * percent) / 100), hours: Math.max(1, Math.ceil((w.hours * percent) / 100)) });

/**
 * The yard's estimate (SPEC 8.12): a line for each thing that differs between the plan she has and the plan drawn,
 * and the survey once if there is any.
 */
export function estimate(before: Plan, after: Plan): Estimate {
  const lines: RefitLine[] = [];
  const line = (key: string, w: Work, n = 1, slots: RefitLine['slots'] = {}) => lines.push({ key: `refit.line.${key}`, slots: { ...slots, n }, n, price: w.price * n, hours: w.hours * n });

  const tiles = { wallUp: 0, wallDown: 0, doorIn: 0, doorOut: 0 };
  before.tiles.forEach((a, i) => {
    const b = after.tiles[i]!;
    if (a === b) return;
    if (b === 'wall') tiles.wallUp++;
    else if (b === 'door') tiles.doorIn++;
    else if (a === 'wall') tiles.wallDown++;
    else if (a === 'door') tiles.doorOut++;
  });
  for (const k of ['wallDown', 'wallUp', 'doorIn', 'doorOut'] as const) if (tiles[k] > 0) line(k, REFIT[k], tiles[k]);

  const fit = (f: FixtureData): Work => FIT[f.kind] ?? { price: 0, hours: 0 };
  for (const f of before.fixtures) {
    const now = after.fixtures.find((x) => x.id === f.id);
    if (!now) line('out', share(fit(f), REFIT.removePercent), 1, { fixture: `@fixture.${f.kind}` });
    else if (!same(f, now)) line('move', share(fit(now), REFIT.movePercent), 1, { fixture: `@fixture.${now.kind}` });
  }
  for (const f of after.fixtures) if (!before.fixtures.some((x) => x.id === f.id)) line('fit', fit(f), 1, { fixture: `@fixture.${f.kind}` });

  for (const r of before.rooms) {
    const now = after.rooms.find((x) => x.id === r.id);
    if (!now) line('roomOut', REFIT.room, 1, { room: `@room.${r.kind}` });
    else if (!same(r, now)) line('roomChanged', REFIT.room, 1, { room: `@room.${now.kind}`, was: `@room.${r.kind}` });
  }
  for (const r of after.rooms) if (!before.rooms.some((x) => x.id === r.id)) line('roomNew', REFIT.room, 1, { room: `@room.${r.kind}` });

  if (lines.length > 0) lines.unshift({ key: 'refit.line.survey', slots: { n: 1 }, n: 1, ...REFIT.survey });
  return { lines, price: lines.reduce((n, l) => n + l.price, 0), hours: lines.reduce((n, l) => n + l.hours, 0) };
}

/**
 * A refit drawn on her plan and looked over (SPEC 8.12): the plan, everything in red pencil (the changes the yard
 * won't make, the plan checks, and the refit's own rules: berths for everyone aboard and a bed for the captain,
 * a hold and stores that still take what she carries), the estimate, and her numbers as they would be.
 */
export function planRefit(s: GameState, changes: readonly RefitChange[]): RefitPlan {
  const cls = s.ship.plan;
  const before = planOf(s);
  const drawn = drawRefit(cls, s.ship.decks, changes, before);
  const plan = compilePlan({ ...drawn.decks, id: planKey(cls, drawn.decks) });
  const problems = [...drawn.problems, ...checkPlan(plan, CARRIED)];
  const stats = statsFor(cls, plan);
  const rule = (name: string, slots: Problem['slots']) => problems.push({ rule: `refit.${name}`, ...plan.start, slots });
  const aboard = s.people.length + s.contracts.filter((j) => j.kind === 'fare').length;
  if (stats.berths < aboard || berthSpots(plan).length < crewOf(s).length) rule('berths', { berths: stats.berths, need: aboard });
  if (!captainBed(plan)) rule('noBed', {});
  if (stats.hold < cargoTons(s)) rule('hold', { hold: stats.hold, need: cargoTons(s) });
  const rations = Math.ceil(s.ship.rations / RATION_UNIT);
  if (stats.stores < rations) rule('stores', { stores: stats.stores, need: rations });
  return { decks: drawn.decks, plan, problems, estimate: estimate(before, plan), stats };
}

/** Why the yard won't take this refit in hand (a text key), or null. */
function refused(s: GameState, changes: readonly RefitChange[]): { why: string } | { why: null; r: RefitPlan } {
  if (!yardHere(s)) return { why: 'why.noYard' };
  if (s.alerts.length > 0 || s.event || s.law.inspection) return { why: 'why.lapseAlert' };
  if (!Array.isArray(changes) || changes.length > REFIT.most) return { why: 'why.badSum' };
  const r = planRefit(s, changes);
  if (r.estimate.lines.length === 0) return { why: 'why.refitNothing' };
  if (r.problems.length > 0) return { why: 'why.refitRed' };
  if (r.estimate.price > s.money) return { why: 'why.short' };
  return { why: null, r };
}

export function refitRefused(s: GameState, changes: readonly RefitChange[]): string | null {
  return refused(s, changes).why;
}

/**
 * The refit signed for (SPEC 8.12): paid, her plan changed, the save settled onto it, an entry in her history,
 * and she is held in the yard for the hours, as an overhaul holds her.
 */
export function refit(s: GameState, changes: readonly RefitChange[]): boolean {
  const res = refused(s, changes);
  if (res.why !== null) return false;
  const { decks, estimate: est, stats } = res.r;
  const before = planOf(s);
  spend(s, 'upkeep', est.price);
  setPlan(s, decks);
  const plan = planOf(s);
  settle(s, before, plan);
  s.yardUntil = Math.max(s.yardUntil, s.time) + est.hours * HOUR;

  const days = Math.ceil(est.hours / 24);
  const captain = s.people.find((p) => p.role === 'captain')!;
  if (s.sector.ships[s.ship.note]) {
    // Her history (SPEC 8.11), known well enough to stand in her logbook: nothing is rolled for it, so it disturbs nothing after.
    const cal = calendar(s.time, s.year);
    const w: World = { s: s.sector, geo: s.rng.crew, h: s.rng.crew, n: s.rng.crew, year: cal.year, used: {} };
    record(w, 'altered', { ship: ref.ship(s.ship.note), yard: ref.place(s.ship.docked!), person: ref.person(captain.note), hold: stats.hold, berths: stats.berths }, [signedEntry(s)], 1, [captain.note], [], cal.month);
  }
  addLog(s, 'log.refit', { cost: est.price, days, hold: stats.hold, berths: stats.berths });
  startWait(s, Math.min(24 * 7, Math.ceil((s.yardUntil - s.time) / HOUR)));
  s.saveMarks++;
  return true;
}

/** The nearest tile to `to` that can be stood on: its own deck first, in tile order among the equally near. */
function standNear(plan: Plan, to: Node): Node {
  let best = -1;
  let least = 0;
  plan.walkable.forEach((ok, i) => {
    if (!ok || plan.tiles[i] === 'door' || plan.tiles[i] === 'ladder' || plan.tiles[i] === 'lift') return;
    const n = nodeAt(plan, i);
    const d = Math.abs(n.deck - to.deck) * 1000 + Math.abs(n.x - to.x) + Math.abs(n.y - to.y);
    if (best < 0 || d < least) [best, least] = [i, d];
  });
  return best < 0 ? { ...plan.start } : nodeAt(plan, best);
}

/**
 * Everything in the save that points into her plan, put right for the new one: where people stand and what they
 * were doing, the crew's berths and posts, shut doors, the air by room, a weeping seam's place, the seams the
 * yard left, and what its hands found behind a fitting they shifted (SPEC 8.11).
 */
function settle(s: GameState, before: Plan, plan: Plan): void {
  for (const p of s.people) {
    // Someone at a station the yard never touched stays at it; anyone else is stood down where they can stand.
    const t = p.task;
    const kept = t?.kind === 'man' && t.doing && same(fixture(before, t.station), fixture(plan, t.station)) && p.path.length === 0;
    if (kept) continue;
    p.task = null;
    p.path = [];
    p.along = 0;
    delete p.carry;
    if (!inside(plan, p.at) || !plan.walkable[index(plan, p.at)]) p.at = standNear(plan, p.at);
  }
  // Berths: whoever's is still there keeps it; the rest take the free ones in order.
  const free = berthSpots(plan);
  const keeps = (b: { station: string; spot: number }): boolean => {
    const i = free.findIndex((x) => x.station === b.station && x.spot === b.spot);
    if (i >= 0) free.splice(i, 1);
    return i >= 0;
  };
  for (const p of crewOf(s).filter((q) => !keeps(q.crew!.berth))) p.crew!.berth = free.shift() ?? p.crew!.berth;
  for (const p of crewOf(s)) {
    const c = p.crew!;
    if (c.post !== 'lock' && !stationSpot(plan, c.post)) c.post = postFor(plan, p.skills);
    delete c.fled;
  }
  s.doors = s.doors.filter((i) => plan.tiles[i] === 'door');
  if (!same(before.rooms, plan.rooms)) {
    s.air = plan.rooms.map(() => 100 * AIR_POINT);
    s.vents = [];
  }
  // A seam weeping in the hull (SPEC 8.8) is worked from the floor beside it: if that floor is gone, it is the
  // nearest stretch of skin that still has some.
  const hull = s.ship.components.find((c) => c.id === 'hull');
  const far = (a: Node, b: Node): number => Math.abs(a.deck - b.deck) * 1000 + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  for (const t of [hull?.fault, hull?.tell]) {
    if (!t || t.at < 0 || breachSpot(plan, t.at)) continue;
    const from = nodeAt(plan, t.at);
    const near = [...hullSkin(plan)].sort((a, b) => far(nodeAt(plan, a), from) - far(nodeAt(plan, b), from) || a - b)[0];
    if (near !== undefined) t.at = near;
  }
  // The seams (SPEC 8.11): where a bulkhead was cut out the deck keeps the line of it.
  const seams = (s.ship.seams ?? []).filter((i) => plan.tiles[i] !== 'wall');
  before.tiles.forEach((t, i) => {
    if (t === 'wall' && plan.tiles[i] !== 'wall' && !seams.includes(i)) seams.push(i);
  });
  if (seams.length > 0) s.ship.seams = seams.sort((a, b) => a - b);
  else delete s.ship.seams;
  // What was left behind a fitting comes out when the yard's hands shift it (SPEC 8.11).
  for (const f of s.ship.finds) {
    if (f.found >= 0) continue;
    const was = fixture(before, f.fixture);
    const now = fixture(plan, f.fixture);
    if (!was || (now && same(was, now))) continue;
    f.found = s.time;
    if (f.kind === 'stash') earn(s, 'event', Number(f.slots.marks));
    if (f.kind === 'spare') s.ship.spares.salvaged++;
    addLog(s, `log.yardFind.${f.kind}`, { ...f.slots, fixture: `@fixture.${was.kind}` });
  }
}
