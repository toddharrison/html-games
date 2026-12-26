import { describe, expect, it } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { MODE_IDS } from '../../src/content/modes';
import { BOT, demoCommand } from '../../src/input/demoBot';
import { DRIVE, driveFacts, groundCost } from '../../src/input/bot/drive';
import type { MaterialId } from '../../src/content/terrain';
import { CONDITION, TERRAIN_GEN } from '../../src/content/tuning';
import { hullBox, mountPosition } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { distanceToBox } from '../../src/sim/math';
import { WEAPONS } from '../../src/content/weapons';
import { frameRight } from '../../src/sim/frame';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { DEMO, demoCaption, demoCaptionLines, demoClip, demoHull, demoLoadout, demoRun, type DemoClip } from '../../src/scenes/demo';
import { benchAllReport, benchReport, runBench, runBenchAll } from '../../src/dev/bench';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { fits, loadOf, slotsOf } from '../../src/sim/depot';
import { newRun } from '../../src/sim/run';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { APPROACH_IDS } from '../../src/content/approaches';
import { TRAILER_MODULES } from '../../src/content/trailer';
import { charsIn, wrapText } from '../../src/render/text/textLayout';
import type { WeaponId } from '../../src/content/weapons';

const OPTS = { seed: 2, frameWidth: 324, fieldRows: 36 };

/** The modes the title's preview walks through: every one but Pursuit, which isn't shown there yet. */
const PREVIEW_MODES = MODE_IDS.filter((m) => m !== 'pursuit');

const TS = TERRAIN_GEN.tileSize;

const w0 = () => createWorld(OPTS);

/** Clears the ground ahead of the hull (open ground, nothing hidden), so a test can lay out what it needs. */
function clearAhead(w: World): void {
  const b = w.behemoth;
  for (let col = Math.floor(b.x / TS) - 2; col < Math.floor((frameRight(w.frame) + 80) / TS); col++)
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
  w.behemoth.y = w.terrain.laneY(w.behemoth.x + DRIVE.lookAhead);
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
  }, 90_000); // Full battles: ~5.6 s here, and a CI runner is up to five times slower.

  it('holds a line instead of weaving on every turreted hull: at most 4 steering reversals a minute, little sideways speed', { timeout: 240_000 }, () => {
    // Before the fix (Nov 23, 2026) it reversed ~27 times a minute; before holding a line (Dec 9) 5 to 17
    // (SPEC §12 "Playtest bots": at most 4 on the turreted hulls, over the bench's 12 battles). Its first
    // four a hull, an Assault, a Chase, a Breach, and an Intercept beside a train, the first 60 s of each
    // (~6 s here).
    const turreted = HULLS.filter((h) => CHASSIS[h].turrets.length > 0);
    expect(turreted).toHaveLength(5);
    for (const hull of turreted) {
      const rows = runBench({ hull, first: 0, count: 4, seconds: 60 });
      const mean = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r) * r.seconds, 0) / rows.reduce((t, r) => t + r.seconds, 0);
      expect(mean((r) => r.reversals), hull).toBeLessThanOrEqual(4);
      expect(mean((r) => r.sideways), hull).toBeLessThan(0.3 * CHASSIS[hull].lateral.maxSpeed);
    }
  });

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

  it("steers out of a heavy laser tower's lane laid along its line, and steers as it would for one well off it", () => {
    const steer = (dy: number | null) => {
      const w = quiet(createWorld(OPTS));
      clearAhead(w);
      const b = w.behemoth;
      // A lane down the hull's line (or `dy` off it): striking just ahead of it and raking back over it.
      if (dy !== null) w.lanes.push({ id: 1, x0: b.x + 600, y0: b.y + dy, sx: b.x + 60, sy: b.y + dy, x1: b.x - 240, y1: b.y + dy, half: 5, phase: 'aim', t: 1.5, span: 2, beam: 1, d: 0, struck: [], tile: -1 });
      return demoCommand(w).steer;
    };
    expect(steer(0)).not.toBe(steer(null));
    expect(steer(120)).toBe(steer(null));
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
    const first = demoCommand(w);
    expect(first).toMatchObject({ aimX: e.x, aimY: e.y, fireSecondary: false });
    // The trigger waits for the turret to come round onto it.
    expect(first.fireMain).toBe(false);
    const turret = w.behemoth.hardpoints.find((h) => h.slot.id === 'turret')!;
    const at = mountPosition(w.behemoth, turret);
    w.behemoth.turrets[0]!.angle = Math.atan2(e.y - at.y, e.x - at.x) - w.behemoth.heading;
    expect(demoCommand(w).fireMain).toBe(true);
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
    const clips = Array.from({ length: BIOME_IDS.length * PREVIEW_MODES.length }, (_, i) => demoClip(i, 1000 + i));
    expect(clips.slice(0, BIOME_IDS.length).map((c) => c.biome)).toEqual(BIOME_IDS);
    for (const b of BIOME_IDS) expect(new Set(clips.filter((c) => c.biome === b).map((c) => c.mode))).toEqual(new Set(PREVIEW_MODES));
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

/** The FNV-1a hash of a string, to hold a long list of values to what they were. */
function digest(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

const HULLS = Object.keys(CHASSIS) as ChassisId[];

describe('every hull in the attract mode (Dec 9)', () => {
  it('takes the hulls in turn, the Class II first, stepping on one more every twelve clips', () => {
    expect(HULLS).toEqual(['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier']);
    expect(Array.from({ length: 6 }, (_, i) => demoHull(i))).toEqual(HULLS);
    // Any six clips that don't straddle a step show all six.
    for (let i = 0; i < 200; i++) if (Math.floor(i / DEMO.hullStep) === Math.floor((i + 5) / DEMO.hullStep)) expect(new Set(Array.from({ length: 6 }, (_, k) => demoHull(i + k))).size).toBe(6);
    // The step: clip 12 is the Lance's, not the Class II's.
    expect([demoHull(11), demoHull(12)]).toEqual(['carrier', 'lance']);
  });

  it('keeps every clip as it was, the hull aside, and shows every hull in every biome, mode, night, and storm by clip 68', { timeout: 60_000 }, () => {
    const clips = Array.from({ length: 144 }, (_, i) => demoClip(i, 1000 + i));
    // Seed, biome, approach, mode, condition, preroll, length, battle length, and threat as before the hulls took turns.
    expect(digest(JSON.stringify(clips.map(({ loadout: _, ...rest }) => rest)))).toBe('80e5f824');
    expect(clips[2]).toMatchObject({ seed: 1002, biome: 'industrial', approach: 'plain', mode: 'breach', condition: null, preroll: 7, battleLength: 1100 });
    expect(clips[67]).toMatchObject({ seed: 1067, biome: 'industrial', mode: 'assault', condition: 'night', preroll: 16 });
    clips.forEach((c, i) => expect(c.loadout.chassis).toBe(demoHull(i)));
    // Over the rotation each hull meets every biome, every mode, night, and a storm (or thunderstorm).
    const met = (upTo: number) =>
      HULLS.every((h) => {
        const mine = clips.slice(0, upTo).filter((c) => c.loadout.chassis === h);
        return (
          BIOME_IDS.every((b) => mine.some((c) => c.biome === b)) &&
          PREVIEW_MODES.every((m) => mine.some((c) => c.mode === m)) &&
          mine.some((c) => c.condition === 'night') &&
          mine.some((c) => c.condition === 'storm' || c.condition === 'thunderstorm')
        );
      });
    expect(met(68)).toBe(true);
    expect(met(67)).toBe(false);
  });

  it('never plays a Pursuit, so no clip or caption shows the Monolith, whatever the record holds (no surprises)', () => {
    // The preview reads nothing from the record: an identified record and an empty one see the same
    // clips, the turn above. Rotating, and held on each hull (`?attract=`).
    const clips = [...Array.from({ length: 144 }, (_, i) => demoClip(i, 1000 + i)), ...HULLS.flatMap((h) => Array.from({ length: 30 }, (_, i) => demoClip(i, 2000 + i, h)))];
    expect(clips.filter((c) => c.mode === 'pursuit')).toEqual([]);
    expect(clips.filter((c) => /monolith/i.test(demoCaption(c)))).toEqual([]);
  });

  it("holds on one hull when it's asked to (?attract=), the settings as they were", () => {
    for (const i of [0, 7, 30]) {
      const held = demoClip(i, 1000 + i, 'strider');
      const { loadout: _, ...rest } = demoClip(i, 1000 + i);
      expect(held).toMatchObject(rest);
      expect(held.loadout).toEqual({ chassis: 'strider', ...demoLoadout(1000 + i, 'strider') });
    }
  });

  it("draws the Class II's loadouts as before, on the clips that are its own too", { timeout: 30_000 }, () => {
    const loadouts = Array.from({ length: 200 }, (_, i) => demoLoadout(500 + i));
    expect(digest(JSON.stringify(loadouts))).toBe('7505c0ea');
    expect(demoLoadout(500, 'class2')).toEqual(loadouts[0]);
    const own = Array.from({ length: 40 }, (_, i) => i).filter((i) => demoHull(i) === 'class2');
    expect(own.slice(0, 4)).toEqual([0, 6, 17, 23]);
    for (const i of own) {
      const clip = demoClip(i, 1000 + i);
      const { chassis: _, ...rest } = clip.loadout;
      expect(rest).toEqual(demoLoadout(1000 + i));
    }
  });

  it("fits every hull out legally on its own mounts, add-ons, and bays, deck bays included", { timeout: 120_000 }, () => {
    const seen: Partial<Record<ChassisId, { addons: Set<string>; deck: number; mains: Set<string> }>> = {};
    for (const hull of HULLS) {
      const mine = (seen[hull] = { addons: new Set<string>(), deck: 0, mains: new Set<string>() });
      const decks = CHASSIS[hull].deckBays?.length ?? 0;
      for (let i = 0; i < 24; i++) {
        const l = demoLoadout(500 + i, hull);
        const run = demoRun({ ...demoClip(0, 500 + i), loadout: { chassis: hull, ...l } });
        expect(run.behemoth.chassis).toBe(hull);
        for (const [slot, id] of Object.entries(l.weapons)) expect(fits(run.behemoth, slot, id), `${hull} ${slot} ${id}`).toBe(true);
        // Every hull hardpoint is armed (a different weapon wherever there's a choice, at least two kinds on
        // board), but on a hull that couldn't arm them all within the load (the Strider with its add-ons,
        // the Skimmer now and then: a fit leans on half its lift): it leaves the mounts it must empty,
        // never the biggest, and they're empty on the run. Only the Class II falls back to its stock fit.
        const mounts = slotsOf(run.behemoth).filter((slot) => slot.position !== 'trailer' && slot.position !== 'deck');
        for (const slot of mounts) {
          const h = run.behemoth.hardpoints.find((x) => x.slot === slot.id)!;
          if (l.empty?.includes(slot.id)) expect(h.weapon, `${hull} ${slot.id}`).toBeNull();
          else expect(l.weapons[slot.id], `${hull} ${slot.id}`).toBeDefined();
        }
        if (l.empty) {
          expect(hull).not.toBe('class2');
          const biggest = [...mounts].sort((p, q) => 'LMS'.indexOf(p.size) - 'LMS'.indexOf(q.size))[0]!;
          expect(l.empty).not.toContain(biggest.id);
        }
        expect(new Set(Object.values(l.weapons)).size).toBeGreaterThan(1);
        if (hull === 'skimmer') mine.mains.add(l.weapons.turret!);
        // Only add-ons the hull takes and isn't built with.
        for (const a of l.addons) {
          expect(CHASSIS[hull].addonMounts[a], `${hull} ${a}`).toBeDefined();
          expect(CHASSIS[hull].builtIn ?? []).not.toContain(a);
          mine.addons.add(a);
        }
        // Deck bays only where the hull has them, each a trailer module or empty, and the run built with them.
        if (decks === 0) expect(l.deck).toBeUndefined();
        else if (l.deck) {
          expect(l.deck).toHaveLength(decks);
          for (const m of l.deck) if (m !== null) expect(TRAILER_MODULES[m]).toBeDefined();
          expect(run.behemoth.deck!.map((b) => b?.module ?? null)).toEqual(l.deck);
          mine.deck += l.deck.filter((m) => m !== null).length;
        }
        const load = loadOf(run.behemoth);
        // What the drive feels (the mass, less what a lift carries at full output) within the limit.
        expect(load.felt).toBeLessThanOrEqual(load.capacity * DEMO.maxLoad);
      }
    }
    // The Lance's tail sponson turns up; the Strider's and the Carrier's deck bays get filled.
    expect(seen.lance!.addons.has('tailSponson')).toBe(true);
    expect(seen.class2!.addons.has('tailSponson')).toBe(false);
    expect(seen.strider!.deck).toBeGreaterThan(0);
    expect(seen.carrier!.deck).toBeGreaterThan(0);
    // The Skimmer's clips are fitted at random too: its main gun changes from clip to clip.
    expect(seen.skimmer!.mains.size).toBeGreaterThanOrEqual(3);
  });

  it('captions the clip with its hull by name and a guns line, the Carrier too, that fits at 480×270', { timeout: 60_000 }, () => {
    const box = charsIn(Math.floor(480 * DEMO.captionW));
    // The place line and the mode line that wrap to the most lines at 480.
    const height = (s: string) => wrapText(s, box).length * 1000 + s.length;
    const most = <T>(xs: readonly T[], f: (x: T) => string): T => xs.reduce((a, b) => (height(f(b)) > height(f(a)) ? b : a));
    const base = demoClip(0, 1);
    const place = (b: DemoClip['biome'], a: DemoClip['approach']) => demoCaption({ ...base, biome: b, approach: a }).split('\n')[1]!;
    const where = most(BIOME_IDS.flatMap((b) => [null, ...APPROACH_IDS].map((a) => [b, a] as const)), ([b, a]) => place(b, a));
    const weathers = [null, 'night', 'storm', 'thunderstorm'] as const;
    const modeLine = (m: DemoClip['mode'], c: DemoClip['condition']) => demoCaption({ ...base, biome: where[0], approach: where[1], mode: m, condition: c }).split('\n')[2]!;
    const [mode, condition] = most(PREVIEW_MODES.flatMap((m) => weathers.map((c) => [m, c] as const)), ([m, c]) => modeLine(m, c));
    let tallest = 0;
    for (const hull of HULLS) {
      for (let i = 0; i < 12; i++) {
        const clip = { ...demoClip(i, 300 + i, hull), biome: where[0], approach: where[1], mode, condition };
        const lines = demoCaption(clip).split('\n');
        expect(lines[0]).toBe(CHASSIS[hull].name);
        const guns = lines[3]!;
        expect(guns.trim()).not.toBe('');
        // A hull with deck bays names what's in them after its guns, a count for several of one; empty ones aren't named.
        const held = (demoRun(clip).behemoth.deck ?? []).flatMap((b) => (b ? [TRAILER_MODULES[b.module].name] : []));
        for (const name of new Set(held)) {
          const n = held.filter((h) => h === name).length;
          expect(guns).toContain(n > 1 ? `${n} ${name}s` : name);
        }
        if (!CHASSIS[hull].deckBays) expect(held).toEqual([]);
        expect(guns.toLowerCase()).not.toContain('none');
        // Every word fits the box at 480 (none broken mid-word).
        for (const word of lines.join(' ').split(/\s+/)) expect(word.length, word).toBeLessThanOrEqual(box);
        tallest = Math.max(tallest, wrapText(lines.join('\n'), box).length);
      }
    }
    // The longest that can be built: a Carrier with the longest island gun and three bays of different
    // long-named modules, and a Dreadnought with four L guns, in the longest place and weather.
    const built = (loadout: DemoClip['loadout']) => demoCaption({ ...base, biome: where[0], approach: where[1], mode, condition, loadout });
    const carrier = built({ chassis: 'carrier', addons: [], bays: [], weapons: { island: 'bunkerBuster' }, deck: ['missileErector', 'auxGenerator', 'droneBay'] });
    expect(carrier.split('\n')[3]).toBe('Bunker-buster missiles, Missile erector, Auxiliary generator, Repair drone bay');
    const dreadnought = built({ chassis: 'dreadnought', addons: ['twinTurret', 'dorsalRing'], bays: [], weapons: { turret: 'heavyCannon', twinTurret: 'ballisticMissile', aftTurret: 'titanCannon', dorsalRing: 'siegeHowitzer' } });
    expect(dreadnought.split('\n')[3]!.split(', ')).toHaveLength(4);
    for (const c of [carrier, dreadnought]) tallest = Math.max(tallest, wrapText(c, box).length);
    // It all fits above the title's menu band at 480 (nine lines, from the top left), none of it clipped.
    expect(demoCaptionLines(270)).toBe(9);
    expect(tallest).toBeLessThanOrEqual(demoCaptionLines(270));
  });
});

describe('the bench on every hull', () => {
  it('plays every hull over the same battles, a table each and a line each to compare, and one hull by name', { timeout: 60_000 }, () => {
    const all = runBenchAll({ count: 2, seconds: 2 });
    expect(all.map((a) => a.hull)).toEqual(HULLS);
    for (const { hull, rows } of all) {
      expect(rows).toHaveLength(2);
      rows.forEach((r, i) => {
        expect(r.clip.loadout.chassis).toBe(hull);
        // The same battle for every hull: the clip's settings and seed.
        expect({ ...r.clip, loadout: null }).toEqual({ ...all[0]!.rows[i]!.clip, loadout: null });
        expect(r.seconds).toBeGreaterThan(0);
        expect(r.guns).not.toBe('');
      });
    }
    const report = benchAllReport(all);
    for (const hull of HULLS) expect(report).toContain(`== ${CHASSIS[hull].name} ==`);
    expect(report).toContain('Hulls compared over the same 2 battles:');
    expect(report.split('\n').filter((l) => / {2,}\d+\/2 /.test(l))).toHaveLength(HULLS.length);
    // A hull by name plays that one alone, its rows as in the all-hulls run; --stock works for every hull.
    expect(runBench({ count: 2, seconds: 2, hull: 'strider' })).toEqual(all[2]!.rows);
    expect(runBench({ count: 2, seconds: 2 })).toEqual(all[0]!.rows);
    const stock = runBenchAll({ count: 1, seconds: 1, loadout: 'stock' });
    expect(stock[5]!.rows[0]!.clip.loadout).toEqual({ addons: [], bays: [], weapons: {}, chassis: 'carrier' });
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
    return groundCost(w, driveFacts(w, 'standard'), Math.floor((nose + 40) / TS), Math.floor(w.behemoth.y / TS), true);
  }

  it("prices obstacles by the hull's own table and what it has: the Skimmer can't crush a car, the Dreadnought's house costs less than a Class II's car", () => {
    // A car is medium to the Skimmer (`classAs`), a class dearer than it is: one it can't crush, priced as a wall.
    expect(cost(on('skimmer'), 'car')).toBe(DRIVE.cantCrush);
    expect(cost(on('skimmer'), 'car')).toBeGreaterThan(cost(on('class2'), 'building'));
    // A house is light to the Dreadnought, and light on its four tread sets and thick plate.
    expect(cost(on('dreadnought'), 'building')).toBeLessThan(cost(on('class2'), 'car'));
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
    // The medium class, on the Strider's thinner plate: a little more than a Class II pays for a house.
    const medium = cost(on('strider'), 'factory');
    expect(medium).toBeGreaterThanOrEqual(cost(on('class2'), 'building'));
    const w = on('strider');
    expect(cost(w, 'building')).toBe(0);
    tower(w);
    const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
    expect(groundCost(w, driveFacts(w, 'standard'), Math.floor((nose + 40) / TS), Math.floor(w.behemoth.y / TS), true)).toBe(medium);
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
