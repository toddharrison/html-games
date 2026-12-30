import { describe, expect, it } from 'vitest';
import { ADDONS, type EcmAddon } from '../../src/content/addons';
import { addonOf, hullSide, IDLE_COMMAND } from '../../src/sim/behemoth';
import { devMissileSalvo } from '../../src/sim/dev';
import { ecmSwitchedOn, radome } from '../../src/sim/ecm';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const E = ADDONS.ecmSuite as EcmAddon;

/**
 * A Behemoth with the ECM suite, no spawns, enemies frozen, and nothing else of the hull's at work,
 * with no point defense fitted, so every missile that's fooled is the ECM's doing. God mode keeps it whole.
 */
function world(addons: ('ecmSuite' | 'trailer')[] = ['ecmSuite']): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 21, behemoth: newRun(1, 'class2', addons).behemoth });
  w.encounter.off = true;
  w.dev.frozen = true;
  const b = w.behemoth;
  for (const h of b.hardpoints) if (h.weapon?.projectile.kind === 'intercept') h.weapon = null;
  hush(w, { ecm: true });
  b.invulnerable = true;
  return w;
}

function steps(w: World, n: number, out: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    out.push(...w.events);
    w.events.length = 0;
  }
  return out;
}

/** With the reactor giving nothing, the capacitor holds only what's put in it. */
function unpowered(w: World, stored: number): void {
  const b = w.behemoth;
  b.chassis = { ...b.chassis, reactor: { ...b.chassis.reactor, output: 0 } };
  b.power.stored = stored;
}

/**
 * Salvos from every side until `count` missiles have come and gone; for each the ECM tested, where it
 * was sent (from the hull's middle at that moment), and how many 'jammed' tells there were.
 */
function salvos(w: World, count: number) {
  const seen = new Map<number, { fooled: boolean; dist: number; along: number; across: number; tx: number; ty: number }>();
  const events: SimEvent[] = [];
  const sides = ['ahead', 'left', 'right', 'behind'] as const;
  for (let i = 0; i * 4 < count; i++) {
    devMissileSalvo(w, 4, sides[i % 4]);
    for (let k = 0; k < 600 && w.projectiles.some((p) => p.alive); k++) {
      steps(w, 1, events);
      const b = w.behemoth;
      for (const p of w.projectiles) {
        if (!p.ecm || seen.has(p.id)) continue;
        const dx = p.tx - b.x;
        const dy = p.ty - b.y;
        const along = dx * Math.cos(b.heading) + dy * Math.sin(b.heading);
        seen.set(p.id, { fooled: p.ecm === 'fooled', dist: Math.hypot(dx, dy), along, across: hullSide(b, p.tx, p.ty), tx: p.tx, ty: p.ty });
      }
    }
  }
  return { seen: [...seen.values()], events };
}

describe('the ECM suite', () => {
  it('sends about 3 in 4 homing missiles wide, each to a spot 45-90 from the hull’s middle off to a side, and each missile is tested once', () => {
    const w = world();
    const { seen, events } = salvos(w, 200);
    // Nearly all come within its reach (a few wide of the hull run out of fuel first).
    expect(seen.length).toBeGreaterThanOrEqual(180);
    const fooled = seen.filter((s) => s.fooled);
    expect(fooled.length / seen.length).toBeGreaterThan(0.65);
    expect(fooled.length / seen.length).toBeLessThan(0.85);
    for (const s of fooled) {
      expect(s.dist).toBeGreaterThanOrEqual(E.scatter.min - 0.01);
      expect(s.dist).toBeLessThanOrEqual(E.scatter.max + 0.01);
      // Abeam, within 30° of square off the hull's side.
      expect(Math.abs(s.across)).toBeGreaterThanOrEqual(s.dist * Math.cos(Math.PI / 6) - 0.01);
    }
    // One tell for each missile fooled, none for the ones that held their lock: each was tested once.
    expect(events.filter((e) => e.type === 'jammed')).toHaveLength(fooled.length);
    expect(events.every((e) => e.type !== 'jammed' || e.own === true)).toBe(true);
  }, 20000);

  it('a missile it fools flies on to its spot and bursts there, beside the hull, not on it', () => {
    const w = world();
    const b = w.behemoth;
    w.ecmRng.chance = () => true;
    devMissileSalvo(w, 1, 'left');
    const p = w.projectiles[0]!;
    const events: SimEvent[] = [];
    let from: { x: number; y: number } | null = null;
    for (let i = 0; i < 300; i++) {
      const was = events.length;
      steps(w, 1, events);
      if (events.slice(was).some((e) => e.type === 'jammed')) from = radome(b);
    }
    const jam = events.find((e) => e.type === 'jammed');
    // The tell comes off the radome.
    expect(jam).toMatchObject({ x0: from!.x, y0: from!.y, own: true });
    const burst = events.filter((e) => e.type === 'explosion');
    expect(burst).toHaveLength(1);
    expect(Math.hypot(burst[0]!.x - p.tx, burst[0]!.y - p.ty)).toBeLessThan(6);
    expect(events.some((e) => e.type === 'behemothHit')).toBe(false);
  });

  it('does nothing with its radome wrecked, or with the capacitor dry; no key turns it off', () => {
    const off = world();
    addonOf(off.behemoth, 'ecmSuite')!.integrity!.hp = 0;
    const a = salvos(off, 20);
    expect(a.seen).toHaveLength(0);
    expect(a.events.some((e) => e.type === 'jammed')).toBe(false);

    const dry = world();
    unpowered(dry, 0);
    const d = salvos(dry, 20);
    expect(d.seen).toHaveLength(0);
    expect(d.events.some((e) => e.type === 'jammed')).toBe(false);

    // On by itself, whatever is held: there's no switch.
    const on = world();
    for (let i = 0; i < 60; i++) stepWorld(on, { ...IDLE_COMMAND, fireMain: true, fireSecondary: true, fireMissile: true, fireKey1: true, fireKey2: true, fireKey3: true });
    expect(ecmSwitchedOn(on.behemoth)).toBe(true);
    expect(salvos(on, 8).seen.length).toBeGreaterThan(0);
  });

  it('draws 1 power a second while it is on, and none once its radome is wrecked', () => {
    const w = world();
    unpowered(w, 50);
    steps(w, 120);
    expect(w.behemoth.power.stored).toBeCloseTo(50 - 2 * E.power, 5);
    addonOf(w.behemoth, 'ecmSuite')!.integrity!.hp = 0;
    steps(w, 120);
    expect(w.behemoth.power.stored).toBeCloseTo(50 - 2 * E.power, 5);
  });

  it('without the suite nothing is tested and its stream is never drawn from', () => {
    const w = world([]);
    const before = w.ecmRng.state;
    const { seen } = salvos(w, 8);
    expect(seen).toHaveLength(0);
    expect(w.ecmRng.state).toBe(before);
  });
});
