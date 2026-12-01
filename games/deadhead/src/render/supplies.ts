// The ship's supplies, drawn where they are kept (SPEC 8.7, 18.1): fuel as the level in each tank's sight glass,
// with a mark at a day's cruise; rations as food on the galley's counter, shelf, and cold store and on a stores
// room's racks; spares as boxes by grade on the other racks; medical stores in the medicine cabinet. Only drawing: the sim counts units, not where each
// tin stands. What a fitting holds comes from its kind and its room: racks in a stores room hold rations.

import type { FixtureKind } from '../content/ships/format.ts';
import type { Grade } from '../content/upkeep.ts';
import { fixtureBox, fixtureCells, index, type Plan } from '../sim/deck.ts';

export type Item = 'tin' | 'jar' | 'sack' | 'packet' | 'greens' | 'carton' | 'bottle' | 'roll' | 'kit' | Grade;

/**
 * What a fixture is drawn holding: a tank's level, its mark, and the end of the glass it fills from (the end
 * nearest the hull, or aft), or a fitting's slots, empty or not.
 */
export type Stock = { fill: number; mark: number; from: 'start' | 'end' } | { items: (Item | null)[] };

/** The supplies as the drawing sees them: fractions in steps, so the still layer is redrawn only when they show. */
export interface Supplies {
  /** Fuel over the tank, and a day's cruise over the tank. */
  fuel: number;
  reserve: number;
  /** Rations over the stores. */
  rations: number;
  /** The spares aboard, best first, and the racks' room for them. */
  spares: Grade[];
  racks: number;
  /** Medical stores over the cabinet's room. */
  medical: number;
}

/** Steps a full tank or full stores is drawn in. */
export const FUEL_STEPS = 20;
export const RATION_STEPS = 32;
/** Slots a medicine cabinet is drawn with: a share of its room, as the food is. */
export const MEDICAL_SLOTS = 6;
const MEDICAL_LOOKS: Item[] = ['bottle', 'roll', 'kit', 'bottle', 'kit', 'roll'];

/** Rations a fitting holds per square, and the order they go: the stores racks first, the galley's tins last. */
const RATIONS: Partial<Record<FixtureKind, { slots: number; rank: number; looks: Item[] }>> = {
  counter: { slots: 3, rank: 0, looks: ['tin', 'jar', 'sack', 'tin'] },
  shelf: { slots: 3, rank: 0, looks: ['tin', 'jar', 'tin', 'sack'] },
  coldStore: { slots: 4, rank: 1, looks: ['packet', 'greens', 'packet', 'packet', 'greens'] },
  racks: { slots: 6, rank: 2, looks: ['carton', 'sack', 'carton', 'tin', 'carton'] },
};

interface Fitting {
  /** The fixture's index in the plan. */
  f: number;
  holds: 'rations' | 'spares' | 'medical';
  /** Squares it has. */
  cells: number;
}

const fittingsOf = new WeakMap<Plan, Fitting[]>();

/** The fittings that hold rations or spares, rations in the order they fill. */
export function fittings(plan: Plan): Fitting[] {
  const hit = fittingsOf.get(plan);
  if (hit) return hit;
  const out: Fitting[] = [];
  plan.fixtures.forEach((f, i) => {
    if (f.external) return;
    const cells = fixtureCells(f);
    const room = plan.rooms[plan.roomOf[index(plan, { deck: f.deck, x: cells[0]!.x, y: cells[0]!.y })]!];
    const kitchen = room?.kind === 'galley' || room?.kind === 'mess';
    const n = Math.max(1, cells.filter((c) => c.blocks).length);
    if (f.kind === 'medCabinet') out.push({ f: i, holds: 'medical', cells: n });
    else if (f.kind === 'counter' || f.kind === 'coldStore') out.push({ f: i, holds: 'rations', cells: n });
    else if (f.kind === 'shelf') out.push({ f: i, holds: kitchen ? 'rations' : 'spares', cells: n });
    else if (f.kind === 'racks') out.push({ f: i, holds: room?.kind === 'stores' ? 'rations' : 'spares', cells: n });
  });
  const rank = (x: Fitting) => (x.holds === 'rations' ? RATIONS[plan.fixtures[x.f]!.kind]!.rank : 9);
  out.sort((a, b) => rank(a) - rank(b) || a.f - b.f);
  fittingsOf.set(plan, out);
  return out;
}

/** What each fixture is drawn holding, by fixture index. */
export function stocking(plan: Plan, s: Supplies): Map<number, Stock> {
  const out = new Map<number, Stock>();
  plan.fixtures.forEach((f, i) => {
    if (f.kind !== 'fuelTank') return;
    const b = fixtureBox(f);
    const across = b.w > b.h && b.x + b.w / 2 > plan.w / 2;
    out.set(i, { fill: s.fuel, mark: s.reserve, from: across ? 'start' : 'end' });
  });
  const all = fittings(plan);
  const food = all.filter((x) => x.holds === 'rations');
  const total = food.reduce((n, x) => n + x.cells * RATIONS[plan.fixtures[x.f]!.kind]!.slots, 0);
  let left = s.rations > 0 ? Math.min(total, Math.max(1, Math.round(s.rations * total))) : 0;
  for (const x of food) {
    const kind = RATIONS[plan.fixtures[x.f]!.kind]!;
    const items = Array.from({ length: x.cells * kind.slots }, (_, k) => (left-- > 0 ? kind.looks[(x.f + k) % kind.looks.length]! : null));
    out.set(x.f, { items });
  }
  const racks = all.filter((x) => x.holds === 'spares');
  const cells = racks.reduce((n, x) => n + x.cells, 0);
  const per = cells ? Math.ceil(s.racks / cells) : 0;
  let k = 0;
  for (const x of racks) out.set(x.f, { items: Array.from({ length: x.cells * per }, () => s.spares[k++] ?? null) });
  const cabinets = all.filter((x) => x.holds === 'medical');
  let packs = s.medical > 0 ? Math.max(1, Math.round(s.medical * MEDICAL_SLOTS * cabinets.length)) : 0;
  for (const x of cabinets) out.set(x.f, { items: MEDICAL_LOOKS.map((it) => (packs-- > 0 ? it : null)) });
  return out;
}
