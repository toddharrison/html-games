// The fight rule (SPEC 16.1, 16.6): to hit and a blow's harm by the formulae (the worked example's numbers), the
// spread's range, exchanges every 10 ticks, a blow's noise, breaking at 10 × nerve, down at 90, killed only by a
// striker of temper 7+, left for 2 game hours, and the scientist never striking or breaking. Hand-built bodies on
// the hand-built state (tests/helpers.ts).

import { describe, expect, it } from 'vitest';
import { makeBody, type Body } from '../src/sim/body.ts';
import { TICKS_PER_HOUR } from '../src/sim/clock.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { blowHarm, toHit } from '../src/sim/fight.ts';
import { harmState, heal, hurt } from '../src/sim/harm.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { IDS, LOWER, testState, UPPER } from './helpers.ts';

const me = (s: GameState) => s.bodies[IDS.scientist]!;

function ticks(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

/** The boar loose in the lab, touching the scientist's east side. */
function boarBeside(s: GameState): Body {
  const boar = s.bodies[IDS.boar]!;
  boar.place = 'loose';
  boar.x = me(s).x + 1500;
  return boar;
}

/** SPEC 16.1's worked example: Specimen 22 and the brawler, as bodies. */
function worked(): { s22: Body; brawler: Body } {
  const s22 = { ...makeBody(8, 'boar', 22, 15, UPPER, 'loose'), mass: 180_000, strength: 400_000, speed: 3, nerve: 7, temper: 6, weapon: 10, armour: 10 };
  const brawler = { ...makeBody(9, 'human', 0, 16, UPPER, 'loose'), mass: 100_000, strength: 160_000, speed: 5, nerve: 9, temper: 7, weapon: 5, armour: 3 };
  return { s22, brawler };
}

describe('the formulae (SPEC 16.1)', () => {
  it("the worked example: to hit 40% (50 less the post's 10, not built) and 60%", () => {
    const { s22, brawler } = worked();
    expect(toHit(s22, brawler)).toBe(40);
    expect(toHit(brawler, s22)).toBe(60);
  });

  it('the worked example: 87 × spread (43 to 130) and 12 × spread (6 to 18)', () => {
    const { s22, brawler } = worked();
    expect([blowHarm(s22, brawler, 50), blowHarm(s22, brawler, 100), blowHarm(s22, brawler, 150)]).toEqual([43, 87, 130]);
    expect([blowHarm(brawler, s22, 50), blowHarm(brawler, s22, 100), blowHarm(brawler, s22, 150)]).toEqual([6, 12, 18]);
    // A hit at spread 110% or more downs the brawler at once (95+).
    expect(blowHarm(s22, brawler, 110)).toBeGreaterThanOrEqual(90);
    expect(blowHarm(s22, brawler, 100)).toBeLessThan(90);
  });

  it('to hit is kept to 10–90%, and +20% on a target down or asleep', () => {
    const { s22, brawler } = worked();
    expect(toHit({ ...s22, speed: 0 }, { ...brawler, speed: 10 })).toBe(10);
    expect(toHit({ ...s22, speed: 10 }, { ...brawler, speed: 0 })).toBe(90);
    expect(toHit(brawler, { ...s22, harm: 90 })).toBe(80);
    expect(toHit(brawler, { ...s22, asleep: true })).toBe(80);
  });

  it('a hit does at least 1', () => {
    const rat = makeBody(1, 'rat', 1, 5, LOWER, 'loose');
    const { s22 } = worked();
    // 20 × 450 ÷ 180,000 = 0, + 2 − 10.
    expect(blowHarm(rat, s22, 150)).toBe(1);
  });
});

describe('exchanges (SPEC 16.1, 16.6)', () => {
  it('every 10 ticks, the boar on the scientist: 60% to hit, 57 × each of the 11 spreads, a blow heard at the scientist', () => {
    const s = testState();
    const boar = boarBeside(s);
    const want = new Set<number>();
    for (let p = 50; p <= 150; p += 10) want.add(blowHarm(boar, me(s), p));
    expect(blowHarm(boar, me(s), 100)).toBe(57);
    const seen = new Set<number>();
    let strikes = 0;
    let hits = 0;
    for (let i = 0; i < 20_000; i++) {
      const tick = s.tick;
      step(s);
      if (boar.fight.strike?.tick !== tick) {
        expect(s.noises).toEqual([]);
        continue;
      }
      expect(tick % 10).toBe(0);
      expect(boar.fight.strike.target).toBe(IDS.scientist);
      strikes++;
      if (boar.fight.strike.hit) {
        hits++;
        // On the hour the scientist has already mended 1 in the same tick.
        seen.add(me(s).harm + (tick % TICKS_PER_HOUR === 0 ? 1 : 0));
        expect(me(s).fight.hitAt).toBe(tick);
        expect(s.noises).toEqual([{ kind: 'blow', x: me(s).x, y: me(s).y, body: IDS.scientist }]);
        heal(s, me(s), 100);
      }
      expect(me(s).fight.broken).toBe(false);
      expect(me(s).fight.strike).toBeNull();
    }
    expect(strikes).toBe(2000);
    expect(seen).toEqual(want);
    expect(hits).toBeGreaterThan(1100);
    expect(hits).toBeLessThan(1300);
  });

  it('a body carried in hand joins no fight', () => {
    const s = testState();
    const boar = boarBeside(s);
    const rat = s.bodies[IDS.rats[0]]!;
    rat.place = 'carried';
    rat.x = boar.x;
    rat.y = boar.y;
    // The scientist on the floor above, out of the boar's notice.
    me(s).y = (UPPER + 1) * 1000;
    ticks(s, 300);
    expect(boar.fight.strike).toBeNull();
    expect(rat.fight).toEqual({ struckBy: null, strike: null, hitAt: null, broken: false });
  });

  it('a strike breaks off station work, hit or miss', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 3, y: LOWER, use: IDS.fixture.workbench });
    for (let i = 0; i < 300 && s.scientist.at === null; i++) step(s);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
    boarBeside(s);
    for (let i = 0; i < 10 && s.bodies[IDS.boar]!.fight.strike === null; i++) step(s);
    expect(s.scientist.at).toBeNull();
    expect(sayLine(s.known.lines.at(-1)!).startsWith('Subject 1 (boar) attacked Test Applicant.')).toBe(true);
  });

  it('down at 90, then a striker of temper 7+ strikes again and kills: the run ends', () => {
    const s = testState();
    const boar = boarBeside(s);
    // The boar's blows (28 to 85) can down the scientist or kill outright; start from down to see it struck again.
    hurt(s, me(s), 90, 'fall');
    expect(toHit(boar, me(s))).toBe(80);
    for (let i = 0; i < 2000 && !s.ending; i++) step(s);
    expect(harmState(me(s))).toBe('dead');
    expect(me(s).motion).toBe('down');
    expect(s.ending?.kind).toBe('killed');
    expect(boar.fight.strike?.hit).toBe(true);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Test Applicant was attacked by Subject 1 (boar) and did not survive it.');
  });

  it('a striker of temper 6 or less stands over a down foe; left 2 game hours, the foe gets up at 89 and runs', () => {
    const s = testState();
    const [a, b] = [s.bodies[IDS.rats[0]]!, s.bodies[IDS.rats[1]]!];
    for (const r of [a, b]) {
      r.place = 'loose';
      r.y = (UPPER + 1) * 1000;
    }
    a.x = 15_500;
    b.x = 16_000;
    a.temper = 5;
    a.fight.struckBy = b.id;
    b.fight.struckBy = a.id;
    hurt(s, b, 90, 'blow');
    ticks(s, 599);
    expect(a.fight.strike).toBeNull();
    expect(a.x).toBe(15_500);
    expect(b).toMatchObject({ harm: 90, motion: 'down', x: 16_000 });
    ticks(s, 1);
    expect(b).toMatchObject({ harm: 89, motion: 'still' });
    expect(b.fight.broken).toBe(true);
    ticks(s, 40);
    // It ran from the rat that struck it, which is no faster, so is not struck as it goes.
    expect(b.x).toBeGreaterThan(17_000);
    expect(a.fight.strike).toBeNull();
  });

  it('a fighter breaks at 10 × its nerve at the end of an exchange, and runs', () => {
    const s = testState();
    const [a, b] = [s.bodies[IDS.rats[0]]!, s.bodies[IDS.rats[1]]!];
    for (const r of [a, b]) {
      r.place = 'loose';
      r.y = (UPPER + 1) * 1000;
      r.x = 15_500;
    }
    a.temper = 8;
    a.nerve = 10;
    for (let i = 0; i < 500 && !b.fight.broken; i++) step(s);
    expect(b.fight.broken).toBe(true);
    expect(b.harm).toBeGreaterThanOrEqual(20);
    // It struck back before it broke.
    expect(b.fight.strike?.target).toBe(a.id);
    expect(s.known.lines.some((l) => sayLine(l) === 'Rat 2 broke off and ran.')).toBe(true);
    const x = b.x;
    ticks(s, 30);
    expect(Math.abs(b.x - a.x)).toBeGreaterThan(Math.abs(x - a.x));
  });
});
