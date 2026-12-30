import { describe, expect, it } from 'vitest';
import type { ConvoyDef } from '../../src/content/behaviors';
import { ENEMIES } from '../../src/content/enemies';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { MODES } from '../../src/content/modes';
import { isWet } from '../../src/content/terrain';
import { SPAWNER } from '../../src/content/tuning';
import { IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { convoy as convoyGoal } from '../../src/sim/ai/convoy';
import { dodge } from '../../src/sim/ai/dodge';
import { stepEnemyPointDefense } from '../../src/sim/weapons';
import { stepProjectiles } from '../../src/sim/projectiles';
import type { Enemy, Projectile } from '../../src/sim/entities';
import { angleDiff } from '../../src/sim/math';
import type { SimEvent } from '../../src/sim/events';
import { chunkRiver, riverCenter, type TerrainRecipe } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const C = MODES.chase.convoy!;
const HOVER_DODGE = ENEMIES.hovercraft.behavior.dodge!;

/** A Chase battle on a quiet field (no posts, no waves) with a Behemoth that can't break or shoot. */
function world(seed = 1, recipe?: TerrainRecipe, strength: 'normal' | 'strong' = 'strong'): World {
  const w = createWorld({ seed, frameWidth: 324, fieldRows: 21, battleLength: 1e5, objective: { mode: 'chase', strength }, ...(recipe ? { recipe } : {}) });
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

const convoy = (w: World) => w.enemies.filter((e) => e.alive && e.def.behavior.kind === 'convoy');
const haulers = (w: World) => w.enemies.filter((e) => e.alive && e.objective);
const escorts = (w: World) => w.enemies.filter((e) => e.alive && e.role?.kind === 'screen');
/** Slides the convoy and its escorts back toward the hull, so it starts `dx` nearer. */
function bringBack(w: World, dx: number) {
  for (const e of [...convoy(w), ...escorts(w)]) {
    e.x -= dx;
    // Not inside a building or rock: toward the lane until it's on open ground.
    const t = w.terrain;
    for (let i = 0; i < 40 && t.speedAt(e.x, e.y, e.def.mobility) === 0; i++) e.y += Math.sign(t.laneY(e.x) - e.y || 1) * (t.tileSize / 2);
  }
}
const offLane = (w: World, e: Enemy) => Math.abs(e.y - w.terrain.laneY(e.x));
const RIVER: TerrainRecipe = { biome: 'temperate', approach: 'river' };
/** Within three tiles of a river, a ford, or a bridge. */
function nearWater(w: World, e: Enemy): boolean {
  const t = w.terrain;
  for (let dc = -3; dc <= 3; dc++) {
    for (let dr = -3; dr <= 3; dr++) {
      const mat = t.tileAt(e.x + dc * t.tileSize, e.y + dr * t.tileSize)?.mat;
      if (mat === 'water' || mat === 'shallows' || mat === 'bridge' || mat === 'lightBridge') return true;
    }
  }
  return false;
}
/** A column vehicle on its way round to a far bank it set out for (`ai.anchor`): turned from the river, the lane ahead of it dry. */
function goingRound(w: World, e: Enemy): boolean {
  const far = e.ai.anchor;
  const d = e.def.behavior as ConvoyDef;
  const t = w.terrain;
  const x = e.x + d.lookAhead;
  const ahead = t.tileAt(x, t.laneY(x) + (e.ai.laneOffset ?? 0));
  return far !== null && e.ai.wardId === undefined && e.x < far.x - d.lookAhead - t.tileSize && !(ahead && isWet(ahead.mat));
}
/** The screen it starts with. */
const START = Object.values(C.start).reduce((a, n) => a + n, 0);
/** An escort coming in from the side and the fire events at it (hovercraft gun shots fired from within `near` of it). */
const firedFrom = (events: SimEvent[], e: Enemy, near = 12) =>
  events.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy' && Math.hypot(ev.x - e.x, ev.y - e.y) < near);

describe('chase convoy', () => {
  it('starts with its hovercraft screen; more come in off screen behind, toward a side, one at a time, up to the count', { timeout: 60_000 }, () => {
    const w = world();
    expect(START).toBe(4);
    const first = escorts(w);
    expect(first).toHaveLength(START);
    for (const e of first) expect(e.def.id).toBe('hovercraft');
    // Both sides of the lane.
    expect(new Set(first.map((e) => Math.sign(e.y - w.terrain.laneY(e.x)))).size).toBe(2);
    // Every escort ever on the field (one can fall behind and go before the end).
    const seen = new Set<Enemy>(first);
    for (let s = 0; s < C.reinforce.first[1] + C.reinforce.every[1] * C.reinforce.count.strong + 5; s++) {
      const had = seen.size;
      for (let f = 0; f < 60; f++) {
        run(w, 1);
        for (const e of escorts(w)) {
          if (!seen.has(e)) {
            expect(Math.min(e.y, w.terrain.height - e.y), 'toward a side').toBeLessThan(w.terrain.height * SPAWNER.edgeBand + 3);
            expect(e.x + e.def.radius, 'off screen behind').toBeLessThan(w.frame.left + 2);
          }
          seen.add(e);
        }
      }
      // One at a time.
      expect(seen.size - had).toBeLessThanOrEqual(1);
    }
    expect(w.objective.reinforce?.left).toBe(0);
    expect(seen.size).toBe(START + C.reinforce.count.strong);
  });

  it('one falling in makes a pass up the hull\'s side, taking shots at it, then races on up to the convoy', () => {
    const w = world();
    const b = w.behemoth;
    const before = new Set(escorts(w));
    const events: SimEvent[] = [];
    let joiner: Enemy | undefined;
    for (let i = 0; i < 60 * (C.reinforce.first[1] + C.reinforce.every[1] * C.reinforce.count.strong) && !joiner; i++) {
      run(w, 1, {}, events);
      const fresh = escorts(w).filter((e) => !before.has(e));
      for (const e of fresh) {
        // A light tank comes in and just screens: no pass, no dodging.
        if (!C.escort.nimble.includes(e.def.id)) expect(e.ai.joining).toBeFalsy();
        else joiner = e;
        before.add(e);
      }
    }
    expect(joiner?.ai.joining).toBe(true);
    let nearest = Infinity;
    const shots: SimEvent[] = [];
    for (let i = 0; i < 60 * C.escort.join!.max && joiner!.ai.joining; i++) {
      const ev = run(w, 1);
      nearest = Math.min(nearest, Math.hypot(joiner!.x - b.x, joiner!.y - b.y));
      shots.push(...firedFrom(ev, joiner!));
    }
    expect(nearest).toBeLessThan(joiner!.def.fireRange);
    expect(shots.length).toBeGreaterThan(0);
    expect(joiner!.ai.joining).toBe(false);
    // Then up to the convoy, well ahead of the hull.
    run(w, 60 * 5);
    if (joiner!.alive && !joiner!.ai.peeled) expect(joiner!.x - b.x).toBeGreaterThan(100);
  });

  it('escorts are mostly hovercraft, and take turns peeling off to raid the hull, then screen again', () => {
    expect(C.escortMix.hovercraft!).toBeGreaterThan(C.escortMix.lightTank!);
    const w = world();
    const peeled = new Set<Enemy>();
    const back = new Set<Enemy>();
    let most = 0;
    for (let s = 0; s < 40 * 4; s++) {
      run(w, 15);
      const now = escorts(w).filter((e) => e.ai.peeled);
      most = Math.max(most, now.length);
      for (const e of escorts(w)) {
        if (e.ai.peeled) peeled.add(e);
        else if (peeled.has(e)) back.add(e);
      }
    }
    expect(peeled.size).toBeGreaterThan(0);
    expect(back.size).toBeGreaterThan(0);
    // Never the whole screen at once.
    expect(most).toBeLessThan(START + C.reinforce.count.strong);
  });

  /** An escort standing still, nothing aimed at it, and a round of the hull's (a projectile) put on the field. */
  function range() {
    const w = world();
    const e = escorts(w)[0]!;
    e.vx = e.vy = 0;
    w.aim.x = e.x + 500;
    w.aim.y = e.y;
    e.ai.targetedAt = undefined;
    let id = 900;
    const fire = (weapon: WeaponId, x: number, y: number, vx: number, vy: number, fuse = 400) => {
      w.projectiles.length = 0;
      w.projectiles.push({ ...({} as Projectile), id: id++, owner: 'player', weapon: WEAPONS[weapon], alive: true, x, y, vx, vy, traveled: 0, fuse });
      e.ai.dodgeT = e.ai.dodgeRest = e.ai.jinkT = 0;
    };
    return { w, e, fire };
  }

  it('escorts dodge a round that would hit them, across and away from its path; not one that will miss', () => {
    const { w, e, fire } = range();
    const d = { ...HOVER_DODGE, chance: 1 };
    const still = { vx: 0, vy: 0 };
    // Coming up from behind it, along +x, a little to its +y side: it steps to −y.
    fire('autocannon', e.x - 60, e.y + 3, 300, 0);
    const v = dodge(e, d, w, 1 / 60, still);
    expect(v.vy).toBeLessThan(-d.speed * 0.9);
    expect(Math.abs(v.vx)).toBeLessThan(1);
    fire('autocannon', e.x - 60, e.y - 3, 300, 0);
    expect(dodge(e, d, w, 1 / 60, still).vy).toBeGreaterThan(d.speed * 0.9);
    // Wide of it, or too far off to matter yet: nothing.
    fire('autocannon', e.x - 60, e.y + e.def.radius + d.margin + 4, 300, 0);
    expect(dodge(e, d, w, 1 / 60, still)).toEqual(still);
    fire('autocannon', e.x - 300 * (d.look + 0.2), e.y, 300, 0);
    expect(dodge(e, d, w, 1 / 60, still)).toEqual(still);
  });

  it("a main-gun shell's burst is dodged even off its path, with a hard skid; seen most times, not always", () => {
    const { w, e, fire } = range();
    const d = HOVER_DODGE;
    expect(d.bigChance).toBeLessThan(1);
    // A cannon shell fused to burst just short of it, its path ending wide of the unit's edge.
    const shell = () => fire('heavyCannon', e.x - 80, e.y + 14, 380, 0, 70);
    let seen = 0;
    for (let i = 0; i < 200; i++) {
      shell();
      const v = dodge(e, d, w, 1 / 60, { vx: 0, vy: 0 });
      if (v.vy === 0) continue;
      seen++;
      // Away from the side the shell is on.
      expect(v.vy).toBeLessThan(0);
      expect(e.ai.dodgeBig).toBe(true);
    }
    expect(seen / 200).toBeGreaterThan(d.bigChance - 0.12);
    expect(seen / 200).toBeLessThan(d.bigChance + 0.12);
  });

  it('every convoy vehicle has a point-defense gun: it shoots down some shells and missiles coming at it, not bullets or rounds going wide', () => {
    for (const id of ['hauler', 'mineLayer', 'gunTruck'] as const) expect(ENEMIES[id].pointDefense).toBe('convoyPd');
    // The spider walker's is a laser (drawn as a beam; the convoy's gun as tracers).
    expect(ENEMIES.spiderWalker.pointDefense).toBe('walkerPdLaser');
    expect(WEAPONS.walkerPdLaser.category).toBe('energy');
    expect(WEAPONS.convoyPd.category).toBe('ballistic');
    const spec = WEAPONS.convoyPd.projectile;
    if (spec.kind !== 'intercept') throw new Error('convoyPd intercepts');
    const w = world();
    const h = haulers(w)[0]!;
    // Only this hauler's gun answers (its gun trucks, riding close, would take on the same rounds).
    const hold = () => {
      for (const o of w.enemies) if (o !== h) o.ai.pdReload = 1e9;
    };
    hold();
    const shots = (weapon: WeaponId, kind: Projectile['kind'], dy: number) => {
      let tried = 0;
      let downed = 0;
      for (let i = 0; i < 300; i++) {
        w.projectiles.length = 0;
        w.events.length = 0;
        h.ai.pdReload = 0;
        h.hp = h.def.hp;
        const q = { ...({} as Projectile), id: 5000 + i, owner: 'player' as const, weapon: WEAPONS[weapon], kind, alive: true, x: h.x - 50, y: h.y + dy, vx: 300, vy: 0, traveled: 0, fuse: 400 };
        w.projectiles.push(q);
        stepEnemyPointDefense(w, 1 / 60);
        if (w.events.some((e) => e.type === 'intercept')) tried++;
        if (!q.alive) downed++;
      }
      return { tried, downed };
    };
    const shell = shots('heavyCannon', 'shell', 0);
    expect(shell.tried).toBe(300);
    expect(shell.downed / 300).toBeGreaterThan(spec.chance.shell - 0.1);
    expect(shell.downed / 300).toBeLessThan(spec.chance.shell + 0.1);
    const missile = shots('missileRack', 'missile', 0);
    expect(missile.downed / 300).toBeGreaterThan(spec.chance.missile - 0.1);
    expect(shots('autocannon', 'bullet', 0).tried).toBe(0);
    expect(shots('heavyCannon', 'shell', h.def.radius + 40).tried).toBe(0);
    // It reloads between shots.
    h.ai.pdReload = 0;
    w.projectiles.length = 0;
    for (let k = 0; k < 2; k++) w.projectiles.push({ ...({} as Projectile), id: 6000 + k, owner: 'player', weapon: WEAPONS.heavyCannon, kind: 'shell', alive: true, x: h.x - 40 - k * 5, y: h.y, vx: 300, vy: 0, traveled: 0, fuse: 400 });
    w.events.length = 0;
    stepEnemyPointDefense(w, 1 / 60);
    stepEnemyPointDefense(w, 1 / 60);
    expect(w.events.filter((e) => e.type === 'intercept')).toHaveLength(1);
  });

  it("haulers carry ECM: a locked missile inside its range loses the lock and flies wide; one outside it, or fired at a spot, doesn't", () => {
    const ecm = ENEMIES.hauler.ecm!;
    expect(ecm.range).toBeGreaterThan(0);
    const w = world();
    // No point defense in the way.
    for (const o of w.enemies) o.ai.pdReload = 1e9;
    const h = haulers(w)[0]!;
    // Only this one's jammer (the next hauler back is within reach of a missile coming from behind).
    for (const o of haulers(w)) if (o !== h) o.alive = false;
    const missile = (dx: number, locked: boolean) => {
      w.projectiles.length = 0;
      w.events.length = 0;
      const q = { ...({} as Projectile), id: 7000, owner: 'player' as const, weapon: WEAPONS.missileRack, kind: 'missile' as const, alive: true, x: h.x - dx, y: h.y, vx: 200, vy: 0, traveled: 0, fuse: 600, targetId: locked ? h.id : null, tx: h.x, ty: h.y };
      w.projectiles.push(q);
      stepProjectiles(w, 1 / 60);
      return q;
    };
    const far = missile(ecm.range + 40, true);
    expect(far.targetId).toBe(h.id);
    expect(w.events.some((e) => e.type === 'jammed')).toBe(false);
    for (let i = 0; i < 20; i++) {
      const near = missile(ecm.range - 20, true);
      expect(near.targetId).toBeNull();
      const off = Math.hypot(near.tx - h.x, near.ty - h.y);
      expect(off).toBeGreaterThanOrEqual(ecm.scatter[0] - 1);
      expect(off).toBeLessThanOrEqual(ecm.scatter[1] + 1);
      expect(w.events.filter((e) => e.type === 'jammed')).toHaveLength(1);
    }
    const spot = missile(ecm.range - 20, false);
    expect([spot.tx, spot.ty]).toEqual([h.x, h.y]);
    expect(w.events.some((e) => e.type === 'jammed')).toBe(false);
  });

  it('every hovercraft dodges, escort or not: one off on a raid of its own sidesteps a round too', () => {
    const { w, e } = range();
    const raider = spawnEnemy(w, 'hovercraft', e.x + 40, e.y + 40);
    expect(raider.role).toBeUndefined();
    raider.vx = raider.vy = 0;
    w.projectiles.length = 0;
    w.projectiles.push({ ...({} as Projectile), id: 77, owner: 'player', weapon: WEAPONS.heavyCannon, alive: true, x: raider.x - 80, y: raider.y + 2, vx: 380, vy: 0, traveled: 0, fuse: 400 });
    // Seen or not is a roll: over a few tries it steps aside.
    let dodged = false;
    for (let i = 0; i < 20 && !dodged; i++) {
      raider.ai.dodgeSeen = undefined;
      raider.ai.dodgeT = raider.ai.dodgeRest = 0;
      dodged = Math.abs(dodge(raider, HOVER_DODGE, w, 1 / 60, { vx: 0, vy: 0 }).vy) > 0;
    }
    expect(dodged).toBe(true);
  });

  it('only the hovercraft dodge and jink: a light tank escort keeps its own way of moving', () => {
    const { w, e } = range();
    const tank = spawnEnemy(w, 'lightTank', e.x + 30, e.y);
    tank.role = C.escort;
    w.aim.x = tank.x;
    w.aim.y = tank.y;
    tank.ai.targetedAt = w.time;
    for (let i = 0; i < 30; i++) run(w, 1, { aimX: tank.x, aimY: tank.y });
    expect(tank.ai.jinkT ?? 0).toBe(0);
    expect(tank.ai.dodgeT ?? 0).toBe(0);
  });

  it('jinks across the line of fire while aimed at (the cursor on it, or an auto weapon tracking it), and a while after', () => {
    const { w, e } = range();
    const d = HOVER_DODGE;
    const across = () => Math.abs(dodge(e, d, w, 1 / 60, { vx: 0, vy: 0 }).vy);
    // The hull is level with it or behind, so across its line is mostly ±y.
    w.projectiles.length = 0;
    expect(across()).toBe(0);
    w.aim.x = e.x + 2;
    w.aim.y = e.y - 3;
    expect(across()).toBeGreaterThan(d.jink.speed * 0.5);
    // Off it: it keeps jinking for `linger`, then stops.
    w.aim.x = e.x + 500;
    for (let i = 0; i < Math.ceil(d.jink.linger * 60) + 1; i++) dodge(e, d, w, 1 / 60, { vx: 0, vy: 0 });
    expect(across()).toBe(0);
    e.ai.targetedAt = w.time;
    expect(across()).toBeGreaterThan(d.jink.speed * 0.5);
  });

  it('each hauler has its own two gun trucks, riding behind it on either side, firing back at the hull, never ahead', () => {
    const w = world();
    const b = w.behemoth;
    const g = C.guards;
    const trucks = convoy(w).filter((e) => e.def.id === g.unit);
    expect(trucks).toHaveLength(haulers(w).length * g.count);
    for (const h of haulers(w)) {
      const mine = trucks.filter((t) => t.ai.wardId === h.id);
      expect(mine).toHaveLength(g.count);
      expect(new Set(mine.map((t) => t.ai.guardSide)).size).toBe(2);
    }
    for (const t of trucks) expect(t.objective).toBe(false);
    // Small and quick: smaller than a hauler, with plenty in hand over the convoy's sprint.
    expect(ENEMIES.gunTruck.radius).toBeLessThan(ENEMIES.hauler.radius);
    expect(ENEMIES.gunTruck.maxSpeed).toBeGreaterThan(w.objective.convoySpeed * C.sprint * C.cohesion.max);
    // The hull closes in behind the last hauler's trucks: they shoot back, astern within their arc.
    const tail = Math.min(...trucks.map((e) => e.x));
    bringBack(w, tail - (b.x + 150));
    const events = run(w, 60 * 6);
    const shots = events.filter((ev) => ev.type === 'fire' && ev.weapon === 'truckGun');
    expect(shots.length).toBeGreaterThan(0);
    const arc = (ENEMIES.gunTruck.tailGun!.arc * Math.PI) / 180;
    for (const ev of shots) if (ev.type === 'fire') expect(Math.abs(angleDiff(Math.PI, ev.angle))).toBeLessThanOrEqual(arc + 0.01);
    // They kept with their haulers: behind each, on its side (or in single file behind it, where squeezed).
    run(w, 60 * 8);
    for (const t of trucks.filter((x) => x.alive)) {
      const h = w.enemies.find((o) => o.id === t.ai.wardId && o.alive);
      if (!h) continue;
      const station = Math.hypot(t.x - (h.x - g.behind), t.y - (h.y + t.ai.guardSide! * g.across));
      const file = Math.hypot(t.x - (h.x - g.behind * (t.ai.guardSide! < 0 ? 1.2 : 2.2)), t.y - h.y);
      // Within a little more than its offsets: one may be closing back in after its hauler swerved.
      expect(Math.min(station, file)).toBeLessThan(36);
    }
  });

  it("a guard whose hauler is gone falls into the column; haulers don't keep station on guards", () => {
    const w = world();
    const col = haulers(w).sort((p, q) => q.x - p.x);
    const lead = col[0]!;
    const guards = convoy(w).filter((t) => t.ai.wardId === lead.id);
    destroyEnemy(w, lead, 'shot');
    run(w, 60 * 10);
    for (const t of guards.filter((x) => x.alive)) expect(t.ai.wardId).toBeUndefined();
    // The next hauler still holds the column's spacing behind the one ahead of it (not behind a guard).
    const [a, c] = haulers(w).sort((p, q) => q.x - p.x);
    if (a && c) expect(a.x - c.x).toBeLessThan(C.spacing * 1.5);
  });

  it('sends no more escorts once the haulers are gone', () => {
    const w = world();
    for (const e of haulers(w)) destroyEnemy(w, e, 'shot');
    const left = w.objective.reinforce?.left;
    const count = () => w.enemies.filter((e) => e.alive && e.def.id in C.escortMix).length;
    const before = count();
    run(w, Math.ceil((C.reinforce.every[1] + C.reinforce.first[1]) * 60));
    expect(w.objective.reinforce?.left).toBe(left);
    expect(count()).toBeLessThanOrEqual(before);
  });

  it('goes round by a bridge rather than wade a ford, where there is one in reach', { timeout: 120_000 }, () => {
    // Every convoy vehicle crossing a river's center line, on a bridge or in the shallows.
    let bridge = 0;
    let ford = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const w = world(seed, { biome: 'temperate', approach: 'river' });
      const ts = w.terrain.tileSize;
      const rivers = Array.from({ length: 40 }, (_, ci) => chunkRiver(w.terrain.seed, ci, w.terrain.rows, w.terrain.recipe)).filter((r) => r !== null);
      const was = new Map<Enemy, number>();
      const bridged = (rv: NonNullable<(typeof rivers)[number]>) => {
        for (let r = 0; r < w.terrain.rows; r++) {
          const m = w.terrain.tileAt((riverCenter(rv, r, w.terrain.rows) + 0.5) * ts, (r + 0.5) * ts)?.mat;
          if (m === 'bridge' || m === 'lightBridge') return true;
        }
        return false;
      };
      for (let i = 0; i < 60 * 90; i++) {
        run(w, 1);
        for (const e of convoy(w)) {
          const px = was.get(e) ?? e.x;
          was.set(e, e.x);
          for (const rv of rivers) {
            const cx = (riverCenter(rv, e.y / ts, w.terrain.rows) + 0.5) * ts;
            if (px >= cx || e.x < cx) continue;
            const mat = w.terrain.tileAt(e.x, e.y)?.mat;
            if (mat === 'bridge' || mat === 'lightBridge') bridge++;
            // A ford counts against it only where the river has a bridge (else wading is the only way).
            else if (mat === 'shallows' && bridged(rv)) ford++;
          }
        }
      }
    }
    expect(bridge).toBeGreaterThan(ford * 4);
  });

  it("doesn't stall in a town: no hauler stands still for long (user's playtest, Dec 6, 2026: \"the convoy got stuck on a town\")", { timeout: 60_000 }, () => {
    const stalls: string[] = [];
    for (const [seed, recipe] of [[10, undefined], [7, { biome: 'temperate', approach: 'urban' }], [5, undefined], [6, undefined]] as const) {
      const w = world(seed, recipe);
      const still = new Map<Enemy, number>();
      for (let i = 0; i < 60 * 40; i++) {
        run(w, 1);
        for (const h of haulers(w)) {
          const n = Math.hypot(h.vx, h.vy) < 5 ? (still.get(h) ?? 0) + 1 : 0;
          still.set(h, n);
          if (n === 60 * 4) stalls.push(`seed ${seed} at ${Math.round(h.x)},${Math.round(h.y)}`);
        }
      }
    }
    expect(stalls).toEqual([]);
  });

  it("stands on no ground it can't enter: the ground ahead of the frame is laid before it drives there (the user, Dec 22, 2026: \"the convoy that keeps getting stuck on water crossings\")", { timeout: 60_000 }, () => {
    // It runs ahead of the frame. Ground not laid yet read as open, and the frame brought up a river, a
    // building, or a tank trap round a vehicle already standing there.
    const inside: string[] = [];
    for (const [seed, recipe] of [[8, RIVER], [7, RIVER], [1, { biome: 'wasteland', approach: 'river' }], [10, { biome: 'industrial', approach: 'river' }], [3, RIVER]] as const) {
      const w = world(seed, recipe);
      const seen = new Set<Enemy>();
      for (let i = 0; i < 60 * 32; i++) {
        run(w, 1);
        for (const e of convoy(w)) {
          if (seen.has(e) || w.terrain.speedAt(e.x, e.y, e.def.mobility) > 0) continue;
          seen.add(e);
          inside.push(`seed ${seed} ${e.def.id} in ${w.terrain.tileAt(e.x, e.y)?.mat} at ${Math.round(e.x)},${Math.round(e.y)}`);
        }
      }
    }
    expect(inside).toEqual([]);
  });

  it('at a river it keeps making for the far bank: no hauler swings between the ford and the way round by a bridge', { timeout: 60_000 }, () => {
    // A hauler or a mine layer near water gains a tile of new ground within 10 s (the way round by a
    // bridge takes less on these seeds; swinging between the two, it gained none for 14 to 26 s).
    const held: string[] = [];
    for (const [seed, biome] of [[11, 'industrial'], [17, 'industrial'], [6, 'wasteland'], [11, 'wasteland']] as const) {
      const w = world(seed, { biome, approach: 'river' });
      const best = new Map<Enemy, { x: number; at: number }>();
      const seen = new Set<Enemy>();
      for (let i = 0; i < 60 * 60; i++) {
        run(w, 1);
        for (const e of convoy(w)) {
          if (e.ai.wardId !== undefined) continue;
          const b = best.get(e);
          if (!b || e.x >= b.x + w.terrain.tileSize) best.set(e, { x: e.x, at: i });
          else if (i - b.at >= 60 * 10 && i % 30 === 0 && !seen.has(e) && nearWater(w, e)) {
            seen.add(e);
            held.push(`${biome} ${seed}: ${e.def.id} at ${Math.round(e.x)},${Math.round(e.y)} from ${Math.round(b.at / 60)} s`);
          }
        }
      }
    }
    expect(held).toEqual([]);
  });

  it('its guards follow a hauler round by a bridge: none stands by the water while its hauler drives on', { timeout: 60_000 }, () => {
    // Guard-seconds standing (under 3) near water with its hauler on the move (over 10), over four
    // battles: about 1.5 (53 when a guard was only ever driven up the lane, its station behind it).
    let stood = 0;
    for (const [seed, biome] of [[12, 'temperate'], [1, 'industrial'], [13, 'industrial'], [6, 'wasteland']] as const) {
      const w = world(seed, { biome, approach: 'river' });
      for (let i = 0; i < 60 * 60; i++) {
        run(w, 1);
        for (const e of convoy(w)) {
          const ward = e.ai.wardId === undefined ? undefined : w.enemies.find((o) => o.id === e.ai.wardId && o.alive);
          if (ward && Math.hypot(e.vx, e.vy) < 3 && Math.hypot(ward.vx, ward.vy) > 10 && nearWater(w, e)) stood += 1 / 60;
        }
      }
    }
    expect(stood).toBeLessThan(15);
  });

  it('on its way round to a far bank a vehicle is held back for no one; off it, the column holds as ever', () => {
    // One of the column just ahead of it in x stops it; not once it has turned back from a river
    // for a far bank (those behind it are ahead of it in x then).
    const w = world();
    const [e, o] = haulers(w).sort((a, b) => b.x - a.x) as [Enemy, Enemy];
    const d = e.def.behavior as ConvoyDef;
    o.x = e.x + 10;
    o.y = e.y + 90;
    expect(convoyGoal(e, d, w, 1 / 60).speed).toBe(0);
    e.ai.anchor = { x: e.x + 200, y: e.y };
    expect(goingRound(w, e)).toBe(true);
    const goal = convoyGoal(e, d, w, 1 / 60);
    expect(goal.x).toBe(e.x + 200);
    expect(goal.speed).toBeGreaterThan(w.objective.convoySpeed * 0.9);
    e.ai.anchor = null;
    expect(convoyGoal(e, d, w, 1 / 60).speed).toBe(0);
  });

  it('the lead never waits on a follower come up level with it: in battles, no vehicle on its way round by a bridge is told to stop', { timeout: 60_000 }, () => {
    // It was, for seconds on end: the lead of wasteland 6 stood 8 s short of the bridge with a
    // follower 100 across the field from it, ahead of it in x.
    const stopped: string[] = [];
    for (const [seed, biome, strength] of [[6, 'wasteland', 'normal'], [11, 'wasteland', 'normal'], [6, 'industrial', 'strong'], [12, 'temperate', 'normal']] as const) {
      const w = world(seed, { biome, approach: 'river' }, strength);
      const seen = new Set<Enemy>();
      for (let i = 0; i < 60 * 60; i++) {
        run(w, 1);
        for (const v of convoy(w)) {
          if (seen.has(v) || !goingRound(w, v) || convoyGoal(v, v.def.behavior as ConvoyDef, w, 1 / 60).speed !== 0) continue;
          seen.add(v);
          stopped.push(`${biome} ${seed}: ${v.def.id} at ${Math.round(v.x)},${Math.round(v.y)}, ${Math.round(i / 60)} s`);
        }
      }
    }
    expect(stopped).toEqual([]);
  });

  it("keeps to a city's main road, through a line of tank traps too (user's playtest, Dec 6, 2026: \"should stick to the main route, not use side streets\")", { timeout: 60_000 }, () => {
    const off: string[] = [];
    let samples = 0;
    for (const seed of [7, 10, 3]) {
      const w = world(seed, { biome: 'temperate', approach: 'urban' });
      for (let i = 0; i < 60 * 30; i++) {
        run(w, 1);
        if (i % 10) continue;
        for (const h of haulers(w)) {
          const band = w.terrain.mainRoad(h.x);
          if (!band) continue;
          samples++;
          if (h.y < band[0] || h.y > band[1]) off.push(`seed ${seed} at ${Math.round(h.x)},${Math.round(h.y)}`);
        }
      }
    }
    expect(samples).toBeGreaterThan(1000);
    expect(off).toEqual([]);
  });

  it('a line of tank traps in a city has a gate on the boulevard, on the lane', () => {
    const w = world(7, { biome: 'temperate', approach: 'urban' });
    const t = w.terrain;
    const ts = t.tileSize;
    t.ensure(0, 200 * ts);
    let lines = 0;
    for (let col = 0; col < 200; col++) {
      if (![...Array(t.rows).keys()].some((row) => t.tile(col, row)?.mat === 'tankTrap')) continue;
      lines++;
      const lane = Math.floor(t.laneY((col + 0.5) * ts) / ts);
      for (const row of [lane - 1, lane, lane + 1]) expect(t.tile(col, row)?.mat, `col ${col} row ${row}`).not.toBe('tankTrap');
    }
    expect(lines).toBeGreaterThan(0);
  });

  it('holds its column: a healthy vehicle that fell behind closes up', () => {
    const w = world();
    const col = convoy(w).sort((a, b) => b.x - a.x);
    const last = col[col.length - 1]!;
    last.x -= 90;
    run(w, 60 * 12, { throttle: -1 });
    const ahead = convoy(w)
      .filter((e) => e.x > last.x)
      .sort((a, b) => a.x - b.x)[0]!;
    expect(ahead.x - last.x).toBeLessThan(C.spacing * 1.6);
    // Out of the Behemoth's reach, nobody's alarmed.
    expect(w.objective.alarm).toBe(0);
  });

  it('the Behemoth closing in alarms it once: healthy vehicles sprint and spread across the lane', () => {
    const w = world();
    const b = w.behemoth;
    const tail = Math.min(...convoy(w).map((e) => e.x));
    bringBack(w, tail - (b.x + C.alarm.range + 120));
    const calm = run(w, 60 * 2);
    expect(calm.some((e) => e.type === 'convoyAlarm')).toBe(false);
    const x0 = haulers(w).map((e) => e.x);
    bringBack(w, 140);
    const events = run(w, 60 * 4);
    expect(events.filter((e) => e.type === 'convoyAlarm')).toHaveLength(1);
    expect(w.objective.alarm).toBeGreaterThan(0);
    const spread = haulers(w).map((e) => offLane(w, e));
    expect(Math.max(...spread)).toBeGreaterThan(C.spread * 0.7);
    // Sprinting: about the convoy's plain pace or better over the ground (4 s, less the 140 they were moved back).
    const gained = haulers(w).map((e, i) => e.x + 140 - x0[i]!);
    expect(Math.max(...gained) / 4).toBeGreaterThan(w.objective.convoySpeed * 0.9);
  });

  it('triage: a badly hurt hauler pulls aside and the rest go on without it', () => {
    const w = world();
    const col = haulers(w).sort((a, b) => b.x - a.x);
    const hurt = col[0]!;
    hurt.hp = hurt.def.hp * (C.hurtAt * 0.5);
    // Long enough for the last hauler, `spacing` × 3 back, to pass it. Aside for most of the way, not at
    // every moment: the ground it drives over is laid now, and it wades a river where the ford is.
    const steps = Math.ceil(60 * 30 * (C.spacing / 64));
    let aside = 0;
    for (let i = 0; i < steps; i++) {
      run(w, 1, { throttle: -1 });
      if (offLane(w, hurt) > C.aside * 0.6) aside++;
    }
    expect(aside).toBeGreaterThan(steps * 0.6);
    // It led; now the healthy ones are past it.
    for (const e of col.slice(1)) if (e.alive) expect(e.x).toBeGreaterThan(hurt.x);
  });

  it('the mine layer saves its mines while nothing follows, and lays them on the hull\'s line', () => {
    const w = world();
    const b = w.behemoth;
    const range = (ENEMIES.mineLayer.behavior as ConvoyDef).mines!.range;
    // Out of range ahead (and pulling away from a braking hull).
    const tail = Math.min(...convoy(w).map((e) => e.x));
    bringBack(w, tail - (b.x + range + 20));
    const far = run(w, 60 * 8, { throttle: -1 });
    expect(far.filter((e) => e.type === 'mineLaid')).toHaveLength(0);

    const layer = w.enemies.find((e) => e.alive && e.def.id === 'mineLayer')!;
    layer.x = b.x + range * 0.6;
    layer.y = b.y + 60;
    const laid = run(w, 60 * 8).filter((e) => e.type === 'mineLaid');
    expect(laid.length).toBeGreaterThan(0);
    for (const m of laid) if (m.type === 'mineLaid') expect(Math.abs(m.y - b.y)).toBeLessThan(40);
  });

  it('escorts screen the hauler nearest the hull, and go back to their own behavior once the convoy is gone', () => {
    const w = world();
    const b = w.behemoth;
    expect(escorts(w).length).toBe(START);
    const last = Math.min(...haulers(w).map((e) => e.x));
    bringBack(w, last - (b.x + 160));
    run(w, 60 * 4);
    const ward = haulers(w).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0]!;
    const toWard = Math.hypot(ward.x - b.x, ward.y - b.y);
    for (const e of escorts(w).filter((x) => !x.ai.peeled)) expect(Math.hypot(e.x - b.x, e.y - b.y)).toBeLessThan(toWard);

    const guards = escorts(w);
    for (const h of haulers(w)) destroyEnemy(w, h, 'shot');
    run(w, 2);
    for (const e of guards) if (e.alive) expect(e.role).toBeUndefined();
  });
});
