// Gear (SPEC 11.6), M4b: a simple bonus worn or carried by one person. A weapon adds to Fighting, a tool roll to
// Mechanics, a medical kit to Medicine away from the cot, good clothes to Talking; a vest takes a wound one step
// lighter. Bought at an outfitter's in port (a size 2 port and up; the better quality at the bigger), found in
// events. Arms are under the law's carry rule (SPEC 13.2): an outfitter sells none where the law says none, no
// long gun where arms must be concealed, and an inspection finds what is carried against it. Gear is the ship's:
// handed from one person aboard to another, or kept in the locker (`GameState.locker`), and an outfitter buys back
// what it would sell, at a discount.

import { GEAR, GEAR_KINDS, OUTFITTER, type GearKind } from '../content/trouble.ts';
import { addLog } from './log.ts';
import { soldGear, spend } from './money.ts';
import { portOf } from './port.ts';
import type { GameState, GearItem, Person, Skill } from './state.ts';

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
  // The lesser one they carried goes in the locker.
  stowGear(s, p.gear.filter((g) => g.kind === kind));
  give(p, kind, quality);
  addLog(s, 'log.gearBought', { gear: `@gear.${kind}.${quality}`, person: `#p${p.note}`, price: offer.price });
  return true;
}

/** Gear into someone's hands: one of a kind, the better kept. */
export function give(p: Person, kind: string, quality: number): void {
  p.gear = [...p.gear.filter((g) => g.kind !== kind), { kind, quality }].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

/** Where gear is kept: someone aboard (their id), or the ship's locker. */
export const LOCKER = -1;

/** The gear a holder has: a person's, or the locker's (which may hold several of a kind). */
export function gearOf(s: GameState, holder: number): GearItem[] {
  return holder === LOCKER ? s.locker : (s.people.find((p) => p.id === holder)?.gear ?? []);
}

function sortGear(list: GearItem[]): GearItem[] {
  return list.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : b.quality - a.quality));
}

/** Take one item out of a holder's hands. False if they don't have it. */
function takeFrom(s: GameState, holder: number, kind: string, quality: number): boolean {
  const list = gearOf(s, holder);
  const i = list.findIndex((g) => g.kind === kind && g.quality === quality);
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}

/** Put an item into the locker. */
export function stowGear(s: GameState, items: readonly GearItem[]): void {
  s.locker = sortGear([...s.locker, ...items.map((g) => ({ kind: g.kind, quality: g.quality }))]);
}

/** Why gear can't be handed over (a text key), or null: both aboard, and not for one as good as they carry. */
export function handRefused(s: GameState, from: number, to: number, kind: string, quality: number): string | null {
  if (s.fight || s.boarding) return 'why.notNow';
  if (from === to || (from !== LOCKER && !s.people.some((p) => p.id === from)) || (to !== LOCKER && !s.people.some((p) => p.id === to))) return 'why.badSum';
  if (!gearOf(s, from).some((g) => g.kind === kind && g.quality === quality)) return 'why.notHeld';
  if (to !== LOCKER && gearOf(s, to).some((g) => g.kind === kind && g.quality >= quality)) return 'why.haveIt';
  return null;
}

/**
 * Gear handed on (SPEC 11.6; the user, 2026-12-05): from one person aboard to another, or into or out of the
 * locker. One of a kind each: a lesser one they carried goes back the way this one came.
 */
export function handGear(s: GameState, from: number, to: number, kind: string, quality: number): boolean {
  if (handRefused(s, from, to, kind, quality)) return false;
  takeFrom(s, from, kind, quality);
  if (to === LOCKER) stowGear(s, [{ kind, quality }]);
  else {
    const p = s.people.find((q) => q.id === to)!;
    const had = p.gear.find((g) => g.kind === kind);
    give(p, kind, quality);
    if (had) {
      if (from === LOCKER) stowGear(s, [had]);
      else give(s.people.find((q) => q.id === from)!, had.kind, had.quality);
    }
  }
  const name = (h: number) => (h === LOCKER ? '@gear.locker' : `#p${s.people.find((q) => q.id === h)!.note}`);
  addLog(s, 'log.gearHanded', { gear: `@gear.${kind}.${quality}`, from: name(from), to: name(to) });
  return true;
}

/**
 * What the outfitter here gives for an item (SPEC 11.6), or null if it doesn't want it: it buys only what it
 * would sell (the kind the law here allows, the quality a port this size trades in), at `OUTFITTER.buyBack`.
 */
export function gearBid(s: GameState, kind: string, quality: number): number | null {
  const offer = outfitter(s).find((o) => o.kind === kind && o.quality === quality);
  return offer ? Math.floor((offer.price * OUTFITTER.buyBack) / 100) : null;
}

/** Why it can't be sold here (a text key), or null. */
export function sellGearRefused(s: GameState, from: number, kind: string, quality: number): string | null {
  if (s.ship.docked === null) return 'why.notDocked';
  if (!outfitter(s).length) return 'why.noOutfitter';
  if (!gearOf(s, from).some((g) => g.kind === kind && g.quality === quality)) return 'why.notHeld';
  if (gearBid(s, kind, quality) === null) return 'why.notWanted';
  return null;
}

/** Gear sold back to the outfitter (SPEC 11.6; the user, 2026-12-05). */
export function sellGear(s: GameState, from: number, kind: string, quality: number): boolean {
  if (sellGearRefused(s, from, kind, quality)) return false;
  const sum = gearBid(s, kind, quality)!;
  takeFrom(s, from, kind, quality);
  soldGear(s, sum);
  addLog(s, 'log.gearSold', { gear: `@gear.${kind}.${quality}`, price: sum });
  return true;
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
