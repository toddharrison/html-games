import { describe, expect, it } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { MODE_IDS } from '../../src/content/modes';
import { BOT, demoCommand, tileCost } from '../../src/input/demoBot';
import type { MaterialId } from '../../src/content/terrain';
import { CONDITION, TERRAIN_GEN } from '../../src/content/tuning';
import { hullBox, loadMass, mountPosition } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { distanceToBox } from '../../src/sim/math';
import { WEAPONS } from '../../src/content/weapons';
import { frameRight } from '../../src/sim/frame';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { DEMO, demoClip, demoLoadout, demoRun } from '../../src/scenes/demo';
import { benchReport, runBench } from '../../src/dev/bench';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { fits, loadOf, slotsOf } from '../../src/sim/depot';
import { newRun } from '../../src/sim/run';
import type { AddonId } from '../../src/content/addons';
import type { ChassisId } from '../../src/content/chassis';
import type { WeaponId } from '../../src/content/weapons';

const OPTS = { seed: 2, frameWidth: 324, fieldRows: 36 };

const TS = TERRAIN_GEN.tileSize;

const w0 = () => createWorld(OPTS);

/** Clears the ground ahead of the hull (open ground, nothing hidden), so a test can lay out what it needs. */
function clearAhead(w: World): void {
  const b = w.behemoth;
  for (let col = Math.floor(b.x / TS) - 2; col < Math.floor((b.x + BOT.lookAhead + 80) / TS); col++)
    for (let row = 0; row < w.terrain.rows; row++) {
      const t = w.terrain.tile(col, row)!;
      t.mat = 'ground';
      t.state = 'intact';
      t.seen = false;
    }
}

/** Fills tiles ahead of the nose, across rows [y0, y1). */
function lay(w: World, mat: MaterialId, dx0: number, dx1: number, y0: number, y1: number, seen = false): void {
  const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
  for (let col = Math.floor((nose + dx0) / TS); col <= Math.floor((nose + dx1) / TS); col++)
    for (let row = Math.floor(y0 / TS); row < Math.ceil(y1 / TS); row++) {
      const t = w.terrain.tile(col, row)!;
      t.mat = mat;
      t.state = 'intact';
      t.seen = seen;
    }
}

/** No enemies, and the hull on the line the lane takes (so on clear ground it has no reason to steer). */
function quiet(w: World): World {
  w.encounter.posts = [];
  w.enemies.length = 0;
  w.behemoth.y = w.terrain.laneY(w.behemoth.x + BOT.lookAhead);
  return w;
}

describe('autopilot', () => {
  it('keeps rolling, shoots what it sees, and wears its treads less than holding the lane', () => {
    // A naive lane-follower (the old attract bot) against the autopilot, over the same battles.
    const laneBot = (w: World) => {
      const b = w.behemoth;
      const cmd = demoCommand(w);
      const lane = w.terrain.laneY(b.x + 80);
      return { ...cmd, throttle: 0 as const, steer: (Math.abs(lane - b.y) <= 8 ? 0 : lane > b.y ? 1 : -1) as -1 | 0 | 1 };
    };
    const run = (seed: number, bot: (w: World) => ReturnType<typeof demoCommand>) => {
      const w = createWorld({ ...OPTS, seed, threat: DEMO.threat });
      let fired = 0;
      for (let i = 0; i < 60 * 90 && !w.behemoth.destroyed; i++) {
        const cmd = bot(w);
        if (cmd.fireMain) fired++;
        stepWorld(w, cmd);
        w.events.length = 0;
      }
      return { x: w.behemoth.x, treads: w.behemoth.treads.hp, fired };
    };
    let lane = 0;
    let auto = 0;
    for (const seed of [100, 102, 104]) {
      const a = run(seed, demoCommand);
      expect(a.x).toBeGreaterThan(70 + 1800);
      expect(a.fired).toBeGreaterThan(0);
      auto += a.treads;
      lane += run(seed, laneBot).treads;
    }
    expect(auto).toBeGreaterThan(lane);
  }, 30_000); // Full battles: ~2.6 s here, over vitest's 5 s default on a CI runner.

  it("holds a line instead of weaving: few steering reversals, little sideways speed", () => {
    // Before the fix (Nov 23, 2026) it reversed ~27 times a minute and averaged half its top sideways speed.
    let reversals = 0;
    let sideways = 0;
    let steps = 0;
    for (const seed of [100, 105, 109]) {
      const w = createWorld({ ...OPTS, seed, threat: DEMO.threat });
      let last = 0;
      for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed; i++) {
        const cmd = demoCommand(w);
        if (cmd.steer !== 0 && last !== 0 && cmd.steer !== last) reversals++;
        if (cmd.steer !== 0) last = cmd.steer;
        stepWorld(w, cmd);
        w.events.length = 0;
        sideways += Math.abs(w.behemoth.vy);
        steps++;
      }
    }
    expect(reversals / 3).toBeLessThan(14);
    expect(sideways / steps).toBeLessThan(0.3 * w0().behemoth.chassis.lateral.maxSpeed);
  }, 30_000);

  it('steers round a block of buildings on its line, and brakes into one it can’t miss', () => {
    const w = quiet(createWorld(OPTS));
    clearAhead(w);
    const b = w.behemoth;
    lay(w, 'building', 40, 100, b.y - 24, b.y + 24);
    expect(demoCommand(w).steer).not.toBe(0);

    const wall = quiet(createWorld(OPTS));
    clearAhead(wall);
    lay(wall, 'building', 8, 40, 0, wall.terrain.height);
    expect(demoCommand(wall).throttle).toBe(-1);
  });

  it('drives round a swept mine, but over one it hasn’t seen (it knows only what a player would)', () => {
    const w = quiet(createWorld(OPTS));
    clearAhead(w);
    const b = w.behemoth;
    lay(w, 'mine', 48, 64, b.y - 8, b.y + 8, false);
    expect(demoCommand(w).steer).toBe(0);

    const swept = quiet(createWorld(OPTS));
    clearAhead(swept);
    lay(swept, 'mine', 48, 64, swept.behemoth.y - 8, swept.behemoth.y + 8, true);
    expect(demoCommand(swept).steer).not.toBe(0);
  });

  it('steers out of a marked artillery zone on its line', () => {
    const w = quiet(createWorld(OPTS));
    clearAhead(w);
    const b = w.behemoth;
    w.barrages.push({ x: b.x + 120, y: b.y, radius: 30, from: 0, lands: 2, until: 4 });
    expect(demoCommand(w).steer).not.toBe(0);
  });

  it('keeps out of reach of a flamethrower riding beside it (user request, Nov 2026), and comes back to its line once it is gone', { timeout: 30_000 }, () => {
    const w = w0();
    clearAhead(w);
    const b = w.behemoth;
    b.invulnerable = true;
    const reach = (WEAPONS.trainFlamer.projectile as { range: number }).range;
    // A train engine abreast of the hull, well inside its flamethrowers' reach, keeping pace with it.
    const engine = spawnEnemy(w, 'trainEngine', b.x + 40, b.y - 70);
    const start = b.y;
    let nearest = Infinity;
    for (let i = 0; i < 60 * 12; i++) {
      clearAhead(w);
      engine.x = b.x + 40;
      engine.hp = engine.def.hp;
      const cmd = demoCommand(w);
      stepWorld(w, cmd);
      w.events.length = 0;
      if (i > 60 * 4) nearest = Math.min(nearest, distanceToBox(hullBox(b), engine.x, engine.y));
    }
    // It moved off, away from the engine, until no part of the hull was in reach.
    expect(b.y).toBeGreaterThan(start + 20);
    expect(nearest).toBeGreaterThan(reach);
    // The engine gone, it has no reason to stay out there: a line costs nothing for flames.
    engine.alive = false;
    const away = b.y;
    for (let i = 0; i < 60 * 6; i++) {
      clearAhead(w);
      stepWorld(w, demoCommand(w));
      w.events.length = 0;
    }
    expect(Math.abs(b.y - w.terrain.laneY(b.x))).toBeLessThan(Math.abs(away - w.terrain.laneY(b.x)) + 1);
  });

  it('surges over open ground with nothing in sight', () => {
    const w = quiet(createWorld(OPTS));
    clearAhead(w);
    expect(demoCommand(w).throttle).toBe(1);
  });

  it('aims at a battle mode’s target before anything nearer, leading it', () => {
    const w = createWorld({ ...OPTS, objective: { mode: 'chase', strength: 'normal' } });
    w.encounter.posts = [];
    const b = w.behemoth;
    const near = spawnEnemy(w, 'lightTank', b.x + 60, b.y);
    const hauler = w.enemies.find((e) => e.objective)!;
    hauler.x = frameRight(w.frame) - 20;
    hauler.vx = 40;
    hauler.vy = 0;
    const cmd = demoCommand(w);
    expect(cmd.aimX).toBeGreaterThan(hauler.x);
    expect(cmd.aimY).toBeCloseTo(hauler.y);
    expect(cmd.fireMissile).toBe(true);
    expect(near.alive).toBe(true);
  });

  it('points a laser at the target itself, and leads for a gun on the same cursor only when it is about to fire', () => {
    const tank = (w: World, dx: number) => {
      w.encounter.posts = [];
      const e = spawnEnemy(w, 'heavyTank', w.behemoth.x + dx, w.behemoth.y - 30);
      e.vx = 40;
      e.vy = 0;
      return e;
    };
    const fitted = (weapons: Record<string, WeaponId>, addons: AddonId[] = []) => createWorld({ ...OPTS, behemoth: newRun(2, 'class2', addons, weapons).behemoth });
    // A laser for a main gun, out of the secondaries' reach: no lead (it arrives at once).
    let w = fitted({ turret: 'heavyLaser' });
    let e = tank(w, BOT.secondaryRange + 60);
    expect(demoCommand(w)).toMatchObject({ aimX: e.x, aimY: e.y, fireMain: true, fireSecondary: false });
    // In close, the autocannon on RMB opens up too: the main gun still decides.
    e.x = w.behemoth.x + 120;
    expect(demoCommand(w)).toMatchObject({ aimX: e.x, aimY: e.y, fireSecondary: true });
    // The stock cannon is led, as ever.
    w = fitted({});
    e = tank(w, BOT.secondaryRange + 60);
    expect(demoCommand(w).aimX).toBeGreaterThan(e.x + 5);
    // A cannon and a laser on one turret: on the target while the cannon reloads, led as it comes ready.
    w = fitted({ turret: 'heavyCannon', twinTurret: 'heavyLaser' }, ['twinTurret']);
    e = tank(w, BOT.secondaryRange + 60);
    const cannon = w.behemoth.hardpoints.find((h) => h.slot.id === 'turret')!;
    cannon.cooldown = 2;
    expect(demoCommand(w)).toMatchObject({ aimX: e.x, aimY: e.y });
    cannon.cooldown = BOT.leadWindow / 2;
    expect(demoCommand(w).aimX).toBeGreaterThan(e.x + 5);
    // A cannon with a beam laser on RMB: the same, once the laser is in play.
    w = fitted({ spine: 'beamLaser' });
    const spine = w.behemoth.hardpoints.find((h) => h.slot.id === 'spine')!;
    expect(spine.binding).toBe('rmb');
    e = tank(w, 120);
    const gun = w.behemoth.hardpoints.find((h) => h.slot.id === 'turret')!;
    gun.cooldown = 2;
    expect(demoCommand(w)).toMatchObject({ aimX: e.x, aimY: e.y, fireSecondary: true });
    gun.cooldown = 0;
    expect(demoCommand(w).aimX).toBeGreaterThan(e.x + 5);
  });

  it('saves its missiles for the big ones', () => {
    const w = quiet(createWorld(OPTS));
    const b = w.behemoth;
    spawnEnemy(w, 'infantry', b.x + 100, b.y);
    expect(demoCommand(w).fireMain).toBe(true);
    expect(demoCommand(w).fireMissile).toBe(false);
    w.enemies.length = 0;
    spawnEnemy(w, 'siegeTank', b.x + 150, b.y);
    expect(demoCommand(w).fireMissile).toBe(true);
  });

  it('holds back a BFR on Space that would come down on the hull or the trailer', () => {
    const w = quiet(createWorld({ ...OPTS, behemoth: newRun(1, 'class2', ['trailer'], {}, ['bfrCradle']).behemoth }));
    const b = w.behemoth;
    for (const h of b.hardpoints) if (h.weapon?.id === 'missileRack') h.weapon = null;
    b.vx = 30;
    // A big one close in: the BFR, held to its least range, would land on the machine.
    spawnEnemy(w, 'siegeTank', b.x + 120, b.y);
    expect(demoCommand(w).fireMissile).toBe(false);
    // Straight up the lane it holds back even past where the hull would be at cruise (it might surge);
    // well off to the side it fires.
    w.enemies.length = 0;
    spawnEnemy(w, 'siegeTank', b.x + 250, b.y);
    expect(demoCommand(w).fireMissile).toBe(false);
    w.enemies.length = 0;
    const side = b.y > w.terrain.height / 2 ? -1 : 1;
    spawnEnemy(w, 'siegeTank', b.x + 200, b.y + side * 160);
    expect(demoCommand(w).fireMissile).toBe(true);
    // Once it's fired, Space is free for a rack again.
    w.enemies.length = 0;
    spawnEnemy(w, 'siegeTank', b.x + 120, b.y);
    b.hardpoints.find((h) => h.weapon?.id === 'bfr')!.ammo = 0;
    expect(demoCommand(w).fireMissile).toBe(true);
  });

  it('surges after a convoy; brakes for fortress guns in sight', () => {
    const chase = createWorld({ ...OPTS, objective: { mode: 'chase', strength: 'normal' } });
    expect(demoCommand(chase).throttle).toBe(1);
    const breach = createWorld({ ...OPTS, objective: { mode: 'breach', strength: 'normal' }, battleLength: 1100 });
    expect(demoCommand(breach).throttle).not.toBe(1);
    for (let i = 0; i < 60 * 30 && breach.objective.fortress; i++) {
      stepWorld(breach, demoCommand(breach));
      breach.events.length = 0;
    }
    const guns = breach.enemies.filter((e) => e.objective && e.x < frameRight(breach.frame));
    if (guns.length > 0) expect(demoCommand(breach).throttle).toBe(-1);
  });
});

describe('attract-mode clips', () => {
  it('walks through every biome in turn and every mode, each a 10 s clip', () => {
    const clips = Array.from({ length: BIOME_IDS.length * MODE_IDS.length }, (_, i) => demoClip(i, 1000 + i));
    expect(clips.slice(0, BIOME_IDS.length).map((c) => c.biome)).toEqual(BIOME_IDS);
    for (const b of BIOME_IDS) expect(new Set(clips.filter((c) => c.biome === b).map((c) => c.mode)).size).toBe(MODE_IDS.length);
    for (const c of clips) expect(c.length).toBe(DEMO.length);
    expect(clips.find((c) => c.mode === 'breach')!.battleLength).toBeDefined();
    // Every so often a clip at night or in a storm (a thunderstorm where the biome has them), both turning up.
    const weather = clips.filter((c) => c.condition !== null);
    expect(weather.length).toBe(Math.floor(clips.length / DEMO.conditionEvery));
    expect(new Set(weather.map((c) => (c.condition === 'night' ? 'night' : 'storm')))).toEqual(new Set(['night', 'storm']));
    for (const c of weather) if (c.condition !== 'night') expect(c.condition).toBe(CONDITION.lightning.chance[c.biome] > 0 ? 'thunderstorm' : 'storm');
  });

  it('fits each clip out at random: everything fits, nothing crawls, and the show samples most of the armory', () => {
    const loadouts = Array.from({ length: 40 }, (_, i) => demoLoadout(500 + i));
    expect(demoLoadout(500)).toEqual(loadouts[0]);
    const seenWeapons = new Set<string>();
    const seenAddons = new Set<string>();
    for (const [i, l] of loadouts.entries()) {
      const run = demoRun({ ...demoClip(0, 500 + i), loadout: l });
      for (const [slot, id] of Object.entries(l.weapons)) {
        expect(fits(run.behemoth, slot, id)).toBe(true);
        seenWeapons.add(id);
      }
      // Every hull hardpoint is armed.
      for (const slot of slotsOf(run.behemoth)) if (slot.position !== 'trailer') expect(l.weapons[slot.id]).toBeDefined();
      const load = loadOf(run.behemoth);
      expect(load.mass).toBeLessThanOrEqual(load.capacity * DEMO.maxLoad);
      for (const a of l.addons) seenAddons.add(a);
    }
    expect(seenWeapons.size).toBeGreaterThanOrEqual(Object.keys(DEPOT_WEAPONS).length * 0.8);
    expect(seenAddons.has('trailer')).toBe(true);
    expect(seenAddons.size).toBeGreaterThanOrEqual(5);
  });

  it('the bench plays clips in the bare sim and reports each', () => {
    const rows = runBench({ count: 2, seconds: 3 });
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.seconds).toBeGreaterThan(0);
      expect(r.progress).toBeGreaterThan(0);
    }
    expect(benchReport(rows)).toContain('extracted 0/2');
  });
});

describe('autopilot on a hull with no turret (the Lance)', () => {
  it('turns to bring a target ahead into its forward arcs, and its casemate fires on it', () => {
    const w = quiet(createWorld({ ...OPTS, behemoth: newRun(2, 'lance').behemoth }));
    clearAhead(w);
    const b = w.behemoth;
    const casemate = b.hardpoints.find((h) => h.slot.id === 'casemate')!;
    // 23° off to the side: outside the casemate's ±15° and the faces' ±20°.
    const side = b.y + 110 < w.terrain.height - 40 ? 1 : -1;
    const target = spawnEnemy(w, 'gunEmplacement', b.x + 260, b.y + side * 110);
    const off = () => {
      const p = mountPosition(b, casemate);
      return Math.abs(Math.atan2(target.y - p.y, target.x - p.x) - b.heading);
    };
    expect(off()).toBeGreaterThan((20 * Math.PI) / 180);
    let inArc = false;
    let fired = 0;
    for (let i = 0; i < 60 * 4 && target.alive && target.x > b.x + 60; i++) {
      target.hidden = false;
      stepWorld(w, demoCommand(w));
      inArc ||= off() < (15 * Math.PI) / 180;
      fired += w.events.filter((e) => e.type === 'fire' && e.slot === 'casemate').length;
      w.events.length = 0;
    }
    expect(inArc).toBe(true);
    expect(fired).toBeGreaterThan(0);
  });
});

describe('autopilot: it plans by what the hull it drives pays (SPEC §5.5)', () => {
  /** A quiet battle on this hull, the ground ahead cleared; `legs` makes its drive legs (the Strider's rule, keyed on the drive). */
  function on(hull: ChassisId, legs = false): World {
    const w = quiet(createWorld({ ...OPTS, behemoth: newRun(2, hull).behemoth }));
    if (legs) w.behemoth.chassis = { ...w.behemoth.chassis, drive: { ...w.behemoth.chassis.drive, kind: 'legs' } };
    clearAhead(w);
    return w;
  }
  /** What one tile of `mat` ahead of the nose costs this hull's plan. */
  function cost(w: World, mat: MaterialId, seen = true): number {
    lay(w, mat, 40, 40, w.behemoth.y, w.behemoth.y + 1, seen);
    const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
    return tileCost(w, Math.floor((nose + 40) / TS), Math.floor(w.behemoth.y / TS), loadMass(w.behemoth));
  }

  it("prices obstacles by the hull's own table: the Skimmer's a class dearer, the Dreadnought's medium as light", () => {
    expect(cost(on('skimmer'), 'car')).toBe(cost(on('class2'), 'building'));
    expect(cost(on('dreadnought'), 'building')).toBe(cost(on('class2'), 'car'));
    expect(cost(on('class2'), 'building')).toBeGreaterThan(cost(on('class2'), 'car'));
  });

  it('on skirts it holds its line over water and swept mines that a Class II steers round', () => {
    for (const [mat, seen] of [['water', false], ['mine', true]] as const) {
      const steer = (hull: ChassisId) => {
        const w = on(hull);
        lay(w, mat, 40, 100, w.behemoth.y - 24, w.behemoth.y + 24, seen);
        return demoCommand(w).steer;
      };
      expect(steer('class2'), mat).not.toBe(0);
      expect(steer('skimmer'), mat).toBe(0);
    }
  });

  it('on legs it walks over rock, rubble, and buildings, and wades water, but steers round a bunker', () => {
    for (const mat of ['rock', 'building', 'water', 'tankTrap', 'wreck'] as const) {
      expect(cost(on('class2', true), mat), mat).toBe(0);
      const w = on('class2', true);
      lay(w, mat, 40, 100, w.behemoth.y - 24, w.behemoth.y + 24);
      expect(demoCommand(w).steer, mat).toBe(0);
    }
    const w = on('class2', true);
    lay(w, 'bunker', 40, 100, w.behemoth.y - 24, w.behemoth.y + 24);
    expect(demoCommand(w).steer).not.toBe(0);
  });

  it('on legs it pays the medium class for a large building still standing, as the Strider does, and steers round it', () => {
    /** A tower's tile over `building`, as a city lays one. */
    const tower = (w: World) => {
      const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
      for (let col = Math.floor(nose / TS); col <= Math.floor((nose + 120) / TS); col++)
        for (let row = 0; row < w.terrain.rows; row++) {
          const t = w.terrain.tile(col, row)!;
          if (t.mat === 'building') t.art = { kind: 'structure', id: 'tower', style: 0, cols: 4, rows: 4, dc: 0, dr: 0, uid: 1 };
        }
    };
    const medium = cost(on('class2'), 'building');
    expect(cost(on('strider'), 'factory')).toBe(medium);
    const w = on('strider');
    expect(cost(w, 'building')).toBe(0);
    tower(w);
    const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
    expect(tileCost(w, Math.floor((nose + 40) / TS), Math.floor(w.behemoth.y / TS), loadMass(w.behemoth))).toBe(medium);
    for (const tall of ['factory', 'tower'] as const) {
      const w = on('strider');
      lay(w, tall === 'tower' ? 'building' : tall, 40, 100, w.behemoth.y - 24, w.behemoth.y + 24);
      if (tall === 'tower') tower(w);
      expect(demoCommand(w).steer, tall).not.toBe(0);
    }
  });

  it('on legs it takes a shot over low cover as a clear one, where a Class II looks for another target', () => {
    const aimed = (hull: ChassisId, cover: MaterialId) => {
      const w = on(hull);
      const b = w.behemoth;
      const side = b.y + 80 < w.terrain.height - 40 ? 1 : -1;
      // The nearer unit behind a band of cover, the farther in the open on the other side.
      const near = spawnEnemy(w, 'lightTank', b.x + 100, b.y + side * 30);
      const far = spawnEnemy(w, 'lightTank', b.x + 140, b.y - side * 60);
      for (const e of [near, far]) {
        e.vx = e.vy = 0;
        e.hidden = false;
      }
      const [y0, y1] = side > 0 ? [b.y + 8, b.y + 56] : [b.y - 56, b.y - 8];
      lay(w, cover, 16, 32, y0, y1, true);
      expect(w.terrain.lineBlocked(b.x, b.y, near.x, near.y), cover).toBe(true);
      const cmd = demoCommand(w);
      return cmd.aimX === near.x && cmd.aimY === near.y ? 'near' : cmd.aimX === far.x && cmd.aimY === far.y ? 'far' : 'neither';
    };
    for (const cover of ['wall', 'building'] as const) {
      expect(aimed('class2', cover), cover).toBe('far');
      expect(aimed('strider', cover), cover).toBe('near');
    }
  });
});
