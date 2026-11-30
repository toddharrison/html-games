// Gear (SPEC 11.6), M4b: a simple bonus worn or carried by one person. A weapon adds to Fighting, a tool roll to
// Mechanics, a medical kit to Medicine away from the cot, good clothes to Talking; a vest takes a wound one step
// lighter. Bought at an outfitter's in port (a size 2 port and up; the better quality at the bigger), found in
// events. Arms are under the law's carry rule (SPEC 13.2): an outfitter sells none where the law says none, no
// long gun where arms must be concealed, and an inspection finds what is carried against it.

import { GEAR, GEAR_KINDS, OUTFITTER, type GearKind } from '../content/trouble.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import { portOf } from './port.ts';
import type { GameState, Person, Skill } from './state.ts';

const isKind = (k: string): k is GearKind => (GEAR_KINDS as string[]).includes(k);

/** The best bonus a person's gear gives a skill's checks, percent (SPEC 11.6). Medicine's kit counts away from the cot only (the caller says). */
export function gearBonus(p: Person, skill: Skill): number {
  let best = 0;
  for (const g of p.gear ?? []) if (isKind(g.kind) && GEAR[g.kind].skill === skill) best = Math.max(best, OUTFITTER.bonus[g.quality] ?? 0);
  return best;
}

/** A vest: a wound taken is one step lighter (SPEC 11.6). */
export function wearsVest(p: Person): boolean {
  return (p.gear ?? []).some((g) => g.kind === 'vest');
}

/** The carry rule of the government over a place (SPEC 13.2): 'open', 'concealed', or 'none'; open where nobody rules. */
export function carryLaw(s: GameState, place: number): string {
  const owner = s.sector.places[place]?.owner ?? -1;
  if (owner < 0) return 'open';
  return s.sector.polities[owner]!.laws.find((l) => l.subject === 'carry')?.status ?? 'open';
}

/** Is this gear against the carry rule there? */
export function againstLaw(kind: string, law: string): boolean {
  if (!isKind(kind) || !GEAR[kind].arms) return false;
  return law === 'none' || (law === 'concealed' && GEAR[kind].long);
}

/** What the outfitter here has: each kind at each quality the port's size runs to, with its price; arms by the law. */
export function outfitter(s: GameState): { kind: GearKind; quality: number; price: number }[] {
  const place = s.ship.docked;
  const port = place === null ? null : portOf(s, place);
  if (!port || port.size < OUTFITTER.size) return [];
  const law = carryLaw(s, place!);
  const out: { kind: GearKind; quality: number; price: number }[] = [];
  for (const kind of GEAR_KINDS) {
    if (againstLaw(kind, law)) continue;
    for (const quality of [1, 2]) if (quality === 1 || port.size >= OUTFITTER.goodSize) out.push({ kind, quality, price: GEAR[kind].price[quality - 1]! });
  }
  return out;
}

/** Why it can't be bought for them (a text key), or null. One of a kind each: a better one replaces it. */
export function gearRefused(s: GameState, who: number, kind: string, quality: number): string | null {
  const offer = outfitter(s).find((o) => o.kind === kind && o.quality === quality);
  if (!offer) return 'why.notSold';
  const p = s.people.find((q) => q.id === who);
  if (!p) return 'why.badSum';
  if (p.gear.some((g) => g.kind === kind && g.quality >= quality)) return 'why.haveIt';
  if (offer.price > s.money) return 'why.short';
  return null;
}

/** Bought at the outfitter's for someone aboard (SPEC 11.6). */
export function buyGear(s: GameState, who: number, kind: string, quality: number): boolean {
  if (gearRefused(s, who, kind, quality)) return false;
  const offer = outfitter(s).find((o) => o.kind === kind && o.quality === quality)!;
  const p = s.people.find((q) => q.id === who)!;
  spend(s, 'gear', offer.price);
  give(p, kind, quality);
  addLog(s, 'log.gearBought', { gear: `@gear.${kind}.${quality}`, person: `#p${p.note}`, price: offer.price });
  return true;
}

/** Gear into someone's hands: one of a kind, the better kept. */
export function give(p: Person, kind: string, quality: number): void {
  p.gear = [...p.gear.filter((g) => g.kind !== kind), { kind, quality }].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

/** Arms carried against the carry rule of a government (SPEC 13.2): who carries what. */
export function armsAgainst(s: GameState, polity: number): { who: number; kind: string }[] {
  const law = s.sector.polities[polity]?.laws.find((l) => l.subject === 'carry')?.status ?? 'open';
  const out: { who: number; kind: string }[] = [];
  for (const p of s.people) for (const g of p.gear) if (againstLaw(g.kind, law)) out.push({ who: p.id, kind: g.kind });
  return out;
}

/** Arms found are taken (SPEC 13.2). */
export function takeArms(s: GameState, polity: number): void {
  for (const a of armsAgainst(s, polity)) {
    const p = s.people.find((q) => q.id === a.who)!;
    p.gear = p.gear.filter((g) => g.kind !== a.kind);
  }
}
