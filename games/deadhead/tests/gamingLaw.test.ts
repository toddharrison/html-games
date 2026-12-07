// The law on the card tables (SPEC 5.3, 7.7): every government has one from its founding, the history shuts and
// opens the tables for causes, it rolls nothing (so the rest of the history is as it would have been), and a
// month's politics in play may turn it over.

import { afterEach, describe, expect, it } from 'vitest';
import { MONTHLY, POLITICS, POLITY_KINDS } from '../src/content/sector.ts';
import { DAY, DAYS_PER_MONTH } from '../src/content/tuning.ts';
import { gamingBanned } from '../src/sim/law.ts';
import { forgetGames, newGame } from '../src/sim/newGame.ts';
import { generateSector } from '../src/sim/sector/generate.ts';
import { monthStep } from '../src/sim/sector/month.ts';
import { tell } from '../src/sim/sector/tell.ts';
import type { Entry, Sector } from '../src/sim/sector/types.ts';
import { checkSector } from './sectorChecks.ts';
import { PINS } from '../src/tools/pins.ts';

const SEEDS = [PINS.scene, PINS.banned, 'bot-3', 'bot-5', 'bot-9'];
const WAS = JSON.stringify(POLITICS.gaming);
afterEach(() => {
  Object.assign(POLITICS.gaming, JSON.parse(WAS));
});

const tables = (sec: Sector, polity: number): Entry[] => sec.chronicle.filter((e) => e.kind.startsWith('law.gaming.') && e.refs.includes(`#g${polity}`));
const shuts = (e: Entry) => e.kind === 'law.gaming.temperance' || e.kind === 'law.gaming.piety' || e.kind === 'law.gaming.afterRising';

describe('the law on the card tables (SPEC 5.3, 7.7)', () => {
  it('every government has one from its founding: congregations and juntas shut the tables, the rest leave them be', () => {
    for (const seed of SEEDS) {
      const sec = newGame(seed).sector;
      for (const g of sec.polities) {
        const law = g.laws.find((l) => l.subject === 'gaming')!;
        expect(law, `${seed} polity ${g.id}`).toBeTruthy();
        const changes = tables(sec, g.id);
        // Never touched: as its kind founded it, for the reason it was founded.
        if (!changes.length) {
          expect(law.status).toBe(POLITY_KINDS[g.kind]!.gaming);
          expect(law.entry).toBe(g.entry);
        } else {
          const last = changes[changes.length - 1]!;
          expect(law.entry).toBe(last.id);
          expect(law.status).toBe(shuts(last) ? 'banned' : 'legal');
        }
      }
    }
    expect(POLITY_KINDS.congregation!.gaming).toBe('banned');
    expect(POLITY_KINDS.junta!.gaming).toBe('banned');
    expect(POLITY_KINDS.league!.gaming).toBe('legal');
  }, 60000);

  it('the history shuts and opens them for causes, turn about, and a law stands its years', () => {
    let shut = 0;
    let opened = 0;
    for (const seed of SEEDS) {
      const sec = newGame(seed).sector;
      expect(checkSector(sec)).toEqual([]);
      for (const g of sec.polities) {
        let since = g.founded;
        let banned = POLITY_KINDS[g.kind]!.gaming === 'banned';
        for (const e of tables(sec, g.id)) {
          // Each cites what it came of, and can be told.
          expect(e.causes.length).toBeGreaterThan(0);
          for (const c of e.causes) expect(c).toBeLessThan(e.id);
          expect(tell(sec, e)).not.toMatch(/[{}#@]/);
          expect(e.year - since).toBeGreaterThanOrEqual(POLITICS.gaming.years);
          expect(shuts(e)).toBe(!banned);
          banned = !banned;
          since = e.year;
          if (banned) shut++;
          else opened++;
        }
      }
    }
    expect(shut).toBeGreaterThan(0);
    expect(opened).toBeGreaterThan(0);
  });

  it('rolls nothing: without it the same history is made, entry for entry', { timeout: 30_000 }, () => {
    const seed = 'tour-361';
    const withIt = generateSector(seed);
    // No law on the tables ever old enough to change.
    POLITICS.gaming.years = 100000;
    const without = generateSector(seed);
    const line = (e: Entry) => `${e.year}/${e.month}/${e.kind}`;
    const made = withIt.chronicle.filter((e) => e.kind.startsWith('law.gaming.'));
    expect(made.length).toBeGreaterThan(0);
    expect(without.chronicle.some((e) => e.kind.startsWith('law.gaming.'))).toBe(false);
    expect(withIt.chronicle.filter((e) => !e.kind.startsWith('law.gaming.')).map(line)).toEqual(without.chronicle.map(line));
    expect(withIt.places.map((p) => `${p.names[p.names.length - 1]!.name}/${p.owner}/${p.abandoned}`)).toEqual(without.places.map((p) => `${p.names[p.names.length - 1]!.name}/${p.owner}/${p.abandoned}`));
    const laws = (sec: Sector) => sec.polities.map((g) => `${g.kind}/${g.fell}/${g.laws.filter((l) => l.subject !== 'gaming').map((l) => l.status).join(',')}`);
    expect(laws(withIt)).toEqual(laws(without));
    expect(withIt.people.length).toBe(without.people.length);
    forgetGames();
  });

  it('in play, a government in debt may let the tables back for the house\'s share', { timeout: 30_000 }, () => {
    // A congregation never opens them for the share (month.ts), so the government is one of the others.
    const s = newGame(PINS.banned);
    const place = s.sector.places.find((p) => gamingBanned(s, p.id) && s.sector.polities[p.owner]!.kind !== 'congregation')!;
    const g = s.sector.polities[place.owner]!;
    const law = g.laws.find((l) => l.subject === 'gaming')!;
    // In debt, and the ban old enough for a month's politics to turn over.
    g.debt = 500;
    g.debtCauses = [g.entry];
    law.since = s.sector.year - MONTHLY.gamingYears;
    const before = s.sector.chronicle.length;
    for (let m = 1; m <= 120 && law.status === 'banned'; m++) {
      s.time = m * DAY * DAYS_PER_MONTH;
      monthStep(s);
      g.debt = 500;
      if (!g.debtCauses.length) g.debtCauses = [g.entry];
    }
    expect(law.status).toBe('legal');
    const e = s.sector.chronicle[law.entry]!;
    expect(e.id).toBeGreaterThanOrEqual(before);
    expect(['law.gaming.revenue', 'law.gaming.repeal']).toContain(e.kind);
    expect(gamingBanned(s, place.id)).toBe(false);
    expect(tell(s.sector, e)).toContain('card tables');
  });
});
