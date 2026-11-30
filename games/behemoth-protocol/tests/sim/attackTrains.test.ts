import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MODES } from '../../src/content/modes';
import { TRAIN_CARS, TRAIN_LAYOUT, type TrainCarId } from '../../src/content/trainCars';
import { FIRE, OIL, TERRAIN_GEN, TRAIN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { IDLE_COMMAND, speedLimits, type PlayerCommand } from '../../src/sim/behemoth';
import { destroyEnemy } from '../../src/sim/enemies';
import { sealed, type Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { objectiveComplete } from '../../src/sim/objective';
import { fireBeam } from '../../src/sim/projectiles';
import { Rng } from '../../src/sim/rng';
import { shieldPlate, shieldStop } from '../../src/sim/shield';
import { trainBodies, type TrainPiece, type TrainState } from '../../src/sim/train';
import { buildRaider } from '../../src/sim/trainCars';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const TS = TERRAIN_GEN.tileSize;
const INTERCEPT = MODES.intercept.train!.raids!;
const GAUNTLET = MODES.gauntlet.train!.raids!;

/** A battle on a quiet field (no posts, no waves, no escorts) with a Behemoth that can't break and holds its fire. */
function battle(mode: 'intercept' | 'gauntlet', layout?: TrainCarId[], opts: Partial<WorldOptions> = {}): World {
  const w = createWorld({ ...OPTS, ...opts, objective: { mode, strength: 'normal', ...(layout ? { train: layout } : {}) } });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.enemies = w.enemies.filter((e) => e.train);
  w.behemoth.invulnerable = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

/** Steps the battle, the hull held in the lane (clear of the line); attack trains are made harmless so they pass. */
function run(w: World, seconds: number, cmd: Partial<PlayerCommand> = {}, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const b = w.behemoth;
    b.y = w.terrain.laneY(b.x);
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y, ...cmd });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

const train = (w: World): TrainState => w.train!;
const unitOf = (w: World, i: number): Enemy | undefined => w.enemies.find((e) => e.id === train(w).vehicles[i]!.enemyId && e.alive);
const raids = (w: World): TrainPiece[] => train(w).pieces.filter((p) => p.raid);
/** Steps until an attack train has started, and returns its piece. */
function awaitRaid(w: World, events: SimEvent[] = [], limit = 120): TrainPiece {
  const had = new Set(raids(w));
  for (let t = 0; t < limit; t += 0.1) {
    run(w, 0.1, {}, events);
    const fresh = raids(w).find((p) => !had.has(p));
    if (fresh) return fresh;
  }
  throw new Error('no attack train came');
}

/** The pile's fireworks finish off cars at random: off, except where a test is about them. */
const FIREWORKS = { blast: TRAIN.derail.blast.damage, odds: TRAIN.derail.cookOff.odds, burn: TRAIN.derail.burn, wreck: FIRE.fuel.wreck };
beforeEach(() => {
  TRAIN.derail.blast.damage = 0;
  TRAIN.derail.cookOff.odds = 0;
  TRAIN.derail.burn = 0;
  FIRE.fuel.wreck = 0;
});
afterEach(() => {
  TRAIN.derail.blast.damage = FIREWORKS.blast;
  TRAIN.derail.cookOff.odds = FIREWORKS.odds;
  TRAIN.derail.burn = FIREWORKS.burn;
  FIRE.fuel.wreck = FIREWORKS.wreck;
});

describe('attack trains on the second track (SPEC §7.3)', () => {
  it('are an engine and two or three cars, some with an armored caboose at the tail', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const plain = buildRaider('combined', false, new Rng(seed));
      expect(plain[0]).toBe('engine');
      expect(plain.length - 1).toBeGreaterThanOrEqual(TRAIN_LAYOUT.raid.cars[0]);
      expect(plain.length - 1).toBeLessThanOrEqual(TRAIN_LAYOUT.raid.cars[1]);
      // Armed cars only (the ones an armored train pays for), and no second engine.
      for (const id of plain.slice(1)) expect(TRAIN_CARS[id].cost, id).toBeDefined();
      const tailed = buildRaider('combined', true, new Rng(seed));
      expect(tailed[tailed.length - 1]).toBe('caboose');
      expect(tailed.filter((id) => id === 'caboose')).toHaveLength(1);
    }
  });

  it('come up from behind the frame faster than the hull can go, draw level, and stay with it until destroyed', { timeout: 30_000 }, () => {
    const w = battle('intercept');
    const tr = train(w);
    const main = tr.vehicles.length;
    const events: SimEvent[] = [];
    const p = awaitRaid(w, events);
    expect(w.time).toBeGreaterThanOrEqual(INTERCEPT.first);
    expect(w.time).toBeLessThan(INTERCEPT.first + 3);
    expect(events.find((e) => e.type === 'trainRaid')).toMatchObject({ track: 1 });
    // On the second track, behind the frame, already at its pace; its vehicles are units, none a target.
    expect(p.track).toBe(1);
    expect(p.first).toBe(main);
    const lead = tr.vehicles[p.first]!;
    expect(lead.x).toBeLessThan(w.frame.left);
    expect(lead.y).toBeCloseTo(w.terrain.trackY(lead.x, 1));
    expect(Math.abs(lead.y - w.terrain.lineY(lead.x))).toBeCloseTo(TERRAIN_GEN.railLine.twin * TS, 0);
    expect(p.speed).toBeCloseTo(TRAIN.raid.pace * speedLimits(w.behemoth).top);
    expect(p.speed).toBeGreaterThan(speedLimits(w.behemoth).top);
    for (let i = p.first; i <= p.last; i++) expect(unitOf(w, i)!.objective).toBe(false);
    expect(w.objective.total).toBe(tr.engines);
    // It comes level with the hull at a full surge within a few seconds, and stays with it...
    const b = w.behemoth;
    const mid = () => (tr.vehicles[p.first]!.x + tr.vehicles[p.last]!.x) / 2;
    let level = -1;
    for (let t = 0; t < 12 && level < 0; t += 0.5) {
      run(w, 0.5, { throttle: 1 });
      if (Math.abs(mid() - b.x) < 30) level = t;
    }
    expect(level).toBeGreaterThanOrEqual(0);
    // ...for as long as it lives: no next one comes up its track meanwhile.
    run(w, INTERCEPT.every[1] + 10, { throttle: 1 });
    expect(raids(w).filter((q) => q.state === 'running')).toEqual([p]);
    expect(Math.abs(mid() - b.x)).toBeLessThan(30);
    expect(w.objective.lost).toBe(0);
    // Its engine destroyed, the next is on its way.
    destroyEnemy(w, unitOf(w, p.first)!, 'shot');
    const next = awaitRaid(w, [], 60);
    expect(next.first).toBeGreaterThan(p.last);
  });

  it('stop coming once the armored train is stopped', () => {
    const w = battle('intercept', ['engine', 'boxcar']);
    run(w, 5);
    destroyEnemy(w, unitOf(w, 0)!, 'shot');
    run(w, INTERCEPT.first + INTERCEPT.every[1] + 10);
    expect(train(w).outcome).toBe('stopped');
    expect(raids(w)).toHaveLength(0);
  });

  it('wreck and pile up like any train, and the next one\'s engine plows through a wreck lying on its track in view', () => {
    const w = battle('gauntlet');
    const tr = train(w);
    const events: SimEvent[] = [];
    const p = awaitRaid(w, events);
    const { first, last, track } = p;
    // Wait for it to come into the frame, then kill its engine: the cars behind pile into it.
    for (let t = 0; t < 20 && tr.vehicles[first]!.x < w.frame.left + 80; t += 0.1) run(w, 0.1, {}, events);
    destroyEnemy(w, unitOf(w, first)!, 'shot');
    expect(tr.vehicles[first]!.state).toBe('wrecked');
    for (let t = 0; t < 20 && tr.pieces.some((q) => q.first >= first && q.last <= last && q.state === 'derailing'); t += 0.1) run(w, 0.1, {}, events);
    expect(events.filter((e) => e.type === 'trainDerail').length).toBeGreaterThanOrEqual(1);
    const wrecks = tr.vehicles.slice(first, last + 1).filter((v) => v.state === 'wrecked');
    expect(wrecks.length).toBeGreaterThanOrEqual(2);
    // Lay one of the wrecks square across the other track too, where the hull can see it, and wait there.
    const other = track === 0 ? 1 : 0;
    const across = wrecks[1]!;
    across.x = w.behemoth.x + 60;
    for (const t of [0, 1] as const) {
      const v = t === track ? across : wrecks[0]!;
      v.x = across.x;
      v.y = w.terrain.trackY(v.x, t);
      v.heading = Math.PI / 2;
    }
    expect(other).not.toBe(track);
    const plowed: SimEvent[] = [];
    const piled: SimEvent[] = [];
    for (let t = 0; t < 80 && plowed.length < 1; t += 0.1) {
      for (const e of run(w, 0.1, { throttle: -1 })) (e.type === 'trainPlow' ? plowed : e.type === 'trainDerail' ? piled : []).push(e);
      // Hold the hull by the wrecks (the frame, and so what counts as in view, follows it).
      w.behemoth.vx = 0;
      w.behemoth.x = across.x - 60;
    }
    // A later train's engine went through one of them (they're no part of its own train): the wreck
    // is swept off the rails, and nothing of that train left them.
    expect(plowed).toHaveLength(1);
    expect(piled).toHaveLength(0);
    expect([across, wrecks[0]!].filter((v) => v.state === 'gone')).toHaveLength(1);
    const later = tr.vehicles.slice(last + 1);
    expect(later.length).toBeGreaterThan(0);
    expect(later.filter((v) => v.state === 'wrecked')).toHaveLength(0);
    expect(new Set(later.map((v) => v.train)).has(tr.vehicles[first]!.train)).toBe(false);
  });

  it('goes up in earnest: each vehicle that piles in is blown up as it lands, burns, and may cook off', () => {
    Object.assign(TRAIN.derail.blast, { damage: FIREWORKS.blast });
    TRAIN.derail.cookOff.odds = 1;
    TRAIN.derail.burn = FIREWORKS.burn;
    const w = battle('intercept', ['engine', 'boxcar', 'boxcar', 'boxcar', 'boxcar', 'boxcar', 'boxcar', 'boxcar', 'boxcar', 'boxcar']);
    train(w).raid = null;
    run(w, 8);
    const tr = train(w);
    destroyEnemy(w, unitOf(w, 1)!, 'shot');
    // The wreck burns where it lies, and a cook-off is on its fuse.
    const first = tr.vehicles[1]!;
    expect(first.burnsUntil).toBeCloseTo(w.time + TRAIN.derail.burn, 1);
    const near = (f: { col: number; row: number }) => Math.abs(f.col - Math.floor(first.x / TS)) + Math.abs(f.row - Math.floor(first.y / TS)) <= 1;
    expect([...w.fires.values()].some((f) => near(f) && f.smokes)).toBe(true);
    expect(w.blasts.some((bl) => bl.fire && bl.x === first.x)).toBe(true);
    const events = run(w, 3);
    const off = events.filter((e) => e.type === 'trainDerail') as Extract<SimEvent, { type: 'trainDerail' }>[];
    expect(off.length).toBeGreaterThanOrEqual(3);
    // Each one rides up into the last (closer than a car's length), thrown to the other side from it.
    const piled = tr.vehicles.slice(2, 2 + off.length);
    for (let i = 1; i < piled.length; i++) {
      expect(piled[i - 1]!.x - piled[i]!.x).toBeLessThan(piled[i]!.car.length);
      expect(Math.sign(piled[i]!.y - w.terrain.lineY(piled[i]!.x))).toBe(-Math.sign(piled[i - 1]!.y - w.terrain.lineY(piled[i - 1]!.x)));
    }
    // And each went up as it landed.
    expect(events.filter((e) => e.type === 'explosion').length).toBeGreaterThanOrEqual(off.length);
  });
});

describe('attack trains: twice the hull\'s top speed, then staying with it (user requests, Nov 2026)', () => {
  const mid = (w: World, p: TrainPiece) => (train(w).vehicles[p.first]!.x + train(w).vehicles[p.last]!.x) / 2;
  /** How far its middle is from where it rides beside the hull. */
  const off = (w: World, p: TrainPiece) => mid(w, p) - (w.behemoth.x + TRAIN.raid.abreast[p.track]);

  it('zoom up at twice what the hull can do, and are beside a hull at full throttle within seconds', () => {
    expect(TRAIN.raid.pace).toBe(2);
    const w = battle('gauntlet');
    const p = awaitRaid(w);
    const top = speedLimits(w.behemoth).top;
    expect(p.speed).toBeCloseTo(2 * top);
    // Still at its pace a second on (nothing in its way, the hull well ahead)...
    run(w, 1, { throttle: 1 });
    expect(p.speed).toBeGreaterThan(1.9 * top);
    // ...and braked into place beside it soon after.
    let there = -1;
    for (let t = 1; t < 12 && there < 0; t += 0.1) {
      run(w, 0.1, { throttle: 1 });
      if (Math.abs(off(w, p)) < 12 && Math.abs(p.speed - w.behemoth.vx) < 10) there = t;
    }
    expect(there).toBeGreaterThanOrEqual(0);
    expect(there).toBeLessThan(9);
  });

  it('stay beside the hull at whatever speed it makes, and never speed off', { timeout: 30_000 }, () => {
    const w = battle('gauntlet');
    const p = awaitRaid(w);
    const b = w.behemoth;
    const pace = TRAIN.raid.pace * speedLimits(b).top;
    run(w, 10);
    let beside = 0;
    let steps = 0;
    // Half a minute of cruising, surging, and braking.
    for (let t = 0; t < 30; t += 0.1) {
      run(w, 0.1, { throttle: t < 8 ? 0 : t < 18 ? 1 : t < 24 ? -1 : 0 });
      steps++;
      if (Math.abs(off(w, p)) < 24) beside++;
      expect(p.state).toBe('running');
      expect(p.speed).toBeLessThan(pace * 0.8);
    }
    expect(beside / steps).toBeGreaterThan(0.9);
    expect(Math.abs(p.speed - b.vx)).toBeLessThan(10);
    expect(w.objective.lost).toBe(0);
  });

  it('mostly one at a time: the next waits until the one beside the hull is destroyed, then comes after a short respite', { timeout: 30_000 }, () => {
    const was = TRAIN.raid.pair;
    TRAIN.raid.pair = 0;
    try {
      const w = battle('gauntlet');
      const events: SimEvent[] = [];
      const a = awaitRaid(w, events);
      run(w, 3 * GAUNTLET.every[1], {}, events);
      expect(events.filter((e) => e.type === 'trainRaid')).toHaveLength(1);
      expect(raids(w).filter((q) => q.state === 'running')).toEqual([a]);
      const t0 = w.time;
      destroyEnemy(w, unitOf(w, a.first)!, 'shot');
      // (Counted by its whistle: a wrecked train's parting leaves new pieces of its own.)
      for (let t = 0; t < 60 && events.filter((e) => e.type === 'trainRaid').length < 2; t += 0.1) run(w, 0.1, {}, events);
      expect(events.filter((e) => e.type === 'trainRaid')).toHaveLength(2);
      expect(w.time - t0).toBeGreaterThanOrEqual(TRAIN.raid.respite - 0.2);
    } finally {
      TRAIN.raid.pair = was;
    }
  });

  it('now and then a pair: the second comes up the other rail a few seconds behind, they ride side by side, and no third joins them', { timeout: 30_000 }, () => {
    expect(TRAIN.raid.pair).toBeGreaterThan(0);
    expect(TRAIN.raid.pair).toBeLessThanOrEqual(0.3);
    const was = TRAIN.raid.pair;
    TRAIN.raid.pair = 1;
    try {
      const w = battle('gauntlet');
      const events: SimEvent[] = [];
      const a = awaitRaid(w, events);
      const t0 = w.time;
      const b2 = awaitRaid(w, events);
      expect(w.time - t0).toBeLessThan(TRAIN.raid.pairGap + 3);
      expect(new Set([a.track, b2.track]).size).toBe(2);
      run(w, 3 * GAUNTLET.every[1], {}, events);
      expect(events.filter((e) => e.type === 'trainRaid')).toHaveLength(2);
      expect(raids(w).filter((q) => q.state === 'running')).toHaveLength(2);
      // Both beside the hull, not exactly abreast of each other.
      expect(Math.abs(off(w, a))).toBeLessThan(24);
      expect(Math.abs(off(w, b2))).toBeLessThan(24);
      expect(Math.abs(mid(w, a) - mid(w, b2))).toBeGreaterThan(10);
      // In an Intercept they have one track, so there's never a pair.
      const i = battle('intercept');
      awaitRaid(i);
      run(i, 2 * INTERCEPT.every[1]);
      expect(raids(i).filter((q) => q.state === 'running')).toHaveLength(1);
    } finally {
      TRAIN.raid.pair = was;
    }
  });

  it('pairs are the exception over a run of Gauntlets', { timeout: 30_000 }, () => {
    let trains = 0;
    let paired = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = battle('gauntlet', undefined, { seed });
      const starts: number[] = [];
      for (let t = 0; t < 400 && w.train!.raid!.left > 0; t += 0.5) {
        for (const e of run(w, 0.5)) if (e.type === 'trainRaid') starts.push(w.time);
        // Each one destroyed a little after it arrives.
        for (const q of raids(w)) if (q.state === 'running' && w.time - (starts.at(-1) ?? 0) > 6) destroyEnemy(w, unitOf(w, q.first) ?? w.enemies.find((e) => e.alive && e.train)!, 'shot');
      }
      trains += starts.length;
      for (let k = 1; k < starts.length; k++) if (starts[k]! - starts[k - 1]! < TRAIN.raid.pairGap + 3) paired++;
    }
    expect(trains).toBeGreaterThan(50);
    expect(paired).toBeGreaterThan(0);
    expect(paired / trains).toBeLessThan(0.3);
  });

  it('run on at their pace beside a hull that can\'t move, and once the battle is won', () => {
    for (const how of ['immobilized', 'extracted'] as const) {
      const w = battle('gauntlet');
      const p = awaitRaid(w);
      run(w, 8);
      expect(Math.abs(off(w, p))).toBeLessThan(24);
      if (how === 'immobilized') w.behemoth.immobilized = true;
      else w.extractedAt = w.time;
      const pace = TRAIN.raid.pace * train(w).top;
      run(w, 5);
      expect(p.speed, how).toBeGreaterThan(pace - 1);
      expect(mid(w, p), how).toBeGreaterThan(w.behemoth.x + 100);
    }
  });

  it('never runs into the tail of a train ahead of it on its track', () => {
    const w = battle('gauntlet');
    const events: SimEvent[] = [];
    const first = awaitRaid(w, events);
    // Once the first is beside the hull, a second, as for a pair, but put on the same track: it
    // comes up behind the first at full pace.
    run(w, 8, {}, events);
    w.train!.raid!.pair = true;
    w.train!.raid!.next = w.time;
    const next = awaitRaid(w, events, 20);
    next.track = first.track;
    const tr = train(w);
    const nose = (q: TrainPiece) => tr.vehicles[q.first]!.x + tr.vehicles[q.first]!.car.length / 2;
    const tail = (q: TrainPiece) => tr.vehicles[q.last]!.x - tr.vehicles[q.last]!.car.length / 2;
    let closest = Infinity;
    for (let t = 0; t < 15; t += 0.1) {
      run(w, 0.1, {}, events);
      closest = Math.min(closest, tail(first) - nose(next));
    }
    // It closed right up behind and stayed off it.
    expect(closest).toBeLessThan(TRAIN.raid.gap + 30);
    expect(closest).toBeGreaterThan(0);
    expect(next.speed).toBeLessThan(TRAIN.raid.pace * tr.top * 0.8);
    expect(events.filter((e) => e.type === 'trainDerail')).toHaveLength(0);
  });

  it('doesn\'t start on a track that\'s cut between where it would start and the frame', () => {
    const w = battle('gauntlet');
    const events: SimEvent[] = [];
    // Both tracks broken just behind the frame, out of sight.
    const cutAt = () => Math.floor((w.frame.left - TRAIN.raid.behind / 2) / TS);
    const real = w.terrain.lineCut.bind(w.terrain);
    let cutCol = cutAt();
    w.terrain.lineCut = (col: number, track: 0 | 1 = 0) => col === cutCol || real(col, track);
    for (let t = 0; t < GAUNTLET.first + 20; t += 0.1) {
      cutCol = cutAt();
      run(w, 0.1, {}, events);
    }
    expect(events.some((e) => e.type === 'trainRaid')).toBe(false);
    // The break left behind, they come.
    cutCol = -999;
    expect(awaitRaid(w, events, 30)).toBeDefined();
    expect(events.filter((e) => e.type === 'trainDerail')).toHaveLength(0);
  });
});

describe('what a wreck leaks (SPEC §7.3)', () => {
  const was = { ...TRAIN.leak };
  afterEach(() => Object.assign(TRAIN.leak, was));
  /** A short train with its second car destroyed, and the battle run on a while. */
  function wrecked(seconds: number): { w: World; events: SimEvent[]; wreck: { x: number; y: number } } {
    const w = battle('intercept', ['engine', 'boxcar', 'boxcar']);
    train(w).raid = null;
    run(w, 6);
    destroyEnemy(w, unitOf(w, 1)!, 'shot');
    return { w, events: run(w, seconds), wreck: train(w).vehicles[1]! };
  }

  it('plasma: a few pools land round it, one after another', () => {
    Object.assign(TRAIN.leak, { plasma: 1, oil: 0 });
    const { w, wreck } = wrecked(0.2);
    expect(w.pools).toHaveLength(0);
    const seen = new Set<number>();
    for (let t = 0; t < TRAIN.leak.spots[1] * TRAIN.leak.every[1] + 1; t += 0.1) {
      run(w, 0.1);
      for (const p of w.pools) seen.add(p.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(1);
    expect(seen.size).toBeLessThanOrEqual(TRAIN.leak.spots[1] * 3);
    expect(train(w).vehicles[1]!.leak).toBeUndefined();
    expect(w.spills).toHaveLength(0);
    void wreck;
  });

  it('oil: slicks that lie there until fire reaches one, and then it all burns', () => {
    Object.assign(TRAIN.leak, { plasma: 0, oil: 1, reach: [60, 70] });
    const { w, wreck } = wrecked(TRAIN.leak.spots[1] * TRAIN.leak.every[1] + 1);
    // Well clear of the wreck (which doesn't burn in these tests), they're just slicks.
    expect(w.spills.length).toBeGreaterThanOrEqual(1);
    for (const s of w.spills) {
      // (Each from its own wreck: what piled in behind the first leaks too.)
      const from = train(w).vehicles.filter((v) => v.state === 'wrecked');
      expect(from).toContain(wreck);
      expect(Math.max(...from.map((v) => Math.hypot(s.x - v.x, s.y - v.y)))).toBeGreaterThanOrEqual(60 - 1e-9);
      expect(s.radius).toBeGreaterThanOrEqual(TRAIN.leak.slick[0]);
    }
    const s = w.spills[0]!;
    const n = w.spills.length;
    const key = Math.floor(s.x / TS) * 4096 + Math.floor(s.y / TS);
    expect(w.fires.has(key)).toBe(false);
    // A burning tile under it sets it off: the slick is gone, and its ground burns as spilt fuel does.
    w.fires.set(key, { col: Math.floor(s.x / TS), row: Math.floor(s.y / TS), age: 0, fuel: 0.5 });
    const events = run(w, 0.1);
    expect(events.find((e) => e.type === 'oilIgnite')).toMatchObject({ x: s.x, y: s.y });
    expect(w.spills.length).toBeLessThan(n);
    expect(w.spills).not.toContain(s);
    expect(w.fires.get(key)!.fuel).toBeGreaterThan(OIL.burn - 1);
  });
});

describe('Gauntlet (SPEC §4.4): attack trains, and no armored train', () => {
  let afterGauntlet = () => {};
  afterEach(() => {
    afterGauntlet();
    afterGauntlet = () => {};
  });

  it('sends a fixed number up either track, their engines the targets', () => {
    // (No pairs here: this one is about the gap between trains that come singly.)
    const pair = TRAIN.raid.pair;
    TRAIN.raid.pair = 0;
    afterGauntlet = () => (TRAIN.raid.pair = pair);
    const w = battle('gauntlet');
    const tr = train(w);
    expect(tr.main).toBe(false);
    expect(tr.vehicles).toHaveLength(0);
    expect(w.terrain.hasLine).toBe(true);
    expect(w.objective.total).toBe(GAUNTLET.count!.normal);
    const events: SimEvent[] = [];
    const tracks = new Set<number>();
    let cabooses = 0;
    let last = 0;
    for (let n = 0; n < GAUNTLET.count!.normal; n++) {
      const p = awaitRaid(w, events);
      tracks.add(p.track);
      if (n > 0) expect(w.time - last).toBeGreaterThanOrEqual(GAUNTLET.every[0] - 0.2);
      last = w.time;
      const engine = unitOf(w, p.first)!;
      expect(engine.def.id).toBe('trainEngine');
      expect(engine.objective).toBe(true);
      for (let i = p.first + 1; i <= p.last; i++) expect(unitOf(w, i)!.objective).toBe(false);
      if (tr.vehicles[p.last]!.car.id === 'caboose') cabooses++;
      // They stay until destroyed, one to a rail: its engine goes, so the next can come.
      destroyEnemy(w, engine, 'shot');
    }
    expect(tracks.size).toBe(2);
    expect(cabooses).toBeGreaterThan(0);
    expect(cabooses).toBeLessThan(GAUNTLET.count!.normal);
    // No more after the last.
    run(w, GAUNTLET.every[1] + 5, {}, events);
    expect(events.filter((e) => e.type === 'trainRaid')).toHaveLength(GAUNTLET.count!.normal);
  });

  it('counts each engine destroyed, and brings the extraction line in after the last; while one lives, it isn\'t over', () => {
    const w = battle('gauntlet');
    const total = GAUNTLET.count!.normal;
    const exit = w.exitX;
    const events: SimEvent[] = [];
    // All but the last destroyed as they start.
    let p = awaitRaid(w, events);
    for (let n = 1; n < total; n++) {
      destroyEnemy(w, unitOf(w, p.first)!, 'shot');
      p = awaitRaid(w, events);
    }
    // The last one rides beside the hull: nothing has got away, and the Gauntlet goes on.
    run(w, 40, {}, events);
    expect(w.objective.destroyed).toBe(total - 1);
    expect(w.objective.lost).toBe(0);
    expect(events.some((e) => e.type === 'raidsOver')).toBe(false);
    expect(w.exitX).toBe(exit);
    // Its engine destroyed: every raider accounted for, and the line comes in.
    destroyEnemy(w, unitOf(w, p.first)!, 'shot');
    for (let t = 0; t < 30 && !events.some((e) => e.type === 'raidsOver'); t += 0.5) run(w, 0.5, {}, events);
    expect(w.objective.destroyed).toBe(total);
    expect(objectiveComplete(w.objective)).toBe(true);
    expect(events.filter((e) => e.type === 'raidsOver')).toHaveLength(1);
    expect(w.exitX).toBeLessThan(exit);
    expect(w.exitX).toBeLessThanOrEqual(Math.max(w.behemoth.x, w.frame.left) + TRAIN.extractAhead);
    expect(frameRight(w.frame)).toBeGreaterThan(0);
  });
});

describe('a shield car (SPEC-armored-train.md §T6)', () => {
  const S: TrainCarId = 'shieldCar';
  /** A shield car alone behind its engine, the hull abreast of it in the lane, and its arm swung out. */
  function shielded(): { w: World; car: Enemy } {
    const w = battle('intercept', ['engine', S, 'boxcar']);
    train(w).raid = null;
    const car = unitOf(w, 1)!;
    w.dev.frozen = true;
    w.behemoth.x = car.x;
    w.behemoth.y = w.terrain.laneY(car.x);
    w.dev.frozen = false;
    return { w, car };
  }

  it('swings its arm toward the Behemoth, no faster than it turns', () => {
    const { w, car } = shielded();
    const def = car.def.shield!;
    const want = Math.atan2(w.behemoth.y - car.y, w.behemoth.x - car.x);
    const start = car.turret;
    expect(Math.abs(start - want)).toBeGreaterThan(1);
    w.dev.frozen = true;
    // (The train is frozen with it, so the car holds still; shields are stepped with the train.)
    w.dev.frozen = false;
    const per = ((def.degPerSec * Math.PI) / 180) / 60;
    const b = w.behemoth;
    for (let i = 0; i < 20; i++) {
      const was = car.turret;
      b.x = car.x;
      b.vx = 0;
      stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y, throttle: -1 });
      expect(Math.abs(car.turret - was)).toBeLessThanOrEqual(per + 1e-9);
    }
    expect(Math.abs(car.turret - start)).toBeGreaterThan(per * 10);
    // The plate stands off from the car, square to the arm.
    const p = shieldPlate(car)!;
    expect(Math.hypot((p.x0 + p.x1) / 2 - car.x, (p.y0 + p.y1) / 2 - car.y)).toBeCloseTo(def.reach);
    expect(Math.hypot(p.x1 - p.x0, p.y1 - p.y0)).toBeCloseTo(def.width);
  });

  it('stops direct fire on its plate and lets lobbed shells over; from behind the plate it can be hit', () => {
    const { w, car } = shielded();
    const b = w.behemoth;
    const toHull = Math.atan2(b.y - car.y, b.x - car.x);
    car.turret = toHull;
    w.dev.frozen = true;
    const fire = (weapon: keyof typeof WEAPONS, from: { x: number; y: number }, lob = false): SimEvent[] => {
      const angle = Math.atan2(car.y - from.y, car.x - from.x);
      const d = Math.hypot(car.x - from.x, car.y - from.y);
      spawnProjectile(w, 'player', WEAPONS[weapon], from.x, from.y, angle, lob ? { fuse: d } : {});
      const events: SimEvent[] = [];
      for (let i = 0; i < 180; i++) {
        stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
        events.push(...w.events);
        w.events.length = 0;
      }
      return events;
    };
    const hull = { x: b.x, y: b.y };
    const hp = car.hp;
    // A flat shot from the hull's side: stopped on the plate, the car untouched.
    expect(shieldStop(w, hull.x, hull.y, car.x, car.y)).not.toBeNull();
    expect(fire('autocannon', hull).some((e) => e.type === 'shieldBlock')).toBe(true);
    expect(car.hp).toBe(hp);
    // A beam the same.
    const beam = fireBeam(w, WEAPONS.beamLaser, hull.x, hull.y, Math.atan2(car.y - hull.y, car.x - hull.x));
    expect(beam.hit).toBe(true);
    expect(Math.hypot(beam.x - car.x, beam.y - car.y)).toBeGreaterThan(car.def.radius);
    expect(car.hp).toBe(hp);
    expect(w.events.some((e) => e.type === 'shieldBlock')).toBe(true);
    w.events.length = 0;
    // A lobbed shell comes down on it over the plate.
    expect(fire('mortar', hull, true).some((e) => e.type === 'shieldBlock')).toBe(false);
    expect(car.hp).toBeLessThan(hp);
    // And from the far side of the car, where the plate isn't, a flat shot goes home.
    const left = car.hp;
    const far = { x: car.x - Math.cos(toHull) * 44, y: car.y - Math.sin(toHull) * 44 };
    expect(shieldStop(w, far.x, far.y, car.x, car.y)).toBeNull();
    fire('autocannon', far);
    expect(car.hp).toBeLessThan(left);
  });

  it('is out of reach in a tunnel, like everything on the line there', () => {
    const w = battle('intercept', ['engine', S, 'boxcar']);
    train(w).raid = null;
    const tr = train(w);
    // Run until the engine is under the first crossover.
    let under = false;
    for (let t = 0; t < 120 && !under; t += 0.1) {
      run(w, 0.1, { throttle: 1 });
      under = w.terrain.underground(tr.vehicles[0]!.x);
    }
    expect(under).toBe(true);
    const engine = unitOf(w, 0)!;
    expect(engine.ai.under).toBe(true);
    expect(sealed(engine)).toBe(true);
    expect(trainBodies(w).some((body) => body.index === 0)).toBe(false);
    // The car behind it hasn't gone in yet.
    const car = unitOf(w, 2)!;
    if (!w.terrain.underground(car.x)) {
      expect(sealed(car)).toBe(false);
      expect(trainBodies(w).some((body) => body.index === 2)).toBe(true);
    }
    // It comes out the far end on the other side of the field, and back into the fight.
    const side = w.terrain.lineSideAt(engine.x - 400);
    for (let t = 0; t < 30 && engine.ai.under; t += 0.1) run(w, 0.1, { throttle: 1 });
    expect(engine.ai.under).toBeUndefined();
    expect(sealed(engine)).toBe(false);
    run(w, 6, { throttle: 1 });
    expect(w.terrain.lineSideAt(engine.x)).toBe(-side);
  });
});
