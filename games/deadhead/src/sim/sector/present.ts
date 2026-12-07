// The present (SPEC 5.2.5, 5.3, 5.4, 5.7, 8.11): what history leaves. Governments with their strictness,
// corruption, reach, law tables, and relations, ports with their sizes and authorities, and the run's
// start; each value cites the entries behind it. Then the checks a sector must pass.

import { GOODS, HARD_GROUND_USES, INDUSTRIES, POPULATION_USES } from '../../content/goods.ts';
import { OWNER_WEAR, PART_AGEING, POLITY_KINDS, START_HULL, USED_BOOK } from '../../content/sector.ts';
import { CLASSES, OWN_CLASSES, type OwnClass } from '../../content/ships/classes.ts';
import { COMPONENTS } from '../../content/ships/components.ts';
import { FIRST_JOB } from '../../content/tutorial.ts';
import { clamp } from '../math.ts';
import { distances } from './places.ts';
import type { Government, Port, Sector, ShipOfNote, Start } from './types.ts';
import { hasTrait, holdings, hops, livingPlaces, livingPolities, ref, routeDays, sizeOf, type World } from './world.ts';

/** Every component (SPEC 8.3), in id order. The history marks only its eight; the rest age at their own rates. */
const PARTS = [...COMPONENTS].sort();

export function governments(w: World): Government[] {
  const s = w.s;
  const live = livingPolities(w).filter((g) => holdings(w, g.id).length > 0);
  return live.map((g) => {
    const k = POLITY_KINDS[g.kind]!;
    const strict = { value: k.strictness, causes: [g.entry] };
    const war = s.wars.filter((x) => (x.a === g.id || x.b === g.id) && (x.ended < 0 || x.ended >= w.year - 20)).pop();
    if (war) {
      strict.value++;
      strict.causes.push(war.endEntry >= 0 ? war.endEntry : war.entry);
    }
    if (g.smuggling.length) {
      strict.value++;
      strict.causes.push(g.smuggling[0]!);
    }
    const crushed = s.chronicle.filter((e) => e.kind === 'crushed' && e.refs.includes(ref.polity(g.id)) && e.year >= w.year - 30).pop();
    if (crushed) {
      strict.value++;
      strict.causes.push(crushed.id);
    }
    strict.value = clamp(strict.value, 0, 5);
    const corrupt = { value: k.corruption, causes: [g.entry] };
    for (const b of g.bought) {
      corrupt.value++;
      corrupt.causes.push(b.entry);
    }
    if (g.debt > 200 && g.debtCauses.length) {
      corrupt.value++;
      corrupt.causes.push(g.debtCauses[0]!);
    }
    const leader = s.people[g.leader];
    if (hasTrait(leader, 'greedy')) {
      corrupt.value++;
      corrupt.causes.push(g.leaderEntry);
    } else if (hasTrait(leader, 'honest')) {
      corrupt.value--;
      corrupt.causes.push(g.leaderEntry);
    }
    corrupt.value = clamp(corrupt.value, 0, 5);
    // Reach: how long a charge takes to cross its space, by the longest route from its capital (SPEC 13.3).
    const capSys = s.places[g.capital]!.system;
    let far = 0;
    let farEntry = g.entry;
    for (const p of holdings(w, g.id)) {
      const d = routeDays(w, capSys, p.system);
      if (d > far) {
        far = d;
        farEntry = p.ownerEntry;
      }
    }
    const relations: Government['relations'] = [];
    for (const o of live) {
      if (o.id === g.id) continue;
      const r = s.relations.find((x) => x.a === Math.min(g.id, o.id) && x.b === Math.max(g.id, o.id));
      const war = s.wars.find((x) => x.ended < 0 && ((x.a === g.id && x.b === o.id) || (x.a === o.id && x.b === g.id)));
      if (war) relations.push({ other: o.id, word: 'war', causes: [war.entry, ...war.battles.slice(-1)] });
      else if (!r) relations.push({ other: o.id, word: 'cold', causes: [g.entry, o.entry] });
      else if (r.treaty === 'alliance') relations.push({ other: o.id, word: 'allied', causes: [r.treatyEntry, ...r.causes.slice(0, 2)] });
      else relations.push({ other: o.id, word: r.score >= 25 ? 'cordial' : r.score >= -25 ? 'cold' : 'hostile', causes: r.causes.slice(0, 3) });
    }
    return { polity: g.id, strictness: strict, corruption: corrupt, reach: { days: far + 1, causes: [farEntry] }, relations };
  });
}

export function ports(w: World): Port[] {
  const s = w.s;
  return livingPlaces(w).map((p) => {
    const g = p.owner >= 0 ? s.polities[p.owner]! : null;
    const authority: Port['authority'] = g ? 'government' : p.role === 'haven' || p.pop < 400 ? 'none' : 'local';
    const lender = s.orgs.find((o) => o.kind === 'lender' && o.ended < 0 && o.base === p.id);
    const tag = ref.place(p.id);
    // Its story: the founding, then the best-known things that happened to it (not just near it), one
    // of each kind, the most recent of each, oldest first.
    const own = s.chronicle.filter((e) => e.id === p.entry || (e.slots.place === tag && e.fame >= 2 && e.id !== p.entry));
    const byKind: Record<string, number> = {};
    for (const e of own) byKind[e.kind.split('.')[0]!] = e.id;
    const picked = Object.keys(byKind).map((k) => byKind[k]!).filter((id) => id !== p.entry).sort((a, b) => s.chronicle[b]!.fame - s.chronicle[a]!.fame || b - a).slice(0, 5).sort((a, b) => a - b);
    const keep = [p.entry, ...picked];
    const body = p.body >= 0 ? s.bodies[p.body]! : null;
    const approach: Port['approach'] = p.kind === 'station' || !body ? 'dock' : body.atmosphere ? 'entry' : 'powered';
    return {
      place: p.id,
      size: sizeOf(p.pop),
      approach,
      approachEntry: p.entry,
      authority,
      authorityEntry: p.ownerEntry,
      yard: p.industries.some((i) => i.kind === 'shipyard'),
      lender: lender ? lender.id : -1,
      farFromCapital: g && hops(w, s.places[g.capital]!.system, p.system) >= 2 ? 1 : 0,
      story: keep,
    };
  });
}

/** A used hull's book price (SPEC 8.10, 8.11, Q77): the price on a lender's books for her class, a share of her price new. */
export function bookPrice(cls: OwnClass): number {
  const { part, of, round } = USED_BOOK;
  return Math.floor((CLASSES[cls].price * part + Math.floor((of * round) / 2)) / (of * round)) * round;
}

/**
 * What a hull is priced at by her survey (SPEC 8.11): her class's book price, up or down a share of it for each
 * point of her parts' mean condition against a usual hull's, in whole steps, within the book's bounds.
 */
export function surveyPrice(parts: readonly { condition: number }[], cls: OwnClass): number {
  const mean = Math.floor(parts.reduce((n, p) => n + p.condition, 0) / Math.max(1, parts.length));
  const { usual, pointPercent, round, least, most } = START_HULL;
  const book = bookPrice(cls);
  // In hundredths of a mark, so a share of the book rounds once, at the step.
  const asked = book * (100 + (mean - usual) * pointPercent);
  const stepped = Math.floor((asked + 50 * round) / (100 * round)) * round;
  return clamp(stepped, Math.ceil((book * least) / (100 * round)) * round, Math.floor((book * most) / (100 * round)) * round);
}

/** Of the usual years (SPEC 8.11): a lender asks its book price for such a hull, and prices any other by her survey. */
export function usualYears(years: number): boolean {
  return years >= START_HULL.youngest && years <= START_HULL.oldest;
}

/**
 * Her parts from her past in `year` (SPEC 8.11): age wears all of them; damage costs a part condition and ceiling;
 * a refit or a salvaged part gives some back.
 */
export function partsOf(s: Sector, sh: ShipOfNote, year: number): Start['parts'] {
  const age = year - sh.built;
  // Owners who had her and never paid for a refit each took a little off everything.
  const skimped = sh.owners.filter((o, i) => {
    const until = sh.owners[i + 1]?.from ?? year;
    return !sh.marks.some((m) => m.kind !== 'damage' && s.chronicle[m.entry]!.year >= o.from && s.chronicle[m.entry]!.year <= until);
  });
  return PARTS.map((id) => {
    let condition = clamp(88 - Math.floor((age * PART_AGEING[id]!) / 10) - skimped.length * OWNER_WEAR, 40, 88);
    let ceiling = clamp(98 - Math.floor((age * PART_AGEING[id]!) / 20), 70, 98);
    const causes = [sh.entry, ...skimped.map((o) => o.entry)];
    for (const m of sh.marks) {
      if (m.part !== id) continue;
      causes.push(m.entry);
      if (m.kind === 'damage') {
        condition -= 9;
        ceiling -= 5;
      } else if (m.kind === 'refit') {
        condition += 12;
      } else {
        condition += 8;
        ceiling -= 3;
      }
    }
    ceiling = clamp(ceiling, 55, 98);
    return { id, condition: clamp(condition, 30, ceiling), ceiling, causes };
  });
}

/** How a hull came to the lender who holds her (SPEC 8.11): the entry, and what it was. */
export function howOf(s: Sector, sh: ShipOfNote): { how: Start['how']; howEntry: number } {
  const held = sh.owners[sh.owners.length - 1]!;
  const kind = s.chronicle[held.entry]!.kind;
  // Bought off a government's lists (SPEC 8.9.1): the purchase cites her striking off.
  const struck = kind === 'bought' && s.chronicle[held.entry]!.causes.some((c) => s.chronicle[c]!.kind.startsWith('surplus.'));
  const how: Start['how'] = struck ? 'surplus' : kind === 'repossessed' ? 'repossessed' : kind === 'auctioned' ? 'auctioned' : kind === 'surrendered' ? 'surrendered' : kind === 'bought' ? 'bought' : 'inherited';
  return { how, howEntry: held.entry };
}

/**
 * The start (SPEC 4.5, 8.11): a lender's port of size 3 or more with another port in its system that keeps a
 * job board (size 2+), so the first job has somewhere with work to go (SPEC 4.5, Q24), and a Dray in the
 * lender's hands. `relaxed` (short test histories) drops the start's own size, not the board.
 */
export function findStart(w: World, relaxed: boolean, cls: OwnClass = 'dray'): Start | null {
  const s = w.s;
  const cands = s.ships.filter((sh) => {
    if (sh.lost >= 0 || sh.cls !== cls || !sh.owner.startsWith('#o')) return false;
    const o = s.orgs[Number(sh.owner.slice(2))]!;
    if (o.kind !== 'lender' || o.ended >= 0 || sh.at !== o.base) return false;
    const port = s.places[sh.at]!;
    if (port.abandoned >= 0 || (!relaxed && sizeOf(port.pop) < 3)) return false;
    return s.places.some((q) => q.id !== port.id && q.abandoned < 0 && q.system === port.system && sizeOf(q.pop) >= FIRST_JOB.boardSize);
  });
  if (!cands.length) return null;
  // A lender offers a hull of middling years where it has one (SPEC 8.11): worn, not new and not worn out. Of
  // those, or of all it has if there is none, the one most lately come into its hands.
  const usual = cands.filter((x) => usualYears(w.year - x.built));
  const pool = usual.length ? usual : cands;
  pool.sort((a, b) => b.owners[b.owners.length - 1]!.from - a.owners[a.owners.length - 1]!.from || a.id - b.id);
  const sh = pool[0]!;
  const parts = partsOf(s, sh, w.year);
  const price = usual.length ? bookPrice(cls) : surveyPrice(parts, cls);
  const { how, howEntry } = howOf(s, sh);
  return { port: sh.at, lender: Number(sh.owner.slice(2)), ship: sh.id, howEntry, how, parts, price };
}

/** Does the sector stand as the setup asked at the start (SPEC 4.5, 5.9)? */
export function stateMatches(w: World): boolean {
  const war = w.s.wars.some((x) => x.ended < 0);
  if (w.s.form.start === 'war') return war;
  if (w.s.form.start === 'peace') return !war;
  return true;
}

/** Fill in the present: governments, ports, distances, the start. */
export function makePresent(w: World, relaxed: boolean): void {
  const s = w.s;
  s.year = w.year;
  s.governments = governments(w);
  s.ports = ports(w);
  s.distances = distances(w);
  s.start = findStart(w, relaxed);
  s.others = {};
  for (const cls of OWN_CLASSES) if (cls !== 'dray') s.others[cls] = findStart(w, relaxed, cls);
}

/**
 * The run opens on the 1st of the first month of the history's last year (SPEC 5.5): everything the chronicle has
 * of that year has happened by then, so it is dated to that month. Nothing in the record is ahead of the day she
 * signs, and what is written in play never cites a cause later in the year than itself.
 */
export function settleDates(s: Sector): void {
  for (const e of s.chronicle) if (e.year === s.year && e.month > 1) e.month = 1;
}

/** SPEC 5.7's checks. A list of what's wrong, empty when the sector is good. */
export function validate(s: Sector, relaxed: boolean): string[] {
  const out: string[] = [];
  // A connected lane graph.
  const seen: boolean[] = new Array<boolean>(s.systems.length).fill(false);
  const queue = [0];
  seen[0] = true;
  while (queue.length) {
    const at = queue.shift()!;
    for (const l of s.lanes) {
      const next = l.a === at ? l.b : l.b === at ? l.a : -1;
      if (next >= 0 && !seen[next]) {
        seen[next] = true;
        queue.push(next);
      }
    }
  }
  if (seen.some((x) => !x)) out.push('lanes not connected');
  if (!s.start) out.push('no start');
  if (relaxed) return out;
  if (s.governments.length < 2) out.push(`governments: ${s.governments.length}`);
  const free = s.ports.filter((p) => s.places[p.place]!.owner < 0).length;
  if (free < 2) out.push(`unaligned ports: ${free}`);
  const yards = s.ports.filter((p) => p.yard).length;
  if (yards < 3) out.push(`yards: ${yards}`);
  // Every good made somewhere and wanted somewhere.
  const made: Record<string, 1> = {};
  const wanted: Record<string, 1> = {};
  for (const p of s.ports) {
    const place = s.places[p.place]!;
    for (const i of place.industries) {
      for (const g of INDUSTRIES[i.kind].makes) made[g] = 1;
      for (const g of INDUSTRIES[i.kind].uses) wanted[g] = 1;
    }
    for (const g of POPULATION_USES) wanted[g] = 1;
    const body = place.body >= 0 ? s.bodies[place.body]! : null;
    if (!body || body.arable === 0) for (const g of HARD_GROUND_USES) wanted[g] = 1;
    if (p.authority === 'government' || place.role === 'haven') wanted.arms = 1;
  }
  const missing = GOODS.filter((g) => !made[g]);
  const unwanted = GOODS.filter((g) => !wanted[g]);
  if (missing.length) out.push(`not made: ${missing.join(', ')}`);
  if (unwanted.length) out.push(`not wanted: ${unwanted.join(', ')}`);
  return out;
}

/** The start for a ship class (SPEC 8.9, 4.5): the Dray's is the sector's own; another class's if the sector has one. */
export function startFor(s: Pick<Sector, 'start'> & Partial<Pick<Sector, 'others'>>, cls: OwnClass): Start | null {
  return cls === 'dray' ? s.start : (s.others?.[cls] ?? null);
}

/** The hulls a lender holds for her: the start's, and each other class's (SPEC 8.9, 4.5). They lie where they are. */
export function heldForHer(s: Pick<Sector, 'start'> & Partial<Pick<Sector, 'others'>>): number[] {
  return OWN_CLASSES.map((cls) => startFor(s, cls)?.ship ?? -1).filter((id) => id >= 0);
}
