// The lots and the board (SPEC 8.10): hulls lying in lenders' hands within reach, what each is priced at, and
// a hull's survey; and what her own hull is worth. Read from the sector as it stands: the yearly rules in play
// (sim/years.ts) sell hulls off the lots and onto them, and the board follows. Nothing here rolls or changes.

import { SHIP_TRADE } from '../content/shipTrade.ts';
import { OWN_CLASSES, type ClassData, type OwnClass } from '../content/ships/classes.ts';
import { CONDITION_POINT } from '../content/tuning.ts';
import { calendar } from './clock.ts';
import { routeBetween } from './course.ts';
import { compilePlan, type Plan } from './deck.ts';
import { daysOf } from './jobs.ts';
import { getPlan, planKey, statsFor } from './plans.ts';
import { bookPrice, howOf, partsOf, surveyPrice, usualYears } from './sector/present.ts';
import type { ShipOfNote, Start } from './sector/types.ts';
import { hops, nameOf, type World } from './sector/world.ts';
import type { GameState } from './state.ts';
import { yardHere } from './yard.ts';

/** A hull on the board: lying on a lot here or within reach. */
export interface ForSale {
  /** The sector's ship id. */
  ship: number;
  name: string;
  cls: OwnClass;
  built: number;
  /** Her age in years. */
  years: number;
  /** The place she lies at. */
  at: number;
  /** The org whose lot she is on. */
  lender: number;
  /** Her price in marks. */
  price: number;
  /** Lying at the port she is docked at. */
  here: boolean;
  /** Lane days from here; 0 here. */
  days: number;
}

/** A hull's survey (SPEC 8.10, 8.11): her history, her parts, her price, and her numbers by her own plan. */
export interface Survey {
  ship: number;
  name: string;
  cls: OwnClass;
  built: number;
  /** The yard's place, or -1 built beyond the sector. */
  yard: number;
  years: number;
  lender: number;
  at: number;
  how: Start['how'];
  howEntry: number;
  parts: Start['parts'];
  /** Her class's book price at her age, in marks. */
  book: number;
  price: number;
  /** What set the price: the book, or the survey above or below it. */
  priced: 'book' | 'up' | 'down';
  stats: ClassData;
  /** Tons behind panels (SPEC 13.7). */
  hidden: number;
  /** She carries a record of being sold (`ShipOfNote.kept`). */
  kept: boolean;
}

/** The year as the run's clock has it. */
function yearNow(s: GameState): number {
  return calendar(s.time, s.year).year;
}

/**
 * The lender whose lot she lies on, or -1 (SPEC 8.11): a living lender's hull of a class a captain may own, lying at
 * its own port, as the form's start reads a lot. Never the captain's own hull.
 */
function lotLender(s: GameState, sh: ShipOfNote): number {
  const sec = s.sector;
  if (sh.id === s.ship.note || sh.lost >= 0 || !sh.owner.startsWith('#o') || !(OWN_CLASSES as readonly string[]).includes(sh.cls)) return -1;
  const o = sec.orgs[Number(sh.owner.slice(2))]!;
  if (o.kind !== 'lender' || o.ended >= 0 || sh.at !== o.base || sec.places[sh.at]!.abandoned >= 0) return -1;
  return o.id;
}

/** The board can be read here: docked where a yard stands or a hull lies on a lender's lot. */
export function boardHere(s: GameState): boolean {
  const here = s.ship.docked;
  return here !== null && (yardHere(s) || s.sector.ships.some((sh) => sh.at === here && lotLender(s, sh) >= 0));
}

/**
 * The hulls lying on lots here and within `SHIP_TRADE.reach` lanes (SPEC 8.10), priced as the form prices them:
 * here first, then by the days to them (at a Dray's cruise by the hours as last reckoned, as a job's are), then by
 * id. Empty in flight.
 */
export function lotsInReach(s: GameState): ForSale[] {
  const here = s.ship.docked;
  if (here === null) return [];
  const sec = s.sector;
  const year = yearNow(s);
  // A view of the sector for its lane counts: nothing here rolls.
  const w: World = { s: sec, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year, used: {} };
  const from = sec.places[here]!.system;
  const out: ForSale[] = [];
  for (const sh of sec.ships) {
    const lender = lotLender(s, sh);
    if (lender < 0) continue;
    let days = 0;
    if (sh.at !== here) {
      const lanes = hops(w, from, sec.places[sh.at]!.system);
      const r = lanes >= 0 && lanes <= SHIP_TRADE.reach ? routeBetween(sec, here, sh.at) : null;
      if (!r) continue;
      days = daysOf(r.hours);
    }
    const cls = sh.cls as OwnClass;
    out.push({ ship: sh.id, name: nameOf(sh), cls, built: sh.built, years: year - sh.built, at: sh.at, lender, price: asking(s, sh, cls, year).price, here: days === 0, days });
  }
  return out.sort((a, b) => a.days - b.days || a.ship - b.ship);
}

/**
 * How a lot hull came to the lender, her parts as her record has them, and her asking price (SPEC 8.10, 8.11): her
 * parts as she was sold if a captain sold her, else from her past this year; the book for a hull of the usual
 * years, her survey otherwise.
 */
function asking(s: GameState, sh: ShipOfNote, cls: OwnClass, year: number): Pick<Survey, 'how' | 'howEntry' | 'parts' | 'book' | 'price'> {
  const { how, howEntry } = howOf(s.sector, sh);
  const kept = sh.kept?.components;
  const parts = kept
    ? kept.map((c) => ({ id: c.id, condition: Math.floor(c.condition / CONDITION_POINT), ceiling: Math.floor(c.ceiling / CONDITION_POINT), causes: [howEntry] }))
    : partsOf(s.sector, sh, year);
  const book = bookPrice(cls);
  return { how, howEntry, parts, book, price: usualYears(year - sh.built) ? book : surveyPrice(parts, cls) };
}

/** Her own plan, if her record keeps one, else her class's drawing. */
export function hullPlan(sh: ShipOfNote, cls: OwnClass): Plan {
  const decks = sh.kept?.decks;
  return decks ? compilePlan({ ...decks, id: planKey(cls, decks) }) : getPlan(cls);
}

/** A hull's survey (SPEC 8.10, 8.11), or null if she isn't lying on a lender's lot. */
export function surveyOf(s: GameState, ship: number): Survey | null {
  const sh = s.sector.ships[ship];
  if (!sh) return null;
  const lender = lotLender(s, sh);
  if (lender < 0) return null;
  const cls = sh.cls as OwnClass;
  const year = yearNow(s);
  const { how, howEntry, parts, book, price } = asking(s, sh, cls, year);
  return {
    ship: sh.id, name: nameOf(sh), cls, built: sh.built, yard: sh.yard, years: year - sh.built, lender, at: sh.at, how, howEntry, parts, book, price,
    priced: price === book ? 'book' : price > book ? 'up' : 'down',
    stats: statsFor(cls, hullPlan(sh, cls)),
    hidden: (sh.kept?.compartments ?? []).reduce((n, c) => n + c.tons, 0),
    kept: sh.kept !== undefined,
  };
}

/** What her own hull is worth (SPEC 8.10): always her survey, by her parts' mean condition, on her class's book. */
export function worthOf(s: GameState): number {
  return surveyPrice(s.ship.components.map((c) => ({ condition: Math.floor(c.condition / CONDITION_POINT) })), s.ship.plan as OwnClass);
}
