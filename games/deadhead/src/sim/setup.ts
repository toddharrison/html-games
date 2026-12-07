// The setup form (SPEC 4.5): the lender's application, as data. A mode is a preset that fills it in; the
// sector part is an input to generation, so the same seed and form give the same sector. The form's
// choices are saved in GameState and shown as a short code beside the seed.

import { TRADE_CLASSES, type TradeClass } from '../content/ships/classes.ts';
import { BACKGROUNDS } from '../content/start.ts';
import type { SectorForm } from './sector/types.ts';

export type Background = keyof typeof BACKGROUNDS;

export interface Setup {
  seed: string;
  applicant: {
    /** The captain's first and last names; either left blank, the sector names it in the start port's tongue. */
    given: string;
    family: string;
    background: Background;
    /** Blank: she keeps the name she has. */
    shipName: string;
    shipClass: TradeClass;
  };
  sector: SectorForm;
  /** SPEC 4.4 (M5b): the mode, an end condition: Free and Clear, or Open Sky (half the mortgage, never repossessed, no win). */
  mode: 'free' | 'openSky';
  /**
   * SPEC 4.5's Terms part, as far as it is built: further credit (new debt, SPEC 7.3) on or off, the other
   * creditors' rates (a multiplier, content/credit.ts CREDIT.rates), and (M5b, unlocked) a crushing mortgage.
   */
  terms: { credit: boolean; rates: 'kind' | 'usual' | 'hard'; mortgage: 'usual' | 'crushing' };
  /** SPEC 4.5's Trouble part, as far as it is built (M5b, unlocked): pirates as they come, or many. */
  trouble: { pirates: 'some' | 'many' };
  /** SPEC 4.5's Help part: the shipper's slip with the first job (SPEC 18.6), or skip it. Not part of the code. */
  help: { slip: boolean };
  /**
   * SPEC 16.3 (M5b), after the first run: a fresh sector, or the last run's sector years later (rolled forward from
   * the legacy record, `deadhead/legacy`). Not part of the code; the platform gives the sector.
   */
  again: 'fresh' | 'same';
  /**
   * SPEC 14.3, 16.3 (M5b): in a fresh sector, the tales of earlier captains the bars tell (from the register), as
   * plain words. Not part of the code; kept on the form so a run replays from it.
   */
  tales?: { captain: string; ship: string; ending: string; years: number }[];
}

/** The Free and Clear preset (SPEC 4.4): every line as tested. */
export function presetSetup(seed: string): Setup {
  return {
    seed,
    applicant: { given: '', family: '', background: 'mechanic', shipName: '', shipClass: 'dray' },
    sector: { size: 'standard', settled: 'standard', years: 200, temper: 'mixed', start: 'asLeft' },
    mode: 'free',
    terms: { credit: true, rates: 'usual', mortgage: 'usual' },
    trouble: { pirates: 'some' },
    help: { slip: true },
    again: 'fresh',
  };
}

/** The Open Sky preset (SPEC 4.4): the same form, on Open Sky's terms. */
export function openSkySetup(seed: string): Setup {
  return { ...presetSetup(seed), mode: 'openSky' };
}

/** Each sector option's choices, in the order the code numbers them. */
export const SECTOR_OPTIONS = {
  size: ['small', 'standard', 'large'],
  settled: ['sparse', 'standard', 'crowded'],
  years: [100, 200, 300],
  temper: ['peaceful', 'mixed', 'warTorn'],
  start: ['asLeft', 'peace', 'war'],
} as const;

const ORDER = ['size', 'settled', 'years', 'temper', 'start'] as const;

/** The short code for the sector part of the form ('S11100'): one digit an option. */
export function setupCode(s: Setup): string {
  return `S${ORDER.map((k) => String(Math.max(0, (SECTOR_OPTIONS[k] as readonly (string | number)[]).indexOf(s.sector[k])))).join('')}`;
}

/** Read a code back into the sector part of a form; null if it isn't one. */
export function sectorFromCode(code: string): SectorForm | null {
  const m = /^S([0-2])([0-2])([0-2])([0-2])([0-2])$/i.exec(code.trim());
  if (!m) return null;
  const pick = <K extends (typeof ORDER)[number]>(k: K, i: number) => SECTOR_OPTIONS[k][Number(m[i + 1])]!;
  return { size: pick('size', 0), settled: pick('settled', 1), years: pick('years', 2), temper: pick('temper', 3), start: pick('start', 4) } as SectorForm;
}

/** The Terms part's choices with more than two (SPEC 4.5), the preset's first. Further credit is a switch. */
export const TERMS_OPTIONS = {
  rates: ['usual', 'kind', 'hard'],
} as const;

/**
 * A form as saved before it had a Help, Terms, mode, or Trouble part: the slip on, the usual terms, Free and Clear
 * (SPEC 4.5); before the name was in two (2026-12-01), the old one name dropped. The applicant's lines in a fixed order.
 */
export function withHelp(s: Setup): Setup {
  const a: Partial<Setup['applicant']> = s.applicant ?? {};
  const terms = { credit: s.terms?.credit !== false, rates: TERMS_OPTIONS.rates.includes(s.terms?.rates as 'usual') ? s.terms!.rates : 'usual', mortgage: s.terms?.mortgage === 'crushing' ? 'crushing' : 'usual' } as const;
  return {
    ...s, terms, mode: s.mode === 'openSky' ? 'openSky' : 'free', trouble: { pirates: s.trouble?.pirates === 'many' ? 'many' : 'some' }, again: s.again === 'same' ? 'same' : 'fresh',
    help: { slip: s.help?.slip !== false },
    applicant: { given: a.given ?? '', family: a.family ?? '', background: a.background ?? 'mechanic', shipName: a.shipName ?? '', shipClass: TRADE_CLASSES.includes(a.shipClass as TradeClass) ? a.shipClass! : 'dray' },
  };
}

/**
 * Is this form the preset's (apart from the seed and the applicant's names)? A changed form is custom (SPEC 4.5).
 * Skipping the slip changes no number, so it doesn't make a run custom.
 */
/**
 * The form exactly as printed (SPEC 4.5): nothing filled in, every line the Free and Clear preset's. The sector
 * reference is the form's serial and doesn't count. Only such a form can be signed from the top (the quick start).
 */
export function asPrinted(s: Setup): boolean {
  const p = presetSetup(s.seed);
  const w = withHelp(s);
  const lines = (x: Setup) => JSON.stringify([x.applicant, x.sector, x.mode, x.terms, x.trouble, x.help, x.again, x.tales ?? []]);
  return lines(w) === lines(p);
}

export function isPreset(s: Setup): boolean {
  const w = withHelp(s);
  const p = w.mode === 'openSky' ? openSkySetup(s.seed) : presetSetup(s.seed);
  const t = w.terms;
  return setupCode(s) === setupCode(p) && s.applicant.background === p.applicant.background && t.credit === p.terms.credit && t.rates === p.terms.rates && t.mortgage === p.terms.mortgage && w.trouble.pirates === p.trouble.pirates;
}

/**
 * Is a form no gentler than a preset (SPEC 4.5, 16.2)? Its numbers are the preset's or harder: kind rates are
 * gentler; a crushing mortgage, no further credit, hard rates, many pirates are not. Unlocks are earned on these.
 */
export function noGentler(s: Setup): boolean {
  return withHelp(s).terms.rates !== 'kind';
}
