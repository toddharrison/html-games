// The legacy (SPEC 16, M5b): a finished run leaves a record (the register of captains, `deadhead/legacy`, kept by
// the platform), the unlocks it earned (SPEC 16.2), and, for the latest run, the sector as it ended and what is
// needed to roll it on. Starting again in the same sector years later (SPEC 16.3) is the history's own yearly step
// (SPEC 5.2.6), run 10-30 years on from that end state with the last run written into the chronicle: her old ship
// where her fate left her, the old crew older, debts left unpaid sold on, governments moving on. The same record and
// the same new seed give the same sector. Pure: nothing here touches storage.

import { KEPT_RUNS, REMEMBERED, UNLOCKS, YEARS_LATER, type UnlockTest } from '../content/legacy.ts';
import { calendar } from './clock.ts';
import { owedOnLoans } from './credit.ts';
import { commandDays } from './epitaph.ts';
import { makeRng, nextRange } from './rng.ts';
import { historyYear } from './sector/history.ts';
import { kill } from './sector/people.ts';
import { makePresent } from './sector/present.ts';
import { changeHands, loseShip } from './sector/ships.ts';
import type { Sector } from './sector/types.ts';
import { alive, record, ref, type World } from './sector/world.ts';
import { isPreset, noGentler } from './setup.ts';
import type { Ending, GameState } from './state.ts';

/** A run in the register (SPEC 16.1): who, what, how it ended. `epitaph` is its file's lines, in words (the platform's). */
interface LegacyRun {
  id: string;
  seed: string;
  mode: 'free' | 'openSky';
  custom: boolean;
  ending: Ending['kind'];
  year: number;
  days: number;
  captain: string;
  background: string;
  ship: string;
  cls: string;
  fate: 'flying' | 'repossessed' | 'impounded' | 'derelict';
  trips: number;
  jobs: number;
  paid: number;
  hands: string[];
  epitaph: string[];
  unlocked: string[];
}

/** What rolling the latest run's sector on needs (SPEC 16.3), beyond the sector itself. */
interface LegacyCarry {
  captain: number;
  ship: number;
  fate: LegacyRun['fate'];
  ending: Ending['kind'];
  /** Where she lay at the end (a place, -1 under way), the system she was in, the mortgage's lender, the court that sentenced her (a polity, -1). */
  place: number;
  system: number;
  lender: number;
  court: number;
  days: number;
  /** Who died aboard (people of note), and of what. */
  dead: { note: number; cause: string }[];
  contacts: { note: number; trust: number; burned: boolean }[];
  loans: { creditor: string; owed: number }[];
  /** The chronicle entry of her signing, to cite. */
  signed: number;
}

/** The register (SPEC 16.1): runs newest first, the unlocks earned, and the latest run's sector and carry. */
export interface Legacy {
  runs: LegacyRun[];
  unlocks: string[];
  sector: Sector | null;
  carry: LegacyCarry | null;
}

export function emptyLegacy(): Legacy {
  return { runs: [], unlocks: [], sector: null, carry: null };
}

/** Where her ship's fate left her (SPEC 16.1). */
function fateOf(s: GameState): LegacyRun['fate'] {
  const e = s.ending!;
  if (e.kind === 'repossessed') return 'repossessed';
  if (e.kind === 'sentenced') return 'impounded';
  if (e.kind === 'dead') return s.flight ? 'derelict' : s.debt.principal > 0 ? 'repossessed' : 'flying';
  return 'flying';
}

function passes(s: GameState, t: UnlockTest): boolean {
  const days = commandDays(s.ending?.t ?? s.time);
  switch (t.k) {
    case 'days':
      return days >= t.min;
    case 'arrested':
      return s.tally.arrests > 0 || s.ending?.kind === 'sentenced';
    case 'salvaged':
      return s.tally.salvaged >= t.min;
    case 'paidOff':
      return s.debt.principal <= 0 && (t.within === undefined || days <= t.within);
    case 'won':
      return s.tally.won > 0;
  }
}

/** The unlocks a run has earned (SPEC 16.2): each whose test it passed, on a form no gentler than a preset. */
export function unlocksOf(s: GameState): string[] {
  if (!noGentler(s.setup)) return [];
  return UNLOCKS.filter((u) => passes(s, u.test)).map((u) => u.id);
}

/** A finished run's entry in the register (the platform adds the epitaph's words), and what rolling its sector on needs. */
export function legacyOf(s: GameState): { run: LegacyRun; carry: LegacyCarry } {
  const sec = s.sector;
  const me = s.people.find((p) => p.role === 'captain');
  const note = me?.note ?? s.deaths.find((d) => d.role === 'captain')?.note ?? -1;
  const person = sec.people[note];
  const fate = fateOf(s);
  const here = s.ship.docked ?? -1;
  const run: LegacyRun = {
    id: `${s.seed}|${note}|${s.sector.used}`,
    seed: s.seed,
    mode: s.setup.mode,
    custom: !isPreset(s.setup),
    ending: s.ending!.kind,
    year: calendar(s.ending!.t, s.year).year,
    days: commandDays(s.ending!.t),
    captain: person ? `${person.given} ${person.family}`.trim() : '',
    background: s.setup.applicant.background,
    ship: s.ship.name,
    cls: s.ship.plan,
    fate,
    trips: s.tally.trips,
    jobs: s.tally.jobs,
    paid: s.debt.paid,
    hands: [...s.people.filter((p) => p.role === 'crew').map((p) => p.note), ...s.former.map((f) => f.hand.note), ...s.deaths.filter((d) => d.role === 'crew').map((d) => d.note)]
      .filter((n, i, a) => a.indexOf(n) === i)
      .map((n) => `${sec.people[n]?.given ?? ''} ${sec.people[n]?.family ?? ''}`.trim()),
    epitaph: [],
    unlocked: unlocksOf(s),
  };
  const sentencedBy = s.ending!.kind === 'sentenced' && s.ending!.by?.startsWith('#g') ? Number(s.ending!.by.slice(2)) : -1;
  const signed = sec.chronicle.findIndex((e) => e.kind === 'signed' && e.slots.person === `#p${note}`);
  const carry: LegacyCarry = {
    captain: note, ship: s.ship.note, fate, ending: s.ending!.kind, place: here, system: here >= 0 ? sec.places[here]!.system : sec.places[s.flight?.from ?? sec.start!.port]!.system,
    lender: s.debt.lender, court: sentencedBy, days: run.days,
    dead: s.deaths.map((d) => ({ note: d.note, cause: d.cause })),
    contacts: s.contacts.map((c) => ({ note: c.note, trust: c.trust, burned: c.burned })),
    loans: owedOnLoans(s) > 0 ? s.credit.loans.filter((l) => !l.closed && l.owed > 0).map((l) => ({ creditor: l.creditor, owed: l.owed })) : [],
    signed: signed >= 0 ? signed : sec.chronicle.length - 1,
  };
  return { run, carry };
}

/** The register with a run added (SPEC 16.1): newest first, the same run's earlier entry replaced, at most KEPT_RUNS; its unlocks kept. */
export function withRun(l: Legacy, run: LegacyRun, carry: LegacyCarry, sector: Sector): Legacy {
  const runs = [run, ...l.runs.filter((r) => r.id !== run.id)].slice(0, KEPT_RUNS);
  const unlocks = UNLOCKS.map((u) => u.id).filter((id) => l.unlocks.includes(id) || run.unlocked.includes(id));
  return { runs, unlocks, sector, carry };
}

/**
 * The same sector, years later (SPEC 16.3): the last run written into its chronicle, her ship where her fate left
 * her, the dead dead, unpaid debts sold on, then the history's yearly step for 10-30 years and the present made
 * anew. Deterministic in the record and the new seed.
 */
export function rollForward(sector: Sector, c: LegacyCarry, seed: string): Sector {
  const s = JSON.parse(JSON.stringify(sector)) as Sector;
  const h = makeRng(seed, 'legacy');
  const w: World = { s, geo: makeRng(seed, 'legacy.geography'), h, n: makeRng(seed, 'legacy.names'), year: s.year, used: {} };
  for (const sh of s.ships) for (const n of sh.names) w.used[n.name.toLowerCase()] = 1;
  const sh = s.ships[c.ship]!;
  const base = s.orgs[c.lender]?.base ?? -1;
  // The run, in the chronicle: how her command ended.
  const e = record(w, `captain.${c.ending}`, { person: ref.person(c.captain), ship: ref.ship(c.ship), place: c.place >= 0 ? ref.place(c.place) : '', system: ref.system(c.system), org: ref.org(c.lender), years: Math.max(1, Math.round(c.days / 360)) }, [c.signed], 2, alive(s.people[c.captain]!) ? [c.captain] : []);
  for (const d of c.dead) if (s.people[d.note] && alive(s.people[d.note]!)) kill(w, d.note, 'aboard', e, d.note === c.captain ? 2 : 1, { ship: ref.ship(c.ship), cause: `@cause.${d.cause}` });
  // The last captain, if alive, has left the trade: not a captain at a bar to offer the next one work.
  const old = s.people[c.captain];
  if (old && alive(old)) old.trade = 'retired';
  // Her ship: back with the lender, held by the court, a derelict where she was lost, or still the captain's.
  if (sh.captain >= 0 && (c.fate !== 'flying' || !alive(s.people[sh.captain]!))) sh.captain = -1;
  if (c.fate === 'repossessed') changeHands(w, c.ship, ref.org(c.lender), e, base >= 0 ? base : sh.at, false);
  else if (c.fate === 'impounded' && c.court >= 0) changeHands(w, c.ship, ref.polity(c.court), e, c.place >= 0 ? c.place : sh.at, false);
  else if (c.fate === 'derelict') loseShip(w, c.ship, 'derelict', e, { system: c.system, place: -1, lane: -1 });
  // Debts left unpaid are sold on.
  for (const l of c.loans) record(w, 'debtSold', { org: l.creditor, person: ref.person(c.captain), sum: l.owed }, [e], 1);
  // Old contacts remember (the new run reads it when she flies the old ship).
  s.remembered = { ship: c.ship, contacts: c.contacts.filter((x) => x.burned || x.trust >= REMEMBERED.warmFrom) };
  const years = nextRange(h, YEARS_LATER[0], YEARS_LATER[1]);
  for (let i = 0; i < years; i++) historyYear(w);
  makePresent(w, true);
  s.seed = seed;
  s.used = `${sector.used}+${years}`;
  return s;
}
