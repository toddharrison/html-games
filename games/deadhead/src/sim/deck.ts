// Deck plans compiled for use (SPEC 8.1-8.3): the tile grid as flat arrays, what can be walked, and what
// stands where. Plans are content; a compiled plan is derived from it and never saved.

import { DRAY } from '../content/ships/dray.ts';
import type { ComponentData, ComponentId, DeckPlanData, RoomData, StationData } from '../content/ships/format.ts';
import type { Node } from './state.ts';

export type TileKind = 'void' | 'wall' | 'floor' | 'door' | 'hatch' | 'ladder' | 'lift';

const LEGEND: Record<string, TileKind> = {
  ' ': 'void',
  '#': 'wall',
  '.': 'floor',
  '+': 'door',
  O: 'hatch',
  H: 'ladder',
  L: 'lift',
};

export interface Plan {
  id: string;
  w: number;
  h: number;
  decks: number;
  deckIds: string[];
  /** Tile kinds, indexed by `index(plan, node)`. */
  tiles: TileKind[];
  /** True where a person may stand: floor, door, ladder, or lift, with no component on it. */
  walkable: boolean[];
  /** The room each tile is in, as an index into `rooms`, or -1. */
  roomOf: number[];
  /** The component standing on each tile, or null. */
  componentOn: (ComponentId | null)[];
  rooms: RoomData[];
  stations: StationData[];
  components: ComponentData[];
  start: Node;
}

const PLANS: Record<string, DeckPlanData> = { dray: DRAY };
const compiled: Record<string, Plan> = {};

export function index(plan: Plan, n: Node): number {
  return (n.deck * plan.h + n.y) * plan.w + n.x;
}

export function nodeAt(plan: Plan, i: number): Node {
  const per = plan.w * plan.h;
  const deck = Math.floor(i / per);
  const r = i - deck * per;
  const y = Math.floor(r / plan.w);
  return { deck, x: r - y * plan.w, y };
}

export function inside(plan: Plan, n: Node): boolean {
  return n.deck >= 0 && n.deck < plan.decks && n.x >= 0 && n.x < plan.w && n.y >= 0 && n.y < plan.h;
}

export function tileAt(plan: Plan, n: Node): TileKind {
  return inside(plan, n) ? plan.tiles[index(plan, n)]! : 'void';
}

export function canStand(plan: Plan, n: Node): boolean {
  return inside(plan, n) && plan.walkable[index(plan, n)]!;
}

/** Compile plan data. Throws on a malformed plan, naming what is wrong. */
export function compilePlan(data: DeckPlanData): Plan {
  const h = data.decks[0]!.rows.length;
  const w = data.decks[0]!.rows[0]!.length;
  const tiles: TileKind[] = [];
  for (const deck of data.decks) {
    if (deck.rows.length !== h) throw new Error(`${data.id}: deck ${deck.id} has ${deck.rows.length} rows, not ${h}`);
    deck.rows.forEach((row, y) => {
      if (row.length !== w) throw new Error(`${data.id}: deck ${deck.id} row ${y} is ${row.length} wide, not ${w}`);
      for (const ch of row) {
        const kind = LEGEND[ch];
        if (!kind) throw new Error(`${data.id}: deck ${deck.id} row ${y} has an unknown tile '${ch}'`);
        tiles.push(kind);
      }
    });
  }
  const plan: Plan = {
    id: data.id,
    w,
    h,
    decks: data.decks.length,
    deckIds: data.decks.map((d) => d.id),
    tiles,
    walkable: tiles.map((t) => t === 'floor' || t === 'door' || t === 'ladder' || t === 'lift'),
    roomOf: tiles.map(() => -1),
    componentOn: tiles.map(() => null),
    rooms: data.rooms,
    stations: data.stations,
    components: data.components,
    start: { ...data.start },
  };
  data.rooms.forEach((room, ri) => {
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        const i = index(plan, { deck: room.deck, x, y });
        const t = tiles[i];
        if (t !== 'floor' && t !== 'ladder' && t !== 'lift') continue;
        if (plan.roomOf[i] !== -1) throw new Error(`${data.id}: rooms ${plan.rooms[plan.roomOf[i]!]!.id} and ${room.id} overlap`);
        plan.roomOf[i] = ri;
      }
    }
  });
  for (const c of data.components) {
    if (!c.at) continue;
    for (let y = c.at.y; y < c.at.y + c.at.h; y++) {
      for (let x = c.at.x; x < c.at.x + c.at.w; x++) {
        const i = index(plan, { deck: c.at.deck, x, y });
        if (tiles[i] !== 'floor') throw new Error(`${data.id}: component ${c.id} stands on ${tiles[i]} at ${x},${y}`);
        plan.componentOn[i] = c.id;
        plan.walkable[i] = false;
      }
    }
  }
  return plan;
}

export function getPlan(id: string): Plan {
  const hit = compiled[id];
  if (hit) return hit;
  const data = PLANS[id];
  if (!data) throw new Error(`no deck plan "${id}"`);
  return (compiled[id] = compilePlan(data));
}

export function station(plan: Plan, id: string): StationData | null {
  return plan.stations.find((s) => s.id === id) ?? null;
}

export function component(plan: Plan, id: ComponentId): ComponentData | null {
  return plan.components.find((c) => c.id === id) ?? null;
}

/** The station on a tile, if any. */
export function stationAt(plan: Plan, n: Node): StationData | null {
  return plan.stations.find((s) => s.deck === n.deck && s.x === n.x && s.y === n.y) ?? null;
}

export function roomAt(plan: Plan, n: Node): RoomData | null {
  if (!inside(plan, n)) return null;
  const r = plan.roomOf[index(plan, n)]!;
  return r < 0 ? null : plan.rooms[r]!;
}

export function componentAt(plan: Plan, n: Node): ComponentId | null {
  return inside(plan, n) ? plan.componentOn[index(plan, n)]! : null;
}
