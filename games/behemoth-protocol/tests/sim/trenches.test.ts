import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { EnemyId } from '../../src/content/enemies';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { CONCEALMENT, POOL, TERRAIN_GEN, TRENCH } from '../../src/content/tuning';
import { WEAPONS, type FlameSpec, type RoundSpec, type ShellSpec } from '../../src/content/weapons';
import { footprint, IDLE_COMMAND, trailerBox, treadSets, type BehemothState, type PlayerCommand } from '../../src/sim/behemoth';
import { resolveTrailerCollisions } from '../../src/sim/collision';
import { devTrench } from '../../src/sim/dev';
import { damageEnemy, fireBeam, roundSpec, shotSpec } from '../../src/sim/projectiles';
import { igniteEnemy, shootFlame, splashFuel, stepFire } from '../../src/sim/fire';
import { spawnPool, stepPools } from '../../src/sim/pools';
import { shootRail } from '../../src/sim/rail';
import { shootArc } from '../../src/sim/arc';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { SIM_DT } from '../../src/sim/loop';
import { coverNear } from '../../src/sim/regiment';
import { newRun } from '../../src/sim/run';
import { digTrench, inTrench, trenchAt } from '../../src/sim/trenches';
import { missileLockTarget, spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** Trenches (SPEC §4.5 "Trenches"): dug ground troops on foot hide in, shoot from, take a quarter of direct fire and half of a burst in, and are never run over in. */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 21;
const HULLS: ChassisId[] = ['class2', 'lance', 'dreadnought', 'carrier', 'skimmer', 'strider'];

/** A battle on `chassis` over open ground, nothing else on the field, the hull in the middle of a row, its autos off. */
function world(chassis: ChassisId = 'class2', addons: AddonId[] = []): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(1, chassis, addons).behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  hush(w);
  b.y = Math.floor(b.y / TS) * TS + TS / 2;
  const from = Math.floor(footprint(b).x0 / TS) - 4;
  w.terrain.ensure(from * TS, (from + 90) * TS);
  for (let c = from; c < from + 90; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, 'ground');
  return w;
}

function setTile(w: World, col: number, row: number, mat: MaterialId): void {
  const t = w.terrain.tile(col, row)!;
  Object.assign(t, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
  delete t.art;
  delete t.links;
}

/** A straight trench down column `col`, across the whole field. */
function trenchColumn(w: World, col: number): void {
  for (let r = 0; r < ROWS; r++) setTile(w, col, r, 'trench');
}

/** A 3×3 block of `mat` round a point. */
function block(w: World, x: number, y: number, mat: MaterialId): void {
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) setTile(w, Math.floor(x / TS) + dc, Math.floor(y / TS) + dr, mat);
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

/** A unit that holds still; by default it never fires. */
function parked(w: World, id: EnemyId, x: number, y: number, fire = false): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, ...(fire ? {} : { fireRange: 0 }) };
  if (!fire) e.guns = [];
  e.vx = 0;
  e.cooldown = 0;
  e.turret = Math.atan2(w.behemoth.y - y, w.behemoth.x - x);
  return e;
}

/** The middle of a tile at a point. */
const mid = (x: number, y: number) => ({ x: (Math.floor(x / TS) + 0.5) * TS, y: (Math.floor(y / TS) + 0.5) * TS });
const aheadCol = (w: World, gap: number) => Math.floor(footprint(w.behemoth).x1 / TS) + gap;
const crushed = (log: SimEvent[]) => log.filter((e) => e.type === 'enemyDestroyed' && e.cause === 'crushed');
/** Everything the hull has that running something down could cost: armor, every drive set, every add-on's integrity. */
const wear = (b: BehemothState) => [...Object.values(b.armor).map((a) => a.hp), ...treadSets(b).map((t) => t.integrity.hp), ...b.addons.map((a) => a.integrity?.hp ?? 0), b.trailer?.armor.hp ?? 0];
/** Steps at full speed until the hull's tail is past world x (at most 12 s). */
function pass(w: World, x: number, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < 60 * 12 && footprint(w.behemoth).x0 <= x; i++) steps(w, 1, { throttle: 1 }, log);
  return log;
}
const streams = (w: World) => [w.rng, w.fireRng, w.rareRng, w.regimentRng].map((r) => r.state);

describe('the dig', () => {
  it('one tile wide, each tile joined to the next by a side, with one or two kinks of a column, the same for the same seed and place', () => {
    const counts = new Set<number>();
    for (const [seed, col] of [[1, 30], [2, 31], [3, 40], [7, 33], [11, 28], [13, 45], [17, 36], [19, 50]] as const) {
      const make = () => {
        const w = createWorld({ seed, frameWidth: 480, fieldRows: ROWS });
        w.terrain.ensure(0, 80 * TS);
        for (let c = 0; c < 80; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, 'ground');
        return w;
      };
      const tiles = digTrench(make().terrain, col, 1, ROWS - 2);
      expect(digTrench(make().terrain, col, 1, ROWS - 2), `seed ${seed}`).toEqual(tiles);
      for (let i = 1; i < tiles.length; i++) {
        const [a, b] = [tiles[i - 1]!, tiles[i]!];
        expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), `seed ${seed} tile ${i}`).toBe(1);
      }
      // Every row from the first to the last, each once but at a kink, where two tiles side by side.
      const rows = new Map<number, number>();
      for (const [, r] of tiles) rows.set(r, (rows.get(r) ?? 0) + 1);
      expect([...rows.keys()].sort((a, b) => a - b)).toEqual(Array.from({ length: ROWS - 2 }, (_, i) => i + 1));
      const kinks = [...rows.values()].filter((n) => n === 2).length;
      expect([...rows.values()].every((n) => n === 1 || n === 2)).toBe(true);
      expect(kinks).toBeGreaterThanOrEqual(1);
      expect(kinks).toBeLessThanOrEqual(TRENCH.kinks);
      counts.add(kinks);
      // A kink or two shifts it by a column or two from where it was asked.
      for (const [c] of tiles) expect(Math.abs(c - col)).toBeLessThanOrEqual(TRENCH.kinks);
      expect(tiles[0]).toEqual([col, 1]);
    }
    // Over eight places, both one kink and two.
    expect([...counts].sort()).toEqual([1, 2]);
  });

  it("draws nothing from any of the battle's streams, and pushes a tileChanged for each tile only when asked", () => {
    const w = world();
    const before = streams(w);
    const quiet = digTrench(w.terrain, aheadCol(w, 6), 0, ROWS - 1);
    expect(streams(w)).toEqual(before);
    expect(quiet.length).toBeGreaterThanOrEqual(ROWS);
    for (const [c, r] of quiet) expect(w.terrain.tile(c, r)!.mat).toBe('trench');
    const events: SimEvent[] = [];
    const loud = digTrench(w.terrain, aheadCol(w, 14), 0, ROWS - 1, events);
    expect(events).toEqual(loud.map(([col, row]) => ({ type: 'tileChanged', col, row, state: 'intact', mat: 'ground' })));
    expect(streams(w)).toEqual(before);
  });

  it('lays nothing on water, ice, rock, a bridge, a rail line, anything standing, or anything that stops shots: those are gaps', () => {
    const w = world();
    const col = aheadCol(w, 6);
    const kept: MaterialId[] = ['water', 'shallows', 'ice', 'thinIce', 'rock', 'bridge', 'track', 'ballast', 'rail', 'building', 'wall', 'bunker', 'forest', 'wreck', 'mine', 'tankTrap', 'glass'];
    // Every column a kink could reach, so whichever way it steps the row is the same.
    kept.forEach((mat, r) => {
      for (let c = col - TRENCH.kinks; c <= col + TRENCH.kinks; c++) setTile(w, c, r, mat);
    });
    const tiles = digTrench(w.terrain, col, 0, ROWS - 1);
    kept.forEach((mat, r) => {
      expect(tiles.some(([, tr]) => tr === r), mat).toBe(false);
      for (let c = col - TRENCH.kinks; c <= col + TRENCH.kinks; c++) expect(w.terrain.tile(c, r)!.mat, mat).toBe(mat);
    });
    // The open rows past them are dug.
    for (let r = kept.length; r < ROWS; r++) expect(tiles.some(([, tr]) => tr === r)).toBe(true);
  });

  it('digs road, farmland, craters, drifts, and dunes, and leaves no art or links on a tile', () => {
    const w = world();
    const col = aheadCol(w, 6);
    const dug: MaterialId[] = ['road', 'farmland', 'crater', 'snowdrift', 'dune'];
    dug.forEach((mat, r) => {
      for (let c = col - TRENCH.kinks; c <= col + TRENCH.kinks; c++) {
        setTile(w, c, r, mat);
        w.terrain.tile(c, r)!.links = 5;
      }
    });
    const tiles = digTrench(w.terrain, col, 0, dug.length - 1);
    expect(tiles.length).toBeGreaterThanOrEqual(dug.length);
    for (const [c, r] of tiles) {
      const t = w.terrain.tile(c, r)!;
      expect(t.mat).toBe('trench');
      expect(t.links).toBeUndefined();
      expect(t.art).toBeUndefined();
    }
  });
});

describe('hidden in a trench', () => {
  /** A squad on a trench at `distance` ahead-and-left of the hull. */
  const inTrenchAt = (w: World, distance: number, fire = false) => {
    const b = w.behemoth;
    const at = mid(b.x + distance * 0.8, b.y - distance * 0.6);
    block(w, at.x, at.y, 'trench');
    return parked(w, 'infantry', at.x, at.y, fire);
  };

  it('hidden outside the sensors\' reach and shown inside it; nothing beside the trench hides', () => {
    const w = world();
    const far = inTrenchAt(w, 160);
    const near = inTrenchAt(w, 60);
    const beside = parked(w, 'infantry', far.x, far.y + 2 * TS);
    steps(w, 1);
    expect(inTrench(w, far)).toBe(true);
    expect(far.hidden).toBe(true);
    expect(near.hidden).toBe(false);
    expect(beside.hidden).toBe(false);
  });

  it('lining up a shot and firing give it away, then it is hidden again', () => {
    const w = world();
    w.behemoth.sensors.hp = 0;
    const e = inTrenchAt(w, 110, true);
    e.cooldown = 1;
    steps(w, 1);
    expect(e.hidden).toBe(true);
    let n = 0;
    while (e.windup <= 0 && n++ < 120) steps(w, 1);
    expect(e.windup).toBeGreaterThan(0);
    expect(e.hidden).toBe(false);
    while (e.windup > 0) steps(w, 1);
    expect(e.exposed).toBeGreaterThan(0);
    steps(w, Math.floor((CONCEALMENT.afterFire * 0.9) / SIM_DT));
    expect(e.hidden).toBe(false);
    e.cooldown = 99;
    steps(w, Math.ceil((CONCEALMENT.afterFire * 0.2) / SIM_DT));
    expect(e.hidden).toBe(true);
  });

  it('being hit gives it away for a moment', () => {
    const w = world();
    const e = inTrenchAt(w, 160);
    e.hp = 1000;
    steps(w, 1);
    expect(e.hidden).toBe(true);
    spawnProjectile(w, 'player', WEAPONS.apGuns, e.x - 20, e.y, 0, { spreadMul: 0 });
    let n = 0;
    while (e.hp === 1000 && n++ < 30) steps(w, 1);
    expect(e.hp).toBeLessThan(1000);
    expect(e.hidden).toBe(false);
    steps(w, Math.ceil((CONCEALMENT.afterHit + 0.1) / SIM_DT));
    expect(e.hidden).toBe(true);
  });

  it('the guns on Auto pass over it and a missile cannot lock on to it while it is hidden', () => {
    const w = world();
    const b = w.behemoth;
    hush(w, { weapons: ['apGuns'] });
    b.sensors.hp = 0;
    const e = inTrenchAt(w, 60);
    steps(w, 1);
    expect(e.hidden).toBe(true);
    expect(missileLockTarget(w, e.x, e.y, 20)).toBeNull();
    // Half a second: the hull rolls on toward it, and its shrunken reach gets there in about one.
    steps(w, 30);
    expect(e.hidden).toBe(true);
    expect(e.hp).toBe(e.def.hp);
    expect(w.projectiles.filter((p) => p.owner === 'player')).toHaveLength(0);
  });
});

describe('cover in a trench', () => {
  type Place = 'open' | 'wood' | 'trench';
  /**
   * What a squad standing at the middle of a 3×3 block of `place` takes from `hit` (too tough to die, so all of it
   * counts). `hit` is handed the battle and the squad, with a second squad a tile beside it on the same ground
   * (for a burst that strikes one and catches the other), and says which of the two it measures.
   */
  const taken = (place: Place, hit: (w: World, e: Enemy, beside: Enemy) => Enemy): number => {
    const w = world();
    const b = w.behemoth;
    const at = mid(b.x + 120, b.y + 60);
    if (place !== 'open') block(w, at.x, at.y, place === 'wood' ? 'forest' : 'trench');
    const e = parked(w, 'infantry', at.x, at.y);
    const beside = parked(w, 'infantry', at.x, at.y + TS);
    for (const s of [e, beside]) s.hp = 1000;
    const measured = hit(w, e, beside);
    return 1000 - measured.hp;
  };
  const shot = (weapon: keyof typeof WEAPONS) => (w: World, e: Enemy) => {
    spawnProjectile(w, 'player', WEAPONS[weapon], e.x - 30, e.y, 0, { spreadMul: 0 });
    steps(w, 30);
    return e;
  };
  /** Each source of harm, what it does in a trench (`direct`: a quarter gets through; `blast`: half; `whole`: all of it), and how it is dealt. */
  const SOURCES: Record<string, { gets: 'direct' | 'blast' | 'whole'; hit: (w: World, e: Enemy, beside: Enemy) => Enemy }> = {
    bullet: { gets: 'direct', hit: shot('autocannon') },
    beam: {
      gets: 'direct',
      hit: (w, e) => {
        fireBeam(w, WEAPONS.pulseLaser, e.x - 30, e.y, 0);
        return e;
      },
    },
    "railgun's slug": {
      gets: 'direct',
      hit: (w, e) => {
        shootRail(w, WEAPONS.railgun, e.x - 30, e.y, 0, { spreadMul: 0, slot: 'test' });
        return e;
      },
    },
    "main gun's shell, struck": { gets: 'direct', hit: shot('heavyCannon') },
    "main gun's shell, its burst on the squad beside": {
      gets: 'blast',
      hit: (w, e, beside) => {
        shot('heavyCannon')(w, e);
        return beside;
      },
    },
    'rocket, struck': { gets: 'direct', hit: shot('infantryRockets') },
    'lobbed shell, striking and bursting': {
      gets: 'whole',
      hit: (w, e) => {
        spawnProjectile(w, 'player', WEAPONS.mortar, e.x - 100, e.y, 0, { spreadMul: 0, fuse: 100 });
        steps(w, 60);
        return e;
      },
    },
    flame: {
      gets: 'whole',
      hit: (w, e) => {
        shootFlame(w, WEAPONS.flamethrower, e.x - 30, e.y, 0, 'test');
        return e;
      },
    },
    'burning squad': {
      gets: 'whole',
      hit: (w, e) => {
        const spec = WEAPONS.flamethrower.projectile as FlameSpec;
        igniteEnemy(e, spec as unknown as RoundSpec, spec.burn);
        stepFire(w, w.fireTick);
        return e;
      },
    },
    'burning tile': {
      gets: 'whole',
      hit: (w, e) => {
        splashFuel(w, Math.floor(e.x / TS), Math.floor(e.y / TS), 5);
        stepFire(w, w.fireTick);
        return e;
      },
    },
    pool: {
      gets: 'whole',
      hit: (w, e) => {
        const spec = roundSpec(WEAPONS.plasmaThrower) as ShellSpec;
        spawnPool(w, e.x, e.y, spec, spec.pool!);
        stepPools(w, POOL.tick);
        return e;
      },
    },
    "an arc's leap": {
      gets: 'whole',
      hit: (w, e) => {
        shootArc(w, WEAPONS.arcProjector, e.x - 30, e.y, 0, { spreadMul: 0, slot: 'test' });
        return e;
      },
    },
    // A bolt comes as from above (`'top'`, sim/lightning.ts) and the laser tower's rake as `'splash'` (sim/laser.ts): neither is a blast.
    bolt: {
      gets: 'whole',
      hit: (w, e) => {
        damageEnemy(w, e, WEAPONS.arcProjector.projectile as RoundSpec, 10, 'top', 'hazard');
        return e;
      },
    },
    "laser tower's beam": {
      gets: 'whole',
      hit: (w, e) => {
        damageEnemy(w, e, WEAPONS.towerLaser.projectile as RoundSpec, 10, 'splash', 'laser');
        return e;
      },
    },
  };
  const share = (gets: 'direct' | 'blast' | 'whole') => (gets === 'direct' ? 1 - TRENCH.protection : gets === 'blast' ? 1 - TRENCH.blast : 1);

  it('a quarter of direct fire gets through, half of a burst that is not a lobbed shell\'s, and all of a lobbed shell, fire, a pool, a bolt, an arc, and the tower\'s beam', { timeout: 10_000 }, () => {
    expect([TRENCH.protection, TRENCH.blast]).toEqual([0.75, 0.5]);
    for (const [name, { gets, hit }] of Object.entries(SOURCES)) {
      const open = taken('open', hit);
      expect(open, name).toBeGreaterThan(0);
      expect(taken('trench', hit), name).toBeCloseTo(open * share(gets), 6);
    }
    expect(roundSpec(WEAPONS.heavyCannon).kind).toBe('shell');
    expect((roundSpec(WEAPONS.mortar) as ShellSpec).lobbed).toBe(true);
  });

  it('a wood takes its own share off every kind of hit, a burst included, as it did', () => {
    const round = shotSpec(WEAPONS.autocannon);
    const forms: Parameters<typeof damageEnemy>[4][] = [{ dx: 1, dy: 0, x: 0, y: 0 }, 'blast', 'splash', 'top'];
    for (const from of forms) {
      const hit = (w: World, e: Enemy) => {
        damageEnemy(w, e, round, 4, from);
        return e;
      };
      expect(taken('wood', hit), String(from)).toBeCloseTo(taken('open', hit) * (1 - MATERIALS.forest.protection.intact), 6);
    }
  });

  it("with the trench's figures set back to before (half of direct fire, nothing off a burst), each hit does what it did", { timeout: 10_000 }, () => {
    const now = { protection: TRENCH.protection, blast: TRENCH.blast };
    Object.assign(TRENCH, { protection: 0.5, blast: 0 });
    try {
      for (const [name, { gets, hit }] of Object.entries(SOURCES)) {
        expect(taken('trench', hit), name).toBeCloseTo(taken('open', hit) * (gets === 'direct' ? 0.5 : 1), 6);
      }
    } finally {
      Object.assign(TRENCH, now);
    }
  });
});

describe('not run over in a trench', () => {
  /** The hull on `chassis` driven at full speed over a trench across the field, a squad in it on its line (on a Strider, where a foot comes down) and one beside it. */
  const drive = (chassis: ChassisId) => {
    const w = world(chassis);
    const b = w.behemoth;
    const col = aheadCol(w, 4);
    trenchColumn(w, col);
    const lineY = chassis === 'strider' ? b.y + CHASSIS.strider.drive.sets[0]!.anchors[0]!.y : b.y;
    const inIt = parked(w, 'infantry', (col + 0.5) * TS, mid(0, lineY).y);
    const beside = parked(w, 'infantry', (col + 6.5) * TS, mid(0, lineY).y);
    const before = wear(b);
    const vx = b.vx;
    const log = pass(w, (col + 7) * TS);
    return { w, b, col, inIt, beside, before, vx, log };
  };

  for (const chassis of HULLS) {
    it(`${chassis}: over at full speed, the squad in it alive, the one beside it crushed, nothing paid, no jolt, and the trench still there`, () => {
      const { w, b, col, inIt, beside, before, vx, log } = drive(chassis);
      expect(footprint(b).x0, 'the hull passed').toBeGreaterThan((col + 7) * TS);
      expect(inIt.alive).toBe(true);
      expect(beside.alive).toBe(false);
      expect(crushed(log)).toHaveLength(1);
      // The one beside cost what a squad costs (the trivial class: nothing to some hulls); together, nothing but that.
      expect(log.filter((e) => e.type === 'collision').length).toBeLessThanOrEqual(1);
      expect(wear(b).reduce((a, x) => a + x, 0)).toBeGreaterThanOrEqual(before.reduce((a, x) => a + x, 0) - 1);
      expect(b.vx).toBeGreaterThanOrEqual(vx);
      for (let r = 0; r < ROWS; r++) expect(w.terrain.tile(col, r)!.mat).toBe('trench');
    });
  }

  it('the trench alone costs nothing: no wear and no jolt on any hull, empty or with a squad in it', () => {
    for (const chassis of HULLS) {
      const w = world(chassis);
      const b = w.behemoth;
      const col = aheadCol(w, 4);
      trenchColumn(w, col);
      const lineY = chassis === 'strider' ? b.y + CHASSIS.strider.drive.sets[0]!.anchors[0]!.y : b.y;
      const inIt = parked(w, 'infantry', (col + 0.5) * TS, mid(0, lineY).y);
      const before = wear(b);
      const log = pass(w, (col + 1) * TS);
      expect(footprint(b).x0, chassis).toBeGreaterThan((col + 1) * TS);
      expect(inIt.alive, chassis).toBe(true);
      expect(wear(b), chassis).toEqual(before);
      expect(log.filter((e) => e.type === 'collision' || e.type === 'componentDamaged'), chassis).toEqual([]);
    }
  });

  it('the trailer passes over a squad in a trench, and runs down one beside it as ever', () => {
    const w = world('class2', ['trailer']);
    const t = w.behemoth.trailer!;
    const box = trailerBox(t);
    const at = mid(t.x, t.y - box.hw - 2);
    setTile(w, Math.floor(at.x / TS), Math.floor(at.y / TS), 'trench');
    const inIt = parked(w, 'infantry', at.x, t.y - box.hw - 2);
    const armor = t.armor.hp;
    resolveTrailerCollisions(w, SIM_DT);
    expect(inTrench(w, inIt)).toBe(true);
    expect(inIt.alive).toBe(true);
    expect(t.armor.hp).toBe(armor);
    setTile(w, Math.floor(at.x / TS), Math.floor(at.y / TS), 'ground');
    resolveTrailerCollisions(w, SIM_DT);
    expect(inIt.alive).toBe(false);
  });
});

describe('nothing for a vehicle', () => {
  it('a light tank and a hedge gun on a trench are not hidden by it, take full damage, and are run down as ever', () => {
    for (const id of ['lightTank', 'hedgeGun'] as const) {
      const w = world();
      const b = w.behemoth;
      const far = mid(b.x + 160, b.y - 60);
      block(w, far.x, far.y, 'trench');
      const e = parked(w, id, far.x, far.y);
      steps(w, 1);
      expect(trenchAt(w.terrain, e.x, e.y), id).toBe(true);
      expect(inTrench(w, e), id).toBe(false);
      expect(e.hidden, id).toBe(false);
      const hp = e.hp;
      damageEnemy(w, e, shotSpec(WEAPONS.autocannon), 1, { dx: 1, dy: 0, x: e.x, y: e.y });
      const onTrench = hp - e.hp;
      const open = parked(w, id, far.x, far.y + 4 * TS);
      damageEnemy(w, open, shotSpec(WEAPONS.autocannon), 1, { dx: 1, dy: 0, x: open.x, y: open.y });
      expect(onTrench, id).toBeCloseTo(open.def.hp - open.hp, 6);

      const v = world();
      const col = aheadCol(v, 4);
      trenchColumn(v, col);
      const under = parked(v, id, (col + 0.5) * TS, v.behemoth.y);
      pass(v, (col + 1) * TS);
      expect(under.alive, id).toBe(false);
    }
  });
});

describe('who uses a trench', () => {
  /** A trench across the field ahead of the hull, `col` columns ahead of its nose. */
  const ahead = (w: World, gap: number) => {
    const col = aheadCol(w, gap);
    trenchColumn(w, col);
    return col;
  };

  it('a squad and the heavy weapons team near one go to it, and hold it while the hull passes and after', () => {
    for (const id of ['infantry', 'weaponsTeam'] as const) {
      const w = world();
      const b = w.behemoth;
      const col = ahead(w, 30);
      // Off to one side, a few tiles ahead of the trench (a team walks at 14).
      const e = spawnEnemy(w, id, (col + 2.5) * TS, b.y - 60);
      e.hp = 1e6;
      steps(w, 60 * 5);
      expect(inTrench(w, e), id).toBe(true);
      pass(w, (col + 4) * TS);
      steps(w, 60);
      expect(footprint(b).x0, id).toBeGreaterThan((col + 4) * TS);
      expect(e.alive, id).toBe(true);
      expect(inTrench(w, e), id).toBe(true);
    }
  });

  it('a trench is the best cover there is: a squad takes it over a wood and a building as near', () => {
    const w = world();
    const b = w.behemoth;
    const col = aheadCol(w, 16);
    const y = b.y - 60;
    const e = spawnEnemy(w, 'infantry', (col + 0.5) * TS, y);
    // A building and a wood a tile nearer than the trench, either side of it along the field.
    for (let dr = -1; dr <= 1; dr++) setTile(w, col - 2, Math.floor(y / TS) + dr, 'building');
    for (let dr = -1; dr <= 1; dr++) setTile(w, col + 2, Math.floor(y / TS) + dr, 'forest');
    for (let r = 0; r < ROWS; r++) if (Math.abs(r - Math.floor(y / TS)) > 3) setTile(w, col, r, 'trench');
    for (let dr = -3; dr <= 3; dr += 6) setTile(w, col, Math.floor(y / TS) + dr, 'trench');
    steps(w, 60 * 3);
    expect(inTrench(w, e)).toBe(true);
  });

  it('a trench in the hull\'s path is taken as one beside it: nothing there crushes them', () => {
    const w = world();
    const b = w.behemoth;
    const col = aheadCol(w, 16);
    // Only the tiles in the hull's path are trench; beside the path, as far from the squad, a building.
    for (let r = Math.floor(b.y / TS) - 1; r <= Math.floor(b.y / TS) + 1; r++) setTile(w, col, r, 'trench');
    const e = spawnEnemy(w, 'infantry', (col + 3.5) * TS, b.y - 40);
    setTile(w, col + 7, Math.floor((b.y - 40) / TS) - 3, 'building');
    e.hp = 1e6;
    steps(w, 60 * 3);
    expect(inTrench(w, e)).toBe(true);
  });

  it("riflemen take it, and hold it as the hull passes: none scatters out of it", () => {
    const w = world();
    const b = w.behemoth;
    const col = ahead(w, 16);
    // Their line put down along it: each takes cover within 10 of his place, the trench first.
    spawnEnemy(w, 'infantryRegiment', (col + 0.5) * TS, b.y);
    const men = () => w.enemies.filter((e) => e.alive && e.def.regiment);
    for (const m of men()) m.hp = 1e6;
    steps(w, 60 * 5);
    const dug = men().filter((m) => inTrench(w, m));
    expect(dug.length).toBeGreaterThanOrEqual(4);
    steps(w, 60 * 6);
    expect(footprint(b).x0).toBeGreaterThan((col + 2) * TS);
    for (const m of dug) {
      expect(m.alive).toBe(true);
      expect(inTrench(w, m)).toBe(true);
    }
  });

  it('a rifleman going to cover takes a trench in reach over a wood nearer him', () => {
    const w = world();
    const b = w.behemoth;
    const col = aheadCol(w, 16);
    const row = Math.floor((b.y - 60) / TS);
    setTile(w, col, row, 'forest');
    setTile(w, col + 2, row, 'trench');
    // From a tile's width short of the wood: the wood 16 off, the trench 48.
    const at = coverNear(w, (col - 0.5) * TS, (row + 0.5) * TS, 60, () => true)!;
    expect(trenchAt(w.terrain, at.x, at.y)).toBe(true);
  });

  it('sappers do not wait in one, where a squad in the same place does', () => {
    const at = (id: 'sappers' | 'infantry') => {
      const w = world();
      const b = w.behemoth;
      const col = ahead(w, 24);
      const e = spawnEnemy(w, id, (col + 2.5) * TS, b.y - 70);
      e.hp = 1e6;
      let inIt = 0;
      for (let i = 0; i < 60 * 3; i++) {
        steps(w, 1);
        if (inTrench(w, e)) inIt++;
      }
      return inIt;
    };
    expect(at('infantry')).toBeGreaterThan(60);
    expect(at('sappers')).toBe(0);
  });

  it('jump troops put down in one leap on out of it', () => {
    const w = world();
    const b = w.behemoth;
    const col = ahead(w, 8);
    const first = spawnEnemy(w, 'jumpTroops', (col + 0.5) * TS, b.y - 50);
    const pair = w.enemies.filter((e) => e.alive && e.def.id === 'jumpTroops');
    expect(pair).toContain(first);
    for (const e of pair) {
      e.x = (col + 0.5) * TS;
      e.hp = 1e6;
    }
    const left = new Set<number>();
    for (let i = 0; i < 60 * 8; i++) {
      steps(w, 1);
      for (const e of pair) if (!inTrench(w, e)) left.add(e.id);
    }
    expect(left.size).toBe(pair.length);
  });
});

describe('it lasts', () => {
  it('big blasts, fire, and a crush leave it a trench', () => {
    const w = world();
    const col = aheadCol(w, 6);
    trenchColumn(w, col);
    for (let r = 0; r < ROWS; r++) {
      w.terrain.damage(col, r, 10_000, w.events);
      w.terrain.crush(col, r, w.events);
    }
    expect(MATERIALS.trench.burns).toBeUndefined();
    for (let r = 0; r < ROWS; r++) expect(w.terrain.tile(col, r)!.mat).toBe('trench');
    expect(w.events.filter((e) => e.type === 'tileChanged')).toEqual([]);
  });

  it("a derailed train car's wreckage is not strewn onto it: the trench is refused and left a trench, where the open ground beside it becomes a wreck", () => {
    const w = world();
    const col = aheadCol(w, 6);
    trenchColumn(w, col);
    for (let r = 0; r < ROWS; r++) expect(w.terrain.strew(col, r, w.events), `row ${r}`).toBe(false);
    for (let r = 0; r < ROWS; r++) expect(w.terrain.tile(col, r)!.mat).toBe('trench');
    expect(w.events.filter((e) => e.type === 'tileChanged')).toEqual([]);
    expect(w.terrain.strew(col + 1, 3, w.events)).toBe(true);
    expect(w.terrain.tile(col + 1, 3)!.mat).toBe('wreck');
  });
});

describe('the banner', () => {
  it('a first sighting: as the first trench comes into view, with the first sightings on; a second trench calls nothing', () => {
    const w = world();
    w.discovered = [];
    expect(devTrench(w, 0)).toMatch(/^Trench ahead/);
    const at = w.trenchCall as number;
    expect(at).toBeGreaterThan(frameRight(w.frame));
    const log: SimEvent[] = [];
    while (frameRight(w.frame) < at - 1) steps(w, 1, { throttle: 1 }, log);
    expect(log.filter((e) => e.type === 'trenchSighted')).toEqual([]);
    steps(w, 60, { throttle: 1 }, log);
    expect(log.filter((e) => e.type === 'trenchSighted')).toEqual([{ type: 'trenchSighted' }]);
    expect(w.trenchCall).toBe('called');
    devTrench(w, 0);
    steps(w, 60 * 4, { throttle: 1 }, log);
    expect(log.filter((e) => e.type === 'trenchSighted')).toHaveLength(1);
  });

  it('once ever: never when one has been seen before, nor with the first sightings off', () => {
    const seen = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, discovered: [], trenchSeen: true });
    expect(seen.trenchCall).toBe('called');
    expect('trenchCall' in createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, trenchSeen: true })).toBe(false);
    expect('trenchCall' in createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, discovered: [], trenchSeen: false })).toBe(false);
    for (const w of [world(), Object.assign(world(), { discovered: [] as EnemyId[], trenchCall: 'called' as const })]) {
      const off = w.discovered === null;
      devTrench(w, 0);
      expect(w.trenchCall).toBe(off ? undefined : 'called');
      const log = steps(w, 60 * 6, { throttle: 1 });
      expect(log.filter((e) => e.type === 'trenchSighted')).toEqual([]);
    }
  });

  it('never in a battle with no trench, and the world has no trench field', () => {
    const w = world();
    const log = steps(w, 60 * 10, { throttle: 1 });
    expect(log.filter((e) => e.type === 'trenchSighted')).toEqual([]);
    expect('trenchCall' in w).toBe(false);
  });
});

describe('the lever', () => {
  it('digs one across the field ahead, empty or with squads in it spread from the lane, hidden', () => {
    const w = world();
    expect(devTrench(w, 0)).toMatch(/^Trench ahead: \d+ tiles, empty$/);
    expect(w.enemies).toHaveLength(0);
    const v = world();
    expect(devTrench(v, 3)).toMatch(/^Trench ahead: \d+ tiles, 3 squads in it$/);
    const squads = v.enemies.filter((e) => e.def.id === 'infantry');
    expect(squads).toHaveLength(3);
    steps(v, 1);
    for (const e of squads) {
      expect(inTrench(v, e)).toBe(true);
      expect(e.hidden).toBe(true);
    }
    // One on the lane, the others either side of it.
    const lane = v.terrain.laneY(squads[0]!.x);
    expect(Math.min(...squads.map((e) => Math.abs(e.y - lane)))).toBeLessThanOrEqual(TS);
    expect(Math.min(...squads.map((e) => e.y))).toBeLessThan(lane);
    expect(Math.max(...squads.map((e) => e.y))).toBeGreaterThan(lane);
    expect(devTrench(world(), 1)).toMatch(/1 squad in it$/);
  });

  it('says why not: no hull, no ground to dig', () => {
    const w = world();
    w.behemoth.destroyed = true;
    expect(devTrench(w, 3)).toBe('No hull');
    const v = world();
    const x = frameRight(v.frame) + TRENCH.ahead;
    v.terrain.ensure(x - 4 * TS, x + 8 * TS);
    for (let c = Math.floor(x / TS) - 3; c <= Math.floor(x / TS) + 3; c++) for (let r = 0; r < ROWS; r++) setTile(v, c, r, 'water');
    expect(devTrench(v, 3)).toBe('No ground to dig ahead');
    expect(v.enemies).toHaveLength(0);
    expect('trenchCall' in v).toBe(false);
  });
});
