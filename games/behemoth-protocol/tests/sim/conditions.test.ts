import { describe, expect, it } from 'vitest';
import { CONDITIONS, CONDITION_IDS, conditionName, STORM_NAMES, stormy, THUNDER_NAMES } from '../../src/content/conditions';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { CONCEALMENT, CONDITION } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { autoReach, IDLE_COMMAND } from '../../src/sim/behemoth';
import { behemothMarked, beyondSight, conditionSpread, createCondition, enemyCanSee, hoverScale, sightRadius } from '../../src/sim/conditions';
import { spawnEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { battleCondition, enterMapNode, newRun } from '../../src/sim/run';
import { generateMap, reachable } from '../../src/sim/sectorMap';
import { missileLockTarget, spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

/** A quiet field (no posts, no waves), autos off, and a Behemoth that can't break. */
function world(opts: Partial<WorldOptions> = {}): World {
  const w = createWorld({ ...OPTS, ...opts });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  hush(w);
  return w;
}

function step(w: World, n: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    out.push(...w.events.splice(0));
  }
  return out;
}

/** A unit straight ahead of the Behemoth, `d` units from its center, on open ground. */
function unitAhead(w: World, d: number, id: 'lightTank' | 'heavyTank' = 'heavyTank') {
  const b = w.behemoth;
  const e = spawnEnemy(w, id, b.x + d, b.y);
  e.cooldown = 1e9;
  return e;
}

describe('condition content', () => {
  it('every condition has a name, intel, a banner, and a weight in every biome', () => {
    for (const id of CONDITION_IDS) {
      const def = CONDITIONS[id];
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.intel.length).toBeGreaterThan(0);
      for (const biome of BIOME_IDS) expect(def.weight[biome]).toBeGreaterThan(0);
    }
  });

  it('a storm takes its biome name', () => {
    expect(conditionName('storm', 'desert')).toBe('Sandstorm');
    expect(conditionName('storm', 'arctic')).toBe('Blizzard');
    expect(conditionName('night', 'desert')).toBe('Night');
    for (const biome of BIOME_IDS) expect(STORM_NAMES[biome].length).toBeGreaterThan(0);
  });
});

describe('sight', () => {
  it('a clear battle has no limit, and nothing is hidden by it', () => {
    const w = world();
    expect(w.condition).toBeNull();
    expect(sightRadius(w)).toBeNull();
    const e = unitAhead(w, 300);
    step(w, 1);
    expect(beyondSight(w, e)).toBe(false);
    expect(e.hidden).toBe(false);
  });

  it('night: the sight radius, scaled by the sensors', () => {
    const w = world({ condition: 'night' });
    expect(sightRadius(w)).toBeCloseTo(CONDITION.night.sight * autoReach(w.behemoth));
    const full = sightRadius(w)!;
    w.behemoth.sensors.hp = 0;
    expect(sightRadius(w)!).toBeLessThan(full);
  });

  it('night: a unit past sight is hidden, one inside it shows', () => {
    const w = world({ condition: 'night' });
    const far = unitAhead(w, CONDITION.night.sight + 60);
    const near = unitAhead(w, CONDITION.night.sight - 40, 'lightTank');
    step(w, 1);
    expect(far.hidden).toBe(true);
    expect(near.hidden).toBe(false);
    // Hidden means no lock either.
    expect(missileLockTarget(w, far.x, far.y, 20)?.id).not.toBe(far.id);
  });

  it('night: a muzzle flash, a telegraph, or a hit gives a unit away; objective targets always show', () => {
    const w = world({ condition: 'night' });
    const e = unitAhead(w, CONDITION.night.sight + 80);
    step(w, 1);
    expect(e.hidden).toBe(true);
    e.exposed = CONCEALMENT.afterFire;
    step(w, 1);
    expect(e.hidden).toBe(false);
    e.exposed = 0;
    e.windup = 0.5;
    expect(beyondSight(w, e)).toBe(false);
    e.windup = 0;
    e.objective = true;
    expect(beyondSight(w, e)).toBe(false);
  });

  it('spawning a unit in the dark hides it at once', () => {
    const w = world({ condition: 'night' });
    expect(unitAhead(w, 400).hidden).toBe(true);
  });
});

describe('night: muzzle flashes', () => {
  it('the enemy only sees a dark Behemoth up close; once it fires, everyone in range can', () => {
    const w = world({ condition: 'night' });
    const b = w.behemoth;
    const far = unitAhead(w, b.chassis.length / 2 + CONDITION.night.enemySight + 40);
    const near = unitAhead(w, b.chassis.length / 2 + CONDITION.night.enemySight - 20, 'lightTank');
    expect(behemothMarked(w)).toBe(false);
    expect(enemyCanSee(w, far)).toBe(false);
    expect(enemyCanSee(w, near)).toBe(true);
    spawnProjectile(w, 'player', WEAPONS.autocannon, b.x, b.y, 0);
    expect(behemothMarked(w)).toBe(true);
    expect(enemyCanSee(w, far)).toBe(true);
    step(w, Math.ceil(CONDITION.night.flashMark * 60) + 2);
    expect(behemothMarked(w)).toBe(false);
    // The Behemoth has driven on meanwhile: put the unit back out of sight.
    far.x = b.x + b.chassis.length / 2 + CONDITION.night.enemySight + 40;
    far.y = b.y;
    expect(enemyCanSee(w, far)).toBe(false);
  });

  it('a unit that cannot see the Behemoth never lines up a shot', () => {
    const w = world({ condition: 'night' });
    const b = w.behemoth;
    const far = unitAhead(w, b.chassis.length / 2 + CONDITION.night.enemySight + 40);
    far.cooldown = 0;
    step(w, 120);
    expect(far.windup).toBe(0);
    expect(far.salvoLeft).toBe(0);
  });

  it("an enemy's shot doesn't mark the Behemoth", () => {
    const w = world({ condition: 'night' });
    spawnProjectile(w, 'enemy', WEAPONS.lightTankGun, w.behemoth.x + 100, w.behemoth.y, Math.PI);
    expect(behemothMarked(w)).toBe(false);
  });

  it("a clear battle never blinds anyone or widens anyone's fire", () => {
    const w = world();
    expect(conditionSpread(w)).toBe(1);
    expect(enemyCanSee(w, unitAhead(w, 1000))).toBe(true);
  });
});

describe('storm: squalls', () => {
  it('calm at the start; a squall builds, holds, and dies away, with events', () => {
    const w = world({ condition: 'storm' });
    const c = w.condition!;
    expect(c.squall).toBe(0);
    expect(sightRadius(w)).toBeNull();
    const g = c.gust!;
    expect(g.start).toBeGreaterThanOrEqual(CONDITION.storm.first[0]);
    expect(g.start).toBeLessThanOrEqual(CONDITION.storm.first[1]);
    const events = step(w, Math.ceil(g.full * 60) + 1);
    expect(c.squall).toBe(1);
    expect(sightRadius(w)).toBeCloseTo(CONDITION.storm.sight * autoReach(w.behemoth));
    expect(conditionSpread(w)).toBeCloseTo(CONDITION.storm.spread);
    expect(hoverScale(w)).toBeCloseTo(CONDITION.storm.hover);
    expect(events.filter((e) => e.type === 'squall' && e.rising)).toHaveLength(1);
    const later = step(w, Math.ceil((g.end - w.time) * 60) + 2);
    expect(c.squall).toBe(0);
    expect(later.some((e) => e.type === 'squall' && !e.rising)).toBe(true);
    // The next one is scheduled after a gap.
    expect(c.gust!.start - g.end).toBeGreaterThanOrEqual(CONDITION.storm.gap[0]);
  });

  it('the schedule is the same for the same seed, and its own stream leaves combat draws alone', () => {
    const a = createCondition('storm', 7)!;
    const b = createCondition('storm', 7)!;
    expect(a.gust).toEqual(b.gust);
    const clear = world();
    const storm = world({ condition: 'storm' });
    expect(storm.rng.next()).toBe(clear.rng.next());
  });

  it('a squall blinds both sides past its sight', () => {
    const w = world({ condition: 'storm' });
    const e = unitAhead(w, w.behemoth.chassis.length / 2 + CONDITION.storm.sight + 60);
    step(w, 1);
    expect(e.hidden).toBe(false);
    expect(enemyCanSee(w, e)).toBe(true);
    w.condition!.squall = 1;
    expect(beyondSight(w, e)).toBe(true);
    expect(enemyCanSee(w, e)).toBe(false);
    // Firing doesn't help in a storm: the flash is lost in it.
    spawnProjectile(w, 'player', WEAPONS.autocannon, w.behemoth.x, w.behemoth.y, 0);
    expect(enemyCanSee(w, e)).toBe(false);
  });

  it('night is never squally, and only a storm slows hovercraft', () => {
    const w = world({ condition: 'night' });
    step(w, 60 * 40);
    expect(w.condition!.squall).toBe(0);
    expect(hoverScale(w)).toBe(1);
  });
});

describe('conditions on the map', () => {
  const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

  it('the opening battle is always clear; about the tuned share of the rest have a condition', () => {
    let battles = 0;
    let withCondition = 0;
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      expect(map.sectors[0]!.nodes[0]!.battle!.condition).toBeNull();
      for (const s of map.sectors)
        for (const n of s.nodes) {
          if (!n.battle || n.battle.seed === seed) continue;
          battles++;
          if (n.battle.condition) withCondition++;
          expect(n.battle.condition === null || n.battle.condition in CONDITIONS).toBe(true);
        }
    }
    expect(withCondition / battles).toBeGreaterThan(CONDITION.chance - 0.08);
    expect(withCondition / battles).toBeLessThan(CONDITION.chance + 0.08);
  });

  it('the same seed draws the same conditions', () => {
    const a = generateMap(5).sectors.flatMap((s) => s.nodes.map((n) => n.battle?.condition ?? null));
    const b = generateMap(5).sectors.flatMap((s) => s.nodes.map((n) => n.battle?.condition ?? null));
    expect(a).toEqual(b);
  });

  describe('a Pursuit is fought by night half the time', () => {
    /** A Decapitation on Hard, five sectors: its last objective is a Pursuit. One map a seed. */
    const PURSUIT_SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);
    /** A battle's chance of night, and of a storm (a thunderstorm among them), in a biome, as any battle but a Pursuit draws them. */
    const odds = (biome: BiomeId) => {
      const total = CONDITION_IDS.reduce((sum, c) => sum + CONDITIONS[c].weight[biome], 0);
      return { night: (CONDITION.chance * CONDITIONS.night.weight[biome]) / total, storm: (CONDITION.chance * CONDITIONS.storm.weight[biome]) / total };
    };

    it('night in about half of them, everywhere; the other half clear or stormy as a battle not at night is', () => {
      let pursuits = 0;
      let nights = 0;
      let days = 0;
      let storms = 0;
      let stormsWanted = 0;
      for (const seed of PURSUIT_SEEDS) {
        const map = generateMap(seed, 'decapitation', 5, true);
        expect(map.sectors[0]!.nodes[0]!.battle!.condition).toBeNull();
        map.sectors.forEach((s) => {
          for (const n of s.nodes) {
            if (n.battle?.mode !== 'pursuit') continue;
            pursuits++;
            const c = n.battle.condition;
            if (c === 'night') nights++;
            else {
              days++;
              const o = odds(s.biome);
              stormsWanted += o.storm / (1 - o.night);
              if (c !== null && stormy(c)) storms++;
            }
          }
        });
      }
      expect(pursuits).toBe(PURSUIT_SEEDS.length);
      expect(CONDITION.pursuitNight).toBe(0.5);
      expect(Math.abs(nights / pursuits - CONDITION.pursuitNight)).toBeLessThan(0.06);
      expect(Math.abs(storms / days - stormsWanted / days)).toBeLessThan(0.07);
    }, 20_000);

    it('every other battle draws its condition as it did, at the shares it did', () => {
      let battles = 0;
      let nights = 0;
      let storms = 0;
      let nightWanted = 0;
      let stormWanted = 0;
      for (const seed of PURSUIT_SEEDS.slice(0, 300)) {
        const decapitation = generateMap(seed, 'decapitation', 5, true);
        // No Directive draws no Pursuit, so every node keeps the condition it was drawn with.
        const plain = generateMap(seed, null, 5);
        decapitation.sectors.forEach((s, si) => {
          for (const n of s.nodes) {
            if (!n.battle || n.battle.mode === 'pursuit') continue;
            expect(n.battle.condition).toBe(plain.sectors[si]!.nodes[n.id]!.battle!.condition);
            if (si === 0 && n.layer === 0) continue;
            battles++;
            const o = odds(s.biome);
            nightWanted += o.night;
            stormWanted += o.storm;
            if (n.battle.condition === 'night') nights++;
            else if (n.battle.condition !== null) storms++;
          }
        });
      }
      expect(Math.abs(nights / battles - nightWanted / battles)).toBeLessThan(0.02);
      expect(Math.abs(storms / battles - stormWanted / battles)).toBeLessThan(0.02);
    }, 20_000);
  });

  it("the run's battle takes its node's condition, and a practice override replaces it", () => {
    let run = newRun(3);
    run = enterMapNode(run, reachable(run.map, null)[0]!);
    expect(battleCondition(run)).toBeNull();
    expect(battleCondition(run, 'night')).toBe('night');
    const node = run.map.sectors[0]!.nodes[0]!;
    node.battle!.condition = 'storm';
    expect(battleCondition(run)).toBe('storm');
    expect(battleCondition(run, null)).toBeNull();
  });
});

describe('thunderstorm: lightning', () => {
  /** A thunderstorm battle with nothing scheduled to strike: marks are placed by hand. */
  function thunder(): World {
    return world({ condition: 'thunderstorm' });
  }
  const armorLeft = (w: World) => Object.values(w.behemoth.armor).reduce((sum, z) => sum + z.hp, 0);

  it('a storm by its biome name, with squalls like any storm', () => {
    expect(conditionName('thunderstorm', 'temperate')).toBe('Thunderstorm');
    expect(conditionName('thunderstorm', 'wasteland')).toBe('Dirty thunderstorm');
    for (const biome of BIOME_IDS) expect(THUNDER_NAMES[biome].length).toBeGreaterThan(0);
    expect(stormy('thunderstorm') && stormy('storm') && !stormy('night')).toBe(true);
    const w = thunder();
    expect(w.condition!.gust).not.toBeNull();
    w.condition!.squall = 1;
    expect(sightRadius(w)).toBeCloseTo(CONDITION.storm.sight * autoReach(w.behemoth));
    expect(conditionSpread(w)).toBeCloseTo(CONDITION.storm.spread);
    expect(hoverScale(w)).toBeCloseTo(CONDITION.storm.hover);
    expect(world({ condition: 'storm' }).condition!.lightning).toBeNull();
  });

  it('only a storm turns into one, only in the biomes that have them, at about the tuned share', () => {
    const storms: Record<string, { all: number; thunder: number }> = {};
    for (let seed = 1; seed <= 300; seed++) {
      const map = generateMap(seed);
      for (const s of map.sectors)
        for (const n of s.nodes) {
          const c = n.battle?.condition;
          if (!c || c === 'night') continue;
          const t = (storms[s.biome] ??= { all: 0, thunder: 0 });
          t.all++;
          if (c === 'thunderstorm') t.thunder++;
        }
    }
    for (const [biome, t] of Object.entries(storms)) {
      const chance = CONDITION.lightning.chance[biome as keyof typeof CONDITION.lightning.chance];
      if (chance === 0) expect(t.thunder).toBe(0);
      else expect(Math.abs(t.thunder / t.all - chance)).toBeLessThan(0.1);
    }
    expect(storms['temperate']!.thunder).toBeGreaterThan(0);
  });

  it('no lightning between squalls; in a squall it marks a spot, then strikes there', () => {
    const w = thunder();
    const g = w.condition!.gust!;
    const calm = step(w, Math.floor(g.start * 60) - 1);
    expect(calm.some((e) => e.type === 'lightningMark' || e.type === 'lightning')).toBe(false);
    const events = step(w, Math.ceil((g.ease - w.time) * 60));
    const marks = events.filter((e) => e.type === 'lightningMark');
    const strikes = events.filter((e) => e.type === 'lightning');
    expect(marks.length).toBeGreaterThan(0);
    expect(strikes.length).toBeGreaterThan(0);
    const m = marks[0]!;
    const s = strikes[0]!;
    if (m.type !== 'lightningMark' || s.type !== 'lightning') throw new Error('unreachable');
    expect(m.time).toBe(CONDITION.lightning.warn);
    expect(s.points[0]).toEqual({ x: m.x, y: m.y });
  });

  it('a strike on a unit leaps on through its neighbors, losing strength each leap', () => {
    const w = thunder();
    const a = unitAhead(w, 150, 'lightTank');
    const b = spawnEnemy(w, 'lightTank', a.x + 30, a.y);
    const far = spawnEnemy(w, 'lightTank', a.x + 30 + CONDITION.lightning.jumpRange + 40, a.y + 60);
    const hp = [a.hp, b.hp, far.hp];
    w.condition!.lightning!.marks.push({ x: a.x, y: a.y, lands: w.time });
    const events = step(w, 1);
    const strike = events.find((e) => e.type === 'lightning');
    expect(strike && strike.type === 'lightning' && strike.hit && strike.points.length).toBe(3);
    expect(a.hp).toBeLessThan(hp[0]!);
    expect(b.hp).toBeLessThan(hp[1]!);
    expect(hp[0]! - a.hp).toBeGreaterThan(hp[1]! - b.hp);
    expect(far.hp).toBe(hp[2]);
    // The flash shows everything in the frame for a moment.
    expect(far.exposed).toBeGreaterThan(0);
  });

  it('a strike on the hull comes from above and costs it armor; one beside it can leap onto it', () => {
    const w = thunder();
    const b = w.behemoth;
    let before = armorLeft(w);
    w.condition!.lightning!.marks.push({ x: b.x, y: b.y, lands: w.time });
    let events = step(w, 1);
    expect(events.some((e) => e.type === 'behemothHit' && e.arc === 'top')).toBe(true);
    expect(before - armorLeft(w)).toBeCloseTo(CONDITION.lightning.damage);

    const e = spawnEnemy(w, 'lightTank', b.x + b.chassis.length / 2 + 20, b.y);
    e.cooldown = 1e9;
    before = armorLeft(w);
    w.condition!.lightning!.marks.push({ x: e.x, y: e.y, lands: w.time });
    events = step(w, 1);
    expect(events.some((ev) => ev.type === 'behemothHit' && ev.arc === 'top')).toBe(true);
    expect(before - armorLeft(w)).toBeCloseTo(CONDITION.lightning.damage * CONDITION.lightning.falloff);
  });

  it('a strike on open ground hurts nobody', () => {
    const w = thunder();
    const b = w.behemoth;
    const before = armorLeft(w);
    w.condition!.lightning!.marks.push({ x: b.x + 120, y: b.y + 60, lands: w.time });
    const events = step(w, 1);
    const strike = events.find((e) => e.type === 'lightning');
    expect(strike && strike.type === 'lightning' && strike.hit).toBe(false);
    expect(armorLeft(w)).toBe(before);
  });

  it('the lightning has its own stream: the same seed strikes the same, and combat draws are left alone', () => {
    const a = thunder();
    const b = thunder();
    const t = Math.ceil((a.condition!.gust!.ease) * 60);
    const marks = (w: World) => step(w, t).filter((e) => e.type === 'lightningMark');
    expect(marks(a)).toEqual(marks(b));
    expect(thunder().rng.next()).toBe(world({ condition: 'storm' }).rng.next());
  });
});
