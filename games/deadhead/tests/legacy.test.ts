// M5b: Open Sky (SPEC 4.4, 7.3), the legacy record and its unlocks (SPEC 16.1, 16.2), and starting again in the
// same sector years later or a fresh one (SPEC 16.3, 16.4).

import { describe, expect, it } from 'vitest';
import { applyCommand } from '../src/sim/commands.ts';
import { payday } from '../src/sim/debt.ts';
import { collectorsAtBerth } from '../src/sim/collectors.ts';
import { emptyLegacy, legacyOf, rollForward, unlocksOf, withRun } from '../src/sim/legacy.ts';
import { newGame } from '../src/sim/newGame.ts';
import { openSkySetup, presetSetup } from '../src/sim/setup.ts';
import { hashValue } from '../src/sim/hash.ts';
import { tellStory } from '../src/sim/stories.ts';
import { meet } from '../src/sim/trust.ts';
import { MORTGAGE } from '../src/content/terms.ts';
import { DAY } from '../src/content/tuning.ts';
import { KEPT_RUNS } from '../src/content/legacy.ts';
import { TEXT } from '../src/content/text/text.ts';
import { tell } from '../src/sim/sector/tell.ts';
import { epitaph } from '../src/sim/epitaph.ts';
import { goAshore } from './helpers.ts';

/** A run brought to an ending by hand (a test's shortcut), at day `days`. */
function ended(seed: string, kind: 'free' | 'repossessed' | 'sentenced' | 'dead', days = 400) {
  const s = newGame(seed);
  s.time = days * DAY;
  s.ending = { kind, t: s.time, flyOn: false, ...(kind === 'dead' ? { by: 'vacuum' } : {}) };
  if (kind === 'free') s.debt.principal = 0;
  return s;
}

describe('Open Sky (SPEC 4.4)', () => {
  it('half the price at 0.5%, 1,000 a month', () => {
    const f = newGame(presetSetup('sky-1'));
    const o = newGame(openSkySetup('sky-1'));
    expect(o.debt.principal).toBe(Math.floor((f.debt.principal * MORTGAGE.openSky.pricePercent) / 100));
    o.time = 31 * DAY;
    payday(o);
    expect(o.debt.due).toBe(MORTGAGE.openSky.minimum);
  });

  it('missed payments bring the lien and the lender\'s collectors at its berths, never repossession', () => {
    const s = newGame(openSkySetup('sky-1'));
    for (let m = 1; m <= 5; m++) {
      s.time = (m * 30 + 1) * DAY;
      payday(s);
    }
    expect(s.debt.missed).toBeGreaterThanOrEqual(MORTGAGE.repossessAt);
    expect(s.ending).toBeNull();
    expect(s.debt.lien).toBe(true);
    // Docked in the lender's home system, its people wait at the berth.
    const base = s.sector.orgs[s.debt.lender]!.base;
    s.ship.docked = base;
    collectorsAtBerth(s);
    expect(s.law.collector?.loan).toBe(-1);
    const due = s.debt.due;
    s.money = 1e6;
    expect(applyCommand(s, { c: 'collector', answer: 'pay' })).toBe(true);
    expect(s.debt.due).toBeLessThan(due);
  });

  it('paying it off is no win: she flies on', () => {
    const s = newGame(openSkySetup('sky-1'));
    goAshore(s);
    s.money = s.debt.principal + 10000;
    expect(applyCommand(s, { c: 'pay', amount: s.debt.principal })).toBe(true);
    expect(s.debt.principal).toBe(0);
    expect(s.ending).toBeNull();
  });
});

describe('the legacy record (SPEC 16.1, 16.2)', () => {
  it('a run\'s line, its fate, and what rolling it on needs', () => {
    const s = ended('leg-1', 'repossessed');
    const { run, carry } = legacyOf(s);
    expect(run.ending).toBe('repossessed');
    expect(run.fate).toBe('repossessed');
    expect(run.captain.length).toBeGreaterThan(0);
    expect(run.ship).toBe(s.ship.name);
    // The register and the file count her days alike (the first day counts).
    expect(epitaph(s)[0]!.slots!.days).toBe(run.days);
    expect(carry.ship).toBe(s.ship.note);
    expect(carry.contacts.length).toBe(1);
  });

  it('keeps ten, newest first, a run once, and every unlock earned', () => {
    let l = emptyLegacy();
    for (let i = 0; i < 12; i++) {
      const s = ended(`leg-${i % 3}`, i === 4 ? 'free' : 'dead', 100 + i);
      const { run, carry } = legacyOf(s);
      run.id = `run-${i}`;
      l = withRun(l, run, carry, s.sector);
    }
    expect(l.runs.length).toBe(KEPT_RUNS);
    expect(l.runs[0]!.id).toBe('run-11');
    expect(l.unlocks).toContain('class.bullock');
    expect(l.unlocks).toContain('terms.crushing');
  });

  it('unlocks are earned by what a run did, on a form no gentler than a preset', () => {
    const s = ended('leg-1', 'dead', 400);
    s.tally.salvaged = 3;
    expect(unlocksOf(s)).toEqual(['bg.drifter', 'bg.salvor']);
    s.setup.terms.rates = 'kind';
    expect(unlocksOf(s)).toEqual([]);
    for (const k of ['bg.drifter', 'bg.lawyer', 'bg.salvor', 'class.bullock', 'terms.crushing', 'trouble.many']) {
      expect(TEXT[`unlock.${k}`], k).toBeDefined();
      expect(TEXT[`unlock.${k}.how`], k).toBeDefined();
    }
  });
});

describe('starting again (SPEC 16.3, 16.4)', () => {
  it('the same sector, years later: the run in its chronicle, her ship where her fate left her, the same for the same seed', () => {
    const s = ended('leg-1', 'repossessed', 300);
    const { carry } = legacyOf(s);
    const a = rollForward(s.sector, carry, 'again-1');
    const b = rollForward(s.sector, carry, 'again-1');
    expect(hashValue(a)).toBe(hashValue(b));
    expect(a.year - s.sector.year).toBeGreaterThanOrEqual(10);
    expect(a.year - s.sector.year).toBeLessThanOrEqual(30);
    const e = a.chronicle.find((x) => x.kind === 'captain.repossessed')!;
    expect(e).toBeDefined();
    expect(tell(a, e)).toContain(s.ship.name);
    expect(a.ships[carry.ship]!.owners.some((o) => o.ref === `#o${carry.lender}`)).toBe(true);
    expect(a.remembered?.ship).toBe(carry.ship);
    // The last captain, if alive, has left the trade: no contact of the next.
    if (a.people[carry.captain]!.died < 0) expect(a.people[carry.captain]!.trade).toBe('retired');
    // A run starts in it.
    const next = newGame({ ...presetSetup('again-1'), again: 'same' }, a);
    expect(next.sector.year).toBe(a.year);
    expect(next.ship.docked).not.toBeNull();
  }, 30000);

  it('a death aboard is written in; a derelict is a wreck where she was lost', () => {
    const s = ended('leg-2', 'dead', 200);
    s.deaths.push({ note: s.people[0]!.note, role: 'captain', t: s.time, place: -1, cause: 'vacuum', crew: null });
    s.flight = { from: s.ship.docked!, to: s.first!.job.to, done: 1, need: 10, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
    const { carry } = legacyOf(s);
    expect(carry.fate).toBe('derelict');
    const a = rollForward(s.sector, carry, 'again-2');
    expect(a.people[carry.captain]!.died).toBeGreaterThanOrEqual(0);
    expect(a.ships[carry.ship]!.lost).toBeGreaterThanOrEqual(0);
    expect(a.ships[carry.ship]!.wreck?.system).toBe(carry.system);
  }, 30000);

  it('years on, a hull kept as she was sold keeps only her drawing', () => {
    const s = ended('leg-1', 'repossessed', 300);
    const other = s.sector.ships.find((x) => x.id !== s.ship.note && x.lost < 0)!;
    other.kept = { components: s.ship.components, finds: [], compartments: [{ tons: 2, grade: 2 }] };
    const a = rollForward(s.sector, legacyOf(s).carry, 'again-1');
    expect(a.ships[other.id]!.kept).toBeUndefined();
  }, 30000);

  it('a fresh sector tells tales of the captains before', () => {
    const setup = { ...presetSetup('fresh-1'), tales: [{ captain: 'Ora Velt', ship: 'Long Odds', ending: 'free', years: 3 }] };
    const s = newGame(setup);
    let told = false;
    for (let i = 0; i < 40 && !told; i++) told = tellStory(s, '', s.ship.docked!)?.entry === -1;
    expect(told).toBe(true);
  });

  it('those who remember the old ship meet her new captain warmer', () => {
    const s = newGame('leg-3');
    const note = s.sector.people.find((p) => p.died < 0 && p.trade === 'merchant' && s.sector.ports.some((x) => x.place === p.home))!.id;
    s.sector.remembered = { ship: s.ship.note, contacts: [{ note, trust: 70, burned: false }] };
    expect(meet(s, note, 'bar')!.trust).toBe(20);
  });
});
