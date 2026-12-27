import { describe, expect, it } from 'vitest';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { applyHit, damageComponent, IDLE_COMMAND } from '../../src/sim/behemoth';
import { TRAILER_MODULES } from '../../src/content/trailer';
import { devBfr, devBlast, devBreakWall, devChaser, devChaserSetup, devCondition, devDrones, devEmp, devExtract, devFire, devLasers, devKillAll, devMissileSalvo, devMonolith, devPlasma, devRearm, devRepair, devSmoke, devSpawn, devSquall, devStrike, devWave, devWreck, setInvulnerable } from '../../src/sim/dev';
import { CHASER, CONDITION, FIRE } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { MATERIALS } from '../../src/content/terrain';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { pursuitLead } from '../../src/sim/monolith';
import { stepObjective } from '../../src/sim/objective';
import { newRun } from '../../src/sim/run';
import { concealed } from '../../src/sim/concealment';
import { sightRadius } from '../../src/sim/conditions';
import { spawnEnemy } from '../../src/sim/enemies';
import { smoky } from '../../src/sim/fire';
import { frameRight } from '../../src/sim/frame';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

function world(): World {
  const w = createWorld(OPTS);
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

function run(w: World, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) stepWorld(w, IDLE_COMMAND);
}

describe('dev console: spawning', () => {
  it('spawns any mobile unit from each side', () => {
    const w = world();
    const sides = ['ahead', 'behind', 'left', 'right', 'near', 'auto'] as const;
    for (const side of sides) {
      const e = devSpawn(w, 'lightTank', side);
      expect(e, side).not.toBeNull();
      expect(w.enemies).toContain(e);
    }
  });

  it('puts "near" units on screen, ahead of the hull', () => {
    const w = world();
    const e = devSpawn(w, 'infantry', 'near')!;
    expect(e.x).toBeGreaterThan(w.behemoth.x);
    expect(e.x).toBeLessThan(frameRight(w.frame));
  });

  it('places every kind somewhere (fixed and objective units too)', () => {
    const w = world();
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      // A boat needs water in view, which this field has none of (its own cases: tests/sim/boats.test.ts).
      if (ENEMIES[id].spawn === 'water') continue;
      // Burrowing and hedge units need their ground; "near" falls back to open ground.
      expect(devSpawn(w, id, 'near'), id).not.toBeNull();
      expect(devSpawn(w, id, 'auto'), id).not.toBeNull();
    }
    // And the battle runs on with them all in it.
    expect(() => run(w, 2)).not.toThrow();
  });
});

describe('dev console: the Behemoth', () => {
  it('repair restores every component, the armor, and gets an immobilized hull moving', () => {
    const w = world();
    const b = w.behemoth;
    damageComponent(b, 'sensors', 5, w.events, 'none');
    b.armor.frontLeft.hp = 0;
    damageComponent(b, 'treads', Infinity, w.events, 'none');
    run(w, 0.5);
    expect(b.immobilized).toBe(true);
    expect(w.lastStand).not.toBeNull();
    devRepair(w);
    expect(b.sensors.hp).toBe(b.sensors.max);
    expect(b.armor.frontLeft.hp).toBe(b.armor.frontLeft.max);
    expect(b.treads.hp).toBe(b.treads.max);
    expect(b.immobilized).toBe(false);
    expect(w.lastStand).toBeNull();
  });

  it('repair defuses a burning reactor', () => {
    const w = world();
    damageComponent(w.behemoth, 'reactor', Infinity, w.events, 'none');
    expect(w.behemoth.reactorFuse).not.toBeNull();
    devRepair(w);
    expect(w.behemoth.reactorFuse).toBeNull();
    run(w, 5);
    expect(w.behemoth.destroyed).toBe(false);
  });

  it('rearm refills ammo and the capacitor', () => {
    const w = world();
    const b = w.behemoth;
    const armed = b.hardpoints.filter((h) => h.ammo !== null);
    expect(armed.length).toBeGreaterThan(0);
    for (const h of armed) h.ammo = 0;
    b.power.stored = 0;
    devRearm(w);
    for (const h of armed) expect(h.ammo).toBe(h.weapon!.ammo);
    expect(b.power.stored).toBe(b.power.max);
  });

  it('an invulnerable hull takes hits without losing anything', () => {
    const w = world();
    const b = w.behemoth;
    setInvulnerable(w, true);
    applyHit(b, 'rear', 500, w.rng, w.events, b.x - 30, b.y, 'kinetic');
    damageComponent(b, 'reactor', Infinity, w.events, 'none');
    expect(b.armor.rear.hp).toBe(b.armor.rear.max);
    expect(b.reactor.hp).toBe(b.reactor.max);
    setInvulnerable(w, false);
    applyHit(b, 'rear', 500, w.rng, w.events, b.x - 30, b.y, 'kinetic');
    expect(b.armor.rear.hp).toBeLessThan(b.armor.rear.max);
  });
});

describe('dev console: the battle', () => {
  it('kill all clears the field and counts the kills', () => {
    const w = world();
    devSpawn(w, 'lightTank', 'near');
    devSpawn(w, 'infantry', 'near');
    expect(devKillAll(w)).toBe(2);
    run(w, 1 / 60);
    expect(w.enemies.filter((e) => e.alive)).toHaveLength(0);
    expect(w.stats.kills).toBe(2);
  });

  it('frozen enemies hold still', () => {
    const w = world();
    const e = devSpawn(w, 'lightTank', 'near')!;
    w.dev.frozen = true;
    const at = { x: e.x, y: e.y };
    run(w, 1);
    expect({ x: e.x, y: e.y }).toEqual(at);
  });

  it('sends the next alert wave straight away', () => {
    const w = createWorld(OPTS);
    devWave(w);
    run(w, 2 / 60);
    expect(w.encounter.alert.wave).toBe(1);
  });

  it("sends the brake's tank now, warning and all: the warning names the kind and it drives on behind the hull 5 s later; one at a time", () => {
    const w = world();
    setInvulnerable(w, true);
    expect(devChaser(w, 'barrageTank')).toBe('Barrage tank closing: on in 5 s');
    expect(w.events.filter((e) => e.type === 'chaserWarning')).toEqual([{ type: 'chaserWarning', enemy: 'barrageTank' }]);
    run(w, CHASER.warning + 0.1);
    const tank = w.enemies.find((e) => e.chaser)!;
    expect(tank.def.id).toBe('barrageTank');
    expect(tank.x).toBeLessThan(w.behemoth.x);
    expect(devChaser(w, 'siegeTank')).toBe('One is on the field already');
    const off = world();
    devChaserSetup(off, 'off');
    expect(devChaser(off, 'siegeTank')).toBe('Switched off (?chaser=off)');
    // ?chaser=now: the warning at the start; short: the count fills in CHASER.devShort s.
    const now = world();
    devChaserSetup(now, 'now');
    expect(now.chaser.warning?.kind).toBe('siegeTank');
    const short = world();
    devChaserSetup(short, 'short');
    for (let t = 0; t < CHASER.devShort + 0.1; t += 1 / 60) stepWorld(short, { ...IDLE_COMMAND, throttle: -1 });
    expect(short.chaser.warning).not.toBeNull();
  });

  it('extract now wins the battle on the next step', () => {
    const w = world();
    devExtract(w);
    run(w, 2 / 60);
    expect(w.extractedAt).not.toBeNull();
  });

  it('switches the condition mid-battle; a storm squalls soon after', () => {
    const w = world();
    run(w, 30);
    devCondition(w, 'storm');
    expect(w.condition?.id).toBe('storm');
    expect(w.condition!.gust!.start).toBeGreaterThan(w.time);
    expect(w.condition!.gust!.start).toBeLessThan(w.time + 6);
    devCondition(w, null);
    expect(w.condition).toBeNull();
  });
});

describe('dev console: missiles and drones', () => {
  it('fires an enemy missile salvo at the hull from any side', () => {
    for (const side of ['ahead', 'behind', 'left', 'right'] as const) {
      const w = world();
      expect(devMissileSalvo(w, 4, side)).toBe(4);
      const missiles = w.projectiles.filter((p) => p.owner === 'enemy' && p.kind === 'missile');
      expect(missiles).toHaveLength(4);
      const b = w.behemoth;
      const gap = () => Math.min(...missiles.map((p) => Math.hypot(p.x - b.x, p.y - b.y)));
      const before = gap();
      run(w, 0.5);
      expect(gap(), side).toBeLessThan(before - 20);
    }
  });

  it("launches a combat bay's drones with its key on; recall turns the key off and they go home", () => {
    const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2', ['trailer'], {}, ['sentinelBay', 'hunterBay']).behemoth });
    w.encounter.off = true;
    w.enemies.length = 0;
    w.dev.frozen = true;
    w.behemoth.autoEnabled.fill(false);
    const sentinels = TRAILER_MODULES.sentinelBay.kind === 'sentinels' ? TRAILER_MODULES.sentinelBay.drones : 0;
    const hunters = TRAILER_MODULES.hunterBay.kind === 'hunters' ? TRAILER_MODULES.hunterBay.drones : 0;
    expect(devDrones(w, 'sentinels', 'launch')).toBe(sentinels);
    expect(w.behemoth.autoEnabled[1]).toBe(true);
    // Hunters need something in reach.
    expect(devDrones(w, 'hunters', 'launch')).toBe(0);
    devDrones(w, 'hunters', 'recall');
    const e = devSpawn(w, 'heavyTank', 'near')!;
    Object.assign(e, { x: w.behemoth.x + 100, y: w.behemoth.y + 60, hp: 1e6 });
    run(w, 1 / 60);
    expect(devDrones(w, 'hunters', 'launch')).toBe(hunters);
    expect(w.behemoth.autoEnabled[2]).toBe(true);
    run(w, 0.5);
    expect(w.drones).toHaveLength(sentinels + hunters);
    devDrones(w, 'sentinels', 'recall');
    devDrones(w, 'hunters', 'recall');
    expect(w.behemoth.autoEnabled[1]).toBe(false);
    expect(w.behemoth.autoEnabled[2]).toBe(false);
    run(w, 4);
    expect(w.drones).toHaveLength(0);
    // No such bay: nothing.
    expect(devDrones(world(), 'sentinels', 'launch')).toBe(0);
  });

  it('reloads the BFR and lights it straight ahead; nothing without a cradle in tow', () => {
    const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2', ['trailer'], {}, ['bfrCradle']).behemoth });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    const h = w.behemoth.hardpoints.find((x) => x.weapon?.id === 'bfr')!;
    h.ammo = 0;
    expect(devBfr(w, 220)).toBe(true);
    expect(h.ammo).toBe(1);
    // Already burning: a second press waits.
    expect(devBfr(w, 220)).toBe(false);
    let boom = false;
    for (let t = 0; t < 3.2 && !boom; t += 1 / 60) {
      stepWorld(w, IDLE_COMMAND);
      boom = w.events.some((e) => e.type === 'explosion' && e.huge);
      w.events.length = 0;
    }
    expect(boom).toBe(true);
    expect(h.ammo).toBe(0);
    expect(devBfr(world(), 220)).toBe(false);
  });
});

describe('dev console: the Monolith', () => {
  function pursuit(): World {
    const w = createWorld({ ...OPTS, objective: { mode: 'pursuit', strength: 'normal', monolith: { lead: 150 } } });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    return w;
  }

  it('brings it up onto the machine, pushes it back to the ceiling, and kills it as if its post had fallen', () => {
    const w = pursuit();
    const m = w.monolith!;
    expect(pursuitLead(w)).toBeCloseTo(150, 6);
    expect(devMonolith(w, 'up')).toBe(true);
    expect(pursuitLead(w)).toBe(0);
    run(w, 0.1);
    expect(m.caught).toBe(true);
    expect(devMonolith(w, 'back')).toBe(true);
    expect(pursuitLead(w)).toBeCloseTo(m.ceiling, 6);
    run(w, 0.1);
    expect(m.caught).toBe(false);
    w.events.length = 0;
    expect(devMonolith(w, 'kill')).toBe(true);
    expect(m.alive).toBe(false);
    expect(pursuitLead(w)).toBeNull();
    expect(w.events).toContainEqual({ type: 'monolithDestroyed', x: m.x, y: w.terrain.height / 2 });
    // The post isn't touched: it's still to come, and its clock runs on.
    expect(w.objective.command?.state).toBe('waiting');
    expect(w.encounter.alert.cut).toBe(false);
    // Dead, there's nothing left to move.
    expect(devMonolith(w, 'up')).toBe(false);
  });

  it('does nothing in a battle without one', () => {
    const w = world();
    for (const order of ['up', 'back', 'kill'] as const) expect(devMonolith(w, order)).toBe(false);
    expect(w.events.some((e) => e.type === 'monolithDestroyed')).toBe(false);
  });
});

describe('dev console: what burns, for looking at fire and plasma as lights', () => {
  /** The practice battle the playtest links name: seed 37 on temperate ground, a village ahead. */
  const village = () => {
    const w = createWorld(battleWorldOptions(newRun(37, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null } }));
    w.encounter.off = true;
    return w;
  };

  it('the fire lever sets alight what burns ahead of the hull, in the frame, and says what', () => {
    const w = village();
    const b = w.behemoth;
    const said = devFire(w);
    const fires = [...w.fires.values()];
    const own = fires.filter((f) => f.fuel === undefined);
    expect(said).toMatch(/^Alight ahead: \d+ buildings/);
    expect(Number(/(\d+) buildings/.exec(said)![1])).toBe(own.filter((f) => w.terrain.tile(f.col, f.row)!.mat === 'building').length);
    // Houses catch and burn as they do in play; the ground round them burns a few seconds.
    expect(own.length).toBeGreaterThan(3);
    for (const f of own) expect(MATERIALS[w.terrain.tile(f.col, f.row)!.mat].burns).toBeDefined();
    for (const f of fires.filter((f) => f.fuel !== undefined)) expect(f.fuel).toBe(FIRE.fuel.burst);
    // Ahead of the hull's nose, in the frame.
    for (const f of fires) {
      expect(f.col * 16).toBeGreaterThan(b.x);
      expect(f.col * 16).toBeLessThan(frameRight(w.frame));
    }
    // The sim's own fire from there: it burns on.
    run(w, 2);
    expect([...w.fires.values()].filter((f) => f.fuel === undefined).length).toBeGreaterThan(0);
  });

  it('on open ground with nothing standing that burns, the ground burns', () => {
    const w = world();
    // Nothing that burns anywhere ahead.
    for (let c = 0; c < 400; c++) for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t && MATERIALS[t.mat].burns) t.mat = 'ground';
    }
    expect(devFire(w)).toMatch(/nothing standing burns there/);
    expect([...w.fires.values()].every((f) => f.fuel !== undefined)).toBe(true);
    expect(w.fires.size).toBeGreaterThan(0);
  });

  it('the wreck lever leaves a burning wreck ahead (a light tank brewed up)', () => {
    const w = world();
    const b = w.behemoth;
    expect(devWreck(w)).toBe(`Burning wreck ahead (${FIRE.fuel.wreck} s)`);
    const tank = w.enemies.find((e) => e.def.id === 'lightTank')!;
    expect(tank.alive).toBe(false);
    expect(tank.x).toBeGreaterThan(b.x);
    const f = w.fires.get(Math.floor(tank.x / 16) * 4096 + Math.floor(tank.y / 16))!;
    expect(f).toMatchObject({ fuel: FIRE.fuel.wreck, smokes: true });
  });

  it("the plasma lever lays the plasma thrower's pool ahead, on the hull's line", () => {
    const w = world();
    const b = w.behemoth;
    expect(devPlasma(w)).toBe('Plasma pool ahead (3 s)');
    expect(w.pools.length).toBe(1);
    const p = w.pools[0]!;
    expect(p.x).toBeGreaterThan(b.x + 60);
    expect(p.y).toBe(b.y);
    expect(p.pool).toEqual(WEAPONS.plasmaThrower.projectile.kind === 'shell' && WEAPONS.plasmaThrower.projectile.pool);
    run(w, 3.1);
    expect(w.pools.length).toBe(0);
  });

  it("the smoke lever lays the sim's own thick smoke ahead, on the hull's line, with nothing burning, and says what", () => {
    const w = world();
    const b = w.behemoth;
    expect(devSmoke(w)).toBe('Smoke ahead: 25 tiles for 12 s, nothing burning');
    expect(w.fires.size).toBe(0);
    expect(w.smoke.size).toBe(25);
    // A square 5 tiles a side whose middle is 150 before the hull's middle, on its line.
    const at = { x: b.x + 150, y: b.y };
    for (const [dx, dy] of [[0, 0], [32, 32], [-32, -32], [32, -32]] as const) expect(smoky(w, at.x + dx, at.y + dy)).toBe(true);
    for (const [dx, dy] of [[48, 0], [0, 48], [-48, 0]] as const) expect(smoky(w, at.x + dx, at.y + dy)).toBe(false);
    for (const left of w.smoke.values()) expect(left).toBe(12);
    // It hides what stands in it, as the sim's smoke does.
    const tank = spawnEnemy(w, 'lightTank', at.x + 24, at.y);
    expect(concealed(w, tank)).toBe(true);
    // And thins out and goes as the sim's smoke does.
    run(w, 12.2);
    expect(w.smoke.size).toBe(0);
    expect(concealed(w, tank)).toBe(false);
  });
});

describe("dev console: the battle's own lights, for looking at them", () => {
  it("the lasers lever fires every working laser fitted once, from its muzzle, spending no power and no reload", () => {
    const w = world();
    const b = w.behemoth;
    const turret = b.hardpoints.find((h) => h.slot.id === 'turret')!;
    const flank = b.hardpoints.find((h) => h.slot.id === 'flankL')!;
    turret.weapon = WEAPONS.heavyLaser;
    flank.weapon = WEAPONS.pulseLaser;
    const power = b.power.stored;
    const cooldowns = b.hardpoints.map((h) => h.cooldown);
    expect(devLasers(w)).toBe('Fired: heavy laser, pulse laser');
    const beams = w.events.filter((e) => e.type === 'beam');
    expect(beams.map((e) => e.type === 'beam' && e.slot)).toEqual(['turret', 'flankL']);
    expect(beams.map((e) => e.type === 'beam' && e.weapon)).toEqual(['heavyLaser', 'pulseLaser']);
    expect(b.power.stored).toBe(power);
    expect(b.hardpoints.map((h) => h.cooldown)).toEqual(cooldowns);
    // A destroyed laser does not fire; with none working it says so.
    turret.integrity.hp = 0;
    flank.weapon = null;
    expect(devLasers(world())).toBe('No working laser fitted');
  });

  it('the EMP lever fires a pulse from the hull whatever the loadout, through the sim, and from the emitter when one is fitted', () => {
    const w = world();
    const b = w.behemoth;
    const tank = devSpawn(w, 'lightTank', 'near')!;
    tank.x = b.x + 60;
    tank.y = b.y;
    expect(devEmp(w)).toBe("EMP pulse from the hull's middle: 1 vehicles, 0 mines");
    const ev = w.events.find((e) => e.type === 'emp');
    expect(ev).toMatchObject({ x: b.x, y: b.y, radius: 130 });
    expect(tank.stunned).toBeGreaterThan(0);
    // With an emitter fitted: from its mount.
    const w2 = world();
    const spine = w2.behemoth.hardpoints.find((h) => h.slot.id === 'spine')!;
    spine.weapon = WEAPONS.empEmitter;
    expect(devEmp(w2)).toMatch(/^EMP pulse from the emitter/);
    const at = w2.events.find((e) => e.type === 'emp')!;
    expect(at.type === 'emp' && Math.hypot(at.x - w2.behemoth.x, at.y - w2.behemoth.y)).toBeGreaterThan(5);
  });
});

describe("dev console: a storm's squalls and lightning, for looking at the storm's light", () => {
  const storm = (condition: 'storm' | 'thunderstorm') => {
    const w = createWorld({ ...OPTS, condition });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    return w;
  };
  /** The squall each step for `seconds`, and the most it moved in one. */
  const squalls = (w: World, seconds: number) => {
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      stepWorld(w, IDLE_COMMAND);
      seen.push(w.condition!.squall);
    }
    return { seen, step: Math.max(0, ...seen.slice(1).map((v, i) => Math.abs(v - seen[i]!))) };
  };
  const RAMP_STEP = 1 / 60 / CONDITION.storm.ramp + 1e-9;

  it('a squall blown in builds on its own ramp to full and holds; one stopped dies on the ramp from where it stands; nothing steps', () => {
    const w = storm('storm');
    run(w, 1);
    expect(w.condition!.squall).toBe(0);
    expect(devSquall(w, 'in')).toBe('A squall blows in');
    const up = squalls(w, CONDITION.storm.ramp + 1);
    expect(up.seen.at(-1)).toBe(1);
    expect(up.step).toBeLessThanOrEqual(RAMP_STEP);
    expect(devSquall(w, 'in')).toBe('A squall is blowing already');
    expect(devSquall(w, 'out')).toBe('The squall dies away');
    const down = squalls(w, CONDITION.storm.ramp + 0.5);
    expect(down.seen.at(-1)).toBe(0);
    expect(down.step).toBeLessThanOrEqual(RAMP_STEP);
    expect(devSquall(w, 'out')).toBe('No squall blowing');
    // Stopped while it builds, and blown in again while it dies: from where it stands, both ways.
    devSquall(w, 'in');
    const a = squalls(w, 1);
    devSquall(w, 'out');
    const b = squalls(w, 0.5);
    devSquall(w, 'in');
    const c = squalls(w, 3);
    const all = [...a.seen, ...b.seen, ...c.seen];
    expect(Math.max(...all.slice(1).map((v, i) => Math.abs(v - all[i]!)))).toBeLessThanOrEqual(RAMP_STEP);
    expect(c.seen.at(-1)).toBe(1);
    // The storm's own schedule after it: the next squall comes.
    const later = squalls(w, 15 + CONDITION.storm.gap[1] + CONDITION.storm.length[1] + 2 * CONDITION.storm.ramp);
    expect(later.seen.some((v) => v === 0)).toBe(true);
    expect(later.seen.slice(later.seen.indexOf(0)).some((v) => v > 0)).toBe(true);
  });

  it('?squall=now: a storm battle opened with it is in a squall at its height from its first frame, its sight closed', () => {
    const w = storm('thunderstorm');
    expect(devSquall(w, 'now')).toBe('A squall at full');
    expect(w.condition!.squall).toBe(1);
    expect(w.events).toContainEqual({ type: 'squall', rising: true });
    stepWorld(w, IDLE_COMMAND);
    expect(w.condition!.squall).toBe(1);
    expect(sightRadius(w)).toBeLessThanOrEqual(CONDITION.storm.sight * 1.5);
  });

  it('a strike thrown ahead and on the hull shows its warning and lands as the sim\'s own, on the ground ahead and on the hull', () => {
    for (const where of ['ahead', 'hull'] as const) {
      const w = storm('thunderstorm');
      expect(devStrike(w, where)).toMatch(/^Strike marked/);
      expect(w.condition!.lightning!.marks).toHaveLength(1);
      expect(w.events.some((e) => e.type === 'lightningMark')).toBe(true);
      w.events.length = 0;
      let landed: { points: { x: number; y: number }[]; hit: boolean } | null = null;
      for (let t = 0; t < CONDITION.lightning.warn + 0.1 && !landed; t += 1 / 60) {
        stepWorld(w, IDLE_COMMAND);
        const ev = w.events.find((e) => e.type === 'lightning');
        if (ev && ev.type === 'lightning') landed = ev;
        w.events.length = 0;
      }
      expect(landed, where).not.toBeNull();
      expect(w.condition!.lightning!.marks).toHaveLength(0);
      expect(landed!.hit, where).toBe(where === 'hull');
      if (where === 'ahead') expect(landed!.points[0]!.x).toBeGreaterThan(w.behemoth.x + 100);
    }
  });

  it('outside a thunderstorm the strike lever says so and changes nothing; outside a storm the squall lever does', () => {
    for (const condition of [undefined, 'storm', 'night'] as const) {
      const w = condition ? createWorld({ ...OPTS, condition }) : world();
      const before = JSON.stringify(w.condition);
      expect(devStrike(w, 'ahead')).toBe('No lightning: not a thunderstorm');
      expect(JSON.stringify(w.condition)).toBe(before);
      expect(w.events.some((e) => e.type === 'lightningMark')).toBe(false);
    }
    for (const condition of [undefined, 'night'] as const) {
      const w = condition ? createWorld({ ...OPTS, condition }) : world();
      expect(devSquall(w, 'in')).toBe('No squalls: not a storm');
    }
  });
});

describe('dev console: a blast ahead (to fell a lamp post)', () => {
  it("is the sim's own blast, a heavy cannon HE shell's size, 100 ahead of the hull on its line, with its explosion event, on any hull", () => {
    const shell = WEAPONS.heavyCannon.projectile as { blastRadius: number; damage: number };
    for (const chassis of ['class2', 'skimmer', 'strider'] as const) {
      const w = createWorld({ ...OPTS, behemoth: newRun(1, chassis).behemoth });
      w.encounter.off = true;
      const b = w.behemoth;
      // A tank inside its reach and one outside it.
      const near = spawnEnemy(w, 'lightTank', b.x + 100 + 6, b.y);
      const far = spawnEnemy(w, 'lightTank', b.x + 100, b.y + 60);
      const [nearHp, farHp] = [near.hp, far.hp];
      w.events.length = 0;
      expect(devBlast(w)).toMatch(/^A shell's blast 100 ahead/);
      const ev = w.events.find((e) => e.type === 'explosion');
      expect(ev).toEqual({ type: 'explosion', x: b.x + 100 * Math.cos(b.heading), y: b.y + 100 * Math.sin(b.heading), radius: shell.blastRadius });
      expect(near.hp < nearHp || !near.alive).toBe(true);
      expect(far.hp).toBe(farHp);
    }
  });

  it('with no hull says so', () => {
    const w = world();
    w.behemoth.destroyed = true;
    expect(devBlast(w)).toBe('No hull');
    expect(w.events.some((e) => e.type === 'explosion')).toBe(false);
  });
});

describe("dev console: a Breach wall's position broken (to put out its searchlight)", () => {
  const breach = (mode: 'breach' | 'assault' = 'breach') => {
    const w = createWorld(battleWorldOptions(newRun(4, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, mode, condition: 'night' }));
    w.encounter.off = true;
    return w;
  };
  /** The wall's guns placed as the frame comes to it, the hull left where it is. */
  const place = (w: World) => {
    const f = w.objective.fortress!;
    w.frame.left = f.x - w.frame.config.width;
    stepObjective(w, 1 / 60);
    expect(w.objective.fortress).toBeNull();
  };
  const plan = (w: World) => w.terrain.fortress()!;
  const standing = (w: World) => {
    const ts = w.terrain.tileSize;
    const x = (plan(w).col + 0.5) * ts;
    return w.enemies.filter((e) => e.alive && Math.abs(e.x - x) < 0.5);
  };

  it("destroys the standing position nearest the hull, as if shot and counted as a target taken; the others stand", () => {
    const w = breach();
    place(w);
    const before = standing(w);
    expect(before.length).toBe(plan(w).embrasures.length);
    const b = w.behemoth;
    const nearest = [...before].sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0]!;
    const [kills, taken] = [w.stats.kills, w.objective.destroyed];
    w.events.length = 0;
    expect(devBreakWall(w)).toBe(`Destroyed the ${ENEMIES[nearest.def.id].name.toLowerCase()} at ${Math.round(nearest.y)} across; ${before.length - 1} standing`);
    expect(nearest.alive).toBe(false);
    expect(standing(w).length).toBe(before.length - 1);
    expect(w.stats.kills).toBe(kills + 1);
    expect(w.objective.destroyed).toBe(taken + 1);
    expect(w.events).toContainEqual(expect.objectContaining({ type: 'enemyDestroyed', id: nearest.id, cause: 'shot' }));
  });

  it('given places, breaks only a position standing at one of them, and says so when none stands there', () => {
    const w = breach();
    place(w);
    const far = [...standing(w)].sort((p, q) => Math.hypot(q.x - w.behemoth.x, q.y - w.behemoth.y) - Math.hypot(p.x - w.behemoth.x, p.y - w.behemoth.y))[0]!;
    devBreakWall(w, [{ x: far.x, y: far.y }]);
    expect(far.alive).toBe(false);
    const left = standing(w).length;
    expect(devBreakWall(w, [{ x: far.x, y: far.y }])).toMatch(/^No wall gun standing there/);
    expect(standing(w).length).toBe(left);
  });

  it('before the wall is placed, and in a battle with no wall, says so and breaks nothing', () => {
    const w = breach();
    expect(devBreakWall(w)).toMatch(/^No wall gun standing there/);
    const a = breach('assault');
    const alive = a.enemies.filter((e) => e.alive).length;
    expect(devBreakWall(a)).toBe('No Breach wall');
    expect(a.enemies.filter((e) => e.alive).length).toBe(alive);
  });
});
