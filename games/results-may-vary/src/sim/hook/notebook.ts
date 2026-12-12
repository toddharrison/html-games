// The notebook (SPEC 11.4, 11.5): pages for the kinds met and the devices made, the tallies, the ink, and the
// lines, and saying them. The ink rule reads only `known` and what was seen. **This module imports nothing that
// reads the laws** (nor may anything it imports), so the screens may use it: meeting a kind, which reads its hum
// and smell from the deal, is `meet` in sim/hook/index.ts.
//
// Ink: a kind is established when one sign of its sort has been seen three times, on at least two kinds of
// subject, counting only trials in which it was the device's one kind not yet inked. "No effect seen" counts for
// nothing; ink is never undone.

import type { FlawId } from '../../content/flaws.ts';
import { MODIFIER_IDS, type ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLE_IDS, type PrincipleId } from '../../content/principles.ts';
import { MODIFIER_SIGNS, PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { SpeciesId } from '../../content/species.ts';
import { say } from '../../content/text/index.ts';
import type { Body } from '../body.ts';
import type { GameState } from '../state.ts';
import type { Known, KindPage, Line, Phrase } from './types.ts';

/** Sightings of one sign needed to ink, and kinds of subject they must span *(provisional, Q33)*. */
const INK_SIGHTINGS = 3;
const INK_KINDS = 2;

export function pageOf(known: Known, kind: string): KindPage | null {
  return known.kinds.find((p) => p.kind === kind) ?? null;
}

/** What a kind was inked as, or null. */
export function inkedAs(known: Known, kind: string): PrincipleId | ModifierId | null {
  return pageOf(known, kind)?.ink?.as ?? null;
}

/** The one kind among these not yet inked, or null if none or more than one is (two of a kind are one unknown). */
export function loneUninked(known: Known, kinds: readonly string[]): string | null {
  const unknown: string[] = [];
  for (const k of kinds) if (inkedAs(known, k) === null && !unknown.includes(k)) unknown.push(k);
  return unknown.length === 1 ? unknown[0]! : null;
}

/** The principle or modifier a sign belongs to. */
function signOwner(sign: SignId): PrincipleId | ModifierId {
  for (const p of PRINCIPLE_IDS) if (PRINCIPLE_SIGNS[p].sign === sign) return p;
  for (const m of MODIFIER_IDS) if (MODIFIER_SIGNS[m] === sign) return m;
  throw new Error(`no owner for sign ${sign}`);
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

/** Tally a sign (null: no effect seen) on a kind's page, and ink the page if the rule is now met. */
export function tally(s: GameState, kind: string, sign: SignId | null, species: SpeciesId): void {
  const page = pageOf(s.known, kind);
  if (!page) return;
  const t = page.tallies.find((u) => u.sign === sign && u.species === species);
  if (t) t.n++;
  else page.tallies.push({ sign, species, n: 1 });
  if (page.ink) return;
  const inking = inkingSign(page);
  if (inking) page.ink = { as: signOwner(inking), sign: inking, tick: s.tick };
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
