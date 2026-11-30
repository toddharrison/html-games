// The setup form (SPEC 4.5): the lender's application, as data. A mode is a preset that fills it in; the
// sector part is an input to generation, so the same seed and form give the same sector. The form's
// choices are saved in GameState and shown as a short code beside the seed.

import { BACKGROUNDS } from '../content/start.ts';
import type { SectorForm } from './sector/types.ts';

export type Background = keyof typeof BACKGROUNDS;

export interface Setup {
  seed: string;
  applicant: {
    /** Blank: the sector names the captain, in the start port's tongue. */
    name: string;
    background: Background;
    /** Blank: she keeps the name she has. */
    shipName: string;
    shipClass: 'dray' | 'whippet' | 'bullock';
  };
  sector: SectorForm;
  /**
   * SPEC 4.5's Terms part, as far as it is built: further credit (new debt, SPEC 7.3) on or off, and the other
   * creditors' rates (a multiplier, content/credit.ts CREDIT.rates).
   */
  terms: { credit: boolean; rates: 'kind' | 'usual' | 'hard' };
  /** SPEC 4.5's Help part: the shipper's slip with the first job (SPEC 18.6), or skip it. Not part of the code. */
  help: { slip: boolean };
}

/** The Free and Clear preset (SPEC 4.4): every line as tested. */
export function presetSetup(seed: string): Setup {
  return {
    seed,
    applicant: { name: '', background: 'mechanic', shipName: '', shipClass: 'dray' },
    sector: { size: 'standard', settled: 'standard', years: 200, temper: 'mixed', start: 'asLeft' },
    terms: { credit: true, rates: 'usual' },
    help: { slip: true },
  };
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

/** A form as saved before it had a Help or a Terms part: the slip on, the usual terms (SPEC 4.5). */
export function withHelp(s: Setup): Setup {
  const terms = { credit: s.terms?.credit !== false, rates: TERMS_OPTIONS.rates.includes(s.terms?.rates as 'usual') ? s.terms!.rates : 'usual' };
  return { ...s, terms, help: { slip: s.help?.slip !== false }, applicant: { ...s.applicant, shipClass: s.applicant?.shipClass ?? 'dray' } };
}

/**
 * Is this form the preset's (apart from the seed and the applicant's names)? A changed form is custom (SPEC 4.5).
 * Skipping the slip changes no number, so it doesn't make a run custom.
 */
export function isPreset(s: Setup): boolean {
  const p = presetSetup(s.seed);
  const t = withHelp(s).terms;
  return setupCode(s) === setupCode(p) && s.applicant.background === p.applicant.background && t.credit === p.terms.credit && t.rates === p.terms.rates;
}
