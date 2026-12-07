// The first flight (SPEC 9.5, 8.4-8.6 in outline, 4.3), the first job's: helm or autopilot, one drive fault
// that forces action pace and pauses, the fault's clock, a repair, docking at the far end, the cargo signed for.

import { describe, expect, it } from 'vitest';
import { FAULT, HOUR, MINUTE } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { hashValue } from '../src/sim/hash.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { estimate } from '../src/sim/course.ts';
import { part, points } from '../src/sim/ship.ts';
import { driveThrust } from '../src/sim/upkeep.ts';
import { destinations } from '../src/sim/tasks.ts';
import { replay, step } from '../src/sim/step.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';

describe('the first flight', () => {
  const helm = playFirstFlight('flight-24', { helm: true, repair: true });
  const to = (helm.recorded[2]!.cmd as { to: number }).to;

  it('casts off, has its fault, is repaired, and docks at the far end', () => {
    const s = helm.state;
    expect(s.flight).toBeNull();
    expect(s.ship.docked).toBe(to);
    // A captain who never sleeps drops where they stand after a day awake (SPEC 10.6): that line may come too.
    // The slip's ticks and customs at the far end come between.
    const keys = s.log.map((l) => l.key).filter((k) => !['log.dropped', 'log.noddedOff', 'log.slipTick', 'log.customsClean', 'log.wait', 'log.beastsDue', 'log.beastsHungry', 'log.beastsDocked'].includes(k));
    expect(keys).toEqual(['log.start', 'log.firstJob', 'log.contact.met', 'log.depart', 'log.faultAt', 'log.fetchedSpare', 'log.repaired', 'log.approach', 'log.arrive', 'log.declaration', 'log.complied', 'log.deliver', 'log.deliverySigned']);
    expect(to).toBe(s.first!.job.to);
    expect(s.ship.spares.used).toBe(1);
    expect(s.alerts).toEqual([]);
    // Cast off, docked, customs (the declaration handed over, the inspectors gone), and the receipt (put out, signed).
    expect(s.saveMarks).toBe(7);
  });

  it('takes the route\'s hours at the helm (a little more for the repair), and 10% more on the autopilot', () => {
    // To the arrival: customs at the berth may keep her waiting after (SPEC 13a).
    const hours = (s: typeof helm.state, from: number) => (s.log.find((l) => l.key === 'log.arrive')!.t - from) / HOUR;
    const fresh = newGame('flight-24');
    const start = fresh.time;
    const manned = hours(helm.state, start);
    const auto = hours(playFirstFlight('flight-24', { helm: false, repair: true }).state, start);
    // Undocking and docking take 2 h each (SPEC 4.3); the first job's cargo slows her a little (SPEC 10.2).
    const planned = estimate(fresh, fresh.ship.docked!, to, 'cruise')!.helmDs / HOUR + 4;
    expect(manned).toBeGreaterThan(planned);
    expect(manned).toBeLessThan(planned * 1.04);
    expect(auto / manned).toBeGreaterThan(1.07);
    expect(auto / manned).toBeLessThan(1.12);
  });

  it('replays from its seed and commands to the same state', () => {
    const again = replay('flight-24', helm.recorded, helm.state.tick);
    expect(hashValue(again)).toBe(hashValue(helm.state));
  });

  it('rolls the fault and the repair\'s check on the faults stream; only the job board, the hall, customs at the far end, the day\'s talk, and the sky roll besides', () => {
    const fresh = newGame('flight-24');
    for (const name of STREAMS) {
      // What is going round the sector rolls each day (SPEC 14.2, M5a).
      // And the sector's mail is posted each day (SPEC 7.6, M5+).
      // And the sky's flares and rocks off the hull roll on the hazards stream each hour in a system that has them (SPEC 5.10.5).
      // And the weather rolls each day (SPEC 5.11.2).
      // And a band's raiders roll each day on the fleet stream where there is prey in its waters (SPEC 6.9.7).
      if (name === 'jobs' || name === 'crew' || name === 'rumours' || name === 'mail' || name === 'hazards' || name === 'fleet' || name === 'weather' || name === 'distress') continue;
      // Customs roll once on arrival where a government's authority is (sim/law.ts), else not at all.
      const law = helm.state.sector.places[helm.state.ship.docked!]!.owner >= 0 ? 1 : 0;
      expect(helm.state.rng[name].n, name).toBe(name === 'faults' ? 2 : name === 'law' ? fresh.rng.law.n + law : fresh.rng[name].n);
    }
  });

  it('wears the drive as it runs', () => {
    // The part the first job's fault was on has been repaired, and stands better than it began: the reactor then.
    const id = part(helm.state, 'drive').patches > 0 ? 'reactor' : 'drive';
    expect(part(helm.state, id).condition).toBeLessThan(part(newGame('flight-24'), id).condition);
  });
});

describe('the fault', () => {
  it('comes 30-60% of the way, drops to action pace, and pauses with an alert', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const s = newGame(seed);
      expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! })).toBe(true);
      while (!s.flight) step(s);
      const f = s.flight;
      expect(f.faultAt / f.need).toBeGreaterThanOrEqual(0.3);
      expect(f.faultAt / f.need).toBeLessThanOrEqual(0.6);
      applyCommand(s, { c: 'pace', pace: 'lapse' });
      while (s.alerts.length === 0) step(s);
      expect(s.clock).toMatchObject({ pace: 'action', paused: true });
      expect(s.alerts[0]).toMatchObject({ kind: 'fault', component: 'drive' });
      expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(false);
    }
  }, 30000);

  it('left alone, halves the thrust, wears the drive, then shuts it down after five minutes', () => {
    const p = playFirstFlight('alone-0', { helm: true, repair: false });
    const s = p.state;
    const before = part(s, 'drive').condition;
    expect(driveThrust(s)).toBe(FAULT.thrust);
    for (let i = 0; i < FAULT.shutdownDs; i++) step(s);
    expect(driveThrust(s)).toBe(0);
    // Shut down, she is adrift (SPEC 8.7): the slip comes up.
    expect(s.log.slice(-2).map((l) => l.key)).toEqual(['log.shutdown', 'log.adrift']);
    expect(s.event?.id).toBe('adrift');
    // A point every five minutes of extra wear while it ran (FAULT.wearTenthsPerHour), plus ordinary wear.
    expect(points(before) - points(part(s, 'drive').condition)).toBeGreaterThanOrEqual(1);
    const done = s.flight!.done;
    applyCommand(s, { c: 'choose', choice: 1 });
    for (let i = 0; i < MINUTE; i++) step(s);
    expect(s.flight!.done).toBe(done);
  });

  it('comes only on the first flight', () => {
    const s = playFirstFlight('twice', { helm: true, repair: true }).state;
    // Nothing on the scope (M4b's contacts come from the second trip): this is about faults.
    s.scope.next = 1e15;
    const home = s.sector.start!.port;
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to: home })).toBe(true);
    while (!s.flight) step(s);
    expect(s.flight.faultAt).toBe(-1);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    while (s.flight) step(s);
    expect(s.ship.docked).toBe(home);
    expect(s.alerts).toEqual([]);
  });
});
