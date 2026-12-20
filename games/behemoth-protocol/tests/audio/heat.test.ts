import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../../src/content/enemies';
import { HEAT, HeatGauge, monolithHeat } from '../../src/audio/music/heat';
import { LAST_STAND } from '../../src/audio/music/scores';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { destroyMonolith, pursuitLead } from '../../src/sim/monolith';
import { newRun } from '../../src/sim/run';
import { createWorld, type World } from '../../src/sim/world';

function world(): World {
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
  w.encounter.off = true;
  w.enemies = [];
  return w;
}

/** A unit on screen, already sighted. */
function onScreen(w: World, id: Parameters<typeof spawnEnemy>[1], ahead = 120): Enemy {
  const e = spawnEnemy(w, id, w.behemoth.x + ahead, w.behemoth.y);
  e.ai.sighted = true;
  return e;
}

const gauge = () => new HeatGauge((id) => id === 'siegeTank');

describe('music heat', () => {
  it('is cold with nothing in view', () => {
    expect(gauge().read(world())).toEqual({ heat: 0, themes: [], ended: [] });
  });

  it('grows with the threat on screen, up to its share', () => {
    const w = world();
    const g = gauge();
    onScreen(w, 'heavyTank');
    expect(g.read(w).heat).toBeCloseTo((ENEMIES.heavyTank.threat / HEAT.presenceFull) * HEAT.presenceShare);
    for (let i = 0; i < 10; i++) onScreen(w, 'heavyTank', 60 + i * 10);
    expect(g.read(w).heat).toBeCloseTo(HEAT.presenceShare);
  });

  it('ignores the hidden, the unsighted, the dead, and anything off screen', () => {
    const w = world();
    onScreen(w, 'heavyTank').hidden = true;
    onScreen(w, 'heavyTank').alive = false;
    spawnEnemy(w, 'heavyTank', w.behemoth.x + 100, w.behemoth.y); // not yet sighted
    const far = onScreen(w, 'heavyTank');
    far.x = frameRight(w.frame) + 50;
    expect(gauge().read(w).heat).toBe(0);
  });

  it('bumps on hits, enemy fire, losses, and alert waves, then cools off', () => {
    const w = world();
    const g = gauge();
    g.observe([{ type: 'behemothHit', arc: 'top', damage: 10, x: 0, y: 0 }], 0);
    expect(g.read(w).heat).toBeCloseTo(10 * HEAT.hit);
    g.observe(
      [
        { type: 'fire', owner: 'player', weapon: 'heavyCannon', x: 0, y: 0, angle: 0 },
        { type: 'fire', owner: 'enemy', weapon: 'heavyTankGun', x: 0, y: 0, angle: 0 },
        { type: 'alert', wave: 1 },
      ],
      0,
    );
    const hot = g.read(w).heat;
    expect(hot).toBeCloseTo(10 * HEAT.hit + HEAT.incoming + HEAT.alertWave);
    w.time = HEAT.decay;
    expect(g.read(w).heat).toBeCloseTo(hot / Math.E);
  });

  it("weighs a full regiment's rifle fire about as an infantry squad's, not as sixteen squads'", () => {
    /** The mean heat over 20 s of `units` firing `weapon`, one round each every `period` s (staggered), sampled every frame. */
    const meanHeat = (weapon: 'rifle' | 'infantryRockets', units: number, period: number) => {
      const w = world();
      const g = gauge();
      let sum = 0;
      const frames = 20 * 60;
      for (let f = 0; f < frames; f++) {
        const t = f / 60;
        const fired = Array.from({ length: units }, (_, i) => Math.floor((t + (i * period) / units) / period) !== Math.floor((t - 1 / 60 + (i * period) / units) / period));
        g.observe(fired.filter(Boolean).map(() => ({ type: 'fire' as const, owner: 'enemy' as const, weapon, x: 0, y: 0, angle: 0 })), t);
        w.time = t;
        sum += g.read(w).heat;
      }
      return sum / frames;
    };
    // As the sim has them in reach: a rifleman every 2.08 s (the line's 7.7 rounds a second), a squad's rocket every 4.27 s.
    const regiment = meanHeat('rifle', 16, 2.08);
    const squad = meanHeat('infantryRockets', 1, 4.27);
    expect(regiment / squad).toBeGreaterThan(0.7);
    expect(regiment / squad).toBeLessThan(1.5);
    expect(meanHeat('infantryRockets', 16, 4.27)).toBeGreaterThan(10 * regiment);
    // Commanded (9.7 a second), still nothing like a heavy fight.
    expect(meanHeat('rifle', 16, 1.65) / squad).toBeLessThan(2);
  });

  it('caps a single hit and the bumps together', () => {
    const w = world();
    const g = gauge();
    g.observe([{ type: 'behemothHit', arc: 'top', damage: 500, x: 0, y: 0 }], 0);
    expect(g.read(w).heat).toBeCloseTo(HEAT.hitMax);
    g.observe(Array.from({ length: 10 }, () => ({ type: 'componentDestroyed' as const, component: 'treads' })), 0);
    expect(g.read(w).heat).toBeCloseTo(HEAT.bumpMax);
  });

  it('is full in the last stand', () => {
    const w = world();
    w.lastStand = { time: 0, wave: 0, nextWave: 5 };
    expect(gauge().read(w).heat).toBe(1);
  });

  it("brings the last stand's theme for as long as the stand lasts, beside any big enemy's", () => {
    const w = world();
    expect(gauge().read(w).themes).toEqual([]);
    onScreen(w, 'siegeTank');
    w.lastStand = { time: 0, wave: 0, nextWave: 5 };
    expect(gauge().read(w).themes).toEqual(['siegeTank', LAST_STAND]);
  });

  it('keeps a themed big enemy on the field from first sight until it dies, even off screen', () => {
    const w = world();
    const g = gauge();
    const tank = onScreen(w, 'siegeTank');
    onScreen(w, 'heavyTank');
    expect(g.read(w).themes).toEqual(['siegeTank']);
    tank.x = frameRight(w.frame) + 80; // backed out ahead of the frame
    expect(g.read(w).themes).toEqual(['siegeTank']);
    tank.alive = false;
    g.observe([{ type: 'enemyDestroyed', id: tank.id, enemy: 'siegeTank', x: 0, y: 0, cause: 'shot' }], 0);
    expect(g.read(w)).toMatchObject({ themes: [], ended: ['siegeTank'] });
    expect(g.read(w).ended).toEqual([]); // handed over once
  });

  describe("the siege tank's kin (SPEC §7.1): heard as the siege tank", () => {
    const down = (e: Enemy) => {
      e.alive = false;
      return { type: 'enemyDestroyed' as const, id: e.id, enemy: e.def.id, x: 0, y: 0, cause: 'shot' as const };
    };

    it("a twin siege tank sighted, or a barrage tank alone, brings the siege tank's theme", () => {
      for (const kind of ['twinSiegeTank', 'barrageTank'] as const) {
        const w = world();
        onScreen(w, kind);
        expect(gauge().read(w).themes).toEqual(['siegeTank']);
      }
    });

    it('a siege tank and a twin together bring it once', () => {
      const w = world();
      onScreen(w, 'siegeTank');
      onScreen(w, 'twinSiegeTank', 160);
      expect(gauge().read(w).themes).toEqual(['siegeTank']);
    });

    it('with one of each on the field, the first death is no fall (the theme stays); the last is', () => {
      const w = world();
      const g = gauge();
      const twin = onScreen(w, 'twinSiegeTank');
      const barrage = onScreen(w, 'barrageTank', 180);
      expect(g.read(w).themes).toEqual(['siegeTank']);
      g.observe([down(twin)], 0);
      // The director plays a fall only for a theme gone from `themes` and named in `ended`.
      const first = g.read(w);
      expect(first.themes).toEqual(['siegeTank']);
      g.observe([down(barrage)], 0);
      expect(g.read(w)).toMatchObject({ themes: [], ended: ['siegeTank'] });
    });
  });

  describe('with a Monolith behind (a Pursuit)', () => {
    /** A quiet Pursuit with the lead at this share of its ceiling. */
    function pursuit(share: number): World {
      const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, 'class2', []).behemoth, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0 } } });
      w.encounter.off = true;
      w.enemies = [];
      const m = w.monolith!;
      m.x += pursuitLead(w)! - share * m.ceiling;
      return w;
    }

    it('adds nothing at the ceiling of the lead, more as it closes, and its full share at the heels', () => {
      expect(monolithHeat(world())).toBe(0);
      expect(gauge().read(pursuit(1)).heat).toBeCloseTo(0);
      expect(gauge().read(pursuit(0.5)).heat).toBeCloseTo(HEAT.monolith / 2);
      expect(gauge().read(pursuit(0)).heat).toBeCloseTo(HEAT.monolith);
    });

    it('is on top of the fight, not in place of it', () => {
      const w = pursuit(0.5);
      onScreen(w, 'heavyTank');
      expect(gauge().read(w).heat).toBeCloseTo((2 / HEAT.presenceFull) * HEAT.presenceShare + HEAT.monolith / 2);
    });

    it('is full heat while it has the hull, and gone once it has destroyed itself', () => {
      const w = pursuit(0);
      w.monolith!.caught = true;
      expect(gauge().read(w).heat).toBe(1);
      destroyMonolith(w);
      expect(gauge().read(w).heat).toBe(0);
    });
  });
});
