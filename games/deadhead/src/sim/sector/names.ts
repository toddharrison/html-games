// Names (SPEC 5.6): each culture's syllable table, its drift, and the templates for everything else.
// Rolls only the `names` stream. A name that trips the deny list (SPEC 3.3) or repeats one already given
// is rolled again.

import { denied } from '../../content/deny.ts';
import {
  BAND_COLOURS, BAND_CREWS, FAMILIES, ORG_PATTERNS, PLACE_PATTERNS, POLITY_PATTERNS, REGION_PATTERNS, SHIP_WORDS, SYSTEM_PATTERNS, VIRTUES,
} from '../../content/names.ts';
import { isGov } from '../../content/ships/classes.ts';
import { nextInt, pick } from '../rng.ts';
import type { Culture, ShipClass } from './types.ts';
import type { World } from './world.ts';

const cap = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

function drift(c: Culture | undefined, word: string): string {
  if (!c) return word;
  let out = word.toLowerCase();
  for (const [from, to] of c.shift) out = out.split(from).join(to);
  return cap(out);
}

function culture(w: World, id: number): Culture {
  return w.s.cultures[id] ?? w.s.cultures[0]!;
}

/** Roll a name until it is allowed and (if `unique`) new. After many tries a number is added. */
function fresh(w: World, make: () => string, unique: boolean, faction = false): string {
  for (let i = 0; i < 40; i++) {
    const name = make();
    if (denied(name, faction)) continue;
    if (unique && w.used[name.toLowerCase()]) continue;
    if (unique) w.used[name.toLowerCase()] = 1;
    return name;
  }
  const numerals = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  for (let k = 0; ; k++) {
    const name = `${make()} ${numerals[k % numerals.length]}${k >= numerals.length ? ` ${Math.floor(k / numerals.length) + 1}` : ''}`;
    if (denied(name, faction) || w.used[name.toLowerCase()]) continue;
    w.used[name.toLowerCase()] = 1;
    return name;
  }
}

/** A root word in a culture's place tongue ('Haddon'). */
export function root(w: World, cid: number): string {
  const c = culture(w, cid);
  const f = FAMILIES[c.family]!;
  return fresh(w, () => drift(c, pick(w.n, f.placeStart) + pick(w.n, f.placeEnd)), false);
}

export function givenName(w: World, cid: number): string {
  const c = culture(w, cid);
  const f = FAMILIES[c.family]!;
  return fresh(w, () => drift(c, pick(w.n, f.givenStart) + pick(w.n, f.givenEnd)), false);
}

export function familyName(w: World, cid: number): string {
  const c = culture(w, cid);
  const f = FAMILIES[c.family]!;
  return fresh(w, () => drift(c, pick(w.n, f.familyStart) + pick(w.n, f.familyEnd)), false);
}

/** The sector's cultures (SPEC 5.6: 2-3), each from a different family. */
export function makeCultures(w: World, count: number): void {
  const order = FAMILIES.map((_, i) => i);
  for (let i = 0; i < count; i++) {
    const k = i + nextInt(w.n, order.length - i);
    [order[i], order[k]] = [order[k]!, order[i]!];
    const c: Culture = { id: i, family: order[i]!, parent: -1, shift: [], name: '', hearth: -1, entry: -1 };
    w.s.cultures.push(c);
    c.name = fresh(w, () => drift(c, pick(w.n, FAMILIES[c.family]!.placeStart) + pick(w.n, FAMILIES[c.family]!.placeEnd)), true);
  }
}

/** A daughter culture drifting from its parent (SPEC 5.2.2): one or two vowel shifts of its own. */
export function daughterCulture(w: World, parent: number, hearth: number): number {
  const p = culture(w, parent);
  const shifts = FAMILIES[p.family]!.shifts.filter((s) => !p.shift.some((t) => t[0] === s[0]));
  const shift = [...p.shift];
  if (shifts.length) shift.push(pick(w.n, shifts));
  const c: Culture = { id: w.s.cultures.length, family: p.family, parent, shift, name: '', hearth, entry: -1 };
  w.s.cultures.push(c);
  c.name = fresh(w, () => drift(c, pick(w.n, FAMILIES[c.family]!.placeStart) + pick(w.n, FAMILIES[c.family]!.placeEnd)), true);
  return c.id;
}

function fill(template: string, slots: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? k);
}

export function systemName(w: World, cid: number, charter: string): string {
  return fresh(w, () => fill(pick(w.n, SYSTEM_PATTERNS), { root: root(w, cid), family: charter }), true);
}

/** SPEC 5.10.4: a region's name, from its kind and the family of whoever charted the lane across it. */
export function regionName(w: World, cid: number, kind: string, charter: string): string {
  return fresh(w, () => fill(pick(w.n, REGION_PATTERNS[kind]!), { root: root(w, cid), family: charter }), true);
}

/** A settlement or station's name, from its kind and who founded it. */
export function placeName(
  w: World,
  cid: number,
  kind: keyof typeof PLACE_PATTERNS,
  ctx: { founder: string; parent: string; system: string },
): string {
  const words = FAMILIES[culture(w, cid).family]!.placeWords;
  return fresh(
    w,
    () => {
      let t = pick(w.n, PLACE_PATTERNS[kind]);
      if (t.includes('{parent}') && !ctx.parent) t = '{root}';
      if (t.includes('{founder}') && !ctx.founder) t = '{root} {word}';
      return fill(t, { root: root(w, cid), word: pick(w.n, words), founder: ctx.founder, parent: ctx.parent, system: ctx.system });
    },
    true,
  );
}

export function polityName(w: World, kind: string, ctx: { root: string; family: string; company: string }): string {
  const ts = POLITY_PATTERNS[kind]!.filter((t) => (ctx.company ? true : !t.includes('{company}')));
  return fresh(w, () => fill(pick(w.n, ts.length ? ts : POLITY_PATTERNS.federation!), ctx), true, true);
}

export function orgName(w: World, kind: string, cid: number, ctx: { family: string; given: string }): string {
  return fresh(
    w,
    () =>
      fill(pick(w.n, ORG_PATTERNS[kind]!), {
        root: root(w, cid), family: ctx.family, family2: familyName(w, cid), given: ctx.given,
        virtue: pick(w.n, VIRTUES), colour: pick(w.n, BAND_COLOURS), crew: pick(w.n, BAND_CREWS),
      }),
    true,
    true,
  );
}

/** A ship's name (SPEC 5.6): from the word list, or after a person or place for some. */
export function shipName(w: World, cls: ShipClass, ctx: { person: string; place: string }): string {
  return fresh(
    w,
    () => {
      if (isGov(cls)) return pick(w.n, SHIP_WORDS.navy);
      if (cls === 'colony') return nextInt(w.n, 4) === 0 && ctx.place ? `${ctx.place}'s Hope` : pick(w.n, SHIP_WORDS.colony);
      const roll = nextInt(w.n, 10);
      if (roll === 0 && ctx.person) return ctx.person;
      if (roll === 1 && ctx.place) return `${ctx.place} Lass`;
      return `${pick(w.n, SHIP_WORDS.adjective)} ${pick(w.n, SHIP_WORDS.noun)}`;
    },
    true,
  );
}
