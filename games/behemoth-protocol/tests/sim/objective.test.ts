import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../../src/content/enemies';
import { MODES, MODE_IDS } from '../../src/content/modes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { pathBlocked } from '../../src/sim/ai/nav';
import { destroyEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { objectiveBonus, objectiveComplete, objectivePercent, planFortress } from '../../src/sim/objective';
import { battleObjective, completeBattle, enterMapNode, newRun } from '../../src/sim/run';
import { generateMap } from '../../src/sim/sectorMap';
import { hashSeed } from '../../src/sim/rng';
import { Terrain } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { parseRun, serializeRun } from '../../src/save/runSave';
import { hush } from './hush';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;

/** A quiet field (no posts, no waves) and a Behemoth that can't break. */
function world(opts: Partial<WorldOptions> & { objective: WorldOptions['objective'] }): World {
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

function run(w: World, n: number, cmd: Partial<PlayerCommand> = {}, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

/** Steps until the frame has spawned the fortress guns. */
function reachFortress(w: World): void {
  for (let i = 0; i < 60 * 300 && w.objective.fortress; i++) run(w, 1, { throttle: 1 });
}

const targets = (w: World) => w.enemies.filter((e) => e.alive && e.objective);

describe('modes on the map', () => {
  it('the opening battle is an Assault; later battles draw every mode a node can be (never Pursuit yet), Assault the commonest', () => {
    const count: Record<string, number> = Object.fromEntries(MODE_IDS.map((m) => [m, 0]));
    for (let seed = 1; seed <= 40; seed++) {
      const map = generateMap(seed);
      expect(map.sectors[0]!.nodes[0]!.battle!.mode).toBe('assault');
      for (const s of map.sectors) for (const n of s.nodes) if (n.battle && !(s === map.sectors[0] && n.layer === 0)) count[n.battle.mode]!++;
    }
    // Pursuit is a first slice, fought only from `?mode=pursuit` and the mission builder: no node draws it.
    expect(MODES.pursuit.weight).toBe(0);
    expect(count.pursuit).toBe(0);
    for (const m of MODE_IDS) if (m !== 'pursuit') expect(count[m]).toBeGreaterThan(0);
    expect(count.assault).toBeGreaterThan(count.breach!);
    expect(count.assault).toBeGreaterThan(count.chase!);
    expect(count.chase).toBeGreaterThan(count.intercept!);
  });

  it('a sector holds at most one armored train, and never as its opening battle', () => {
    let trains = 0;
    for (let seed = 1; seed <= 120; seed++) {
      for (const s of generateMap(seed).sectors) {
        const nodes = s.nodes.filter((n) => n.battle?.mode === 'intercept');
        expect(nodes.length).toBeLessThanOrEqual(MODES.intercept.perSector!);
        expect(nodes.every((n) => n.layer > 0 && n.layer < s.layers - 1)).toBe(true);
        trains += nodes.length;
      }
    }
    // About one sector in two has one.
    expect(trains).toBeGreaterThan(120);
    expect(trains).toBeLessThan(300);
  });

  it('the save keeps a Breach or Chase node and rejects a mode it doesn’t know', () => {
    const bad = (mode: string) => {
      const file = JSON.parse(serializeRun(enterMapNode(newRun(3), { sector: 0, node: 0 })));
      file.run.map.sectors[0].nodes[0].battle.mode = mode;
      return parseRun(JSON.stringify(file));
    };
    expect(bad('breach')).not.toBeNull();
    expect(bad('chase')).not.toBeNull();
    expect(bad('duel')).toBeNull();
  });

  it('the battle’s objective is its node’s mode and strength; a practice override wins', () => {
    const run = enterMapNode(newRun(3), { sector: 0, node: 0 });
    expect(battleObjective(run)).toEqual({ mode: 'assault', strength: 'normal' });
    expect(battleObjective(run, 'chase')).toEqual({ mode: 'chase', strength: 'normal' });
  });

  it('an Assault has no targets and pays no objective bonus', () => {
    const w = world({ objective: { mode: 'assault', strength: 'normal' } });
    expect(w.objective.total).toBe(0);
    expect(objectiveBonus(w.objective)).toBe(0);
    expect(w.enemies).toHaveLength(0);
  });
});

describe('breach', () => {
  it('the fortress stands about two-thirds of the way up, clear of rivers, the same for the same seed', () => {
    let dry = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const recipe = { biome: 'temperate' as const, approach: 'river' as const };
      const terrainSeed = hashSeed(seed, 0x7e44);
      const spec = planFortress(seed, terrainSeed, 21, recipe, 70, 5070, 'normal');
      expect(planFortress(seed, terrainSeed, 21, recipe, 70, 5070, 'normal')).toEqual(spec);
      const x = spec.col * TS;
      expect(x).toBeGreaterThan(70 + 5000 * 0.45);
      expect(x).toBeLessThan(70 + 5000 * 0.8);
      expect(spec.guns).toBe(MODES.breach.fortress!.guns.normal);
      // No water or bank anywhere along the wall, its trap belt, or its bunkers.
      const t = new Terrain(terrainSeed, 21, { ...recipe, fortress: spec });
      t.ensure(0, (spec.col + CHUNK) * TS);
      const wet = (c: number) => Array.from({ length: 21 }, (_, r) => t.tile(c, r)!.mat).some((m) => m === 'water' || m === 'shallows');
      if (![spec.col - 4, spec.col - 3, spec.col, spec.col + 2].some(wet)) dry++;
    }
    // Rivers come about every other chunk on this approach; the wall still finds dry ground.
    expect(dry).toBe(12);
  });

  it('the wall holds a gap for each gun and its gates; the rest of it is wall', () => {
    const spec = { col: 40, guns: 4, gates: 2, gateWidth: [3, 4] as const };
    const t = new Terrain(7, 21, { biome: 'temperate', approach: null, fortress: spec });
    t.ensure(0, 60 * TS);
    const plan = t.fortress()!;
    expect(plan.col).toBe(40);
    expect(plan.embrasures).toHaveLength(4);
    expect(plan.gates).toHaveLength(2);
    for (const [a, b] of plan.embrasures) {
      expect(b - a).toBe(2);
      for (let r = a; r < b; r++) expect(t.tile(40, r)!.mat).toBe('ground');
      for (const [g0, g1] of plan.gates) expect(b <= g0 || a >= g1).toBe(true);
    }
    const open = (r: number) => [...plan.gates, ...plan.embrasures].some(([a, b]) => r >= a && r < b);
    for (let r = 0; r < 21; r++) if (!open(r)) expect(['wall', 'rock']).toContain(t.tile(40, r)!.mat);
  });

  it('a narrow field still fits the guns: the gates narrow first', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = new Terrain(seed, 18, { biome: 'temperate', approach: null, fortress: { col: 40, guns: 5, gates: 2, gateWidth: [3, 4] } });
      const plan = t.fortress()!;
      expect(plan.embrasures).toHaveLength(5);
      const all = [...plan.gates, ...plan.embrasures].sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < all.length; i++) expect(all[i]![0]).toBeGreaterThanOrEqual(all[i - 1]![1]);
      expect(all.at(-1)![1]).toBeLessThanOrEqual(18);
    }
  });

  it('places its guns as the frame reaches the wall: targets, set in the wall, facing the approach, never moving', () => {
    const w = world({ objective: { mode: 'breach', strength: 'strong' } });
    const plan = w.terrain.fortress()!;
    expect(w.objective.total).toBe(plan.embrasures.length);
    expect(targets(w)).toHaveLength(0);
    reachFortress(w);
    const guns = targets(w);
    expect(guns).toHaveLength(w.objective.total);
    expect(frameRight(w.frame)).toBeLessThan(plan.col * TS);
    for (const g of guns) {
      expect(g.x).toBeCloseTo((plan.col + 0.5) * TS);
      expect(g.heading).toBeCloseTo(Math.PI);
      expect([...MODES.breach.fortress!.units, MODES.breach.fortress!.howitzer.unit]).toContain(g.def.id);
    }
    const where = guns.map((g) => [g.x, g.y]);
    run(w, 120, { throttle: -1 });
    expect(targets(w).map((g) => [g.x, g.y])).toEqual(where);
    // They're armed and they fire.
    const fired = run(w, 600, { throttle: -1 }).filter((e) => e.type === 'fire' && e.owner === 'enemy');
    expect(fired.length).toBeGreaterThan(0);
  });

  it('the position at each end of the wall is a howitzer pit; the rest take the units in turn', () => {
    const f = MODES.breach.fortress!;
    for (const strength of ['normal', 'strong', 'objective'] as const) {
      const w = world({ objective: { mode: 'breach', strength } });
      const ids = w.objective.fortress!.guns.map((g) => g.id);
      expect(ids).toHaveLength(f.guns[strength]);
      expect(ids[0]).toBe(f.howitzer.unit);
      expect(ids.at(-1)).toBe(f.howitzer.unit);
      expect(ids.slice(1, -1)).toEqual(f.units.slice(0, ids.length - 2));
    }
  });

  it('a howitzer pit marks a zone and lobs onto it over the wall', () => {
    const w = world({ objective: { mode: 'breach', strength: 'normal' } });
    reachFortress(w);
    const pits = targets(w).filter((e) => e.def.id === 'howitzerPit');
    expect(pits.length).toBeGreaterThanOrEqual(2);
    const events = run(w, 60 * 12, { throttle: -1 });
    expect(events.some((e) => e.type === 'barrage' && e.radius === WEAPONS.pitHowitzer.barrage!.radius)).toBe(true);
    expect(events.some((e) => e.type === 'fire' && e.owner === 'enemy' && e.weapon === 'pitHowitzer')).toBe(true);
  });

  it('rock never fills a gun position, and a position with rock in front of it lobs instead', () => {
    const f = MODES.breach.fortress!;
    let shut = 0;
    let inner = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const w = world({ seed, recipe: { biome: 'desert', approach: 'pass' }, objective: { mode: 'breach', strength: 'objective' } });
      const plan = w.terrain.fortress()!;
      w.terrain.ensure((plan.col - 8) * TS, (plan.col + 1) * TS);
      for (const [a, b] of plan.embrasures) for (let r = a; r < b; r++) expect(w.terrain.tile(plan.col, r)!.mat).not.toBe('rock');
      // Skip the journey: the frame is put at the wall, and the guns are placed on the next step.
      w.frame.left = w.objective.fortress!.x;
      run(w, 1);
      const guns = targets(w).sort((p, q) => p.y - q.y);
      expect(guns).toHaveLength(plan.embrasures.length);
      guns.slice(1, -1).forEach((g, i) => {
        const [a] = plan.embrasures[i + 1]!;
        const rock = [1, 2, 3, 4].some((d) => [a, a + 1].some((r) => w.terrain.tile(plan.col - d, r)?.mat === 'rock'));
        inner++;
        if (rock) shut++;
        expect(g.def.id === f.howitzer.unit).toBe(rock);
      });
    }
    // The sample has both kinds.
    expect(shut).toBeGreaterThan(0);
    expect(shut).toBeLessThan(inner);
  });

  it('every gun destroyed completes it and pays the whole bonus; some pay their share as they fall', () => {
    const w = world({ objective: { mode: 'breach', strength: 'normal' } });
    reachFortress(w);
    const guns = targets(w);
    const events: SimEvent[] = [];
    const salvage0 = w.stats.salvage;
    destroyEnemy(w, guns[0]!, 'shot');
    events.push(...w.events.splice(0));
    expect(w.objective.destroyed).toBe(1);
    expect(objectivePercent(w.objective)).toBe(Math.round(100 / guns.length));
    expect(objectiveBonus(w.objective)).toBe(Math.round(MODES.breach.bonus / guns.length));
    // Banked at once, with the gun's own salvage, each flying from where the gun stood.
    const share = Math.round(MODES.breach.bonus / guns.length);
    expect(w.stats.salvage - salvage0).toBe(guns[0]!.def.salvage + share);
    expect(events.filter((e) => e.type === 'salvage').map((e) => e.type === 'salvage' && [e.source, e.amount])).toEqual([
      ['unit', guns[0]!.def.salvage],
      ['objective', share],
    ]);
    for (const g of guns.slice(1)) destroyEnemy(w, g, 'shot');
    events.push(...w.events.splice(0));
    expect(objectiveComplete(w.objective)).toBe(true);
    expect(objectiveBonus(w.objective)).toBe(MODES.breach.bonus);
    expect(objectivePercent(w.objective)).toBe(100);
    const paid = events.filter((e) => e.type === 'salvage' && e.source === 'objective').reduce((n, e) => n + (e.type === 'salvage' ? e.amount : 0), 0);
    expect(paid).toBe(MODES.breach.bonus);
    const calls = events.filter((e) => e.type === 'objective');
    expect(calls).toHaveLength(guns.length);
    expect(calls.at(-1)).toMatchObject({ what: 'destroyed', done: true });
  });

  it('plowing into a gun destroys it (a heavy ram)', () => {
    const w = world({ objective: { mode: 'breach', strength: 'normal' } });
    reachFortress(w);
    const g = targets(w)[0]!;
    const b = w.behemoth;
    g.x = b.x + b.chassis.length / 2 + 2;
    g.y = b.y;
    const events = run(w, 30, { throttle: 1 });
    expect(g.alive).toBe(false);
    expect(w.objective.destroyed).toBe(1);
    expect(events.some((e) => e.type === 'collision' && e.obstacle === 'heavy')).toBe(true);
  });

  it('guns left behind are lost, and the battle still extracts', () => {
    const w = world({ objective: { mode: 'breach', strength: 'normal' }, battleLength: 2400 });
    // Keep the guns from being rammed: move them to the field edges, out of the lane.
    reachFortress(w);
    for (const [i, g] of targets(w).entries()) g.y = i % 2 === 0 ? 12 : w.terrain.height - 12;
    const events = run(w, 60 * 200, { throttle: 1 });
    expect(w.extractedAt).not.toBeNull();
    expect(w.objective.destroyed + w.objective.lost).toBe(w.objective.total);
    expect(events.some((e) => e.type === 'objective' && e.what === 'lost')).toBe(true);
  });

  it('a won battle reports the objective and the salvage its share paid', () => {
    const run0 = enterMapNode(newRun(3), { sector: 0, node: 0 });
    const w = world({ objective: { mode: 'breach', strength: 'normal' } });
    reachFortress(w);
    const guns = targets(w);
    const before = w.stats.salvage;
    destroyEnemy(w, guns[0]!, 'shot');
    w.extractedAt = w.time;
    const won = completeBattle(run0, w);
    const share = Math.round(MODES.breach.bonus / guns.length);
    expect(won.lastBattle!.objective).toEqual({ mode: 'breach', destroyed: 1, total: guns.length, salvage: share });
    // The share is in the battle's salvage (banked when the gun fell), not the extraction bonus.
    expect(won.lastBattle!.bonus).toBe(currentSalvage(run0));
    expect(won.lastBattle!.salvage - before).toBe(guns[0]!.def.salvage + share);
  });
});

/** The opening node's extraction reward. */
function currentSalvage(r: ReturnType<typeof newRun>): number {
  return r.map.sectors[0]!.nodes[0]!.battle!.salvage;
}

describe('chase', () => {
  it('the convoy starts ahead: haulers (the targets) each with its gun trucks, a mine layer, and its hovercraft screen', () => {
    const w = world({ objective: { mode: 'chase', strength: 'normal' } });
    const c = MODES.chase.convoy!;
    expect(targets(w)).toHaveLength(c.haulers.normal);
    expect(w.objective.total).toBe(c.haulers.normal);
    expect(w.enemies.filter((e) => e.def.id === 'mineLayer')).toHaveLength(c.layers.normal);
    expect(w.enemies.filter((e) => e.def.id === c.guards.unit)).toHaveLength(targets(w).length * c.guards.count);
    expect(w.enemies.filter((e) => e.role?.kind === 'screen').map((e) => e.def.id)).toEqual(Array(c.start.hovercraft!).fill('hovercraft'));
    expect(w.objective.reinforce).toMatchObject({ left: c.reinforce.count.normal });
    for (const e of w.enemies.filter((x) => x.def.behavior.kind === 'convoy')) {
      expect(e.x).toBeGreaterThan(w.behemoth.x + 80);
      // Only the gun trucks shoot.
      if (e.def.id !== 'gunTruck') expect(e.weapon).toBeNull();
    }
    const layer = w.enemies.find((e) => e.def.id === 'mineLayer')!;
    for (const h of targets(w)) expect(h.x).toBeGreaterThan(layer.x);
  });

  it('runs a little faster than the Behemoth cruises; a damaged hauler slows down', () => {
    // Seed 2: open going for the lead hauler. Since the convoy lays the ground it drives over (Dec 22, 2026,
    // FEATURES §7 "Stuck at water"), the default seed's lead crosses a hedgerow here and makes less than cruise.
    const w = world({ seed: 2, objective: { mode: 'chase', strength: 'normal' } });
    expect(w.objective.convoySpeed).toBeCloseTo(MODES.chase.convoy!.speed * w.behemoth.chassis.speed.cruise);
    // Past the start (the head begins beside a river and works round to the ford).
    run(w, 60 * 8);
    const [a, b] = targets(w);
    b!.hp = b!.def.hp * 0.2;
    const x0 = [a!.x, b!.x];
    run(w, 300);
    const da = a!.x - x0[0]!;
    const db = b!.x - x0[1]!;
    expect(da / 5).toBeGreaterThan(w.behemoth.chassis.speed.cruise * 0.95);
    expect(db).toBeLessThan(da * 0.8);
  });

  it('a hauler past the extraction line has escaped: lost, not a kill', () => {
    const w = world({ objective: { mode: 'chase', strength: 'normal' }, battleLength: 900 });
    const events = run(w, 60 * 25, { throttle: -1 });
    expect(w.objective.lost).toBeGreaterThan(0);
    expect(w.objective.destroyed).toBe(0);
    expect(events.some((e) => e.type === 'objective' && e.what === 'lost')).toBe(true);
  });

  it('running a hauler down destroys it and counts', () => {
    const w = world({ objective: { mode: 'chase', strength: 'normal' } });
    const h = targets(w)[0]!;
    const b = w.behemoth;
    h.x = b.x + b.chassis.length / 2 + 1;
    h.y = b.y;
    h.hp = 1e-3;
    run(w, 2, { throttle: 1 });
    expect(h.alive).toBe(false);
    expect(w.objective.destroyed).toBe(1);
  });
});

describe('hovercraft', () => {
  it('skims over water and ice that stop tracked vehicles, and never needs a ford', () => {
    const w = createWorld({ ...OPTS, seed: 4 });
    const t = w.terrain;
    // Find a deep-water tile ahead.
    t.ensure(0, 4000);
    let at: { x: number; y: number } | null = null;
    for (let c = 10; c < 250 && !at; c++) for (let r = 0; r < t.rows && !at; r++) if (t.tile(c, r)?.mat === 'water') at = { x: (c + 0.5) * TS, y: (r + 0.5) * TS };
    expect(at).not.toBeNull();
    expect(t.speedAt(at!.x, at!.y, 'tracked')).toBe(0);
    expect(t.speedAt(at!.x, at!.y, 'hover')).toBe(1);
    // Straight over it, where tracks are stopped (and have to route to a ford).
    const r = ENEMIES.hovercraft.radius;
    expect(pathBlocked(t, 'hover', r, at!.x - 8, at!.y, at!.x + 8, at!.y)).toBe(false);
    expect(pathBlocked(t, 'tracked', r, at!.x - 8, at!.y, at!.x + 8, at!.y)).toBe(true);
  });
});
