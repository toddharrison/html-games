import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { enemyAt } from '../../src/content/enemyGens';
import type { Gen } from '../../src/content/upgrades';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { createCondition } from '../../src/sim/conditions';
import { devRadar } from '../../src/sim/dev';
import { battleForces, createEncounter, planDefenders, radarPost, stepEncounter } from '../../src/sim/encounter';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy, Projectile } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { angleDiff } from '../../src/sim/math';
import { stepProjectiles } from '../../src/sim/projectiles';
import { placeRadar, radarTracks, served, waveRadar } from '../../src/sim/radar';
import { newRun } from '../../src/sim/run';
import { cheapest, drawUnit } from '../../src/sim/spawner';
import { Rng } from '../../src/sim/rng';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.mobileRadar;
const RADAR = DEF.radar!;
const SPOT = DEF.behavior.kind === 'spotter' ? DEF.behavior : null!;

/** A quiet field (no posts, no waves), levelled to open ground, with a Behemoth that can't break or shoot. */
function world(seed = 1, hull: ChassisId = 'class2'): World {
  const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, hull).behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  hush(w);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function run(w: World, n: number, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

/** Held where it stands (as the weapons team's tests hold theirs): its own copy of its def, unable to move. */
function pin(e: Enemy): Enemy {
  e.def = { ...e.def, maxSpeed: 0, accel: 0 };
  return e;
}

/** A building on every tile round (x, y): nothing sees out of the middle one. */
function wallIn(w: World, x: number, y: number): void {
  const ts = w.terrain.tileSize;
  const c = Math.floor(x / ts);
  const r = Math.floor(y / ts);
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      const t = w.terrain.tile(c + dc, r + dr);
      if ((dc || dr) && t) Object.assign(t, { mat: 'building', state: 'intact', hp: 1e6 });
    }
  }
}

type Case = 'track' | 'none' | 'blocked' | 'night' | 'dead';

/**
 * A gun of `kind` close to the hull (inside the enemy's night sight) and a radar beyond it (outside
 * that sight, within its reach of the gun), both held in place, for `seconds`: the gun fires as fast
 * as it lays (its reload cut short). What each round, missile, or zone round left with, and every
 * warning it gave, by the case: the radar tracking; none at all; its line to the hull walled off; at
 * night; dead. The radar is always put down (the same draws), then taken off for `none`.
 */
function shoot(kind: EnemyId, c: Case, seconds = 40) {
  const w = world(3);
  const b = w.behemoth;
  b.vx = 0;
  const gun = pin(spawnEnemy(w, kind, b.x + 120, b.y - 50));
  gun.turret = Math.atan2(b.y - gun.y, b.x - gun.x);
  const radar = pin(spawnEnemy(w, 'mobileRadar', b.x + 170, b.y - 140));
  if (c === 'none') w.enemies.splice(w.enemies.indexOf(radar), 1);
  if (c === 'dead') radar.alive = false;
  if (c === 'blocked') wallIn(w, radar.x, radar.y);
  if (c === 'night') w.condition = createCondition('night', 3);
  const offsets: number[] = [];
  const turns: (number | undefined)[] = [];
  const warnings: string[] = [];
  const seen = new Set<number>();
  let tracked = 0;
  let aiming = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (gun.cooldown > 0 && gun.windup <= 0 && gun.salvoLeft <= 0) gun.cooldown = 0;
    b.vx = b.vy = 0;
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
    if (radar.ai.radar?.track) tracked++;
    if (gun.windup > 0) aiming++;
    for (const ev of w.events) {
      if (ev.type === 'barrage') warnings.push(`zone ${ev.radius} ${ev.flight} after ${aiming}`);
      if (ev.type === 'lockOn') warnings.push(`lock ${ev.time}`);
      if (ev.type === 'fire' && ev.owner === 'enemy' && !gun.weapon!.barrage) {
        offsets.push(angleDiff(gun.turret, ev.angle));
        warnings.push(`fired after ${aiming}`);
      }
    }
    for (const p of w.projectiles) {
      if (p.owner !== 'enemy' || seen.has(p.id)) continue;
      seen.add(p.id);
      turns.push(p.turn);
      if (gun.zone) offsets.push(Math.hypot(p.tx - gun.zone.x, p.ty - gun.zone.y) / gun.zone.radius);
    }
    if (gun.windup <= 0) aiming = 0;
    w.events.length = 0;
  }
  return { offsets, turns, warnings, tracked, w };
}

const mean = (xs: number[]) => xs.reduce((t, x) => t + Math.abs(x), 0) / Math.max(1, xs.length);
const most = (xs: number[]) => Math.max(...xs.map(Math.abs));

describe('the mobile radar: the unit', () => {
  it('an unarmed light truck with facing armor, crushed as a light vehicle; first sight is a discovery', () => {
    expect(DEF.name).toBe('Mobile radar');
    expect(DEF.weapon).toBeNull();
    expect(DEF.targetClass).toBe('light');
    expect(DEF.facing).toEqual(ENEMIES.lightTank.facing);
    expect(DEF.obstacle).toBe(ENEMIES.missileLauncher.obstacle);
    expect(DEF.notFirst).toBe(true);
    const [name, advice] = DEF.callout!.text.split('\n');
    expect(DEF.callout!.per).toBe('first');
    expect(name).toBe('Mobile radar');
    expect(advice!.length).toBeLessThanOrEqual(38);
    expect(DEF.callout!.text).not.toContain('!');
    const w = world();
    w.discovered = [];
    spawnEnemy(w, 'mobileRadar', w.behemoth.x + 150, w.behemoth.y + 120);
    const ev = run(w, 2);
    expect(ev.filter((e) => e.type === 'sighted').map((e) => (e as { enemy: string }).enemy)).toEqual(['mobileRadar']);
  });

  it("carries the convoy hauler's jammer: the very same table", () => {
    expect(DEF.ecm).toBeDefined();
    expect(DEF.ecm).toBe(ENEMIES.hauler.ecm);
  });

  it('serves the battery, the howitzer pit, the launcher, the heavy weapons team, and the rocket bunker, and nothing else', () => {
    expect(Object.keys(RADAR.serves).sort()).toEqual(['artillery', 'howitzerPit', 'missileLauncher', 'rocketBunker', 'weaponsTeam']);
    expect(RADAR.reach).toBeGreaterThan(2 * DEF.ecm!.range);
  });
});

describe('a track', () => {
  it('is held with a line to the hull, on screen; the first in a battle is flagged; the art reads it', () => {
    const w = world();
    const b = w.behemoth;
    const r = pin(spawnEnemy(w, 'mobileRadar', b.x + 150, b.y - 120));
    const ev = run(w, 2);
    expect(r.ai.radar?.track).toBe(true);
    expect(ev.filter((e) => e.type === 'radarTrack')).toEqual([{ type: 'radarTrack', id: r.id, x: r.x, y: r.y, first: true }]);
    expect(radarTracks(w)).toEqual([{ id: r.id, x: r.x, y: r.y, tx: b.x, ty: b.y }]);
    // A second radar's track isn't the battle's first.
    const r2 = pin(spawnEnemy(w, 'mobileRadar', b.x + 150, b.y + 120));
    const ev2 = run(w, 2);
    expect(ev2.filter((e) => e.type === 'radarTrack')).toEqual([{ type: 'radarTrack', id: r2.id, x: r2.x, y: r2.y }]);
    // Walled off, it loses it; stunned, it holds none; off screen, none.
    wallIn(w, r.x, r.y);
    run(w, 1);
    expect(r.ai.radar?.track).toBe(false);
    r2.stunned = 5;
    run(w, 1);
    expect(r2.ai.radar?.track).toBe(false);
    expect(radarTracks(w)).toEqual([]);
    const far = pin(spawnEnemy(w, 'mobileRadar', frameRight(w.frame) + 40, b.y));
    run(w, 2);
    expect(far.ai.radar?.track).toBe(false);
  });

  it('a gun outside its reach is not served; inside, it is; two radars give what one does', () => {
    const w = world();
    const b = w.behemoth;
    const r = pin(spawnEnemy(w, 'mobileRadar', b.x + 150, b.y - 120));
    const near = pin(spawnEnemy(w, 'missileLauncher', r.x + RADAR.reach - 10, r.y));
    const far = pin(spawnEnemy(w, 'missileLauncher', r.x - 10, r.y + RADAR.reach + 10));
    const tank = pin(spawnEnemy(w, 'lightTank', r.x + 20, r.y));
    w.dev.frozen = true;
    run(w, 1);
    expect(served(w, near)).toBe(RADAR.serves.missileLauncher);
    expect(served(w, far)).toBeNull();
    expect(served(w, tank)).toBeNull();
    pin(spawnEnemy(w, 'mobileRadar', b.x + 150, b.y - 100));
    run(w, 1);
    expect(served(w, near)).toBe(RADAR.serves.missileLauncher);
  });
});

describe('what a track does (fire decided as it leaves; warnings untouched)', () => {
  it("a battery's rounds fall nearer the middle of its zone; no line, night, or a dead radar is no radar at all", () => {
    const k = RADAR.serves.artillery!.zone!;
    const all = (['track', 'none', 'blocked', 'night', 'dead'] as Case[]).map((c) => shoot('artillery', c));
    const [track, none, blocked, night, dead] = all;
    expect(track!.tracked).toBeGreaterThan(0);
    expect(blocked!.tracked + night!.tracked + dead!.tracked).toBe(0);
    expect(none!.offsets.length).toBeGreaterThanOrEqual(40);
    expect(most(track!.offsets)).toBeLessThanOrEqual(k + 1e-9);
    expect(most(track!.offsets)).toBeGreaterThan(k * k);
    expect(most(none!.offsets)).toBeGreaterThan(k + 0.1);
    expect(mean(track!.offsets)).toBeLessThan(0.7 * mean(none!.offsets));
    for (const c of [blocked, night, dead]) expect(c!.offsets).toEqual(none!.offsets);
    // The glint, the zone's size, and its flight time: the same in every case.
    for (const c of all) expect(c!.warnings).toEqual(none!.warnings);
    expect(none!.warnings[0]).toBe(`zone ${WEAPONS.batteryShells.barrage!.radius} ${WEAPONS.batteryShells.barrage!.flight} after ${Math.round(ENEMIES.artillery.aimTime * 60)}`);
  }, 30_000);

  it("a launcher's missiles leave with less spread and turn harder; the rest as without a radar", () => {
    const s = RADAR.serves.missileLauncher!;
    const spread = (WEAPONS.launcherMissiles.projectile as { spread: number }).spread;
    const [track, none, blocked, night, dead] = (['track', 'none', 'blocked', 'night', 'dead'] as Case[]).map((c) => shoot('missileLauncher', c));
    expect(none!.offsets.length).toBeGreaterThanOrEqual(30);
    expect(most(track!.offsets)).toBeLessThanOrEqual(spread * s.spread! + 1e-9);
    expect(most(none!.offsets)).toBeGreaterThan(spread * s.spread! + 0.05);
    expect(mean(track!.offsets)).toBeLessThan(0.7 * mean(none!.offsets));
    expect(new Set(track!.turns)).toEqual(new Set([s.turn]));
    for (const c of [none, blocked, night, dead]) {
      expect(c!.offsets).toEqual(none!.offsets);
      expect(new Set(c!.turns)).toEqual(new Set([undefined]));
      expect(c!.warnings).toEqual(none!.warnings);
    }
    expect(track!.warnings).toEqual(none!.warnings);
  }, 30_000);

  it("the heavy weapons team's guided missile turns harder (its spread as it was); its lock as long", () => {
    const s = RADAR.serves.weaponsTeam!;
    const [track, none, blocked, night, dead] = (['track', 'none', 'blocked', 'night', 'dead'] as Case[]).map((c) => shoot('weaponsTeam', c));
    expect(none!.offsets.length).toBeGreaterThanOrEqual(5);
    expect(track!.offsets).toEqual(none!.offsets);
    expect(new Set(track!.turns)).toEqual(new Set([s.turn]));
    for (const c of [track, blocked, night, dead]) expect(c!.warnings).toEqual(none!.warnings);
    for (const c of [blocked, night, dead]) expect(new Set(c!.turns)).toEqual(new Set([undefined]));
    expect(none!.warnings).toContain(`lock ${ENEMIES.weaponsTeam.aimTime}`);
  }, 30_000);

  it("a rocket bunker's rockets leave with less spread", () => {
    const s = RADAR.serves.rocketBunker!;
    const spread = (WEAPONS.bunkerRockets.projectile as { spread: number }).spread;
    const [track, none, blocked, night, dead] = (['track', 'none', 'blocked', 'night', 'dead'] as Case[]).map((c) => shoot('rocketBunker', c));
    expect(none!.offsets.length).toBeGreaterThanOrEqual(30);
    expect(most(track!.offsets)).toBeLessThanOrEqual(spread * s.spread! + 1e-9);
    expect(mean(track!.offsets)).toBeLessThan(0.7 * mean(none!.offsets));
    for (const c of [blocked, night, dead]) expect(c!.offsets).toEqual(none!.offsets);
    for (const c of [track, blocked, night, dead]) expect(c!.warnings).toEqual(none!.warnings);
  }, 30_000);

  it('a missile in flight keeps what it left with, and turns by it', () => {
    const w = world();
    const b = w.behemoth;
    const fly = (turn?: number) => {
      w.projectiles.length = 0;
      const p: Projectile = { ...({} as Projectile), id: 9000, owner: 'enemy', weapon: WEAPONS.launcherMissiles, kind: 'missile', alive: true, x: b.x + 150, y: b.y - 80, vx: 0, vy: -105, traveled: 0, fuse: 600, targetId: null, tx: b.x, ty: b.y, ...(turn ? { turn } : {}) };
      w.projectiles.push(p);
      stepProjectiles(w, 1 / 60);
      return Math.abs(angleDiff(-Math.PI / 2, Math.atan2(p.vy, p.vx)));
    };
    const plain = fly();
    expect(fly(RADAR.serves.missileLauncher!.turn)).toBeCloseTo(plain * RADAR.serves.missileLauncher!.turn!, 6);
  });
});

describe('the jammer', () => {
  it("turns a missile locked on a unit inside its reach away; one at a unit outside it, it doesn't", () => {
    const w = world();
    const b = w.behemoth;
    const r = pin(spawnEnemy(w, 'mobileRadar', b.x + 200, b.y - 100));
    const beside = pin(spawnEnemy(w, 'lightTank', r.x + 30, r.y));
    const away = pin(spawnEnemy(w, 'lightTank', r.x, r.y + 200));
    const ecm = DEF.ecm!;
    const missile = (t: Enemy) => {
      w.projectiles.length = 0;
      w.events.length = 0;
      const q: Projectile = { ...({} as Projectile), id: 7000, owner: 'player', weapon: WEAPONS.missileRack, kind: 'missile', alive: true, x: t.x - 50, y: t.y, vx: 200, vy: 0, traveled: 0, fuse: 600, targetId: t.id, tx: t.x, ty: t.y };
      w.projectiles.push(q);
      stepProjectiles(w, 1 / 60);
      return q;
    };
    for (let i = 0; i < 10; i++) {
      const q = missile(beside);
      expect(q.targetId).toBeNull();
      const off = Math.hypot(q.tx - beside.x, q.ty - beside.y);
      expect(off).toBeGreaterThanOrEqual(ecm.scatter[0] - 1);
      expect(off).toBeLessThanOrEqual(ecm.scatter[1] + 1);
      expect(w.events.filter((e) => e.type === 'jammed')).toMatchObject([{ type: 'jammed', x0: r.x, y0: r.y }]);
    }
    const q = missile(away);
    expect(q.targetId).toBe(away.id);
    expect(w.events.some((e) => e.type === 'jammed')).toBe(false);
    // Dead, it jams nothing.
    r.alive = false;
    expect(missile(beside).targetId).toBe(beside.id);
  });
});

describe('how it moves', () => {
  it('parks by the gun it serves, on the side away from the hull, with a line to it', () => {
    const w = world();
    const b = w.behemoth;
    const battery = spawnEnemy(w, 'artillery', b.x + 220, 40);
    const r = placeRadar(w, battery)!;
    run(w, 4 * 60);
    expect(Math.hypot(r.x - battery.x, r.y - battery.y)).toBeLessThanOrEqual(SPOT.park + 6);
    expect(Math.abs(r.y - b.y)).toBeGreaterThan(Math.abs(battery.y - b.y));
    expect(r.ai.radar?.track).toBe(true);
    expect(served(w, battery)).toBe(RADAR.serves.artillery);
  });

  it('shifts round its gun to keep its line when a house comes between', () => {
    const w = world();
    const b = w.behemoth;
    const battery = pin(spawnEnemy(w, 'artillery', b.x + 200, b.y - 110));
    const r = placeRadar(w, battery)!;
    run(w, 60);
    expect(r.ai.radar?.track).toBe(true);
    // A house just beside it, on its line to the hull (woods don't stop a line: units fire through them).
    const ts = w.terrain.tileSize;
    const d = Math.hypot(b.x - r.x, b.y - r.y);
    for (const k of [1, 1.6]) {
      const t = w.terrain.tileAt(r.x + ((b.x - r.x) / d) * ts * k, r.y + ((b.y - r.y) / d) * ts * k);
      if (t) Object.assign(t, { mat: 'building', state: 'intact', hp: 1e6 });
    }
    run(w, 1);
    expect(r.ai.radar?.track).toBe(false);
    run(w, 6 * 60);
    expect(r.ai.radar?.track).toBe(true);
    expect(Math.hypot(r.x - battery.x, r.y - battery.y)).toBeLessThanOrEqual(SPOT.park + 10);
  }, 10_000);

  it('alone, it stands well off the hull’s line ahead of it; with its gun dead, it goes there', () => {
    const w = world();
    const b = w.behemoth;
    const battery = spawnEnemy(w, 'artillery', b.x + 220, b.y + 110);
    const r = placeRadar(w, battery)!;
    run(w, 60);
    battery.alive = false;
    run(w, 8 * 60);
    expect(Math.abs(Math.abs(r.y - b.y) - SPOT.off)).toBeLessThan(15);
    expect(Math.abs(r.x - (b.x + SPOT.ahead))).toBeLessThan(25);
    expect(r.ai.radar?.track).toBe(true);
  }, 10_000);

  it('runs when the hull closes, away and ahead, until it is well clear', () => {
    const w = world();
    const b = w.behemoth;
    const r = spawnEnemy(w, 'mobileRadar', b.x + 60, b.y - 70);
    const x0 = r.x;
    run(w, 30);
    expect(r.ai.fleeing).toBe(true);
    run(w, 3 * 60);
    expect(r.x).toBeGreaterThan(x0);
    expect(Math.hypot(r.x - b.x, r.y - b.y)).toBeGreaterThan(SPOT.run);
    run(w, 6 * 60);
    expect(r.ai.fleeing).toBe(false);
  }, 10_000);

  it('devRadar: beside a battery, a launcher, or alone, tracking at once, frozen, on every hull', () => {
    for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
      for (const beside of ['battery', 'launcher', 'none'] as const) {
        const w = world(1, hull);
        w.dev.frozen = true;
        const line = devRadar(w, beside);
        expect(line, `${hull} ${beside}`).toMatch(/tracking$/);
        const r = w.enemies.find((e) => e.def.id === 'mobileRadar')!;
        expect(r.ai.radar?.track).toBe(true);
        expect(w.events.some((e) => e.type === 'radarTrack' && e.first)).toBe(true);
        const gun = w.enemies.find((e) => e.def.id === (beside === 'battery' ? 'artillery' : 'missileLauncher'));
        if (beside === 'none') expect(gun).toBeUndefined();
        else {
          expect(served(w, gun!), `${hull} ${beside}`).toBe(RADAR.serves[gun!.def.id]);
          expect(Math.hypot(r.x - gun!.x, r.y - gun!.y)).toBeLessThanOrEqual(SPOT.park + 1);
        }
        // Frozen, it holds still and still tracks.
        const at = [r.x, r.y];
        run(w, 30);
        expect([r.x, r.y]).toEqual(at);
        expect(r.ai.radar?.track).toBe(true);
      }
    }
  }, 20_000);
});

describe('buying', () => {
  const LONG_GUNS = battleForces(9, 'longGuns', 'temperate', null);
  const cost = (units: readonly EnemyId[]) => units.reduce((t, id) => t + ENEMIES[id].threat, 0);

  it('mostly the long guns, sometimes combined arms and the entrenched, never the armored fist or the raiders', () => {
    expect(DOCTRINES.longGuns.mix.mobileRadar).toBeGreaterThan(DOCTRINES.combined.mix.mobileRadar!);
    expect(DOCTRINES.combined.mix.mobileRadar).toBeGreaterThan(0);
    expect(DOCTRINES.entrenched.mix.mobileRadar).toBeGreaterThan(0);
    expect(DOCTRINES.armoredFist.mix.mobileRadar).toBeUndefined();
    expect(DOCTRINES.raiders.mix.mobileRadar).toBeUndefined();
  });

  it('never drawn from a mix, whatever its weight', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 500; i++) expect(drawUnit(rng, { mobileRadar: 10, infantry: 1 }, 99)).toBe('infantry');
    expect(cheapest({ mobileRadar: 10, heavyTank: 1 })).toBe(ENEMIES.heavyTank.threat);
    expect(drawUnit(rng, { mobileRadar: 10 }, 99)).toBeNull();
  });

  it('only in a post with a gun it serves, one to a post, paid from the post', () => {
    const plainMix = { ...LONG_GUNS.mix, mobileRadar: 0 };
    let bought = 0;
    let dropped = 0;
    let posts = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plain = planDefenders(seed, { ...LONG_GUNS, mix: plainMix }, 0, 5000);
      const sure = planDefenders(seed, { ...LONG_GUNS, mix: { ...LONG_GUNS.mix, mobileRadar: 1 } }, 0, 5000);
      expect(plain.some((p) => p.radar)).toBe(false);
      expect(sure.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      const floor = cheapest(LONG_GUNS.mix);
      sure.forEach((p, i) => {
        const q = plain[i]!;
        posts++;
        const guns = (units: readonly EnemyId[]) => units.filter((id) => RADAR.serves[id]);
        if (p.radar) expect(guns(p.units).length).toBeGreaterThan(0);
        if (!guns(q.units).length) expect(p).toEqual(q);
        if (!p.radar) return expect(p).toEqual(q);
        bought++;
        // The guns it serves all kept; the last of the rest given up for it.
        expect(guns(p.units)).toEqual(guns(q.units));
        const others = (units: readonly EnemyId[]) => units.filter((id) => !RADAR.serves[id]);
        expect(others(q.units).slice(0, others(p.units).length)).toEqual(others(p.units));
        expect(cost(p.units) + (p.guards ?? 0) * ENEMIES.gunTruck.threat + DEF.threat).toBeLessThan(cost(q.units) + (q.guards ?? 0) * ENEMIES.gunTruck.threat + floor + DEF.threat);
        if (p.units.length < q.units.length) dropped++;
      });
    }
    expect(bought).toBeGreaterThan(posts / 3);
    expect(dropped).toBeGreaterThan(0);
  });

  it('a radar dearer than the room (a broken promise of `rollGen`) gives up none of the guns it serves, and the walk ends', () => {
    // The room is the launcher and a Gen 1 radar; the roll gives Gen 3 anyway. Both troops go, and the walk
    // stops at the launcher: without the stop it would go on past the list's start and give up the launcher too.
    const units: EnemyId[] = ['missileLauncher', 'infantry', 'infantry'];
    const gens: Gen[] = [1, 1, 1];
    const share = ENEMIES.missileLauncher.threat + DEF.threat;
    expect(enemyAt('mobileRadar', 3).threat).toBeGreaterThan(share - ENEMIES.missileLauncher.threat);
    expect(radarPost(new Rng(1), 1, units, gens, share, [], () => 3)).toBe(3);
    expect(units).toEqual(['missileLauncher']);
    expect(gens).toEqual([1]);
  });

  it('put down beside the first gun it serves when the post is met, its guns then served', () => {
    const w = world();
    w.encounter = createEncounter(1, { threat: 9, mix: { missileLauncher: 1, infantry: 1, mobileRadar: 1 }, postScale: 1, waveScale: 0 }, w.behemoth.x, w.exitX);
    const post = w.encounter.posts.find((p) => p.radar)!;
    w.encounter.posts = [post];
    w.frame.left = post.x;
    stepEncounter(w, 1 / 60);
    const radars = w.enemies.filter((e) => e.def.id === 'mobileRadar');
    expect(radars).toHaveLength(1);
    const first = w.enemies.find((e) => e.def.id === 'missileLauncher')!;
    expect(Math.hypot(radars[0]!.x - first.x, radars[0]!.y - first.y)).toBeLessThanOrEqual(SPOT.park + 1);
  });

  it("a wave's served gun buys one at half the odds, unless one already serves it, paid from the queue", () => {
    let bought = 0;
    for (let i = 0; i < 200; i++) {
      const w = world(100 + i);
      w.mix = { missileLauncher: 1, mobileRadar: 1 };
      const gun = spawnEnemy(w, 'missileLauncher', w.behemoth.x + 200, w.behemoth.y - 80);
      if (!waveRadar(w, gun, 99)) continue;
      bought++;
      // A second gun beside it: the radar there already serves it.
      expect(waveRadar(w, spawnEnemy(w, 'missileLauncher', gun.x + 20, gun.y), 99)).toBeNull();
    }
    expect(bought / 200).toBeGreaterThan(RADAR.wave - 0.1);
    expect(bought / 200).toBeLessThan(RADAR.wave + 0.1);
    // Odds 0, or a gun it doesn't serve: none.
    const w = world();
    w.mix = { lightTank: 1, missileLauncher: 1 };
    expect(waveRadar(w, spawnEnemy(w, 'missileLauncher', w.behemoth.x + 200, w.behemoth.y), 99)).toBeNull();
    w.mix = { lightTank: 1, mobileRadar: 1e9 };
    expect(waveRadar(w, spawnEnemy(w, 'lightTank', w.behemoth.x + 200, w.behemoth.y), 99)).toBeNull();
    // Paid: the wave brings that much less.
    const paid = (odds: number) => {
      const v = world(2);
      v.encounter.off = false;
      v.encounter.posts = [];
      v.mix = { missileLauncher: 1, mobileRadar: odds };
      Object.assign(v.encounter.alert, { next: 1e9, queue: 6, trickle: 0 });
      stepEncounter(v, 1 / 60);
      return { queue: v.encounter.alert.queue, radars: v.enemies.filter((e) => e.def.id === 'mobileRadar').length };
    };
    expect(paid(0)).toEqual({ queue: 6 - ENEMIES.missileLauncher.threat, radars: 0 });
    expect(paid(1 / RADAR.wave)).toEqual({ queue: 6 - ENEMIES.missileLauncher.threat - DEF.threat, radars: 1 });
    // Not with too little left in the queue for it.
    const short = world(2);
    short.mix = { missileLauncher: 1, mobileRadar: 1 / RADAR.wave };
    expect(waveRadar(short, spawnEnemy(short, 'missileLauncher', short.behemoth.x + 200, short.behemoth.y), DEF.threat - 0.01)).toBeNull();
  }, 10_000);

  it("never in a run's opening battle; in a later one, by the doctrine's odds", () => {
    const run = newRun(1, 'class2');
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'longGuns' }).mix!.mobileRadar).toBeUndefined();
    run.battle = 1;
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'longGuns' }).mix!.mobileRadar).toBeGreaterThan(0);
  });
});

describe('determinism', () => {
  /** A long guns battle, the autopilot driving, for 60 s. */
  function battle(seed: number, mix: Partial<Record<EnemyId, number>>): { print: string; radars: number } {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 9, mix, postScale: 1, waveScale: 1, recipe: { biome: 'temperate', approach: null } });
    const radars = new Set<number>();
    for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      for (const e of w.enemies) if (e.def.radar) radars.add(e.id);
      w.events.length = 0;
    }
    const print = JSON.stringify([w.tick, w.stats.kills, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
    return { print, radars: radars.size };
  }

  it('the same seed plays the same with radars in it; with its odds at 0, a battle plays as one with none in the mix', () => {
    const mix = battleForces(9, 'longGuns', 'temperate', null).mix;
    const { mobileRadar: _, ...without } = mix;
    // Seed 2's long guns battle buys a radar (the battle fingerprint's doctrine-longGuns-temperate-2).
    const a = battle(2, mix);
    expect(a.radars).toBeGreaterThan(0);
    expect(battle(2, mix).print).toBe(a.print);
    const none = battle(2, without);
    expect(none.radars).toBe(0);
    expect(battle(2, { ...mix, mobileRadar: 0 }).print).toBe(none.print);
    expect(none.print).not.toBe(a.print);
  }, 60_000);
});
