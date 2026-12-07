// Salvage (SPEC 7.1, phase 1, M5a): wrecks are the chronicle's lost ships, where they were lost. She knows of
// one by a rumour, a story, a contact, or the gazetteer's well-known losses; from a port in its system she goes
// out to it (hours there and back, and the fuel), and the outing ends in an event whose checks decide what she
// strips: salvaged spares and goods, by the wreck's class and the years, halved for each time the history picked
// her over already. A wreck of a living government's, where it holds a port, is its to strip: seen at it, she
// is charged. A wreck she has stripped stays stripped; a rumour that was wrong finds nothing.

import { SALVAGE } from '../content/living.ts';
import { GOODS, INDUSTRIES, type Good } from '../content/goods.ts';
import { FUEL_UNIT } from '../content/economy.ts';
import { HOUR } from '../content/tuning.ts';
import { EDGES } from '../content/start.ts';
import { cargoTons, holdTakes, shipClass } from './course.ts';
import { eventById, fire } from './events.ts';
import { addCharge } from './law.ts';
import { learn } from './learned.ts';
import { addLog } from './log.ts';
import { chance } from './rng.ts';
import { checkRumours, wreckLies } from './rumours.ts';
import { hoursBetween } from './sector/geography.ts';
import type { GameState } from './state.ts';
import { startWait } from './port.ts';

/** A wreck she has word of: the ship, the system she is said to lie in, and how she knows. */
interface WreckWord {
  ship: number;
  system: number;
  how: 'rumour' | 'story' | 'almanac';
}

/** Every wreck she has word of (SPEC 7.1), once each, not yet gone out to: rumours, stories, and the famous losses. */
export function wrecksKnown(s: GameState): WreckWord[] {
  const out: WreckWord[] = [];
  const add = (ship: number, system: number, how: WreckWord['how']) => {
    if (s.salvage.stripped.includes(ship) || out.some((x) => x.ship === ship && x.system === system)) return;
    out.push({ ship, system, how });
  };
  for (const r of s.rumours) if (r.claim.k === 'wreck' && (!r.checked || r.checked === 'right')) add(r.claim.ship, r.claim.system, 'rumour');
  for (const h of s.stories) if (h.wreck) add(h.wreck.ship, h.wreck.system, 'story');
  // A loss the whole sector knows of is in the gazetteer (SPEC 5.8): where she lies is no secret.
  for (const sh of s.sector.ships) if (sh.wreck && sh.lostEntry >= 0 && s.sector.chronicle[sh.lostEntry]!.fame >= 2 && s.sector.chronicle[sh.lostEntry]!.kind === 'lost.battle') add(sh.id, sh.wreck.system, 'almanac');
  // Those tried and found wanting are crossed out.
  return out.filter((x) => !s.rumours.some((r) => r.claim.k === 'wreck' && r.claim.ship === x.ship && r.claim.system === x.system && r.checked && r.checked !== 'right'));
}

/** Hours out to where she is said to lie from here, one way: to her place, or out in the open. */
function wayHours(s: GameState, ship: number, system: number): number {
  const sec = s.sector;
  const here = sec.places[s.ship.docked!]!;
  const w = sec.ships[ship]!.wreck;
  if (w && w.system === system && w.place >= 0) {
    const at = sec.places[w.place]!;
    return Math.max(1, hoursBetween(here.x, here.y, at.x, at.y));
  }
  return SALVAGE.openHours;
}

/** The outing (SPEC 7.1): hours away in all, and fuel units burned. */
export function outing(s: GameState, ship: number, system: number): { hours: number; fuel: number } {
  const way = wayHours(s, ship, system);
  return { hours: 2 * way + SALVAGE.workHours, fuel: Math.ceil((2 * way * shipClass(s).fuelPerDay) / 24) };
}

/** Why she can't go out to a wreck (a text key), or null: docked in her system, word of her, fuel, free to go. */
export function salvageRefused(s: GameState, ship: number, system: number): string | null {
  const here = s.ship.docked;
  if (here === null) return 'why.notDocked';
  if (s.sector.places[here]!.system !== system) return 'salvage.why.notHere';
  if (!wrecksKnown(s).some((x) => x.ship === ship && x.system === system)) return 'salvage.why.unknown';
  if (s.salvage.out || s.event) return 'why.lapseAlert';
  if (s.law.held >= 0) return 'why.held';
  if (s.law.impounded >= 0) return 'why.impounded';
  if (s.yardUntil > s.time) return 'why.inYard';
  if (outing(s, ship, system).fuel * FUEL_UNIT > s.ship.fuel) return 'why.fuelShort';
  return null;
}

/** Out to the wreck (SPEC 7.1): the fuel burned and the hours passed; the outing's event when they are up. */
export function goOut(s: GameState, ship: number, system: number): boolean {
  if (salvageRefused(s, ship, system)) return false;
  const o = outing(s, ship, system);
  s.ship.fuel -= o.fuel * FUEL_UNIT;
  s.salvage.out = { ship, system, until: s.time + o.hours * HOUR };
  addLog(s, 'log.salvage.out', { ship: `#s${ship}`, hours: o.hours, fuel: o.fuel });
  startWait(s, o.hours);
  return true;
}

/** The outing's end (step.ts, when the hours are up): the wreck, or nothing where the word said she lay. */
export function salvageStep(s: GameState): void {
  const o = s.salvage.out;
  if (!o || s.time < o.until || s.event) return;
  s.salvage.out = null;
  const there = wreckLies(s, o.ship, o.system);
  checkRumours(s, { wreck: { system: o.system } });
  const e = eventById(there ? 'salvage.wreck' : 'salvage.nothing');
  if (!e) return;
  const sh = s.sector.ships[o.ship]!;
  const y = yields(s, o.ship);
  fire(s, e, {}, { ship: `#s${o.ship}`, cls: `@class.${sh.cls}`, years: s.sector.year - sh.lost, system: `#y${o.system}`, spares: y.spares, tons: y.tons, good: y.good ? `@good.${y.good}` : '' }, undefined, o.ship);
}

/** The good she carried: a warship's arms, a colony ship's machinery, else the first her home port made. */
function cargoOf(s: GameState, ship: number): Good | null {
  const sec = s.sector;
  const sh = sec.ships[ship]!;
  if (sh.cls === 'cutter' || sh.cls === 'mastiff') return 'arms';
  if (sh.cls === 'tun') return 'fuel';
  if (sh.cls === 'colony') return 'machinery';
  // Where she worked from: her owner's base or home, else her yard.
  const owner = sh.owner;
  const id = Number(owner.slice(2));
  const home = owner.startsWith('#o') ? sec.orgs[id]?.base ?? -1 : owner.startsWith('#p') ? sec.people[id]?.home ?? -1 : -1;
  const place = sec.places[home >= 0 ? home : sh.yard];
  for (const ind of place?.industries ?? []) for (const g of INDUSTRIES[ind.kind].makes) if (GOODS.includes(g)) return g;
  return null;
}

/** What a wreck yields stripped whole (SPEC 7.1): by class, less a hundredth a year, halved each time she was picked over. */
export function yields(s: GameState, ship: number): { spares: number; tons: number; good: Good | null } {
  const sec = s.sector;
  const sh = sec.ships[ship]!;
  const [spares, tons] = SALVAGE.yields[sh.cls] ?? [1, 2];
  const picked = sec.chronicle.filter((e) => e.kind === 'refit.salvage' && e.slots.other === `#s${ship}`).length;
  let keep = Math.max(SALVAGE.least, 100 - SALVAGE.perYear * Math.max(0, sec.year - sh.lost));
  for (let i = 0; i < picked; i++) keep = Math.floor(keep / 2);
  return { spares: Math.max(1, Math.floor((spares * keep) / 100)), tons: Math.floor((tons * keep) / 100), good: cargoOf(s, ship) };
}

/**
 * She strips the wreck (an event's effect): `share` percent of what it yields, the goods too if `goods`; it is
 * stripped for good. Seen at a living government's wreck where it holds a port in the system, a charge.
 */
export function strip(s: GameState, ship: number, share: number, goods: boolean): void {
  const sec = s.sector;
  const sh = sec.ships[ship]!;
  const y = yields(s, ship);
  // The salvor's edge (SPEC 11.4, M5b): a quarter more.
  share = Math.floor((share * (100 + EDGES[s.setup.applicant.background].salvage)) / 100);
  const spares = Math.floor((y.spares * share) / 100);
  s.ship.spares.salvaged += spares;
  let tons = 0;
  if (goods && y.good && holdTakes(s, y.good)) {
    tons = Math.min(shipClass(s).hold - cargoTons(s), Math.floor((y.tons * share) / 100));
    if (tons > 0) s.ship.cargo.push({ good: y.good, tons, job: -1, cost: 0 });
  }
  if (!s.salvage.stripped.includes(ship)) {
    s.salvage.stripped.push(ship);
    s.salvage.stripped.sort((a, b) => a - b);
  }
  s.tally.salvaged++;
  learn(s, sh.lostEntry);
  addLog(s, tons > 0 ? 'log.salvage.strippedGoods' : 'log.salvage.stripped', { ship: `#s${ship}`, spares, tons, good: y.good ? `@good.${y.good}` : '' });
  // A government's own wreck (SPEC 13.3): its cutter, where it holds a port in the system.
  if (!sh.owner.startsWith('#g') || !sh.wreck) return;
  const g = Number(sh.owner.slice(2));
  const gov = sec.governments.find((x) => x.polity === g);
  const port = sec.ports.find((p) => sec.places[p.place]!.system === sh.wreck!.system && sec.places[p.place]!.owner === g);
  if (!gov || !port || !chance(s.rng.salvage, SALVAGE.seenBase + SALVAGE.seenPerStrict * gov.strictness.value, 100)) return;
  addCharge(s, `g${g}`, 'wrecking', port.place);
  addLog(s, 'log.salvage.seen', { gov: `#g${g}` });
}
