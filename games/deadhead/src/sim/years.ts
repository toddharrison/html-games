// Boom and bust (SPEC 6.9.9, M5L): the history's yearly rules (5.2.3) go on in play, a set in its own month of
// the year (content/living.ts YEARLY): the economy (growth, works opening and shutting, ground worked out,
// places emptied), places (lanes charted, surveys, colonies, stations), polities (money, navies, claims, coups,
// falls), organisations (companies, bands, their raids), ships (built, lost, sold), and chance (plague,
// blight). The month's own step (sector/month.ts) keeps the people, the law, and the wars. After a set, the
// present is brought up to it: ports, distances, governments, markets and their targets, the fleet. Rolls on
// the `politics` stream, as the month's step does.
//
// What the run holds is kept whole: the captain's hands aren't the plague's to take, her ship and the hulls a
// lender holds aren't the chronicle's to lose, and a place emptied in play stays on the chart as a ghost (its
// port and market stand, with nobody's authority, no yard, no lender, and next to nothing wanted).

import { RUSH, YEARLY } from '../content/living.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from './clock.ts';
import { fleetOfNote } from './fleet.ts';
import { market, targets } from './market.ts';
import { chanceYear } from './sector/conflict.ts';
import { systemOf } from './sector/month.ts';
import { orgsYear } from './sector/orgs.ts';
import { economyYear, placesYear } from './sector/places.ts';
import { reckonHours } from './orbits.ts';
import { politiesYear } from './sector/polities.ts';
import { governments, ports } from './sector/present.ts';
import { shipsYear } from './sector/ships.ts';
import type { World } from './sector/world.ts';
import type { GameState } from './state.ts';

const RULES: Record<string, (w: World) => void> = { economy: economyYear, places: placesYear, polities: politiesYear, orgs: orgsYear, ships: shipsYear, chance: chanceYear };

/** The month's set of the yearly rules, if it has one (SPEC 6.9.9). Called on the 1st, after the month's own step. */
export function yearStep(s: GameState): void {
  const cal = calendar(s.time, s.year);
  const rule = YEARLY[cal.month];
  if (!rule) return;
  const sec = s.sector;
  sec.year = cal.year;
  const w: World = { s: sec, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: cal.year, used: {} };
  for (const sh of sec.ships) for (const n of sh.names) w.used[n.name.toLowerCase()] = 1;
  for (const h of s.fleet) if (h.note < 0) w.used[h.name.toLowerCase()] = 1;
  const first = sec.chronicle.length;
  const places = sec.places.length;

  // Hers, and hers to be: out of the chronicle's reach while it works.
  const held = [s.ship.note, sec.start?.ship ?? -1, sec.others?.whippet?.ship ?? -1, sec.others?.bullock?.ship ?? -1].filter((id) => id >= 0 && sec.ships[id]!.lost < 0);
  for (const id of held) sec.ships[id]!.lost = cal.year;
  const hands = s.people.map((p) => p.note).filter((id) => id >= 0 && sec.people[id]);
  const homes = hands.map((id) => sec.people[id]!.home);
  for (const id of hands) sec.people[id]!.home = -1;

  RULES[rule]!(w);

  for (const id of held) sec.ships[id]!.lost = -1;
  hands.forEach((id, i) => (sec.people[id]!.home = homes[i]!));

  settle(s, w, places);
  // Everything written is dated this month, and its news starts to travel; a strike, a boom, or a founding starts a rush.
  for (let id = first; id < sec.chronicle.length; id++) {
    const e = sec.chronicle[id]!;
    e.month = cal.month;
    if (e.fame >= 1) s.news.push({ entry: id, system: systemOf(s, id), t: s.time });
    rushFor(s, id);
  }
  if (s.news.length > 120) s.news.splice(0, s.news.length - 120);
  s.rushes = s.rushes.filter((x) => x.until > s.time);
}

/** Bring the present up to the sector (SPEC 6.9.9): ports, distances, governments, markets, the fleet. */
function settle(s: GameState, w: World, placesBefore: number): void {
  const sec = s.sector;
  sec.governments = governments(w);
  // Living places: a new one gets its port; an old one's follows its people, its works, and who holds it.
  const now = ports(w);
  for (const port of now) {
    const old = sec.ports.find((x) => x.place === port.place);
    if (!old) sec.ports.push(port);
    else Object.assign(old, { size: port.size, authority: port.authority, authorityEntry: port.authorityEntry, yard: port.yard, lender: port.lender, farFromCapital: port.farFromCapital });
  }
  // A place emptied in play is a ghost: its port stands, with nobody's authority and nothing to offer.
  for (const old of sec.ports) {
    if (sec.places[old.place]!.abandoned < 0) continue;
    Object.assign(old, { size: 1, authority: 'none', yard: false, lender: -1, farFromCapital: 0 });
  }
  sec.ports.sort((a, b) => a.place - b.place);
  // Markets: one for a new port, opened thin; every target follows the place as it is now.
  for (const port of sec.ports) {
    const p = sec.places[port.place]!;
    const target = p.abandoned >= 0 ? targets(sec, { ...p, pop: 0, industries: [] }, s.output) : targets(sec, p, s.output);
    const m = market(s, port.place);
    if (m) m.target = target;
    else s.markets.push({ place: port.place, target, stock: target.map((t) => Math.floor((t * RUSH.opens) / 100)) });
  }
  s.markets.sort((a, b) => a.place - b.place);
  // The hours between ports, the new ones and the ghosts among them (a ghost keeps its place on the system's map).
  reckonHours(sec);
  // A place founded in play draws a rush of its own.
  for (let id = placesBefore; id < sec.places.length; id++) rush(s, id, sec.places[id]!.entry);
  fleetOfNote(s);
}

function rush(s: GameState, place: number, entry: number): void {
  if (place < 0 || !market(s, place) || s.sector.places[place]!.abandoned >= 0) return;
  const until = s.time + RUSH.days * DAY;
  const old = s.rushes.find((x) => x.place === place);
  if (old) Object.assign(old, { until, entry });
  else s.rushes.push({ place, until, entry });
  s.rushes.sort((a, b) => a.place - b.place);
}

/** A strike on a body (ore, ice, gas found) draws people to the biggest port in its system; a boom, to its own place. */
function rushFor(s: GameState, entry: number): void {
  const sec = s.sector;
  const e = sec.chronicle[entry]!;
  if (e.kind === 'boom') return rush(s, Number(String(e.slots.place).slice(2)), entry);
  if (e.kind !== 'found') return;
  const system = Number(String(e.slots.system).slice(2));
  const at = sec.places.filter((p) => p.system === system && p.abandoned < 0 && market(s, p.id)).sort((a, b) => b.pop - a.pop || a.id - b.id)[0];
  if (at) rush(s, at.id, entry);
}

/** The rushes on now, for the chart and the board. */
export function rushes(s: GameState): GameState['rushes'] {
  return s.rushes.filter((x) => x.until > s.time);
}
