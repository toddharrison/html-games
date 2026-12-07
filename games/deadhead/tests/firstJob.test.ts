// The first job (SPEC 4.5, 7.1, 9.5, 18.6): a set contract signed with the papers, to a port chosen for its work
// (in reach on the first tank, a job board), its cargo signed for ashore there; the shipper's slip, ticked by
// what the sim sees; put away and taken out; skipped by the form, keeping the contract.

import { describe, expect, it } from 'vitest';
import { handed } from '../src/sim/mail.ts';
import { FIRST_JOB, FIRST_MAIL, POST_STEPS, SLIP_STEPS } from '../src/content/tutorial.ts';
import { FREIGHT_PER_TON_DAY, MORTGAGE } from '../src/content/terms.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { estimate, routeBetween } from '../src/sim/course.ts';
import { chooseFirstPort, nextPostStep, nextStep, postStepDone } from '../src/sim/firstJob.ts';
import { CAPTAIN, SCHEMA, newGame } from '../src/sim/newGame.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { step } from '../src/sim/step.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';
import { goAshore, settleBerth } from './helpers.ts';
import { fixture } from '../src/sim/deck.ts';
import { getPlan } from '../src/sim/plans.ts';
import { stationSpot } from '../src/sim/tasks.ts';
import { hintFor, itemHinted, postHintFor } from '../src/ui/hints.ts';
import { clickFor } from '../src/ui/targets.ts';

describe('the first contract (SPEC 4.5, 7.1)', () => {
  it('is signed with the papers: aboard at the start, its cargo in the hold, the slip out', () => {
    const s = newGame('first-1');
    const f = s.first!;
    expect(SCHEMA).toBe(28);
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
    for (const k of ['helm', 'plot', 'castOff', 'fault', 'dock', 'customs', 'handOver'] as const) expect(done(k), k).toBe(true);
    expect(done('bill')).toBe(false);
    expect(nextStep(s)).toBe('bill');
    // Reading the board is a command.
    expect(applyCommand(s, { c: 'readBoard' })).toBe(true);
    expect(applyCommand(s, { c: 'readBoard' })).toBe(false);
    expect(done('board')).toBe(true);
    const h = s.hall[0]!;
    expect(applyCommand(s, { c: 'hire', hand: h.id, terms: 'wage' })).toBe(true);
    step(s);
    expect(done('hire')).toBe(true);
    expect(s.log.filter((l) => l.key === 'log.slipTick').length).toBe(9);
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

  it('is gone for good once the bin is emptied with it in: no slip, nothing to tick', () => {
    const s = newGame('slip-6');
    expect(applyCommand(s, { c: 'slip', away: true, gone: true })).toBe(true);
    expect(s.first!.slip).toBeNull();
    expect(nextStep(s)).toBeNull();
    expect(applyCommand(s, { c: 'slip', away: false })).toBe(false);
  });

  it('opening the job board at any port is enough to tick it (the user, 2026-12-05)', () => {
    const s = newGame('slip-4');
    goAshore(s);
    expect(applyCommand(s, { c: 'readBoard' })).toBe(true);
    expect(s.first!.slip!.done[SLIP_STEPS.indexOf('board')]).toBe(true);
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
    // Customs first (SPEC 13.4): a new master's first cargo is looked at, and the slip waits on it.
    expect(q.law.inspection).toMatchObject({ stage: 'declare', check: true });
    expect(hintFor(q, plan)).toMatchObject({ step: 'customs', control: 'declare' });
    settleBerth(q);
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

describe('the postmaster\'s note (SPEC 18.6, 7.6)', () => {
  const plan = getPlan('dray');
  /** A start whose first job runs between two post offices in reach. */
  const withNote = () => {
    for (let i = 1; i < 40; i++) {
      const s = newGame(`post-note-${i}`);
      if (s.first?.post) return s;
    }
    throw new Error('no seed with a postmaster\'s note');
  };

  it('comes with the slip where both ends have a post office: sacks set aside in the pigeonhole, none in the hold', () => {
    const s = withNote();
    const f = s.first!;
    expect(f.post).toEqual({ done: POST_STEPS.map(() => false), away: false, job: -1, to: -1 });
    expect(s.ship.mail).toEqual([]);
    expect(s.mail.find((h) => h.from === f.job.from && h.to === f.job.to)!.n).toBeGreaterThanOrEqual(FIRST_MAIL.sacks);
    // Skipped on the form: no note, and nothing set aside on its account.
    const setup = presetSetup(s.setup.seed);
    setup.help.slip = false;
    expect(newGame(setup).first!.post).toBeNull();
  });

  it('is optional: casting off without the mail costs nothing, and the slip is ticked as before', () => {
    const p = playFirstFlight(withNote().setup.seed, { helm: true, repair: true });
    const s = p.state;
    if (!s.first!.post) return;
    expect(nextPostStep(s)).toBe('counter');
    expect(s.first!.handed).toBe(true);
    expect(s.tally.failed).toBe(0);
  });

  it('ticks the pigeonholes read, the sacks taken, and the sacks handed over at the first job\'s port', () => {
    const s = withNote();
    const f = s.first!;
    expect(applyCommand(s, { c: 'readPost' })).toBe(false);
    goAshore(s);
    expect(applyCommand(s, { c: 'readPost' })).toBe(true);
    expect(applyCommand(s, { c: 'readPost' })).toBe(false);
    expect(nextPostStep(s)).toBe('take');
    // What the clerk hands a stranger (SPEC 7.6): a share of the pile.
    const n = handed(s, f.job.from, f.job.to);
    expect(n).toBeGreaterThan(0);
    expect(applyCommand(s, { c: 'mail', to: f.job.to, n })).toBe(true);
    step(s);
    expect(postStepDone(s, 'take')).toBe(true);
    expect(s.first!.post!.to).toBe(f.job.to);
    expect(nextPostStep(s)).toBe('deliver');
    // Flown there and docked: the sacks go ashore with the cargo.
    const mailJob = s.first!.post!.job;
    s.contracts = s.contracts.filter((j) => j.id !== mailJob);
    s.ship.mail = [];
    s.ship.docked = f.job.to;
    step(s);
    expect(postStepDone(s, 'deliver')).toBe(true);
    expect(nextPostStep(s)).toBeNull();
    expect(s.log.map((l) => l.key)).toContain('log.postDone');
  });

  it('can be put away, and binned for good', () => {
    const s = withNote();
    expect(applyCommand(s, { c: 'postNote', away: true })).toBe(true);
    expect(applyCommand(s, { c: 'postNote', away: true })).toBe(false);
    expect(applyCommand(s, { c: 'postNote', away: false })).toBe(true);
    expect(applyCommand(s, { c: 'postNote', away: true, gone: true })).toBe(true);
    expect(s.first!.post).toBeNull();
    expect(nextPostStep(s)).toBeNull();
  });

  it('points at the airlock and the post office tab while docked at a post office, Lapse under way, nothing elsewhere', () => {
    const s = withNote();
    const h = postHintFor(s, plan)!;
    expect(h.step).toBe('counter');
    expect(h.control).toBe('post');
    expect(h.fixtures.map((id) => fixture(plan, id)!.kind)).toEqual(['lock']);
    goAshore(s);
    expect(postHintFor(s, plan)!.fixtures).toEqual([]);
    applyCommand(s, { c: 'postNote', away: true });
    expect(postHintFor(s, plan)).toBeNull();
  });
});
