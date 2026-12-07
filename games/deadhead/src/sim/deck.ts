// Deck plans compiled for use (SPEC 8.1, 8.2): every deck laid into one frame as flat arrays, what can be
// walked, the derived roof surface, and which fixture stands where. Plans are content; a compiled plan is
// derived from it and never saved. Compiling never throws: what is malformed is listed in `problems`,
// and the checks (plan.ts) add the rest. The registry of playable plans is plans.ts.

import type { ComponentId, DeckPlanData, FixtureData, RoomData, UseSpot } from '../content/ships/format.ts';
import type { Node } from './state.ts';

export type TileKind = 'void' | 'wall' | 'floor' | 'door' | 'hatch' | 'ladder' | 'lift' | 'catwalk' | 'open' | 'super';

export const LEGEND: Record<string, TileKind> = {
  ' ': 'void',
  '#': 'wall',
  '.': 'floor',
  '+': 'door',
  O: 'hatch',
  H: 'ladder',
  L: 'lift',
  '=': 'catwalk',
  '~': 'open',
  '%': 'super',
};

/** A thing wrong with a plan: a rule, where, and slots for its line in the text table (`check.<rule>`). */
export interface Problem {
  rule: string;
  deck: number;
  x: number;
  y: number;
  slots?: Record<string, string | number>;
}

/** A use spot placed in the frame. */
export interface Spot extends Node {
  facing: UseSpot['facing'];
}

export interface Plan {
  id: string;
  w: number;
  h: number;
  decks: number;
  deckIds: string[];
  /** Tile kinds, indexed by `index(plan, node)`. */
  tiles: TileKind[];
  /** True where a person may walk: floor, catwalk, door, ladder, or lift, not blocked by a fixture. */
  walkable: boolean[];
  /** True where this deck shows the roof of the deck below (SPEC 8.1): nothing here, the next deck's hull under it. */
  roof: boolean[];
  /** True where something of the deck is drawn: a tile, the roof, or a fixture. */
  shown: boolean[];
  /** The room each tile is in, as an index into `rooms`, or -1. */
  roomOf: number[];
  /** The fixture on each tile, as an index into `fixtures`, or -1. */
  fixtureOn: number[];
  /** True on a use spot inside a fixture's blocked squares: it can be walked to, never through. */
  useOnly: boolean[];
  /**
   * The outside surface (SPEC 8.1, 8.6), walked only by someone outside: the roof, superstructure, and the ring of
   * space along the hull and round external fixtures, less the squares those fixtures block (a collar is walked through).
   */
  outside: boolean[];
  /** Hull hatches into an airlock: the way out (SPEC 8.6). */
  lockHatch: boolean[];
  /** A hold's cargo floor (SPEC 8.2): stowed on, never walked; the rest of the hold is its lanes. */
  bay: boolean[];
  rooms: RoomData[];
  fixtures: FixtureData[];
  start: Node;
  /** What compiling found malformed. */
  problems: Problem[];
}

export function index(plan: Pick<Plan, 'w' | 'h'>, n: Node): number {
  return (n.deck * plan.h + n.y) * plan.w + n.x;
}

export function nodeAt(plan: Pick<Plan, 'w' | 'h'>, i: number): Node {
  const per = plan.w * plan.h;
  const deck = Math.floor(i / per);
  const r = i - deck * per;
  const y = Math.floor(r / plan.w);
  return { deck, x: r - y * plan.w, y };
}

export function inside(plan: Pick<Plan, 'w' | 'h' | 'decks'>, n: Node): boolean {
  return n.deck >= 0 && n.deck < plan.decks && n.x >= 0 && n.x < plan.w && n.y >= 0 && n.y < plan.h;
}

export function tileAt(plan: Plan, n: Node): TileKind {
  return inside(plan, n) ? plan.tiles[index(plan, n)]! : 'void';
}

export function canStand(plan: Plan, n: Node): boolean {
  return inside(plan, n) && plan.walkable[index(plan, n)]!;
}

/** The hull of a deck: anything inside or of the outer skin. */
export function isHull(t: TileKind): boolean {
  return t !== 'void' && t !== 'super';
}

/** Can a fixture inside the hull stand on this tile? */
export function isFloor(t: TileKind): boolean {
  return t === 'floor' || t === 'catwalk';
}

/** Each square of a fixture's shape, in the frame, with whether it blocks. */
export function fixtureCells(f: FixtureData): { x: number; y: number; blocks: boolean }[] {
  const out: { x: number; y: number; blocks: boolean }[] = [];
  f.shape.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx];
      if (ch === 'X' || ch === 'o') out.push({ x: f.x + dx, y: f.y + dy, blocks: ch === 'X' });
    }
  });
  return out;
}

/** A fixture's use spots in the frame. */
export function spots(f: FixtureData): Spot[] {
  return f.use.map((u) => ({ deck: f.deck, x: f.x + u.x, y: f.y + u.y, facing: u.facing }));
}

/** The frame's size: every deck placed in it. */
function frameOf(data: DeckPlanData): { w: number; h: number } {
  let w = 1;
  let h = 1;
  for (const d of data.decks) {
    const width = Math.max(0, ...d.rows.map((r) => r.length));
    w = Math.max(w, d.x + width);
    h = Math.max(h, d.y + d.rows.length);
  }
  for (const f of data.fixtures) {
    w = Math.max(w, f.x + Math.max(0, ...f.shape.map((r) => r.length)));
    h = Math.max(h, f.y + f.shape.length);
  }
  return { w, h };
}

/** Compile plan data. Never throws; what is malformed is in `problems`. */
export function compilePlan(data: DeckPlanData): Plan {
  const problems: Problem[] = [];
  const { w, h } = frameOf(data);
  const n = Math.max(1, data.decks.length);
  const tiles: TileKind[] = new Array<TileKind>(n * w * h).fill('void');
  const at = (deck: number, x: number, y: number) => (deck * h + y) * w + x;
  data.decks.forEach((deck, d) => {
    if (deck.x < 0 || deck.y < 0) {
      problems.push({ rule: 'deckOff', deck: d, x: 0, y: 0, slots: { deck: deck.id } });
      return;
    }
    deck.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const kind = LEGEND[row[c]!];
        if (!kind) {
          problems.push({ rule: 'tile', deck: d, x: deck.x + c, y: deck.y + r, slots: { tile: row[c]! } });
          continue;
        }
        tiles[at(d, deck.x + c, deck.y + r)] = kind;
      }
    });
  });
  const walkable = tiles.map((t) => t === 'floor' || t === 'catwalk' || t === 'door' || t === 'ladder' || t === 'lift');
  const roof = tiles.map((t, i) => {
    const d = Math.floor(i / (w * h));
    return t === 'void' && d + 1 < n && isHull(tiles[i + w * h]!);
  });
  const plan: Plan = {
    id: data.id,
    w,
    h,
    decks: n,
    deckIds: data.decks.map((d) => d.id),
    tiles,
    walkable,
    roof,
    shown: tiles.map((t, i) => t !== 'void' || roof[i]!),
    roomOf: tiles.map(() => -1),
    fixtureOn: tiles.map(() => -1),
    useOnly: tiles.map(() => false),
    outside: tiles.map(() => false),
    lockHatch: tiles.map(() => false),
    bay: tiles.map(() => false),
    rooms: data.rooms,
    fixtures: data.fixtures,
    start: { ...data.start },
    problems,
  };
  data.rooms.forEach((room, ri) => {
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        if (!inside(plan, { deck: room.deck, x, y })) continue;
        const i = at(room.deck, x, y);
        if (!isHull(tiles[i]!) || tiles[i] === 'wall' || tiles[i] === 'hatch' || tiles[i] === 'door') continue;
        if (plan.roomOf[i] !== -1) {
          problems.push({ rule: 'roomOverlap', deck: room.deck, x, y, slots: { a: plan.rooms[plan.roomOf[i]!]!.id, b: room.id } });
          continue;
        }
        plan.roomOf[i] = ri;
      }
    }
  });
  data.fixtures.forEach((f, fi) => {
    for (const c of fixtureCells(f)) {
      if (!inside(plan, { deck: f.deck, x: c.x, y: c.y })) {
        problems.push({ rule: 'fixtureOff', deck: f.deck, x: c.x, y: c.y, slots: { fixture: f.id } });
        continue;
      }
      const i = at(f.deck, c.x, c.y);
      if (plan.fixtureOn[i] !== -1) {
        problems.push({ rule: 'overlap', deck: f.deck, x: c.x, y: c.y, slots: { a: data.fixtures[plan.fixtureOn[i]!]!.id, b: f.id } });
        continue;
      }
      plan.fixtureOn[i] = fi;
      plan.shown[i] = true;
      if (c.blocks) plan.walkable[i] = false;
    }
  });
  markOutside(plan, w, h, n);
  for (const f of data.fixtures) {
    if (f.external) continue;
    for (const s of spots(f)) {
      if (!inside(plan, s)) continue;
      const i = index(plan, s);
      if (!walkable[i] && data.fixtures[plan.fixtureOn[i]!] === f && isFloor(tiles[i]!)) plan.useOnly[i] = true;
    }
  }
  markBays(plan);
  return plan;
}

const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** A lane's cost per tile and per turn: lanes run straight where they can. */
const LANE_STEP = 4;
const LANE_TURN = 3;

/**
 * Each hold's bays (SPEC 8.2): lanes one tile wide join its doorways, ladders, hull hatches, stations, and the
 * start, grown nearest first, straight where they can be; the floor left over is cargo floor, not walked.
 */
function markBays(plan: Plan): void {
  const size = plan.tiles.length;
  plan.rooms.forEach((room, r) => {
    if (room.kind !== 'hold') return;
    const inRoom = (n: Node) => inside(plan, n) && plan.roomOf[index(plan, n)] === r;
    const graph: boolean[] = new Array<boolean>(size).fill(false);
    const targets: number[] = [];
    const target = (i: number) => {
      graph[i] = true;
      targets.push(i);
    };
    for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) {
      const n = { deck: room.deck, x, y };
      if (!inside(plan, n)) continue;
      const i = index(plan, n);
      const t = plan.tiles[i]!;
      if (inRoom(n) && plan.walkable[i]) graph[i] = true;
      const edge = STEPS.some(([dx, dy]) => inRoom({ deck: n.deck, x: x + dx, y: y + dy }));
      if ((t === 'door' || t === 'ladder' || t === 'lift' || t === 'hatch') && (inRoom(n) || edge)) target(i);
    }
    for (const f of plan.fixtures) {
      if (f.external || f.deck !== room.deck || !fixtureCells(f).some((c) => inRoom({ deck: f.deck, x: c.x, y: c.y }))) continue;
      for (const sp of spots(f)) if (inside(plan, sp)) target(index(plan, sp));
    }
    if (inRoom(plan.start)) target(index(plan, plan.start));
    if (!targets.length) return;
    const lane: boolean[] = new Array<boolean>(size).fill(false);
    lane[targets[0]!] = true;
    for (;;) {
      const left = targets.filter((t) => !lane[t]);
      if (!left.length) break;
      const path = nearestLane(plan, graph, lane, left);
      if (!path) break;
      for (const i of path) lane[i] = true;
    }
    graph.forEach((g, i) => {
      if (!g || lane[i] || plan.roomOf[i] !== r || plan.tiles[i] !== 'floor' || plan.fixtureOn[i] !== -1) return;
      plan.bay[i] = true;
      plan.walkable[i] = false;
    });
  });
}

/**
 * The cheapest lane from the `from` tiles to any of `to` over `graph`, by steps and turns: its tiles. A tile that
 * can't be walked (a hull hatch, a use spot in a fixture) is reached, never crossed.
 */
function nearestLane(plan: Plan, graph: boolean[], from: boolean[], to: number[]): number[] | null {
  // States are tile * 5 + heading (4: none). A bucket queue: costs are small whole numbers.
  const cost: number[] = new Array<number>(graph.length * 5).fill(-1);
  const prev: number[] = new Array<number>(graph.length * 5).fill(-1);
  const buckets: number[][] = [];
  const push = (st: number, c: number, p: number) => {
    if (cost[st] !== -1 && cost[st]! <= c) return;
    cost[st] = c;
    prev[st] = p;
    (buckets[c] ??= []).push(st);
  };
  from.forEach((f, i) => {
    if (f) push(i * 5 + 4, 0, -1);
  });
  for (let c = 0; c < buckets.length; c++) {
    for (const st of buckets[c] ?? []) {
      if (cost[st] !== c) continue;
      const i = Math.floor(st / 5);
      const head = st % 5;
      if (to.includes(i)) {
        const out: number[] = [];
        for (let s = st; s !== -1; s = prev[s]!) out.push(Math.floor(s / 5));
        return out;
      }
      if (!plan.walkable[i] && !from[i]) continue;
      const n = nodeAt(plan, i);
      STEPS.forEach(([dx, dy], k) => {
        const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
        if (!inside(plan, m) || !graph[index(plan, m)]) return;
        push(index(plan, m) * 5 + k, c + LANE_STEP + (head !== 4 && head !== k ? LANE_TURN : 0), st);
      });
    }
  }
  return null;
}

/** External fixtures a suited person can walk over (SPEC 8.6): the collar, wings, elevons, tanks, the heat shield. */
const WALKED_ON: string[] = ['collar', 'wing', 'elevon', 'fuelTank', 'cargoTank', 'heatShield'];

/** The outside surface and the airlock's hatches (SPEC 8.6). */
function markOutside(plan: Plan, w: number, h: number, n: number): void {
  const at = (d: number, x: number, y: number) => (d * h + y) * w + x;
  const ext = (i: number) => plan.fixtureOn[i]! >= 0 && !!plan.fixtures[plan.fixtureOn[i]!]!.external;
  for (let d = 0; d < n; d++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = at(d, x, y);
        const t = plan.tiles[i]!;
        let out = t === 'super' || plan.roof[i]!;
        if (!out && t === 'void') {
          for (let dy = -1; dy <= 1 && !out; dy++) {
            for (let dx = -1; dx <= 1 && !out; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              const j = at(d, nx, ny);
              out = isHull(plan.tiles[j]!) || plan.roof[j]! || plan.tiles[j] === 'super' || ext(j);
            }
          }
        }
        if (!out) continue;
        const f = plan.fixtureOn[i]!;
        const blocks = f >= 0 && fixtureCells(plan.fixtures[f]!).some((c) => c.x === x && c.y === y && c.blocks);
        plan.outside[i] = !blocks || WALKED_ON.includes(plan.fixtures[f]!.kind);
      }
    }
  }
  plan.tiles.forEach((t, i) => {
    if (t !== 'hatch') return;
    const { deck, x, y } = nodeAt(plan, i);
    plan.lockHatch[i] = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => {
      const m = { deck, x: x + dx!, y: y + dy! };
      return inside(plan, m) && plan.roomOf[index(plan, m)]! >= 0 && plan.rooms[plan.roomOf[index(plan, m)]!]!.kind === 'airlock';
    });
  });
}

/** Can someone outside (or going out) stand here: inside, on the outside surface, or in the lock's hatch? */
export function canStandOut(plan: Plan, n: Node): boolean {
  if (!inside(plan, n)) return false;
  const i = index(plan, n);
  return plan.walkable[i]! || plan.outside[i]! || plan.lockHatch[i]!;
}

/** Is this tile outside the hull? */
export function isOutside(plan: Plan, n: Node): boolean {
  return inside(plan, n) && plan.outside[index(plan, n)]!;
}

/**
 * Where an external fixture is worked from (SPEC 8.2, 8.6): the outside tiles beside its squares, in tile order.
 * An inside fixture's are its use spots.
 */
export function outsideSpots(plan: Plan, f: FixtureData): Node[] {
  const seen: number[] = [];
  for (const c of fixtureCells(f)) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const m = { deck: f.deck, x: c.x + dx, y: c.y + dy };
      if (!inside(plan, m)) continue;
      const i = index(plan, m);
      if (!plan.outside[i] || seen.includes(i) || (plan.fixtureOn[i]! >= 0 && plan.fixtures[plan.fixtureOn[i]!] === f)) continue;
      seen.push(i);
    }
  }
  return seen.sort((a, b) => a - b).map((i) => nodeAt(plan, i));
}

export function fixture(plan: Plan, id: string): FixtureData | null {
  return plan.fixtures.find((f) => f.id === id) ?? null;
}

/** The fixture on a tile, if any. */
export function fixtureAt(plan: Plan, n: Node): FixtureData | null {
  if (!inside(plan, n)) return null;
  const i = plan.fixtureOn[index(plan, n)]!;
  return i < 0 ? null : plan.fixtures[i]!;
}

/** A component's fixtures, in plan order. */
export function fixturesOf(plan: Plan, id: ComponentId): FixtureData[] {
  return plan.fixtures.filter((f) => f.component === id);
}

/** Where work on a component is done from inside: the first use spot of its first interior fixture that has one. */
export function workSpot(plan: Plan, id: ComponentId): Spot | null {
  for (const f of fixturesOf(plan, id)) {
    if (f.external) continue;
    const s = spots(f)[0];
    if (s) return s;
  }
  return null;
}

/** The squares a fixture covers, as a box in the frame. */
export function fixtureBox(f: FixtureData): { x: number; y: number; w: number; h: number } {
  return { x: f.x, y: f.y, w: Math.max(1, ...f.shape.map((r) => r.length)), h: Math.max(1, f.shape.length) };
}

/**
 * What a fitting keeps (SPEC 8.7), by its kind and its room: the medicine cabinet medical stores; the galley's
 * counter, cold store, and shelves, and a stores room's racks, rations; any other racks or shelf the spares. Null
 * for a fixture that keeps nothing. The drawing puts the supplies here, and a repair fetches its spare from here.
 */
export function fittingHolds(plan: Plan, f: FixtureData): 'rations' | 'spares' | 'medical' | null {
  if (f.external) return null;
  const c = fixtureCells(f)[0]!;
  const room = plan.rooms[plan.roomOf[index(plan, { deck: f.deck, x: c.x, y: c.y })]!];
  const kitchen = room?.kind === 'galley' || room?.kind === 'mess';
  if (f.kind === 'medCabinet') return 'medical';
  if (f.kind === 'counter' || f.kind === 'coldStore') return 'rations';
  if (f.kind === 'shelf') return kitchen ? 'rations' : 'spares';
  if (f.kind === 'racks') return room?.kind === 'stores' ? 'rations' : 'spares';
  return null;
}

export function roomAt(plan: Plan, n: Node): RoomData | null {
  if (!inside(plan, n)) return null;
  const r = plan.roomOf[index(plan, n)]!;
  return r < 0 ? null : plan.rooms[r]!;
}
