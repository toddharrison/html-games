// Telling the chronicle (SPEC 5.2.4, 5.2.9, 5.8): an entry as a line of text, the chain of causes behind
// anything, and one person's or ship's life. Names are as they were in the entry's year. The words are all
// in the text table (content/text/); this only fills them in.

import { TEXT } from '../../content/text/text.ts';
import type { Entry, Named, Port, Sector } from './types.ts';
import { parseRef } from './world.ts';

function nameIn(names: Named[], year: number): string {
  let out = names[0]?.name ?? '';
  for (const n of names) if (n.from <= year) out = n.name;
  return out;
}

/** What a reference was called in a year (the current name if no year). */
export function nameAt(s: Sector, r: string, year = Number.MAX_SAFE_INTEGER): string {
  const p = parseRef(r);
  if (!p) return r;
  switch (p.kind) {
    case 'p': {
      const x = s.people[p.id];
      return x ? `${x.given} ${x.family}` : r;
    }
    case 'l':
      return s.places[p.id] ? nameIn(s.places[p.id]!.names, year) : r;
    case 'g':
      return s.polities[p.id] ? nameIn(s.polities[p.id]!.names, year) : r;
    case 'o':
      return s.orgs[p.id] ? nameIn(s.orgs[p.id]!.names, year) : r;
    case 's':
      return s.ships[p.id] ? nameIn(s.ships[p.id]!.names, year) : r;
    case 'y':
      return s.systems[p.id]?.name ?? r;
    case 'b':
      return s.bodies[p.id]?.name ?? r;
    case 'c':
      return s.cultures[p.id]?.name ?? r;
    case 'w': {
      const war = s.wars[p.id];
      return war ? `${nameIn(s.polities[war.a]!.names, war.started)} / ${nameIn(s.polities[war.b]!.names, war.started)}` : r;
    }
  }
}

/** Fill a line's slots: references by name, '@keys' by their line. A [bracketed part] with an empty slot is dropped. */
export function fillLine(line: string, slot: (name: string) => string): string {
  const dropped = line.replace(/\[([^\]]*)\]/g, (_, part: string) => {
    let empty = false;
    const filled = part.replace(/\{(\w+)\}/g, (_m, k: string) => {
      const v = slot(k);
      if (v === '') empty = true;
      return v;
    });
    return empty ? '' : filled;
  });
  const out = dropped.replace(/\{(\w+)\}/g, (_m, k: string) => slot(k)).replace(/([.?] )the\b/g, '$1The');
  return out.length ? out[0]!.toUpperCase() + out.slice(1) : out;
}

/** An entry as a line, without its year. `mark` wraps each named reference (the almanac makes links). */
export function tell(s: Sector, e: Entry, mark: (r: string, name: string) => string = (_r, n) => n): string {
  const line = TEXT[`chron.${e.kind}`] ?? `chron.${e.kind}`;
  return fillLine(line, (k) => {
    const v = e.slots[k];
    if (v === undefined || v === '') return '';
    if (typeof v === 'number') return String(v);
    if (v.startsWith('#')) return mark(v, nameAt(s, v, e.year));
    if (v.startsWith('@')) return TEXT[v.slice(1)] ?? v;
    return v;
  });
}

export interface WhyLine {
  depth: number;
  entry: number;
  /** Already told above: the chain isn't followed again. */
  seen: boolean;
}

/** The chain of causes behind an entry, back to the landing (SPEC 5.2.4). Each cause once. */
export function why(s: Sector, entry: number, maxDepth = 40): WhyLine[] {
  const out: WhyLine[] = [];
  const seen: boolean[] = new Array<boolean>(s.chronicle.length).fill(false);
  const walk = (id: number, depth: number) => {
    const e = s.chronicle[id];
    if (!e) return;
    out.push({ depth, entry: id, seen: seen[id]! });
    if (seen[id] || depth >= maxDepth) return;
    seen[id] = true;
    for (const c of e.causes) walk(c, depth + 1);
  };
  walk(entry, 0);
  return out;
}

/** Every entry that touches a reference, in order: a life (SPEC 5.2.9). */
export function life(s: Sector, r: string): Entry[] {
  return s.chronicle.filter((e) => e.refs.includes(r));
}

/** Find things by name (case-insensitive; any name they have carried). Exact matches first. */
export function findByName(s: Sector, name: string): string[] {
  const q = name.trim().toLowerCase();
  const exact: string[] = [];
  const part: string[] = [];
  const test = (r: string, names: string[]) => {
    const ns = names.map((n) => n.toLowerCase());
    if (ns.includes(q)) exact.push(r);
    else if (ns.some((n) => n.includes(q))) part.push(r);
  };
  s.people.forEach((p) => test(`#p${p.id}`, [`${p.given} ${p.family}`]));
  s.places.forEach((p) => test(`#l${p.id}`, p.names.map((n) => n.name)));
  s.polities.forEach((p) => test(`#g${p.id}`, p.names.map((n) => n.name)));
  s.orgs.forEach((p) => test(`#o${p.id}`, p.names.map((n) => n.name)));
  s.ships.forEach((p) => test(`#s${p.id}`, p.names.map((n) => n.name)));
  s.systems.forEach((p) => test(`#y${p.id}`, [p.name]));
  return exact.length ? exact : part;
}

/** The entries that answer "why is this so?" for a thing: how it began, how it stands now, how it ended. */
export function keyEntries(s: Sector, r: string): number[] {
  const p = parseRef(r);
  if (!p) return [];
  const out: number[] = [];
  const add = (e: number) => {
    if (e >= 0 && !out.includes(e)) out.push(e);
  };
  if (p.kind === 'p') {
    const x = s.people[p.id]!;
    add(x.first);
    add(x.deathEntry);
  } else if (p.kind === 'l') {
    const x = s.places[p.id]!;
    add(x.entry);
    add(x.ownerEntry);
    add(x.abandonedEntry);
  } else if (p.kind === 'g') {
    const x = s.polities[p.id]!;
    add(x.entry);
    add(x.fellEntry);
  } else if (p.kind === 'o') {
    const x = s.orgs[p.id]!;
    add(x.entry);
    add(x.endEntry);
  } else if (p.kind === 's') {
    const x = s.ships[p.id]!;
    add(x.entry);
    if (x.owners.length) add(x.owners[x.owners.length - 1]!.entry);
    add(x.lostEntry);
  } else if (p.kind === 'y') {
    add(s.systems[p.id]!.charted);
  }
  return out;
}

/** A port's paragraph (SPEC 5.4): what it is, how ships reach it, and what happened there. */
export function describe(s: Sector, port: Port): string {
  const p = s.places[port.place]!;
  const say = (k: string, slots: Record<string, string | number>) => fillLine(TEXT[k] ?? k, (n) => String(slots[n] ?? ''));
  const owner = p.owner >= 0 ? say('desc.held', { polity: nameAt(s, `#g${p.owner}`) }) : TEXT[p.role === 'haven' ? 'desc.haven' : 'desc.free']!;
  const parts = [
    say('desc.head', {
      place: nameAt(s, `#l${p.id}`), size: TEXT[`size.${port.size}`]!, what: TEXT[`role.${p.role}`]!,
      body: p.body >= 0 ? s.bodies[p.body]!.name : '', system: s.systems[p.system]!.name, owner: owner.charAt(0).toLowerCase() + owner.slice(1),
    }),
    say('desc.people', { pop: Math.round(p.pop / 100) * 100 }),
    TEXT[`approach.${port.approach}`]!,
  ];
  for (const id of port.story) {
    const e = s.chronicle[id]!;
    parts.push(say('desc.year', { year: e.year, line: tell(s, e) }));
  }
  if (s.chronicle[p.entry]) parts.push(say('desc.festival', { month: s.chronicle[p.entry]!.month }));
  return parts.join(' ');
}
