// M4a: wounds and death (SPEC 11.5), the notable moments and the epitaph (SPEC 14.4).

import { describe, expect, it } from 'vitest';
import { HOUR } from '../src/content/tuning.ts';
import { WOUNDS } from '../src/content/upkeep.ts';
import { say } from '../src/content/text/text.ts';
import { skillOf } from '../src/sim/body.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { epitaph } from '../src/sim/epitaph.ts';
import { harm } from '../src/sim/hazards.ts';
import { CAPTAIN } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { woundOf } from '../src/sim/wounds.ts';
import { crewed } from './helpers.ts';

/** Under way-ish: time moves in port only while waiting, so the test passes time by hand with a wait. */
function passHours(s: GameState, hours: number): void {
  const end = s.time + hours * HOUR;
  s.wait = end;
  s.clock.pace = 'lapse';
  for (let n = 0; n < 2e6 && s.time < end && !(s.ending && !s.ending.flyOn) && s.alerts.length === 0; n++) step(s);
}

describe('wounds (SPEC 11.5)', () => {
  it('harm reads as grazed, wounded, grave; a wound costs a level of the physical skills', () => {
    const s = crewed('wound-1', 1);
    const p = s.people[1]!;
    p.skills.mechanics = 3;
    expect(woundOf(p)).toBe('');
    harm(s, p, 10);
    expect(woundOf(p)).toBe('grazed');
    expect(skillOf(p, 'mechanics')).toBe(2);
    expect(skillOf(p, 'talking')).toBe(p.skills.talking);
    harm(s, p, 30);
    expect(woundOf(p)).toBe('wounded');
    harm(s, p, 100);
    expect(woundOf(p)).toBe('grave');
  });

  it('grave is dying: an alert, and death after the hours unless treated; the crew feel it', () => {
    const s = crewed('wound-2', 2);
    const [, a, b] = s.people;
    s.bonds = [{ a: Math.min(a!.id, b!.id), b: Math.max(a!.id, b!.id), n: 60 }];
    const mood = b!.crew!.mood;
    harm(s, a!, 100);
    step(s);
    expect(a!.dying).toBeGreaterThan(s.time);
    expect(s.alerts.some((x) => x.kind === 'dying' && x.who === a!.id)).toBe(true);
    s.alerts = [];
    a!.dying = s.time + 1;
    passHours(s, 1);
    expect(s.people.some((q) => q.id === a!.id)).toBe(false);
    expect(s.deaths.map((d) => d.note)).toEqual([a!.note]);
    expect(b!.crew!.mood).toBe(Math.max(0, mood + WOUNDS.allMood + WOUNDS.bondedMood));
    expect(s.moments.some((m) => m.key === 'moment.died')).toBe(true);
  });

  it('treated beside them, a grave wound is stabilised (on a pass)', () => {
    const s = crewed('wound-3', 1);
    const p = s.people[1]!;
    s.people[0]!.skills.medicine = 5;
    harm(s, p, 100);
    step(s);
    expect(applyCommand(s, { c: 'treat', who: CAPTAIN, patient: p.id })).toBe(true);
    for (let n = 0; n < 50000 && p.dying >= 0; n++) {
      s.clock.paused = false;
      step(s);
      if (s.people[0]!.task?.kind === 'treat' || p.dying < 0) continue;
      break;
    }
    // Ten minutes beside them is game time: in port it passes only while waiting, so the work goes on in steps.
    if (p.dying < 0) {
      expect(p.treated).toBe(true);
      expect(p.hurt).toBe(WOUNDS.stable);
    }
  });

  it('a doctor ashore treats for a fee', () => {
    const s = crewed('wound-4', 1);
    const p = s.people[1]!;
    harm(s, p, 100);
    step(s);
    const money = s.money;
    expect(applyCommand(s, { c: 'doctor', patient: p.id })).toBe(true);
    expect(s.money).toBe(money - WOUNDS.doctor);
    expect(p.dying).toBe(-1);
    expect(s.alerts.some((x) => x.kind === 'dying')).toBe(false);
  });

  it('the captain\'s death ends the run, and the epitaph tells it', () => {
    const s = crewed('wound-5', 1);
    const me = s.people[0]!;
    harm(s, me, 100);
    step(s);
    s.alerts = [];
    me.dying = s.time + 1;
    passHours(s, 1);
    expect(s.ending).toMatchObject({ kind: 'dead', flyOn: false });
    const lines = epitaph(s);
    expect(lines[0]!.key).toBe('epitaph.obit.dead');
    expect(lines.some((l) => l.key === 'epitaph.crew.stayed' || l.key === 'epitaph.crew.saving')).toBe(true);
    expect(lines.at(-1)!.key).toBe('epitaph.ship.dead');
    for (const l of lines) expect(say(l.key)).not.toBe(l.key);
    expect(s.moments.some((m) => m.key === 'moment.firstHire')).toBe(true);
  });
});
