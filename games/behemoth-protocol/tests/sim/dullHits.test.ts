import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashValue } from '@html-games/core';
import { DEFAULT_BOT_STYLE } from '../../src/content/botStyles';
import { ARMOR_ARCS, type ArmorArc } from '../../src/content/chassis';
import type { DoctrineId } from '../../src/content/doctrines';
import { ARMOR_KIND } from '../../src/content/tuning';
import { ARMOR_KINDS, type ArmorKind } from '../../src/content/upgrades';
import { DAMAGE_KINDS, WEAPONS } from '../../src/content/weapons';
import { botCommand } from '../../src/input/demoBot';
import { applyHit, armorBore, IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { devArmorKind, devLaser, devStrike } from '../../src/sim/dev';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { trainStrikes } from '../../src/sim/train';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { quietBattle, stepBattle, train } from './trainHelpers';
import { hush } from './hush';

/**
 * The hits the fitted armor bore (SPEC §5.7, kinds of armor section 3: a duller flash): a `behemothHit`
 * of the kind the armor's kind is strong against, on a zone with armor left when it landed. The record
 * (`armorBore`) is the drawing's: kept off the event and the world, and read by nothing that plays.
 */

type Fit = ArmorKind | null;
const FITS: readonly Fit[] = [null, ...ARMOR_KINDS];
const ARC: ArmorArc = 'frontLeft';

/** A quiet world with a Class II on `kind` armor (null: composite). */
function world(kind: Fit, opts: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  const run = newRun(1, 'class2', [], {}, [], { grades: {}, mods: {}, ...(kind ? { armorFit: { gen: 1, kind } } : {}) });
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: run.behemoth, ...opts });
  w.encounter.off = true;
  hush(w);
  return w;
}

const hits = (events: readonly SimEvent[]) => events.filter((e) => e.type === 'behemothHit');

/** The one `behemothHit` a call pushes, and whether the armor bore it. */
function bore(w: World, deal: () => void): boolean {
  w.events.length = 0;
  deal();
  const [hit, ...more] = hits(w.events);
  expect(hit).toBeDefined();
  expect(more).toEqual([]);
  return armorBore(hit!);
}

/** Steps until the hull is hit (at most `seconds`), keeping every event; the hits. */
function untilHit(w: World, seconds: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < seconds * 60 && hits(seen).length === 0; i++) {
    w.events.length = 0;
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    seen.push(...w.events);
  }
  return hits(seen);
}

describe('a hit the armor bore', () => {
  it('is its own kind of damage on a zone with armor: on every armor, every kind, a full zone, one nearly gone, and an empty one', () => {
    for (const fit of FITS) {
      for (const kind of DAMAGE_KINDS) {
        for (const left of ['full', 'little', 'empty'] as const) {
          const w = world(fit);
          const b = w.behemoth;
          b.armor[ARC].hp = left === 'full' ? b.armor[ARC].max : left === 'little' ? 2 : 0;
          const own = fit !== null && ARMOR_KIND.kinds[fit].against === kind;
          // 10 points: on the zone with 2 left, the hit empties it, and it is still borne.
          expect(bore(w, () => applyHit(b, ARC, 10, w.rng, w.events, b.x, b.y, kind)), `${kind} on ${fit ?? 'composite'}, ${left}`).toBe(own && left !== 'empty');
        }
      }
    }
  });

  it("reactive's catch of an infantry rocket (whole to the treads): borne on a zone with armor, not on an empty one or another armor", () => {
    const rocket = WEAPONS.infantryRockets;
    const spec = rocket.projectile as { damage: number; strike?: Parameters<typeof applyHit>[8] };
    expect(spec.strike?.bypass).toBe(1);
    for (const fit of FITS) {
      for (const empty of [false, true]) {
        const w = world(fit);
        const b = w.behemoth;
        if (empty) b.armor[ARC].hp = 0;
        const borne = bore(w, () => applyHit(b, ARC, spec.damage, w.rng, w.events, b.x, b.y, rocket.damageKind, spec.strike, rocket.caughtByReactive));
        expect(borne, `${fit ?? 'composite'}, ${empty ? 'empty' : 'with armor'}`).toBe(fit === 'reactive' && !empty);
      }
    }
  });

  it("lightning (heat, the whole hull) on ablative: borne when the zone it picks has armor, not without; never on another armor", () => {
    for (const fit of FITS) {
      for (const empty of [false, true]) {
        const w = world(fit, { condition: 'thunderstorm' });
        if (empty) for (const arc of ARMOR_ARCS) w.behemoth.armor[arc].hp = 0;
        expect(devStrike(w, 'hull')).toMatch(/^Strike marked/);
        const [hit] = untilHit(w, 3);
        expect(hit, 'the strike landed on the hull').toMatchObject({ type: 'behemothHit', arc: 'top' });
        expect(armorBore(hit!), `${fit ?? 'composite'}, ${empty ? 'empty' : 'with armor'}`).toBe(fit === 'ablative' && !empty);
      }
    }
  });

  it("a laser tower's beam (heat, one hit a rake) on ablative is borne, on composite not", () => {
    for (const fit of [null, 'ablative'] as const) {
      const w = world(fit);
      expect(devLaser(w, 'near')).not.toMatch(/^No/);
      const [hit] = untilHit(w, 12);
      expect(hit, 'the beam reached the hull').toBeDefined();
      expect(armorBore(hit!), fit ?? 'composite').toBe(fit === 'ablative');
    }
  });

  it("a train's strike is never borne, on any armor", () => {
    for (const fit of FITS) {
      const w = quietBattle('intercept', ['engine', 'boxcar', 'boxcar'], {}, { invulnerable: false });
      stepBattle(w, 14);
      devArmorKind(w, fit);
      const lead = train(w).vehicles[0]!;
      const b = w.behemoth;
      Object.assign(b, { x: lead.x + lead.car.length / 2 + b.chassis.length / 2 - 2, y: lead.y, vx: 18, vy: 0, heading: 0 });
      w.events.length = 0;
      trainStrikes(w, 0);
      const struck = hits(w.events);
      expect(struck.length, fit ?? 'composite').toBe(1);
      expect(armorBore(struck[0]!), fit ?? 'composite').toBe(false);
    }
  }, 20_000);

  it('any event the sim did not note is not borne', () => {
    expect(armorBore({ type: 'behemothHit', arc: 'front' as ArmorArc, damage: 10, x: 0, y: 0 } as SimEvent)).toBe(false);
    expect(armorBore({ type: 'extracted' })).toBe(false);
  });
});

describe('nothing played changes', () => {
  afterEach(() => void vi.restoreAllMocks());

  /** A seeded battle on `kind` armor, the autopilot driving, for `seconds`: what the trace would see of it, every event's fields, and how many hits were borne. */
  function battle(seed: number, doctrine: DoctrineId, kind: ArmorKind, seconds: number) {
    const run = { ...newRun(seed), battle: 2 };
    run.behemoth = { ...run.behemoth, armorFit: { gen: 1, kind } };
    const w = createWorld(battleWorldOptions(run, 324, 21, { doctrine, threat: 14 }));
    const events: string[] = [];
    let borne = 0;
    while (w.time < seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      stepWorld(w, botCommand(w, DEFAULT_BOT_STYLE));
      for (const ev of w.events) {
        events.push(JSON.stringify(ev));
        if (armorBore(ev)) borne++;
      }
      w.events.length = 0;
    }
    const b = w.behemoth;
    const hull = hashValue({ armor: b.armor, reactor: b.reactor, treads: b.treads, hardpoints: b.hardpoints.map((h) => h.integrity), x: b.x, y: b.y, heading: b.heading, power: b.power });
    const field = hashValue({ time: w.time, enemies: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp, e.alive]), projectiles: w.projectiles.length });
    return { hull, field, events: hashValue(events), count: events.length, borne };
  }

  it('the same seeded battle on each armor plays the same with the record and with it switched off', { timeout: 120_000 }, () => {
    const cases: [number, DoctrineId, ArmorKind][] = [
      [101, 'armoredFist', 'faceHardened'],
      [103, 'longGuns', 'reactive'],
      [106, 'entrenched', 'ablative'],
    ];
    let borne = 0;
    for (const [seed, doctrine, kind] of cases) {
      const kept = battle(seed, doctrine, kind, 40);
      // Switched off: nothing is put in the record (it is the only set the sim puts a hit into).
      const add = WeakSet.prototype.add;
      vi.spyOn(WeakSet.prototype, 'add').mockImplementation(function (this: WeakSet<object>, v: object) {
        return (v as SimEvent).type === 'behemothHit' ? this : add.call(this, v);
      });
      const off = battle(seed, doctrine, kind, 40);
      vi.restoreAllMocks();
      expect(off.borne, kind).toBe(0);
      expect({ ...off, borne: kept.borne }, `${doctrine} on ${kind}`).toEqual(kept);
      expect(kept.count, kind).toBeGreaterThan(0);
      borne += kept.borne;
    }
    // Here 24, 2, and 1 hits borne (another machine's arithmetic may play them otherwise): the switch had something to take away.
    expect(borne).toBeGreaterThan(0);
  });

  it('the record is read only by the drawing', () => {
    const files = import.meta.glob('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    // A call, not the declaration.
    const readers = Object.entries(files)
      .filter(([, text]) => /(?<!function )\barmorBore\(/.test(text))
      .map(([path]) => path.replace('../../src/', ''));
    expect(readers).toEqual(['render/effects/eventEffects.ts']);
  });
});
