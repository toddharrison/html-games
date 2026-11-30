// The first job (SPEC 4.5, 7.1, 9.5, 18.6): a set contract signed with the papers, to a port chosen for its work
// (in reach on the first tank, a job board), its cargo signed for ashore there; the shipper's slip, ticked by
// what the sim sees; put away and taken out; skipped by the form, keeping the contract.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIRST_JOB, SLIP_STEPS } from '../src/content/tutorial.ts';
import { FREIGHT_PER_TON_DAY, MORTGAGE } from '../src/content/terms.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { estimate, routeBetween } from '../src/sim/course.ts';
import { chooseFirstPort, nextStep } from '../src/sim/firstJob.ts';
import { CAPTAIN, SCHEMA, newGame } from '../src/sim/newGame.ts';
import { DEFAULT_FORM, beginGeneration, stepGeneration } from '../src/sim/sector/generate.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { step } from '../src/sim/step.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';
import { goAshore } from './helpers.ts';
import { fixture } from '../src/sim/deck.ts';
import { getPlan } from '../src/sim/plans.ts';
import { stationSpot } from '../src/sim/tasks.ts';
import { hintFor, itemHinted } from '../src/ui/hints.ts';
import { clickFor } from '../src/ui/targets.ts';

/** A short history with a start (or null if it reached none), and a run begun in it. */
function shortRun(seed: string, form: SectorForm) {
  const g = beginGeneration(seed, form, { relaxed: true, attempts: 1 });
  while (!stepGeneration(g, 50));
  if (!g.w.s.start) return null;
  const setup = presetSetup(seed);
  setup.sector = form;
  return newGame(setup, g.w.s);
}

describe('the first contract (SPEC 4.5, 7.1)', () => {
  it('is signed with the papers: aboard at the start, its cargo in the hold, the slip out', () => {
    const s = newGame('first-1');
    const f = s.first!;
    expect(SCHEMA).toBe(7);
    expect(s.contracts).toEqual([f.job]);
    expect(f.job.from).toBe(s.ship.docked);
    expect(f.handed).toBe(false);
    if (f.job.kind === 'haul') expect(s.ship.cargo).toEqual([{ good: f.job.good, tons: FIRST_JOB.tons, job: f.job.id, cost: 0 }]);
    expect(f.slip).toEqual({ done: SLIP_STEPS.map(() => false), away: false });
    expect(s.log.map((l) => l.key)).toContain(f.job.kind === 'haul' ? 'log.firstJob' : 'log.firstPacket');
    // The board's slips are ordinary jobs: the set contract isn't one of them.
    expect(s.board.some((j) => j.id === f.job.id)).toBe(false);
  });

  it('pays a set fee on top of the freight: about half the first bill or more', () => {
    for (const seed of ['first-1', 'first-2', 'first-3']) {
      const s = newGame(seed);
      const j = s.first!.job;
      const days = Math.max(1, Math.ceil(routeBetween(s.sector, j.from, j.to)!.hours / 24));
      expect(j.pay).toBe(FREIGHT_PER_TON_DAY * j.tons * days + FIRST_JOB.fee);
      expect(j.pay * 2).toBeGreaterThanOrEqual(MORTGAGE.minimum);
    }
  });

  it('goes to the busiest board in reach within two days, a desk breaking ties', () => {
    const s = newGame('first-2');
    const j = s.first!.job;
    const pick = chooseFirstPort(s, j.from, FIRST_JOB.tons)!;
    expect(pick.to).toBe(j.to);
    const port = s.sector.ports.find((p) => p.place === j.to)!;
    for (const p of s.sector.ports) {
      if (p.place === j.from) continue;
      const r = routeBetween(s.sector, j.from, p.place);
      const e = r && estimate(s, j.from, p.place, 'cruise', FIRST_JOB.tons);
      if (!r || !e || e.fuel + FIRST_JOB.fuelLeft > e.fuelAboard) continue;
      if (s.first!.rule === 'work' && r.hours <= FIRST_JOB.nearDays * 24) expect(p.size).toBeLessThanOrEqual(port.size);
    }
  });

  it('property: every start gets a destination in reach on the first tank with a job board', { timeout: 60000 }, () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), fc.constantFrom('small', 'standard', 'large'), fc.constantFrom('peaceful', 'mixed', 'warTorn'), (n, size, temper) => {
        const s = shortRun(`fj-${n}`, { ...DEFAULT_FORM, years: 40, size, temper } as SectorForm);
        if (!s) return true;
        const f = s.first;
        expect(f).not.toBeNull();
        expect(['work', 'far']).toContain(f!.rule);
        const j = f!.job;
        expect(s.sector.ports.find((p) => p.place === j.to)!.size).toBeGreaterThanOrEqual(FIRST_JOB.boardSize);
        const e = estimate(s, j.from, j.to, 'cruise')!;
        expect(e.fuel + FIRST_JOB.fuelLeft).toBeLessThanOrEqual(e.fuelAboard);
        return true;
      }),
      { numRuns: 40 },
    );
  });

  it('is signed for ashore at its port, not at the berth', () => {
    const p = playFirstFlight('first-3', { helm: true, repair: true, ashore: false });
    const s = p.state;
    const j = s.first!.job;
    expect(s.ship.docked).toBe(j.to);
    expect(s.first!.handed).toBe(false);
    expect(s.contracts.map((x) => x.id)).toEqual([j.id]);
    const money = s.money;
    goAshore(s);
    step(s);
    expect(s.first!.handed).toBe(true);
    expect(s.contracts).toEqual([]);
    expect(s.ship.cargo).toEqual([]);
    expect(s.money - money).toBe(j.pay);
    expect(s.log.map((l) => l.key)).toContain('log.deliver');
  });
});

describe('the shipper\'s slip (SPEC 18.6)', () => {
  it('ticks every step as the sim sees it done, through the first flight to a hand signed on', () => {
    const p = playFirstFlight('slip-1', { helm: true, repair: true });
    const s = p.state;
    const slip = s.first!.slip!;
    const done = (k: (typeof SLIP_STEPS)[number]) => slip.done[SLIP_STEPS.indexOf(k)];
    // The golden-style flight sets no watch bill: that line waits.
    for (const k of ['helm', 'plot', 'castOff', 'fault', 'dock', 'handOver'] as const) expect(done(k), k).toBe(true);
    expect(done('bill')).toBe(false);
    expect(nextStep(s)).toBe('bill');
    // Reading the board is a command, after the cargo is handed over.
    expect(applyCommand(s, { c: 'readBoard' })).toBe(true);
    expect(applyCommand(s, { c: 'readBoard' })).toBe(false);
    expect(done('board')).toBe(true);
    const h = s.hall[0]!;
    expect(applyCommand(s, { c: 'hire', hand: h.id, terms: 'wage' })).toBe(true);
    step(s);
    expect(done('hire')).toBe(true);
    expect(s.log.filter((l) => l.key === 'log.slipTick').length).toBe(8);
  });

  it('ticks the watch bill once a plan is set under way', () => {
    const s = newGame('slip-2');
    const to = s.first!.job.to;
    expect(nextStep(s)).toBe('helm');
    expect(applyCommand(s, { c: 'plot', to, burn: 'cruise' })).toBe(true);
    step(s);
    expect(nextStep(s)).toBe('helm');
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to })).toBe(true);
    while (!s.flight) step(s);
    step(s);
    // Cast off as she leaves the berth: the watch bill comes up then, and is next.
    expect(nextStep(s)).toBe('bill');
    expect(applyCommand(s, { c: 'plan', blocks: [{ act: 'helm', hours: 4 }] })).toBe(true);
    step(s);
    expect(s.first!.slip!.done.slice(0, 4)).toEqual([true, true, true, true]);
  });

  it('can be put away and taken out again', () => {
    const s = newGame('slip-3');
    expect(applyCommand(s, { c: 'slip', away: false })).toBe(false);
    expect(applyCommand(s, { c: 'slip', away: true })).toBe(true);
    expect(s.first!.slip!.away).toBe(true);
    expect(applyCommand(s, { c: 'slip', away: false })).toBe(true);
    expect(s.first!.slip!.away).toBe(false);
  });

  it('the board isn\'t read before the cargo is handed over', () => {
    const s = newGame('slip-4');
    goAshore(s);
    expect(applyCommand(s, { c: 'readBoard' })).toBe(false);
  });

  it('skipped on the form: the same contract, no slip, nothing to tick', () => {
    const on = newGame('slip-5');
    const setup = presetSetup('slip-5');
    setup.help.slip = false;
    const off = newGame(setup);
    expect(off.first!.job).toEqual(on.first!.job);
    expect(off.first!.slip).toBeNull();
    expect(nextStep(off)).toBeNull();
    expect(applyCommand(off, { c: 'slip', away: true })).toBe(false);
    // A form saved before the Help line had one keeps the slip.
    const old = presetSetup('slip-5') as Partial<ReturnType<typeof presetSetup>>;
    delete old.help;
    expect(newGame(old as ReturnType<typeof presetSetup>).first!.slip).not.toBeNull();
  });
});

describe('the slip\'s hints (SPEC 18.6)', () => {
  const plan = getPlan('dray');
  it('ring the helm first and mark Take the helm; nothing once the slip is put away', () => {
    const s = newGame('hint-1');
    const h = hintFor(s, plan)!;
    expect(h.step).toBe('helm');
    expect(h.fixtures.map((id) => fixture(plan, id)!.kind)).toEqual(['helm']);
    const helm = plan.fixtures.find((f) => f.kind === 'helm')!;
    const menu = clickFor(s, plan, { kind: 'fixture', id: helm.id, at: stationSpot(plan, helm.id)! });
    const items = menu && 'menu' in menu ? menu.menu : [];
    expect(items.filter((i) => itemHinted(s, plan, h, i)).map((i) => i.label)).toEqual(['Take the helm']);
    applyCommand(s, { c: 'slip', away: true });
    expect(hintFor(s, plan)).toBeNull();
  });

  it('point at the part at fault once it breaks, and the airlock at the far end', () => {
    const p = playFirstFlight('hint-2', { helm: true, repair: false });
    const s = p.state;
    // The watch bill was never set: the hint waits on it, and the fault's line comes after.
    s.first!.slip!.done[SLIP_STEPS.indexOf('bill')] = true;
    const h = hintFor(s, plan)!;
    expect(h.step).toBe('fault');
    expect(h.fixtures.map((id) => fixture(plan, id)!.component)).toEqual(['drive']);
    const q = playFirstFlight('hint-3', { helm: true, repair: true, ashore: false }).state;
    q.first!.slip!.done[SLIP_STEPS.indexOf('bill')] = true;
    step(q);
    expect(hintFor(q, plan)).toMatchObject({ step: 'handOver', control: 'ashore' });
    expect(hintFor(q, plan)!.fixtures.map((id) => fixture(plan, id)!.kind)).toEqual(['lock']);
  });

  it('the desk offers the slip back when it is put away', () => {
    const s = newGame('hint-4');
    const desk = plan.fixtures.find((f) => f.kind === 'desk')!;
    const at = { kind: 'fixture' as const, id: desk.id, at: stationSpot(plan, desk.id)! };
    const labels = () => {
      const m = clickFor(s, plan, at);
      return m && 'menu' in m ? m.menu.map((i) => i.open) : [];
    };
    expect(labels()).not.toContain('slip');
    applyCommand(s, { c: 'slip', away: true });
    expect(labels()).toContain('slip');
  });
});
