// The working state of a history being made, and the helpers every part of it shares: references, the
// chronicle's `record`, and lookups. A history rolls only on its own streams: `history` for what happens,
// `names` for what things are called, `geography` for the map (SPEC 17.3).

import { HISTORY, PEOPLE, TRAITS, OPPOSED } from '../../content/sector.ts';
import { chance, nextInt, nextRange, pick, type RngState } from '../rng.ts';
import type { Entry, Fame, Place, PersonOfNote, Polity, Sector, SectorForm, Trait } from './types.ts';

export interface World {
  s: Sector;
  geo: RngState;
  h: RngState;
  n: RngState;
  year: number;
  /** Names already given, so the sector doesn't repeat itself. A lookup only: never iterated. */
  used: Record<string, 1>;
  /**
   * Steps a year (SPEC 5.2.6: one set of rules for a step of any length): absent or 1 for the history's year, 12 for
   * the month in play, which takes a twelfth of each yearly chance. `since`: the first entry of this step.
   */
  per?: number;
  since?: number;
}

/** References, as chronicle slots carry them. */
export const ref = {
  person: (id: number) => `#p${id}`,
  place: (id: number) => `#l${id}`,
  polity: (id: number) => `#g${id}`,
  org: (id: number) => `#o${id}`,
  ship: (id: number) => `#s${id}`,
  system: (id: number) => `#y${id}`,
  body: (id: number) => `#b${id}`,
  culture: (id: number) => `#c${id}`,
  war: (id: number) => `#w${id}`,
};

export type RefKind = 'p' | 'l' | 'g' | 'o' | 's' | 'y' | 'b' | 'c' | 'w';

export function parseRef(r: string): { kind: RefKind; id: number } | null {
  const m = /^#([plgosybcw])(\d+)$/.exec(r);
  return m ? { kind: m[1] as RefKind, id: Number(m[2]) } : null;
}

export function emptySector(seed: string, used: string, attempts: number, form: SectorForm): Sector {
  return {
    seed, used, attempts, form, year: 0,
    others: { whippet: null, bullock: null },
    cultures: [], systems: [], lanes: [], bodies: [], places: [], polities: [], relations: [], wars: [], orgs: [],
    people: [], ships: [], chronicle: [], governments: [], ports: [], distances: [], start: null,
  };
}

/**
 * Append an entry to the chronicle (SPEC 5.2.4) and return its ID. Every entry but the landing must cite
 * at least one earlier entry: an entry without a cause is refused, so nothing enters the history dealt
 * from a table. Causes of -1 (none known) are dropped; duplicates are dropped.
 */
export function record(
  w: World,
  kind: string,
  slots: Record<string, string | number>,
  causes: readonly number[],
  fame: Fame,
  who: readonly number[] = [],
  extra: readonly string[] = [],
  /** The month, given: nothing is rolled for it (an entry that must not disturb the rolls after it). */
  given = 0,
): number {
  const id = w.s.chronicle.length;
  const cs: number[] = [];
  for (const c of causes) {
    if (c < 0 || cs.includes(c)) continue;
    if (c >= id) throw new Error(`entry ${kind} cites ${c}, which is not earlier than ${id}`);
    cs.push(c);
  }
  if (cs.length === 0 && !kind.startsWith('landing')) throw new Error(`entry ${kind} in year ${w.year} has no cause`);
  const refs: string[] = [];
  for (const k of Object.keys(slots).sort()) {
    const v = slots[k];
    if (typeof v === 'string' && v.startsWith('#') && !refs.includes(v)) refs.push(v);
  }
  for (const r of extra) if (!refs.includes(r)) refs.push(r);
  for (const p of who) if (!refs.includes(ref.person(p))) refs.push(ref.person(p));
  // An entry never comes earlier in the year than a cause from the same year.
  let month = given > 0 ? given : nextRange(w.h, 1, 12);
  for (const c of cs) {
    const ce = w.s.chronicle[c]!;
    if (ce.year === w.year && ce.month > month) month = ce.month;
  }
  const e: Entry = { id, year: w.year, month, kind, slots, causes: cs, refs, who: [...who], fame };
  w.s.chronicle.push(e);
  for (const p of who) {
    const person = w.s.people[p];
    if (person && person.first < 0) person.first = id;
  }
  return id;
}

// ---- Lookups ----

export function alive(p: PersonOfNote): boolean {
  return p.died < 0;
}

export function ageOf(w: World, p: PersonOfNote): number {
  return w.year - p.born;
}

export function livingPlaces(w: World): Place[] {
  return w.s.places.filter((p) => p.abandoned < 0);
}

export function livingPolities(w: World): Polity[] {
  return w.s.polities.filter((p) => p.fell < 0);
}

export function holdings(w: World, polity: number): Place[] {
  return w.s.places.filter((p) => p.abandoned < 0 && p.owner === polity);
}

export function placeName(w: World, id: number): string {
  const p = w.s.places[id]!;
  return p.names[p.names.length - 1]!.name;
}

export function nameOf(n: { names: { name: string }[] }): string {
  return n.names[n.names.length - 1]!.name;
}

export function hasTrait(p: PersonOfNote | undefined, t: Trait): boolean {
  return !!p && p.traits.includes(t);
}

/** Is this person alive and grown? */
export function adult(w: World, p: PersonOfNote): boolean {
  return alive(p) && ageOf(w, p) >= PEOPLE.heirAge;
}

/** Room a place has for people. */
export function capacity(w: World, p: Place): number {
  const ground = p.kind === 'station' ? (HISTORY.stationCapacity[p.role] ?? 2000) : groundOf(w, p);
  return Math.min(ground, HISTORY.roomStart + (w.year - p.founded) * HISTORY.roomPerYear);
}

function groundOf(w: World, p: Place): number {
  const b = w.s.bodies[p.body]!;
  return b.kind === 'world' ? HISTORY.capacity[b.quality]! : HISTORY.capacity[b.kind]!;
}

/** Port size 1-5 by people (SPEC 5.4). */
export function sizeOf(pop: number): number {
  let size = 0;
  for (const at of HISTORY.sizes) if (pop >= at) size++;
  return Math.max(1, size);
}

/** Two traits that go together, or one. */
export function rollTraits(w: World, lean: readonly Trait[] = []): Trait[] {
  const out: Trait[] = [];
  const first = lean.length > 0 && chance(w.h, 2, 3) ? pick(w.h, lean) : pick(w.h, TRAITS);
  out.push(first);
  for (let i = 0; i < 6 && out.length < 2; i++) {
    const t = pick(w.h, TRAITS);
    if (t === first || OPPOSED.some(([a, b]) => (a === t && b === first) || (b === t && a === first))) continue;
    out.push(t);
  }
  return out;
}

/** Roll a weighted choice: weights as [item, weight] pairs, whole numbers. */
export function weighted<T>(r: RngState, items: readonly (readonly [T, number])[]): T {
  let total = 0;
  for (const [, wt] of items) total += Math.max(0, wt);
  if (total <= 0) return items[0]![0];
  let roll = nextInt(r, total);
  for (const [item, wt] of items) {
    if (wt <= 0) continue;
    if (roll < wt) return item;
    roll -= wt;
  }
  return items[items.length - 1]![0];
}

/** Push an entry to the front of a list of causes, keeping the list short. */
export function cite(list: number[], entry: number, keep = 4): void {
  if (entry < 0) return;
  const at = list.indexOf(entry);
  if (at >= 0) list.splice(at, 1);
  list.unshift(entry);
  if (list.length > keep) list.length = keep;
}

/** Lanes out of a system. */
export function lanesOf(w: World, system: number) {
  return w.s.lanes.filter((l) => l.a === system || l.b === system);
}

/** The system across a lane from `system`. */
export function across(lane: { a: number; b: number }, system: number): number {
  return lane.a === system ? lane.b : lane.a;
}

/** Lane hops between two systems over charted lanes (or all lanes with `any`), or -1 if not joined. */
export function hops(w: World, from: number, to: number, any = false): number {
  if (from === to) return 0;
  const seen: number[] = new Array<number>(w.s.systems.length).fill(-1);
  seen[from] = 0;
  const queue = [from];
  while (queue.length) {
    const at = queue.shift()!;
    for (const l of w.s.lanes) {
      if (!any && l.charted < 0) continue;
      if (l.a !== at && l.b !== at) continue;
      const next = across(l, at);
      if (seen[next]! >= 0) continue;
      seen[next] = seen[at]! + 1;
      if (next === to) return seen[next]!;
      queue.push(next);
    }
  }
  return -1;
}

/** Days by the shortest charted route between two systems, or -1. */
export function routeDays(w: World, from: number, to: number): number {
  const n = w.s.systems.length;
  const best: number[] = new Array<number>(n).fill(-1);
  const done: boolean[] = new Array<boolean>(n).fill(false);
  best[from] = 0;
  for (;;) {
    let at = -1;
    for (let i = 0; i < n; i++) if (!done[i] && best[i]! >= 0 && (at < 0 || best[i]! < best[at]!)) at = i;
    if (at < 0) return -1;
    if (at === to) return best[at]!;
    done[at] = true;
    for (const l of w.s.lanes) {
      if (l.charted < 0 || (l.a !== at && l.b !== at)) continue;
      const next = across(l, at);
      const d = best[at]! + l.days;
      if (best[next]! < 0 || d < best[next]!) best[next] = d;
    }
  }
}
