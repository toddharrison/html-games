// Making a sector (SPEC 5, 17.8): the map, then the history year by year, then the present. Generation
// is a pure function called repeatedly: `beginGeneration`, then `stepGeneration` until it says it's done
// (the page calls it a slice at a time so it stays responsive; Node runs it straight through with
// `generateSector`). A sector that fails SPEC 5.7's checks is made again from a seed derived from the
// first, so the result is still a function of the seed and the form.

import { CULTURES_PER_SECTOR } from '../../content/names.ts';
import { POLITICS } from '../../content/sector.ts';
import { makeRng, nextRange } from '../rng.ts';
import { makeGeography } from './geography.ts';
import { historyYear, landing } from './history.ts';
import { makeCultures } from './names.ts';
import { findStart, makePresent, stateMatches, validate } from './present.ts';
import type { Sector, SectorForm } from './types.ts';
import { emptySector, type World } from './world.ts';

export const DEFAULT_FORM: SectorForm = { size: 'standard', settled: 'standard', years: 200, temper: 'mixed', start: 'asLeft' };

export interface GenerateOptions {
  /** Short test histories can't meet every rule of SPEC 5.7: only a start is required. */
  relaxed?: boolean;
  /** Give up after this many attempts (the last is returned with its problems). */
  attempts?: number;
  /** Begin at this attempt (0 the seed's own): the history a run-ahead found to be the one that stands. */
  from?: number;
}

export interface Generation {
  seed: string;
  form: SectorForm;
  relaxed: boolean;
  maxAttempts: number;
  attempt: number;
  w: World;
  done: boolean;
  /** Why earlier attempts were made again. */
  failures: string[];
}

function begin(seed: string, form: SectorForm, attempt: number): World {
  const used = attempt === 0 ? seed : `${seed}/${attempt}`;
  const s = emptySector(seed, used, attempt + 1, { ...form });
  const w: World = { s, geo: makeRng(used, 'geography'), h: makeRng(used, 'history'), n: makeRng(used, 'names'), year: 0, used: {} };
  makeGeography(w);
  makeCultures(w, nextRange(w.n, CULTURES_PER_SECTOR[0], CULTURES_PER_SECTOR[1]));
  landing(w);
  return w;
}

export function beginGeneration(seed: string, form: SectorForm = DEFAULT_FORM, o: GenerateOptions = {}): Generation {
  const attempt = Math.max(0, o.from ?? 0);
  return { seed, form: { ...form }, relaxed: o.relaxed ?? false, maxAttempts: o.attempts ?? 20, attempt, w: begin(seed, form, attempt), done: false, failures: [] };
}

/**
 * Run up to `years` years of history. Past the form's length the history runs on (at most
 * POLITICS.extraYears) until the sector stands as the form asked and a start exists; then the present
 * is made and checked. True when the sector is finished.
 */
export function stepGeneration(g: Generation, years = 1): boolean {
  if (g.done) return true;
  for (let i = 0; i < years; i++) {
    const w = g.w;
    if (w.year < g.form.years) {
      historyYear(w);
      continue;
    }
    const over = w.year - g.form.years;
    const ready = stateMatches(w) && findStart(w, startRelaxed(g)) !== null;
    if (!ready && over < POLITICS.extraYears) {
      historyYear(w);
      continue;
    }
    makePresent(w, startRelaxed(g));
    const problems = validate(w.s, g.relaxed);
    // Past the most attempts, a sector with a start is taken as it is; one without is never handed back
    // unless it is hopeless, because a run can't begin without a ship.
    if (problems.length === 0 || (g.attempt + 1 >= g.maxAttempts && (w.s.start !== null || g.attempt >= 100))) {
      g.done = true;
      return true;
    }
    g.failures.push(`${w.s.used}: ${problems.join('; ')}`);
    g.attempt++;
    g.w = begin(g.seed, g.form, g.attempt);
    return false;
  }
  return false;
}

/** The kinds of reason a history is made again (SPEC 5.7), as the generation screen says them (`gen.why.*`). */
export type AgainKind = 'lanes' | 'start' | 'governments' | 'free' | 'yards' | 'made' | 'wanted';

/**
 * Why an attempt was made again, from its line in `failures`: the first of its problems, and the goods it names
 * (ids, for one not made or not wanted anywhere).
 */
export function whyAgain(failure: string): { kind: AgainKind; goods: string[] } {
  const first = failure.slice(failure.indexOf(': ') + 2).split('; ')[0] ?? '';
  const goods = first.includes(': ') ? first.slice(first.indexOf(': ') + 2).split(', ') : [];
  if (first.startsWith('lanes')) return { kind: 'lanes', goods: [] };
  if (first.startsWith('no start')) return { kind: 'start', goods: [] };
  if (first.startsWith('governments')) return { kind: 'governments', goods: [] };
  if (first.startsWith('unaligned')) return { kind: 'free', goods: [] };
  if (first.startsWith('yards')) return { kind: 'yards', goods: [] };
  return { kind: first.startsWith('not made') ? 'made' : 'wanted', goods };
}

/**
 * After this many attempts, the start may be a lender's port of any size: a short, small history rarely
 * grows a port of size 3 (SPEC 5.7 asks for one).
 */
export const START_ANY_SIZE_AFTER = 6;

function startRelaxed(g: Generation): boolean {
  return g.relaxed || g.attempt >= START_ANY_SIZE_AFTER;
}

/** A whole sector, straight through. */
export function generateSector(seed: string, form: SectorForm = DEFAULT_FORM, o: GenerateOptions = {}): Sector {
  const g = beginGeneration(seed, form, o);
  while (!stepGeneration(g, 50));
  return g.w.s;
}
