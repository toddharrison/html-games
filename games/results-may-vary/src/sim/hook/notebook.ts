// The notebook (SPEC 11.4, 11.5): pages for the kinds met and the devices made, the tallies, the ink, and the
// lines, and saying them. The ink rule reads only `known` and what was seen. **This module imports nothing that
// reads the laws** (nor may anything it imports), so the screens may use it: meeting a kind, which reads its hum
// and smell from the deal, is `meet` in sim/hook/bench.ts.
//
// Pages are kept by key: a kind's is its look's id; a pairing's and a feed's are made here (`pairingKey`, `feedKey`)
// and read back by `keyOf`.
//
// Ink: a page is established when one sign of its sort has been seen three times, on at least two kinds of
// subject. Which trials count is sim/hook/trial.ts's (SPEC 11.5): a core's or a pairing's page any trial of its
// charge; a modifier's or a feed's only as its charge's one modifier or feed not yet inked, the principle inked. "No
// effect seen" counts for nothing; ink is never undone.

import { QUALITIES, type EnergyId, type QualityId } from '../../content/bench.ts';
import type { FlawId } from '../../content/flaws.ts';
import { MODIFIER_IDS, type ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLE_IDS, type PrincipleId } from '../../content/principles.ts';
import { FEED_SIGNS, MODIFIER_SIGNS, PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { SpeciesId } from '../../content/species.ts';
import { say } from '../../content/text/index.ts';
import type { Body } from '../body.ts';
import type { GameState } from '../state.ts';
import type { Charge, End, Known, KindPage, Line, Phrase } from './types.ts';

/** Sightings of one sign needed to ink, and kinds of subject they must span *(provisional, Q33)*. */
const INK_SIGHTINGS = 3;
const INK_KINDS = 2;

/** A pairing's page key: `a` driving `b`, or the two joined (a join's kinds in a fixed order, so either way is one). */
export function pairingKey(how: 'drive' | 'join', a: string, b: string): string {
  return how === 'join' && b < a ? `join:${b}:${a}` : `${how}:${a}:${b}`;
}

/** A feed's page key: an energy into a core kind. */
export function feedKey(kind: string, energy: EnergyId): string {
  return `feed:${kind}:${energy}`;
}

/** What a page key names. */
type PageKey = { is: 'kind'; kind: string } | { is: 'pairing'; how: 'drive' | 'join'; a: string; b: string } | { is: 'feed'; kind: string; energy: EnergyId };

/** A page key parsed back: a kind, a pairing, or a feed. */
export function keyOf(key: string): PageKey {
  const [head, a, b] = key.split(':');
  if ((head === 'drive' || head === 'join') && a !== undefined && b !== undefined) return { is: 'pairing', how: head, a, b };
  if (head === 'feed' && a !== undefined && b !== undefined) return { is: 'feed', kind: a, energy: b as EnergyId };
  return { is: 'kind', kind: key };
}

/**
 * What an end's charge is made of, as the notebook's pages (SPEC 10.7): the page of its principle (its core's kind;
 * its pairing's if the core is driven; the join's if two charges meet there, whatever drives them), every modifier
 * kind on the way of every charge in it (a driving charge's too; repeats kept: two of a kind add up), and the inlets
 * fed on every core in it, by feed page (each core piece counted once), with the volume each is given. An inlet given
 * nothing at a use is in no end's charge, so its feed is no part of what acted.
 */
interface EndParts {
  principle: string;
  mods: string[];
  feeds: { key: string; kind: string; energy: EnergyId; n: number; volumes: number[] }[];
}

export function endParts(end: End): EndParts {
  const mods: string[] = [];
  const feeds: EndParts['feeds'] = [];
  const cores: number[] = [];
  const walk = (c: Charge): void => {
    if (c.by) walk(c.by);
    mods.push(...c.mods);
    if (cores.includes(c.piece)) return;
    cores.push(c.piece);
    for (const f of c.feeds) {
      const key = feedKey(c.kind, f.energy);
      const had = feeds.find((x) => x.key === key);
      if (had) {
        had.n += f.n;
        had.volumes.push(...f.volumes);
      } else feeds.push({ key, kind: c.kind, energy: f.energy, n: f.n, volumes: [...f.volumes] });
    }
  };
  for (const c of end.charges) walk(c);
  const [a, b] = end.charges;
  const principle = b ? pairingKey('join', a!.kind, b.kind) : a!.by ? pairingKey('drive', a!.by.kind, a!.kind) : a!.kind;
  return { principle, mods, feeds };
}

export function pageOf(known: Known, kind: string): KindPage | null {
  return known.kinds.find((p) => p.kind === kind) ?? null;
}

/** What a kind was inked as, or null. */
export function inkedAs(known: Known, kind: string): PrincipleId | ModifierId | QualityId | null {
  return pageOf(known, kind)?.ink?.as ?? null;
}

/** The one kind among these not yet inked, or null if none or more than one is (two of a kind are one unknown). */
export function loneUninked(known: Known, kinds: readonly string[]): string | null {
  const unknown: string[] = [];
  for (const k of kinds) if (inkedAs(known, k) === null && !unknown.includes(k)) unknown.push(k);
  return unknown.length === 1 ? unknown[0]! : null;
}

/** What a sign belongs to on a page of this role: a principle (a core's, a pairing's), a modifier, or what a feed raises. */
function signOwner(sign: SignId, role: KindPage['role']): PrincipleId | ModifierId | QualityId {
  const owner =
    role === 'modifier' ? MODIFIER_IDS.find((m) => MODIFIER_SIGNS[m] === sign) : role === 'feed' ? QUALITIES.find((q) => FEED_SIGNS[q] === sign) : PRINCIPLE_IDS.find((p) => PRINCIPLE_SIGNS[p].sign === sign);
  if (!owner) throw new Error(`no owner for sign ${sign} on a ${role}'s page`);
  return owner;
}

/** The sign that establishes a page by the rule, or null. */
function inkingSign(page: KindPage): SignId | null {
  for (const t of page.tallies) {
    if (t.sign === null) continue;
    const of = page.tallies.filter((u) => u.sign === t.sign);
    const seen = of.reduce((a, u) => a + u.n, 0);
    if (seen >= INK_SIGHTINGS && of.length >= INK_KINDS) return t.sign;
  }
  return null;
}

/** Tally a sign (null: no effect seen) on a page, by its key, and ink the page if the rule is now met. */
export function tally(s: GameState, kind: string, sign: SignId | null, species: SpeciesId): void {
  const page = pageOf(s.known, kind);
  if (!page) return;
  const t = page.tallies.find((u) => u.sign === sign && u.species === species);
  if (t) t.n++;
  else page.tallies.push({ sign, species, n: 1 });
  if (page.ink) return;
  const inking = inkingSign(page);
  if (inking) page.ink = { as: signOwner(inking, page.role), sign: inking, tick: s.tick };
}

/** A flaw seen on a device, tallied on its page. */
export function flawSeen(s: GameState, device: number, flaw: FlawId): void {
  const page = s.known.devices.find((d) => d.n === device);
  if (!page) return;
  const f = page.flaws.find((x) => x.flaw === flaw);
  if (f) f.n++;
  else page.flaws.push({ flaw, n: 1 });
}

export function writeLine(s: GameState, trial: number | null, phrases: Phrase[]): void {
  s.known.lines.push({ tick: s.tick, trial, phrases });
}

/** How a body is named in a line: "Rat 7", "Subject 1 (boar)", or, for the scientist's own body (body 0), "The applicant". */
export function who(b: Body): Phrase {
  if (b.id === 0) return { key: 'hook.who.self' };
  return b.species === 'rat' ? { key: 'core.body.rat', slots: { n: b.num } } : { key: 'hook.who.subject', slots: { n: b.num, kind: { key: `hook.kind.${b.species}` } } };
}

/** A whole number with thousands marked: 1875 → "1,875". */
function grouped(n: number): string {
  const neg = n < 0;
  let digits = String(Math.abs(n));
  let out = '';
  while (digits.length > 3) {
    out = `,${digits.slice(-3)}${out}`;
    digits = digits.slice(0, -3);
  }
  return `${neg ? '-' : ''}${digits}${out}`;
}

/** A phrase in words: its key said with its slots, numbers grouped, phrases in slots said first. */
export function sayPhrase(p: Phrase): string {
  const slots: Record<string, string> = {};
  for (const [name, v] of Object.entries(p.slots ?? {})) slots[name] = typeof v === 'number' ? grouped(v) : typeof v === 'string' ? v : sayPhrase(v);
  return say(p.key, slots);
}

/** A notebook line in words. */
export function sayLine(line: Line): string {
  return line.phrases.map(sayPhrase).join(' ');
}
