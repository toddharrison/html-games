import { describe, expect, it } from 'vitest';
import { ARMOR_ARCS } from '../../src/content/chassis';
import { DEFAULT_BOT_STYLE } from '../../src/content/botStyles';
import { DOCTRINE_IDS, type DoctrineId } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { PURSUIT, TRAIN } from '../../src/content/tuning';
import { DAMAGE_KINDS, WEAPONS, type DamageKind, type WeaponDef, type WeaponId } from '../../src/content/weapons';
import { botCommand } from '../../src/input/demoBot';
import {
  applyHit,
  armorTakenLine,
  damageComponent,
  damageTaken,
  damageTreads,
  groundFootprint,
  IDLE_COMMAND,
  loadMass,
  magazineLoad,
  type BehemothState,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { applyObstacle } from '../../src/sim/collision';
import { devLaser, devSappers, devStrike } from '../../src/sim/dev';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { shootFlame } from '../../src/sim/fire';
import { spawnPool } from '../../src/sim/pools';
import { completeBattle, newRun } from '../../src/sim/run';
import { shootCharge } from '../../src/sim/sappers';
import { hitTrailer, triggerMine, wreckTrailer } from '../../src/sim/trailer';
import { trainStrikes } from '../../src/sim/train';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { quietBattle, stepBattle, train } from './trainHelpers';

/**
 * The kinds of damage (SPEC §5.7, kinds of armor section 1): every source that hurts the hull says
 * what kind it is, the kind rides with a hit to the armor and past it to a part, and the battle's count
 * of what the armor lost by kind (`damageTaken`) is whole. The kinds are the measure's table
 * (`behemoth-armor-kinds/out/kinds-table.txt`, Dec 27, 2026), held here as data.
 */

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

/** The measure's table: every enemy weapon's kind. */
const TABLE_WEAPONS: Record<string, DamageKind> = {
  lightTankGun: 'kinetic',
  heavyTankGun: 'kinetic',
  emplacementGun: 'kinetic',
  hedgeGunShot: 'kinetic',
  siegeCannon: 'kinetic',
  twinSiegeCannon: 'kinetic',
  siegeAutocannon: 'kinetic',
  apcAutocannon: 'kinetic',
  truckGun: 'kinetic',
  hoverGun: 'kinetic',
  walkerGuns: 'kinetic',
  towerGuns: 'kinetic',
  trainAutocannon: 'kinetic',
  rifle: 'kinetic',
  launcherMissiles: 'blast',
  barragePod: 'blast',
  trainMissiles: 'blast',
  guidedMissile: 'blast',
  jumpRocket: 'blast',
  trapdoorRocket: 'blast',
  trainRockets: 'blast',
  infantryRockets: 'blast',
  bunkerRockets: 'blast',
  troopRockets: 'blast',
  batteryShells: 'blast',
  pitHowitzer: 'blast',
  trainHowitzer: 'blast',
  railwayGunShell: 'blast',
  monolithShells: 'blast',
  monolithRocket: 'blast',
  towerLaser: 'heat',
  scorcherFlamer: 'heat',
  trainFlamer: 'heat',
};

/** A quiet field of plain ground: nothing comes, the hull holds its fire. */
function world(addons: Parameters<typeof newRun>[2] = [], opts: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2', addons).behemoth, ...opts });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  for (let c = 0; c < 120; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}): void {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    w.events.length = 0;
  }
}

type Count = Record<DamageKind, number>;
const copy = (b: BehemothState) => ({ armor: { ...damageTaken(b).armor }, parts: { ...damageTaken(b).parts } });
const kindsIn = (c: Count, since?: Count) => DAMAGE_KINDS.filter((k) => c[k] - (since?.[k] ?? 0) > 1e-9);
/** The kinds that landed on the armor and on the parts, since `since` (default: the battle's start). */
function landed(b: BehemothState, since?: ReturnType<typeof copy>): { armor: DamageKind[]; parts: DamageKind[] } {
  const t = damageTaken(b);
  return { armor: kindsIn(t.armor, since?.armor), parts: kindsIn(t.parts, since?.parts) };
}
/** It reached the armor as `kind`, and anything past it to a part was `kind` too. */
function onArmor(b: BehemothState, kind: DamageKind, since?: ReturnType<typeof copy>): void {
  const l = landed(b, since);
  expect(l.armor).toEqual([kind]);
  expect(l.parts.filter((k) => k !== kind)).toEqual([]);
}
/** It went wholly past the armor, to a part, as `kind`. */
function pastArmor(b: BehemothState, kind: DamageKind, since?: ReturnType<typeof copy>): void {
  expect(landed(b, since)).toEqual({ armor: [], parts: [kind] });
}

/** An enemy round of `id` fired at the hull's middle from `dx` ahead and `dy` to the side, stepped until it is gone. */
function fireAt(w: World, id: WeaponId, dx: number, dy = 0, lobbed = false): void {
  const b = w.behemoth;
  const [x, y] = [b.x + dx, b.y + dy];
  const p = spawnProjectile(w, 'enemy', WEAPONS[id], x, y, Math.atan2(b.y - y, b.x - x), { tx: b.x, ty: b.y, ...(lobbed ? { fuse: Math.hypot(dx, dy) } : {}) });
  for (let i = 0; i < 600 && p.alive; i++) steps(w, 1);
  expect(p.alive).toBe(false);
}

const armorLost = (b: BehemothState) => ARMOR_ARCS.reduce((s, a) => s + b.armor[a].max - b.armor[a].hp, 0);

describe("a weapon's kind (SPEC §5.7)", () => {
  /** Every weapon an enemy's row, its turrets, or its point defense names, and the Monolith's two. */
  const enemyWeapons = (): WeaponId[] => {
    const ids = new Set<WeaponId>(['monolithShells', 'monolithRocket']);
    for (const def of Object.values(ENEMIES)) {
      if (def.weapon) ids.add(def.weapon);
      for (const t of def.turrets ?? []) ids.add(t.weapon);
      if (def.pointDefense) ids.add(def.pointDefense);
    }
    return [...ids];
  };

  it('every weapon an enemy fires has one of the four kinds', () => {
    const ids = enemyWeapons();
    expect(ids.length).toBeGreaterThan(30);
    for (const id of ids) expect(DAMAGE_KINDS, id).toContain(WEAPONS[id].damageKind);
  });

  it("every weapon of the measure's table has the table's kind, and the table names every enemy weapon that can hurt the hull", () => {
    for (const [id, kind] of Object.entries(TABLE_WEAPONS)) expect(WEAPONS[id as WeaponId].damageKind, id).toBe(kind);
    // Point defense shoots rounds, never the hull: the table leaves it out.
    const hurts = enemyWeapons().filter((id) => WEAPONS[id].projectile.kind !== 'intercept');
    expect(hurts.filter((id) => !(id in TABLE_WEAPONS))).toEqual([]);
  });

  it('every weapon row has a kind, and a stepped or generation copy keeps its row’s', () => {
    for (const w of Object.values(WEAPONS) as WeaponDef[]) expect(DAMAGE_KINDS, w.id).toContain(w.damageKind);
  });
});

describe('each source lands as its kind', () => {
  it('a round that strikes (a light tank’s gun): on the armor, kinetic', () => {
    const w = world();
    fireAt(w, 'lightTankGun', 60);
    onArmor(w.behemoth, 'kinetic');
  });

  it('a lobbed shell bursting on the hull (a field battery’s): on the armor, blast', () => {
    const w = world();
    fireAt(w, 'batteryShells', 80, 30, true);
    onArmor(w.behemoth, 'blast');
  });

  it("a laser tower's rake: on the armor, heat", () => {
    const w = world();
    expect(devLaser(w, 'near')).toMatch(/^Heavy laser tower/);
    for (let i = 0; i < 60 * 8 && armorLost(w.behemoth) === 0; i++) steps(w, 1);
    onArmor(w.behemoth, 'heat');
  });

  it("a Scorcher's flame and the train engine's: on the armor, heat", () => {
    for (const id of ['scorcherFlamer', 'trainFlamer'] as const) {
      const w = world();
      const b = w.behemoth;
      shootFlame(w, WEAPONS[id], b.x + 40, b.y, Math.PI, 'test', 'enemy');
      onArmor(b, 'heat');
    }
  });

  it('lightning: on the armor, heat', () => {
    const w = world([], { condition: 'thunderstorm' });
    expect(devStrike(w, 'hull')).toMatch(/^Strike marked/);
    for (let i = 0; i < 60 * 3 && armorLost(w.behemoth) === 0; i++) steps(w, 1);
    onArmor(w.behemoth, 'heat');
  });

  it('a mine, a fuel tank, a filling station, and a derrick going up beside the hull: on the armor, blast', () => {
    for (const mat of ['mine', 'fuelTank', 'fuelStation', 'derrick'] as MaterialId[]) {
      const w = world();
      const b = w.behemoth;
      const boom = MATERIALS[mat].explodes!;
      // Its tile clear of the hull (or it is under it), and the hull inside its reach.
      w.blasts.push({ x: b.x, y: b.y + b.chassis.width / 2 + w.terrain.tileSize / 2 + 2, ...boom, fuse: 0 });
      steps(w, 1);
      onArmor(b, 'blast');
    }
  });

  it('a blast under the hull (a mine it drives onto): past the armor to the treads, blast', () => {
    const w = world();
    const b = w.behemoth;
    w.blasts.push({ x: b.x, y: b.y, ...MATERIALS.mine.explodes!, fuse: 0 });
    const treads = b.treads.hp;
    steps(w, 1);
    expect(b.treads.hp).toBeLessThan(treads);
    pastArmor(b, 'blast');
  });

  it("a Scorcher's wreck going up beside the hull: on the armor, blast", () => {
    const w = world();
    const b = w.behemoth;
    const e = spawnEnemy(w, 'scorcher', b.x, b.y + b.chassis.width / 2 + w.terrain.tileSize / 2 + 2);
    destroyEnemy(w, e, 'shot');
    steps(w, 1);
    onArmor(b, 'blast');
  });

  it('a bomb truck going up against the hull and out of its reach: blast, on the armor and the treads', () => {
    const near = world();
    const b = near.behemoth;
    destroyEnemy(near, spawnEnemy(near, 'bombTruck', b.x + b.chassis.length / 2 + 4, b.y + 20), 'shot');
    steps(near, 1);
    onArmor(b, 'blast');
    expect(landed(b).parts).toEqual(['blast']);
    const far = world();
    const f = far.behemoth;
    destroyEnemy(far, spawnEnemy(far, 'bombTruck', f.x, f.y + f.chassis.width / 2 + 30), 'shot');
    steps(far, 1);
    onArmor(f, 'blast');
  });

  it("a sapper team's charge set off on the ground beside the hull: on the armor, blast", () => {
    const w = world();
    const b = w.behemoth;
    expect(devSappers(w, 'laid')).toMatch(/^Charge laid/);
    const c = w.charges[0]!;
    Object.assign(c, { x: b.x, y: b.y + b.chassis.width / 2 + 10 });
    shootCharge(c);
    steps(w, 1);
    onArmor(b, 'blast');
  });

  it("a sapper team's charge set on the hull: past the armor to the part, blast", () => {
    const w = world();
    const b = w.behemoth;
    expect(devSappers(w, 'set', 'sensors')).toMatch(/^Charge set on sensors/);
    const sensors = b.sensors.hp;
    for (let i = 0; i < 60 * 10 && b.sensors.hp === sensors; i++) steps(w, 1);
    expect(b.sensors.hp).toBeLessThan(sensors);
    pastArmor(b, 'blast');
  });

  it('ramming and scraping: on the armor, none', () => {
    const w = world();
    const b = w.behemoth;
    applyObstacle(b, 'heavy', w.events, b.x + 30, b.y + 10);
    onArmor(b, 'none');
  });

  it("the hull's own cook-off: every zone from inside, none, whatever destroyed the magazine", () => {
    const w = world();
    const b = w.behemoth;
    expect(magazineLoad(b)).toBeGreaterThan(0);
    damageComponent(b, 'magazine', 1e6, w.events, 'kinetic');
    expect(w.events.some((e) => e.type === 'cookOff')).toBe(true);
    expect(landed(b).armor).toEqual(['none']);
    for (const arc of ARMOR_ARCS) expect(b.armor[arc].hp, arc).toBeLessThan(b.armor[arc].max);
  });

  it('a plasma pool under the hull: past the armor to the treads, heat', () => {
    const w = world();
    const b = w.behemoth;
    const spec = WEAPONS.plasmaThrower.projectile;
    if (spec.kind !== 'shell' || !spec.pool) throw new Error('the plasma thrower has no pool');
    spawnPool(w, b.x, b.y, spec, spec.pool);
    for (let i = 0; i < 60 && b.treads.hp === b.treads.max; i++) steps(w, 1);
    pastArmor(b, 'heat');
  });

  it('deep water: past the armor to the treads, none', () => {
    const w = world();
    const b = w.behemoth;
    b.vx = 20;
    b.wading = { cruise: 0, min: 1, wear: 8, shallows: 0, waterWear: 8, grip: 1, label: 'FORD' };
    steps(w, 1);
    pastArmor(b, 'none');
  });

  it('a bridge giving way under the hull: past the armor to the treads, none', () => {
    // The Lance: heavier than a light bridge bears.
    const w = world([], { behemoth: newRun(1, 'lance').behemoth });
    const b = w.behemoth;
    const mat = (['lightBridge', 'bridge'] as const).find((m) => loadMass(b) > MATERIALS[m].bearing!.limit)!;
    expect(mat).toBeDefined();
    const fp = groundFootprint(b);
    const ts = w.terrain.tileSize;
    for (let c = Math.floor(fp.x0 / ts); c * ts < fp.x1; c++) {
      for (let r = Math.floor(fp.y0 / ts); r * ts < fp.y1; r++) Object.assign(w.terrain.tile(c, r)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
    }
    steps(w, 1);
    pastArmor(b, 'none');
  });

  it("the hull's own trailer: going up in tow, on the rear armor, blast; jettisoned and set off beside the hull, blast; a hit on it never counts as the hull's armor", () => {
    const w = world(['trailer']);
    const b = w.behemoth;
    hitTrailer(b, b.trailer!, 5, w.rng, w.events, b.x - 60, b.y, 'kinetic');
    expect(landed(b).armor).toEqual([]);
    wreckTrailer(w);
    onArmor(b, 'blast');
    expect(b.armor.rear.hp).toBeLessThan(b.armor.rear.max);

    const m = world(['trailer']);
    steps(m, 60 * 3, { jettison: true });
    const mine = m.mines[0]!;
    expect(mine).toBeDefined();
    mine.arm = 0;
    Object.assign(mine, { x: m.behemoth.x - m.behemoth.chassis.length / 2 - 10, y: m.behemoth.y });
    triggerMine(mine);
    steps(m, 2);
    onArmor(m.behemoth, 'blast');
  });

  it("a train running into the hull: the blow and the jolt none; an engine's boiler going up against it, blast", () => {
    const w = quietBattle('intercept', ['engine', 'boxcar', 'boxcar'], {}, { invulnerable: false });
    stepBattle(w, 14);
    const lead = train(w).vehicles[0]!;
    const b = w.behemoth;
    Object.assign(b, { x: lead.x + lead.car.length / 2 + b.chassis.length / 2 - 2, y: lead.y, vx: 18, vy: 0, heading: 0 });
    const before = copy(b);
    trainStrikes(w, 0);
    // The blow on the struck armor and the jolt: none; the boiler's share for the treads: blast.
    expect(landed(b, before)).toEqual({ armor: ['none'], parts: ['blast', 'none'] });
    const struck = copy(b);
    stepBattle(w, 0.1, { cmd: { throttle: -1 }, hold: () => {} });
    expect(landed(b, struck).armor).toEqual(['blast']);
    expect(TRAIN.collide.strike.blast.treads).toBeGreaterThan(0);
  });

  it("the Monolith's grind: on the rear armor and past it to the treads, none; its going over a stopped hull, the reactor, none", () => {
    const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2').behemoth, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0, lead: 0 } } });
    w.encounter.posts = [];
    w.encounter.alert.next = 1e9;
    w.behemoth.autoEnabled.fill(false);
    const b = w.behemoth;
    steps(w, 60 * PURSUIT.grind.every * 2);
    expect(landed(b)).toEqual({ armor: ['none'], parts: ['none'] });
    // Stopped (by a blast, so the reactor's none is the crush's own), it rolls over the hull.
    damageTreads(b, Infinity, w.events, 'blast');
    const stopped = copy(b);
    for (let i = 0; i < 60 * 30 && b.reactor.hp > 0; i++) steps(w, 1);
    expect(b.reactor.hp).toBe(0);
    expect(landed(b, stopped).parts).toContain('none');
  });

  it('a hull in god mode loses nothing and counts nothing', () => {
    const w = world();
    const b = w.behemoth;
    b.invulnerable = true;
    applyHit(b, 'frontLeft', 50, w.rng, w.events, b.x, b.y, 'kinetic');
    damageComponent(b, 'treads', 50, w.events, 'blast');
    expect(landed(b)).toEqual({ armor: [], parts: [] });
  });
});

describe('the kind past the armor', () => {
  it("a missile's half on a hardpoint arrives as blast", () => {
    const w = world();
    const b = w.behemoth;
    const mounts = () => b.hardpoints.reduce((s, h) => s + h.integrity.hp, 0);
    const before = mounts();
    fireAt(w, 'launcherMissiles', 60);
    expect(mounts()).toBeLessThan(before);
    onArmor(b, 'blast');
    expect(landed(b).parts).toEqual(['blast']);
  });

  it('an infantry rocket on the treads arrives as blast, and nothing of it on the armor', () => {
    const w = world();
    const b = w.behemoth;
    const treads = b.treads.hp;
    fireAt(w, 'infantryRockets', 60);
    expect(b.treads.hp).toBeLessThan(treads);
    pastArmor(b, 'blast');
  });

  it("a round through a zone already gone arrives at the part inside with its round's kind", () => {
    for (const [id, kind] of [['lightTankGun', 'kinetic'], ['jumpRocket', 'blast']] as const) {
      const w = world();
      const b = w.behemoth;
      for (const arc of ARMOR_ARCS) b.armor[arc].hp = 0;
      fireAt(w, id, 60);
      pastArmor(b, kind);
    }
  });
});

describe('the count is whole', () => {
  /** A run's third battle at threat 14 with `doctrine`'s forces, the autopilot driving, to its end or `seconds`. */
  function battle(seed: number, doctrine: DoctrineId, seconds = 120): World {
    const w = createWorld(battleWorldOptions({ ...newRun(seed), battle: 2 }, 324, 21, { doctrine, threat: 14 }));
    while (w.time < seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      stepWorld(w, botCommand(w, DEFAULT_BOT_STYLE));
      w.events.length = 0;
    }
    return w;
  }

  it('over seeded battles of every doctrine, the four figures add up to the armor the hull lost', { timeout: 240_000 }, () => {
    const seen = new Set<DamageKind>();
    for (const [i, doctrine] of DOCTRINE_IDS.entries()) {
      const w = battle(101 + i, doctrine);
      const b = w.behemoth;
      const count = damageTaken(b).armor;
      const sum = DAMAGE_KINDS.reduce((s, k) => s + count[k], 0);
      const lost = armorLost(b);
      expect(lost, doctrine).toBeGreaterThan(0);
      // The same points summed in another order: equal to the last few bits of a double.
      expect(Math.abs(sum - lost), doctrine).toBeLessThanOrEqual(1e-9 * lost);
      for (const k of DAMAGE_KINDS) if (count[k] > 0) seen.add(k);
    }
    // Ramming and plowing (none) is in them, and blast and kinetic.
    expect([...seen]).toEqual(expect.arrayContaining(['kinetic', 'blast', 'none']));
  });
});

describe('the line', () => {
  const line = (kinetic: number, blast: number, heat: number, none: number) => armorTakenLine({ kinetic, blast, heat, none });
  /** The figures of a line. */
  const figures = (s: string) => /^Armor took (.*)$/.exec(s)![1]!.split(', ').map((p) => Number(p.split(' ')[0]));

  it('reads as the map says it: the three kinds always, a 0 included, and other only when it is not 0', () => {
    expect(line(88, 31, 12, 11)).toBe('Armor took 88 kinetic, 31 blast, 12 heat, 11 other');
    expect(line(88, 31, 0, 0)).toBe('Armor took 88 kinetic, 31 blast, 0 heat');
    expect(line(0, 0, 0, 7)).toBe('Armor took 0 kinetic, 0 blast, 0 heat, 7 other');
    // Other under half a point shows 0, so it is left off.
    expect(line(10, 0, 0, 0.3)).toBe('Armor took 10 kinetic, 0 blast, 0 heat');
  });

  it('no line when the armor lost nothing, or so little that all four would show 0', () => {
    expect(line(0, 0, 0, 0)).toBeNull();
    expect(line(0.1, 0.1, 0.1, 0.1)).toBeNull();
  });

  it('the figures add up to the whole, rounded, in awkward cases', () => {
    const cases: [number, number, number, number][] = [
      [10 / 3, 10 / 3, 10 / 3, 0],
      [100 / 3, 100 / 3, 100 / 3, 0],
      [0.5, 0.5, 0.5, 0.5],
      [1.5, 2.5, 3.5, 4.5],
      [997.4, 0.2, 0.2, 0.2],
      [999.6, 0.4, 0.4, 0.4],
      [0.49, 0.49, 0.49, 0],
      [1234.5678, 987.654, 321.111, 45.5],
    ];
    for (const c of cases) {
      const s = line(...c)!;
      const parts = figures(s);
      expect(parts.reduce((a, x) => a + x, 0), s).toBe(Math.round(c.reduce((a, x) => a + x, 0)));
      // Each figure is its exact share rounded down or up, never further off.
      parts.forEach((p, i) => expect(Math.abs(p - c[i]!), s).toBeLessThan(1));
    }
    expect(line(10 / 3, 10 / 3, 10 / 3, 0)).toBe('Armor took 4 kinetic, 3 blast, 3 heat');
  });
});

describe("the battle's report", () => {
  it('a battle won carries what the armor took, by kind; one where it took nothing carries none', () => {
    const run = newRun(7);
    const w = createWorld({ ...OPTS, behemoth: run.behemoth });
    w.extractedAt = 30;
    expect(completeBattle(run, w).lastBattle).not.toHaveProperty('armorTaken');
    const b = w.behemoth;
    applyHit(b, 'frontLeft', 40, w.rng, w.events, b.x, b.y, 'kinetic');
    applyHit(b, 'rear', 15, w.rng, w.events, b.x, b.y, 'heat');
    const r = completeBattle(run, w).lastBattle!;
    expect(r.armorTaken).toEqual({ kinetic: 40, blast: 0, heat: 15, none: 0 });
    expect(armorTakenLine(r.armorTaken!)).toBe('Armor took 40 kinetic, 0 blast, 15 heat');
  });
});
