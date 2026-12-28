import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINES, DOCTRINE_IDS } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { kindAdvice, kindName, RECOGNITION } from '../../src/content/recognition';
import { TRAILER_MODULES, type HunterBayModule, type ModuleId } from '../../src/content/trailer';
import { TRAIN } from '../../src/content/tuning';
import { WEAPONS, type InterceptSpec, type ShellSpec, type WeaponId } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { shootArc } from '../../src/sim/arc';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { damageComponent, hullBox, IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { createCondition } from '../../src/sim/conditions';
import { devJumpTroops, devSappers } from '../../src/sim/dev';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { aboard, aloft, altitude, sealed, type Enemy, type GroundCharge, type Mine } from '../../src/sim/entities';
import { firePulse } from '../../src/sim/emp';
import type { SimEvent } from '../../src/sim/events';
import { fireBurst, igniteEnemy, shootFlame } from '../../src/sim/fire';
import { distanceToBox, toBox } from '../../src/sim/math';
import { destroyMonolith, stepMonolith } from '../../src/sim/monolith';
import { stepCharges } from '../../src/sim/sappers';
import { spawnPool } from '../../src/sim/pools';
import { damageEnemy, fireBeam, roundSpec, shotSpec } from '../../src/sim/projectiles';
import { shootRail } from '../../src/sim/rail';
import { newRun } from '../../src/sim/run';
import { Rng } from '../../src/sim/rng';
import { drawUnit, liveThreat } from '../../src/sim/spawner';
import { blast } from '../../src/sim/trailer';
import { missileLockTarget, spawnProjectile } from '../../src/sim/weapons';
import { holdJump } from '../../src/sim/jumpTroops';
import { feet, legged } from '../../src/sim/strider';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.jumpTroops;
const J = DEF.jump!;
const HULLS = Object.keys(CHASSIS) as ChassisId[];
const SHELL = roundSpec(WEAPONS.autocannon);
const HUNTERS = TRAILER_MODULES.hunterBay as HunterBayModule;

/** A hull on open ground (the first 600 columns) with nothing else on it, its autos off, and no extraction line. */
function world(chassis: ChassisId = 'class2', bays: (ModuleId | null)[] = [], opts: Partial<WorldOptions> = {}): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, chassis, bays.length > 0 ? ['trailer'] : [], {}, bays).behemoth, ...opts });
  w.encounter.off = true;
  w.exitX = Infinity;
  w.enemies.length = 0;
  w.behemoth.autoEnabled.fill(false);
  // (Generated that far first: the field is laid down a chunk at a time as the frame comes to it.)
  w.terrain.ensure(0, 600 * w.terrain.tileSize);
  for (let c = 0; c < 600; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

const of = <T extends SimEvent['type']>(log: SimEvent[], type: T) => log.filter((ev): ev is Extract<SimEvent, { type: T }> => ev.type === type);

/** A pair put down at (x, y): the soldier there and its partner beside it. */
function pair(w: World, x: number, y: number): [Enemy, Enemy] {
  spawnEnemy(w, 'jumpTroops', x, y);
  return w.enemies.slice(-2) as [Enemy, Enemy];
}

/** A pair `ahead` of the hull's middle and `across` its line. */
const beside = (w: World, ahead: number, across: number) => pair(w, w.behemoth.x + ahead, w.behemoth.y + across);

/** How far a soldier stands from the hull's side, as the rocket's reach counts it. */
const reach = (w: World, e: Enemy) => distanceToBox(hullBox(w.behemoth), e.x, e.y);

describe('jump troops: the unit', () => {
  it('is a pair of soldiers on foot in powered armor: infantry, never hiding, with a rocket', () => {
    expect(DEF.id).toBe('jumpTroops');
    expect(DEF.name).toBe('Jump troops');
    expect(DEF.targetClass).toBe('infantry');
    expect(DEF.mobility).toBe('foot');
    expect(DEF.canHide).toBe(false);
    expect(DEF.notFirst).toBe(true);
    expect(DEF.weapon).toBe('jumpRocket');
    // A shell, so the hull's point defense can take it like any rocket.
    expect(WEAPONS.jumpRocket.projectile.kind).toBe('shell');
    expect(DEF.fireRange).toBeLessThanOrEqual((WEAPONS.jumpRocket.projectile as ShellSpec).maxRange);
  });

  it('is called out the first time it is met, in two lines, and listed with the field units', () => {
    expect(DEF.callout?.per).toBe('first');
    const lines = DEF.callout!.text.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('Jump troops');
    expect(lines[1]!.length).toBeLessThanOrEqual(38);
    expect(DEF.callout!.text).not.toContain('!');
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('jumpTroops');
    expect(kindName('jumpTroops')).toBe('Jump troops');
    expect(kindAdvice('jumpTroops')).toBe(lines[1]);
  });

  it('Recognition has 52 kinds, the mobile radar among the field units', () => {
    expect(RECOGNITION.flatMap((g) => g.kinds)).toHaveLength(52);
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('mobileRadar');
    const radar = ENEMIES.mobileRadar;
    expect(radar.name).toBe('Mobile radar');
    expect(radar.weapon).toBeNull();
    expect(radar.spawn).toBe('objective');
    expect(radar.threat).toBe(1.5);
    // Its banner, met first as any unit's.
    expect(radar.callout?.per).toBe('first');
    expect(radar.callout!.text.split('\n')).toHaveLength(2);
  });

  it('every way a unit comes on fields a pair: two soldiers, each its own unit, linked', () => {
    const w = world();
    const [a, b] = beside(w, 60, 70);
    expect(w.enemies).toHaveLength(2);
    expect(a.def.id).toBe('jumpTroops');
    expect(b.def.id).toBe('jumpTroops');
    expect(a.id).not.toBe(b.id);
    expect(a.ai.jump!.partner).toBe(b.id);
    expect(b.ai.jump!.partner).toBe(a.id);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(J.gap, 6);
    expect(a.hp).toBe(DEF.hp);
    expect(b.hp).toBe(DEF.hp);
    // Each death is a kill of its own.
    const log: SimEvent[] = [];
    destroyEnemy(w, a, 'shot');
    log.push(...w.events);
    expect(of(log, 'enemyDestroyed')).toEqual([expect.objectContaining({ id: a.id, enemy: 'jumpTroops' })]);
    expect(b.alive).toBe(true);
    expect(w.stats.kills).toBe(1);
  });
});

describe('jump troops: buying', () => {
  it('bought by the doctrines that field infantry in numbers or raid, never by armored fist or long guns', () => {
    for (const id of DOCTRINE_IDS) {
      const has = (DOCTRINES[id].mix.jumpTroops ?? 0) > 0;
      expect(has, id).toBe(id === 'combined' || id === 'entrenched' || id === 'raiders');
    }
  });

  it('is never in a run’s opening battle; later battles, and a practice mix, field it', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = newRun(seed);
      for (const d of DOCTRINE_IDS) expect(battleWorldOptions(run, 324, 21, { doctrine: d }).mix?.jumpTroops).toBeUndefined();
      expect(battleWorldOptions(run, 324, 21, { mix: { jumpTroops: 1 } }).mix).toEqual({ jumpTroops: 1 });
      run.battle = 1;
      for (const d of DOCTRINE_IDS) {
        const mix = battleWorldOptions(run, 324, 21, { doctrine: d }).mix!;
        expect((mix.jumpTroops ?? 0) > 0, `${d} ${seed}`).toBe((DOCTRINES[d].mix.jumpTroops ?? 0) > 0);
      }
    }
  });

  it('a rare unit is rolled on its own stream at its weight’s share, and the other draws are as they were without it', () => {
    const mix = DOCTRINES.entrenched.mix;
    const { jumpTroops: _, ...none } = mix;
    const main = [new Rng(7), new Rng(7)];
    const rare = new Rng(9);
    let jumps = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const id = drawUnit(main[0]!, mix, 9, rare);
      if (id === 'jumpTroops') jumps++;
      else expect(id).toBe(drawUnit(main[1]!, none, 9));
    }
    const total = Object.values(mix).reduce((t, v) => t + v, 0);
    expect(jumps / n).toBeCloseTo(mix.jumpTroops! / total, 2);
    // Too dear for the room left: not drawn, and nothing rolled for it.
    const before = rare.state;
    drawUnit(main[0]!, mix, DEF.threat - 0.5, rare);
    expect(rare.state).toBe(before);
  });

  it('a pair costs its price once; a lone survivor counts half of it', () => {
    const w = world('class2', [], { mix: { jumpTroops: 1 }, threat: 30 });
    w.encounter.off = false;
    w.encounter.posts.length = 0;
    // One pair's price in the alert clock's queue, and the next wave far off.
    Object.assign(w.encounter.alert, { next: 1e9, queue: DEF.threat, trickle: 0 });
    steps(w, 2);
    expect(w.encounter.alert.queue).toBe(0);
    const live = w.enemies.filter((e) => e.alive);
    expect(live.map((e) => e.def.id)).toEqual(['jumpTroops', 'jumpTroops']);
    expect(liveThreat(w)).toBe(DEF.threat);
    destroyEnemy(w, live[0]!, 'shot');
    expect(liveThreat(w)).toBe(DEF.threat / 2);
  });

  it('a mix with jump troops at a weight of zero is the battle with none', () => {
    const battle = (zero: boolean) => {
      const { jumpTroops: _, ...none } = DOCTRINES.entrenched.mix;
      const w = createWorld({ ...OPTS, seed: 5, threat: 9, mix: zero ? { ...none, jumpTroops: 0 } : none });
      steps(w, 60 * 60, { fireMain: true });
      return JSON.stringify({ r: w.rng.state, x: w.behemoth.x, k: w.stats, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]) });
    };
    expect(battle(true)).toBe(battle(false));
    expect(battle(true)).not.toContain('jumpTroops');
  }, 20000);
});

describe('jump troops: the leapfrog', () => {
  it('take turns: never both in the air, about 1.2 s up and 1.2 s down, landing beside the hull', () => {
    const w = world();
    steps(w, 60);
    const [a, b] = beside(w, -20, 60);
    const log: SimEvent[] = [];
    const upAt = new Map<number, number>();
    const flights: number[] = [];
    for (let i = 0; i < 60 * 30; i++) {
      const at = log.length;
      steps(w, 1, {}, log);
      expect(aloft(a) && aloft(b)).toBe(false);
      for (const ev of log.slice(at)) {
        if (ev.type === 'jumpTakeOff') upAt.set(ev.id, w.time);
        if (ev.type === 'jumpLand') {
          flights.push(w.time - upAt.get(ev.id)!);
          // Beside the hull, never past its nose, on ground it stands on.
          const u = toBox(hullBox(w.behemoth), ev.x, ev.y);
          expect(Math.abs(u.v)).toBeGreaterThan(hullBox(w.behemoth).hw);
          // (Where the hull was reckoned to be by then: a little slack for its speed changing on the way.)
          expect(u.u).toBeLessThanOrEqual(hullBox(w.behemoth).hl + 3);
        }
      }
    }
    for (const f of flights) expect(f).toBeCloseTo(J.air, 1);
    // Each soldier: a leap every `air + ground` s or so.
    for (const e of [a, b]) {
      const n = of(log, 'jumpTakeOff').filter((ev) => ev.id === e.id).length;
      expect(n).toBeGreaterThanOrEqual(Math.floor(30 / (J.air + J.ground)) - 1);
      expect(n).toBeLessThanOrEqual(Math.ceil(30 / (J.air + J.ground)) + 1);
    }
  }, 10000);

  it('a lone survivor keeps leaping to the same rhythm', () => {
    const w = world();
    steps(w, 60);
    const [a, b] = beside(w, -20, 60);
    steps(w, 30);
    destroyEnemy(w, b, 'shot');
    const log = steps(w, 60 * 20);
    expect(b.ai.jump).toBeDefined();
    expect(a.ai.jump!.partner).toBeNull();
    const n = of(log, 'jumpTakeOff').filter((ev) => ev.id === a.id).length;
    expect(n).toBeGreaterThanOrEqual(Math.floor(20 / (J.air + J.ground)) - 1);
  });

  it('fires only from the ground, one rocket a landing, and only off the hull’s bow: it strikes a flank or the rear', () => {
    const w = world();
    steps(w, 60);
    const [a, b] = beside(w, -20, 60);
    const log: SimEvent[] = [];
    for (let i = 0; i < 60 * 30; i++) {
      const at = log.length;
      steps(w, 1, {}, log);
      for (const ev of log.slice(at)) {
        if (ev.type !== 'fire' || ev.owner !== 'enemy') continue;
        expect(ev.weapon).toBe('jumpRocket');
        const shooter = [a, b].sort((p, q) => Math.hypot(p.x - ev.x, p.y - ev.y) - Math.hypot(q.x - ev.x, q.y - ev.y))[0]!;
        expect(aloft(shooter)).toBe(false);
      }
    }
    const rockets = of(log, 'fire').filter((ev) => ev.owner === 'enemy');
    const lands = of(log, 'jumpLand');
    expect(rockets.length).toBeGreaterThan(0);
    expect(rockets.length).toBeLessThanOrEqual(lands.length + 2);
    const hits = of(log, 'behemothHit');
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(['left', 'right', 'rear', 'rearLeft', 'rearRight']).toContain(h.arc);
  }, 10000);

  it.each([
    ['water', 'water'],
    ['a wall', 'wall'],
  ] as const)('leaps over %s and lands on ground a soldier stands on', (_, mat) => {
    const w = world();
    steps(w, 30);
    const b = w.behemoth;
    // A band across the whole field, between the soldier behind and the hull, and wide water or
    // wall all down the side where it would like to come down but one strip of ground.
    const ts = w.terrain.tileSize;
    for (let c = Math.floor((b.x - 120) / ts); c <= Math.floor((b.x - 60) / ts); c++) {
      for (let r = 0; r < w.terrain.rows; r++) Object.assign(w.terrain.tile(c, r)!, { mat, state: 'intact', hp: mat === 'wall' ? 1e6 : 0 });
    }
    const [s] = beside(w, -150, 60);
    const start = s.x;
    const log = steps(w, 60 * 8);
    const lands = of(log, 'jumpLand');
    expect(lands.length).toBeGreaterThan(0);
    for (const l of lands) {
      expect(w.terrain.tileAt(l.x, l.y)!.mat).toBe('ground');
      expect(w.terrain.speedAt(l.x, l.y, 'foot')).toBeGreaterThan(0);
    }
    expect(start).toBeLessThan(b.x - 120);
    expect(s.x).toBeGreaterThan(b.x - 60);
  });

  it('leaps clear of the hull when its jets are ready, and is crushed under it when not', () => {
    for (const ready of [true, false]) {
      const w = world();
      steps(w, 60);
      // Just off the nose, on the hull's line.
      const [s, p] = beside(w, hullBox(w.behemoth).hl + 10, 0);
      destroyEnemy(w, p, 'shot');
      const st = s.ai.jump!;
      Object.assign(st, { t: 100, down: ready ? J.ready : 0 });
      const log = steps(w, 60 * 3);
      if (ready) {
        expect(s.alive).toBe(true);
        expect(of(log, 'jumpTakeOff').some((ev) => ev.id === s.id)).toBe(true);
      } else {
        expect(of(log, 'enemyDestroyed').find((ev) => ev.id === s.id)).toMatchObject({ cause: 'crushed' });
      }
    }
  });

  it('keep pace with every hull at cruise, in rocket reach after 30 s; at top speed the Lance and the Skimmer draw away, the Dreadnought does not', () => {
    // How far each is from the hull's side at the end (Infinity: fallen so far behind it is gone).
    const run = (hull: ChassisId, seconds: number, top: boolean) => {
      const w = world(hull);
      // Its speed its own: their rockets wearing the drive down would slow it.
      w.behemoth.invulnerable = true;
      const cmd: Partial<PlayerCommand> = { throttle: top ? 1 : 0 };
      steps(w, 60 * 3, cmd);
      const pr = beside(w, -20, hullBox(w.behemoth).hw + J.out);
      steps(w, 60 * seconds, cmd);
      // At cruise or top speed (what the ground and its load let it make of its rated speed).
      expect(w.behemoth.vx, hull).toBeGreaterThan(CHASSIS[hull].speed[top ? 'top' : 'cruise'] * 0.9);
      return pr.map((e) => (w.enemies.includes(e) ? reach(w, e) : Infinity));
    };
    for (const hull of HULLS) for (const d of run(hull, 30, false)) expect(d, hull).toBeLessThanOrEqual(DEF.fireRange);
    for (const hull of ['lance', 'skimmer'] as const) expect(Math.max(...run(hull, 60, true)), hull).toBeGreaterThan(DEF.fireRange);
    for (const d of run('dreadnought', 60, true)) expect(d).toBeLessThanOrEqual(DEF.fireRange);
  }, 20000);
});

describe('jump troops: in the air', () => {
  /**
   * A soldier held at the top of its leap, or on the ground, at (x, y) by a stopped battle: the
   * enemies frozen (they don't move or fire), the hull put where it can't touch them.
   */
  function soldier(up: boolean, w = world()): { w: World; e: Enemy } {
    steps(w, 30);
    const [e, p] = beside(w, 150, 90);
    p.alive = false;
    w.dev.frozen = true;
    if (up) holdJump(w, e, 'air');
    return { w, e };
  }

  /** Every hit but the ones that reach a unit in the air, done to the soldier. */
  const HITS: [string, (w: World, e: Enemy) => void, number?][] = [
    ['a bullet', (w, e) => void spawnProjectile(w, 'player', WEAPONS.apGuns, e.x - 30, e.y, 0, { spreadMul: 0 })],
    ['a cannon shell', (w, e) => void spawnProjectile(w, 'player', WEAPONS.heavyCannon, e.x - 30, e.y, 0, { spreadMul: 0, fuse: 30 })],
    ['a missile', (w, e) => void spawnProjectile(w, 'player', WEAPONS.missileRack, e.x - 40, e.y, 0, { spreadMul: 0, targetId: e.id, tx: e.x, ty: e.y })],
    ['a beam', (w, e) => fireBeam(w, WEAPONS.heavyLaser, e.x - 30, e.y, 0)],
    ['a railgun slug', (w, e) => shootRail(w, WEAPONS.railgun, e.x - 30, e.y, 0, { spreadMul: 0, slot: 'turret' })],
    ['a tesla arc', (w, e) => shootArc(w, WEAPONS.arcProjector, e.x - 30, e.y, 0, { spreadMul: 0, slot: 'turret' })],
    ['flame', (w, e) => shootFlame(w, WEAPONS.flamethrower, e.x - 10, e.y, 0, 'flankL')],
    ['burning', (_, e) => igniteEnemy(e, shotSpec(WEAPONS.flamethrower), { dps: 50, duration: 3 })],
    ['fire on the ground', (w, e) => fireBurst(w, e.x, e.y, 20, { dps: 50, duration: 3 })],
    ['a plasma pool', (w, e) => spawnPool(w, e.x, e.y, WEAPONS.plasmaThrower.projectile as ShellSpec, { radius: 13, duration: 3, dps: 50, tileDps: 0 })],
    ['splash', (w, e) => damageEnemy(w, e, SHELL, 100, 'splash')],
    ['a battery’s friendly fire', (w, e) => damageEnemy(w, e, SHELL, 100, 'top', 'friendly')],
    ['a blast', (w, e) => void blast(w, e.x, e.y, 60, 500, 'blast')],
    ['a mine going up', (w, e) => void w.blasts.push({ x: e.x, y: e.y, radius: 30, damage: 500, fuse: 0 })],
    [
      'a laid sapper charge',
      (w, e) => {
        const c: GroundCharge = { id: 9999, team: -1, x: e.x, y: e.y, body: 3, radius: 30, damage: 500, dead: false, off: 'shot', alive: true };
        w.charges.push(c);
        stepCharges(w, 1 / 60);
      },
    ],
    [
      'the jettisoned trailer going up',
      (w, e) => {
        const m: Mine = { id: 9998, x: e.x + 5, y: e.y, heading: 0, vx: 0, vy: 0, arm: 0, life: 10, fuse: 0, radius: 6, blastRadius: 40, blastDamage: 500, alive: true };
        w.mines.push(m);
      },
    ],
    ['a train’s engine going up', (w, e) => void w.blasts.push({ x: e.x, y: e.y, radius: TRAIN.collide.strike.blast.radius, damage: TRAIN.collide.strike.blast.damage, fuse: 0, fire: true })],
    [
      'lightning',
      (w, e) => {
        w.condition = createCondition('thunderstorm', 1, 1e9);
        w.condition!.lightning!.marks.push({ x: e.x, y: e.y, lands: w.time });
      },
    ],
  ];

  it.each(HITS)('%s does nothing to a soldier in the air, and hurts one on the ground', (_, hit) => {
    for (const up of [true, false]) {
      const { w, e } = soldier(up);
      hit(w, e);
      steps(w, 60 * 3);
      if (up) {
        expect(aloft(e)).toBe(true);
        expect(e.hp).toBe(DEF.hp);
        expect(e.alive).toBe(true);
      } else {
        expect(!e.alive || e.hp < DEF.hp).toBe(true);
      }
    }
  });

  it('no missile locks onto one in the air, and a lock made is lost when it goes up', () => {
    const { w, e } = soldier(false);
    expect(missileLockTarget(w, e.x, e.y, 20)).toBe(e);
    holdJump(w, e, 'air');
    expect(missileLockTarget(w, e.x, e.y, 20)).toBeNull();
    const m = spawnProjectile(w, 'player', WEAPONS.missileRack, e.x - 60, e.y + 20, 0, { spreadMul: 0, targetId: e.id, tx: e.x, ty: e.y });
    steps(w, 1);
    expect(m.targetId).toBeNull();
  });

  it('the EMP leaves it be, in the air or on the ground (troops on foot never feel it)', () => {
    for (const up of [true, false]) {
      const { w, e } = soldier(up);
      firePulse(w, WEAPONS.empEmitter, e.x, e.y, 'pd');
      expect(e.stunned).toBeUndefined();
    }
  });

  it.each([
    ['the treads', 'class2' as ChassisId, [] as ModuleId[]],
    ['a Strider’s feet', 'strider' as ChassisId, [] as ModuleId[]],
    ['the trailer in tow', 'class2' as ChassisId, ['hunterBay'] as ModuleId[]],
  ])('%s pass under one in the air and crush one on the ground', (_, hull, bays) => {
    for (const up of [true, false]) {
      const w = world(hull, bays);
      steps(w, 30);
      const b = w.behemoth;
      // Ahead on the hull's line (a Strider's: a foot's): the hull (and what it tows) drives over it.
      const foot = legged(b) ? feet(b)[0]!.box : null;
      const [e, p] = beside(w, 60, foot ? toBox(hullBox(b), foot.x, foot.y).v : 0);
      p.alive = false;
      w.dev.frozen = true;
      if (up) holdJump(w, e, 'air');
      steps(w, 60 * 6, { throttle: 1 });
      expect(b.x).toBeGreaterThan(e.x + 100);
      expect(e.alive).toBe(up);
    }
  });

  it('the Monolith’s prow passes under one in the air, and its end leaves it be; one on the ground is gone', () => {
    for (const up of [true, false]) {
      const w = world('class2', [], { objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0 } } });
      w.enemies.length = 0;
      const { e } = soldier(up, w);
      // Behind the hull, and the prow just past it.
      e.x = w.behemoth.x - 100;
      const m = w.monolith!;
      m.x = e.x + 10;
      stepMonolith(w, 1 / 60);
      expect(e.alive).toBe(up);
      if (up) {
        destroyMonolith(w);
        expect(e.alive).toBe(true);
      }
    }
  });

  it('the hull’s point defense takes one in the air when it has no round to take, and never one on the ground', () => {
    const { w, e } = soldier(true);
    w.behemoth.autoEnabled.fill(true);
    const b = w.behemoth;
    // In the laser's reach.
    e.x = b.x;
    e.y = b.y + hullBox(b).hw + 30;
    const log = steps(w, 60 * 4);
    const shots = of(log, 'intercept').filter((ev) => ev.unit === e.id);
    expect(shots.length).toBeGreaterThan(0);
    expect(shots[0]).toMatchObject({ weapon: 'pdLaser', x: expect.any(Number), y: expect.any(Number) });
    expect(e.hp).toBeLessThan(DEF.hp);
    // On the ground: none.
    holdJump(w, e, 'ground');
    e.hp = DEF.hp;
    const quiet = steps(w, 60 * 2);
    expect(of(quiet, 'intercept')).toHaveLength(0);
    expect(e.hp).toBe(DEF.hp);
  });

  it('point defense takes a rocket or a missile before a soldier in the air', () => {
    for (const round of ['shell', 'missile'] as const) {
      const { w, e } = soldier(true);
      const b = w.behemoth;
      b.autoEnabled.fill(true);
      e.x = b.x;
      e.y = b.y + hullBox(b).hw + 30;
      // Only one PD shot to give: the first goes to the round.
      const pd = b.hardpoints.find((h) => h.weapon?.id === 'pdLaser')!;
      pd.cooldown = 0;
      b.power.stored = WEAPONS.pdLaser.power!;
      const weapon = round === 'shell' ? WEAPONS.jumpRocket : WEAPONS.launcherMissiles;
      const q = spawnProjectile(w, 'enemy', weapon, b.x + 60, b.y - 40, Math.atan2(40, -60), { spreadMul: 0, tx: b.x, ty: b.y, targetId: null });
      const log: SimEvent[] = [];
      for (let i = 0; i < 30 && !log.some((ev) => ev.type === 'intercept'); i++) steps(w, 1, {}, log);
      const first = of(log, 'intercept')[0];
      expect(first, round).toBeDefined();
      expect(first!.unit).toBeUndefined();
      expect(Math.hypot(first!.x - q.x, first!.y - q.y)).toBeLessThan(10);
    }
  });

  it('PD’s numbers against a soldier are its own spec’s; the enemy’s point defense has none', () => {
    expect((WEAPONS.pdLaser.projectile as InterceptSpec).air).toBeDefined();
    expect((WEAPONS.pdGuns.projectile as InterceptSpec).air).toBeDefined();
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const p = WEAPONS[id].projectile;
      if (p.kind === 'intercept' && id !== 'pdLaser' && id !== 'pdGuns') expect(p.air, id).toBeUndefined();
    }
  });

  it('Auto guns never pick one in the air, and the autopilot never aims at one', () => {
    const { w, e } = soldier(true);
    w.behemoth.autoEnabled.fill(true);
    // Point defense out of it: this is about every other gun.
    for (const h of w.behemoth.hardpoints) if (h.weapon?.projectile.kind === 'intercept') h.integrity.hp = 0;
    e.x = w.behemoth.x + 60;
    e.y = w.behemoth.y + 50;
    for (let i = 0; i < 60 * 3; i++) {
      const cmd = demoCommand(w);
      expect(cmd.fireMain || cmd.fireSecondary || cmd.fireMissile).toBe(false);
      stepWorld(w, cmd);
      expect(w.events.some((ev) => ev.type === 'fire' && ev.owner === 'player')).toBe(false);
      w.events.length = 0;
    }
    expect(e.hp).toBe(DEF.hp);
    // On the ground it is a target like any other: put down where it was beside the hull (the hull
    // has driven on since).
    holdJump(w, e, 'ground');
    e.x = w.behemoth.x + 60;
    e.y = w.behemoth.y + 50;
    for (let i = 0; i < 60 * 5 && e.alive; i++) {
      stepWorld(w, demoCommand(w));
      w.events.length = 0;
    }
    expect(e.alive).toBe(false);
  });

  it('a hunter drone’s round reaches one in the air', () => {
    const { w, e } = soldier(true);
    const p = spawnProjectile(w, 'player', WEAPONS.hunterGun, e.x - 20, e.y, 0, { spreadMul: 0 });
    p.hunter = true;
    steps(w, 30);
    expect(e.hp).toBeLessThan(DEF.hp);
    expect(sealed(e)).toBe(true);
  });

  it('hunters take a boarder first, then a soldier in the air as the nearest prey', () => {
    const w = world('class2', ['hunterBay']);
    w.behemoth.autoEnabled.fill(true);
    steps(w, 60 * 3, { throttle: -1 });
    const b = w.behemoth;
    const squad = spawnEnemy(w, 'infantry', b.x + 140, b.y + 80);
    squad.hp = 1e6;
    const [e, p] = beside(w, 60, 60);
    p.alive = false;
    w.dev.frozen = true;
    holdJump(w, e, 'air');
    e.hp = 1e6;
    steps(w, 30, { throttle: -1 });
    expect(w.drones).toHaveLength(HUNTERS.drones);
    expect(w.drones.every((d) => d.targetId === e.id)).toBe(true);
    devSappers(w, 'aboard', 'reactor');
    const boarder = w.enemies[w.enemies.length - 1]!;
    expect(aboard(boarder)).toBe(true);
    steps(w, 2, { throttle: -1 });
    expect(w.drones.every((d) => d.targetId === boarder.id)).toBe(true);
  });

  it.each([
    ['the reactor destroyed', false],
    ['the self-destruct', true],
  ])('%s kills one in the air beside the hull', (_, self) => {
    const { w, e } = soldier(true);
    e.x = w.behemoth.x;
    e.y = w.behemoth.y + 40;
    const log: SimEvent[] = [];
    if (self) {
      w.behemoth.immobilized = true;
      for (let i = 0; i < 60 * 20 && !w.behemoth.destroyed; i++) steps(w, 1, { selfDestruct: true }, log);
    } else {
      damageComponent(w.behemoth, 'reactor', 1e6, w.events, 'none');
      for (let i = 0; i < 60 * 20 && !w.behemoth.destroyed; i++) steps(w, 1, {}, log);
    }
    steps(w, 2, {}, log);
    expect(w.behemoth.destroyed).toBe(true);
    expect(of(log, 'enemyDestroyed').find((ev) => ev.id === e.id)).toMatchObject({ enemy: 'jumpTroops', cause: 'blast' });
  });

  it('altitude rises and falls over a leap', () => {
    const w = world();
    steps(w, 60);
    const [a] = beside(w, -20, 60);
    let top = 0;
    let rose = false;
    until: for (let i = 0; i < 60 * 5; i++) {
      steps(w, 1);
      if (aloft(a)) {
        rose = true;
        top = Math.max(top, altitude(a));
      } else if (rose) break until;
    }
    expect(rose).toBe(true);
    expect(top).toBeGreaterThan(0.95);
    expect(altitude(a)).toBe(0);
  });
});

describe('jump troops: the dev lever and the whole battle', () => {
  it('devJumpTroops reaches each state on every hull, frozen', () => {
    for (const hull of HULLS) {
      const w = world(hull);
      w.dev.frozen = true;
      expect(devJumpTroops(w, 'leap'), hull).toBe('Pair added; 2 leaping');
      expect(w.enemies.filter((e) => e.def.id === 'jumpTroops')).toHaveLength(2);
      for (const e of w.enemies) expect(reach(w, e)).toBeLessThan(DEF.fireRange);
      expect(devJumpTroops(w, 'air')).toBe('1 held in the air, 1 on the ground');
      const up = w.enemies.filter(aloft);
      expect(up).toHaveLength(1);
      expect(altitude(up[0]!)).toBe(1);
      expect(devJumpTroops(w, 'ground')).toBe('2 held on the ground');
      expect(w.enemies.some(aloft)).toBe(false);
      expect(devJumpTroops(w, 'leap')).toBe('2 leaping');
      expect(w.enemies).toHaveLength(2);
      // A lone survivor is held in the air.
      w.enemies[0]!.alive = false;
      expect(devJumpTroops(w, 'air')).toBe('1 held in the air, 0 on the ground');
    }
  });

  it('holds stay held while the battle runs, and let go they leapfrog again', () => {
    const w = world();
    devJumpTroops(w, 'air');
    const [a, b] = w.enemies as [Enemy, Enemy];
    const up = aloft(a) ? a : b;
    const down = up === a ? b : a;
    steps(w, 60 * 5);
    expect(aloft(up)).toBe(true);
    expect(aloft(down)).toBe(false);
    devJumpTroops(w, 'leap');
    const log = steps(w, 60 * 8);
    expect(of(log, 'jumpLand').some((ev) => ev.id === up.id)).toBe(true);
    expect(of(log, 'jumpTakeOff').some((ev) => ev.id === down.id)).toBe(true);
  });

  it('with the hull gone a soldier in the air comes down, and leaps no more', () => {
    const w = world();
    devJumpTroops(w, 'air');
    devJumpTroops(w, 'leap');
    const up = w.enemies.find(aloft)!;
    w.behemoth.destroyed = true;
    const log = steps(w, 60 * 6);
    expect(aloft(up)).toBe(false);
    expect(of(log, 'jumpTakeOff')).toHaveLength(0);
  });

  it('plays the same battle twice from the same seed and inputs', () => {
    const script = (seed: number) => {
      const w = createWorld({ ...OPTS, seed, mix: { jumpTroops: 2, infantry: 2, lightTank: 1 } as Partial<Record<EnemyId, number>>, threat: 9, behemoth: newRun(seed, 'class2', ['trailer'], {}, ['hunterBay']).behemoth });
      const seen = new Set<string>();
      for (let i = 0; i < 60 * 90 && !w.behemoth.destroyed; i++) {
        const leg = Math.floor(i / 300) % 4;
        stepWorld(w, { ...IDLE_COMMAND, throttle: leg === 3 ? 1 : -1, steer: i % 600 < 40 ? 1 : i % 600 > 560 ? -1 : 0, aimX: w.behemoth.x + 150, aimY: w.behemoth.y + Math.sin(i / 50) * 80, fireMain: i % 90 < 5 });
        for (const ev of w.events) {
          if (ev.type === 'jumpTakeOff' || ev.type === 'jumpLand') seen.add(ev.type);
          if (ev.type === 'intercept' && ev.unit !== undefined) seen.add('pdAtSoldier');
          if (ev.type === 'enemyDestroyed' && ev.enemy === 'jumpTroops') seen.add('killed');
        }
        w.events.length = 0;
      }
      const b = w.behemoth;
      return { seen, state: JSON.stringify({ x: b.x, y: b.y, vx: b.vx, t: b.treads.hp, a: b.armor, k: w.stats, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp, e.air, e.ai.jump?.phase]), r: w.rng.state }) };
    };
    const a = script(27);
    const b = script(27);
    expect(a.state).toBe(b.state);
    expect([...a.seen].sort()).toEqual(['jumpLand', 'jumpTakeOff', 'killed', 'pdAtSoldier']);
    expect(a.state).not.toBe(script(28).state);
  }, 30000);
});
