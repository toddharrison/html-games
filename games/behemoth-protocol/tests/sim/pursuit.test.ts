import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { MaterialId } from '../../src/content/terrain';
import { MODES } from '../../src/content/modes';
import { WEAPONS, type ShellSpec } from '../../src/content/weapons';
import { CAMERA, PURSUIT, TERRAIN_GEN } from '../../src/content/tuning';
import { damageTreads, hitched, IDLE_COMMAND, speedLimits, towedFootprint, type PlayerCommand } from '../../src/sim/behemoth';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { fireKey, splashFuel } from '../../src/sim/fire';
import { spawnPool } from '../../src/sim/pools';
import { spillOil } from '../../src/sim/spills';
import type { SimEvent } from '../../src/sim/events';
import { destroyMonolith, pursuitLead, type MonolithState } from '../../src/sim/monolith';
import { objectiveBonus } from '../../src/sim/objective';
import { completeBattle, enterMapNode, newRun } from '../../src/sim/run';
import { createWorld, START_X, stepWorld, threatBehind, type World, type WorldOptions } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const TS = TERRAIN_GEN.tileSize;
const HULLS = Object.keys(CHASSIS) as ChassisId[];

interface Setup extends Partial<WorldOptions> {
  hull?: ChassisId;
  addons?: AddonId[];
  /** The Monolith's starting lead (world units) and pace share. */
  monolith?: { lead?: number; pace?: number };
  /** Units of plain open ground laid from behind the hull forward (0: the seed's own terrain). */
  open?: number;
}

/** A Pursuit on a quiet field (no posts, no waves), the hull holding its fire, on open ground. */
function pursuit({ hull = 'class2', addons = [], monolith, open = 1600, ...opts }: Setup = {}): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, hull, addons).behemoth, objective: { mode: 'pursuit', strength: 'normal', ...(monolith ? { monolith } : {}) }, ...opts });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.behemoth.autoEnabled.fill(false);
  if (open > 0) lay(w, 'ground', -200, open);
  return w;
}

/** Fills rows `r0` to `r1` (default: every row) from `dx0` to `dx1` past the hull's middle with `mat`. */
function lay(w: World, mat: MaterialId, dx0: number, dx1: number, r0 = 0, r1 = w.terrain.rows - 1): void {
  const x = w.behemoth.x;
  w.terrain.ensure(x + dx0, x + dx1);
  for (let col = Math.floor((x + dx0) / TS); col <= Math.floor((x + dx1) / TS); col++)
    for (let row = r0; row <= r1; row++) {
      const t = w.terrain.tile(col, row);
      if (!t) continue;
      t.mat = mat;
      t.state = 'intact';
      delete t.art;
    }
}

function run(w: World, seconds: number, cmd: Partial<PlayerCommand> = {}, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

const mono = (w: World): MonolithState => w.monolith!;
const lead = (w: World): number => pursuitLead(w)!;
const rear = (w: World): number => towedFootprint(w.behemoth).x0;
/** What the lead gains (+) or loses (-) over `seconds` of `cmd`. */
function gain(w: World, seconds: number, cmd: Partial<PlayerCommand> = {}): number {
  const before = lead(w);
  run(w, seconds, cmd);
  return lead(w) - before;
}
/** A hull nothing can hurt, for the tests that are about something else. */
function unbreakable(w: World): World {
  w.behemoth.invulnerable = true;
  return w;
}
/** Steps (surging) until the command post stands on the field, and returns it. */
function reachPost(w: World) {
  for (let i = 0; i < 60 * 120 && w.objective.command?.state === 'waiting'; i++) run(w, 1 / 60, { throttle: 1 });
  return w.enemies.find((e) => e.def.id === 'commandPost' && e.alive)!;
}

describe('the Monolith’s pace', () => {
  it('is a share of the cruise each of the six hulls enters with, between its cruise and its top speed', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      const lim = speedLimits(w.behemoth);
      expect(mono(w).pace, hull).toBeCloseTo(PURSUIT.pace * lim.cruise, 6);
      expect(mono(w).pace, hull).toBeGreaterThan(lim.cruise);
      expect(mono(w).pace, hull).toBeLessThan(lim.top);
      // The starting lead and the ceiling are in the hull's terms too: seconds of that cruise.
      expect(lead(w), hull).toBeCloseTo(PURSUIT.lead * lim.cruise, 6);
      expect(mono(w).ceiling, hull).toBeCloseTo(PURSUIT.ceiling * lim.cruise, 6);
    }
    // A faster hull is chased faster: the Skimmer's Monolith outpaces the Dreadnought's by their cruises' ratio or so.
    expect(mono(pursuit({ hull: 'skimmer' })).pace).toBeGreaterThan(mono(pursuit({ hull: 'dreadnought' })).pace * 1.5);
  });

  it('counts the drive’s wear and the load on entry', () => {
    const fresh = pursuit();
    const run0 = newRun(1);
    const worn = pursuit({ behemoth: { ...run0.behemoth, treads: run0.behemoth.treads * 0.4 } });
    expect(speedLimits(worn.behemoth).cruise).toBeLessThan(speedLimits(fresh.behemoth).cruise * 0.9);
    expect(mono(worn).pace).toBeCloseTo(PURSUIT.pace * speedLimits(worn.behemoth).cruise, 6);
    const loaded = pursuit({ addons: ['ramPlow', 'dorsalRing'] });
    expect(mono(loaded).pace).toBeLessThan(mono(fresh).pace);
    expect(mono(loaded).pace).toBeCloseTo(PURSUIT.pace * speedLimits(loaded.behemoth).cruise, 6);
  });

  it('a practice battle sets the starting lead and the pace share', () => {
    const w = pursuit({ monolith: { lead: 120, pace: 1.6 } });
    expect(lead(w)).toBeCloseTo(120, 6);
    expect(mono(w).pace).toBeCloseTo(1.6 * speedLimits(w.behemoth).cruise, 6);
    // A lead past the ceiling starts at the ceiling.
    expect(lead(pursuit({ monolith: { lead: 1e6 } }))).toBeCloseTo(mono(w).ceiling, 6);
  });

  it('drive damage during the battle leaves the pace alone, and costs lead', () => {
    const whole = pursuit({ monolith: { lead: 200 } });
    const hurt = pursuit({ monolith: { lead: 200 } });
    const pace = mono(hurt).pace;
    damageTreads(hurt.behemoth, 60, hurt.events);
    const lostWhole = gain(whole, 4);
    const lostHurt = gain(hurt, 4);
    expect(mono(hurt).pace).toBe(pace);
    expect(lostHurt).toBeLessThan(lostWhole - 10);
  });
});

describe('the lead', () => {
  it('is measured to the rearmost point: the trailer’s when one is in tow', () => {
    const w = pursuit({ addons: ['trailer'] });
    const t = hitched(w.behemoth)!;
    expect(rear(w)).toBeLessThan(w.behemoth.x - w.behemoth.chassis.length / 2 - t.def.length / 2);
    expect(lead(w)).toBeCloseTo(rear(w) - mono(w).x, 6);
    // No Monolith, no lead.
    expect(pursuitLead(createWorld(OPTS))).toBeNull();
  });

  it('is lost at cruise, faster braking, wading, or plowing, and won back by surging', () => {
    const at = () => pursuit({ monolith: { lead: 200 } });
    const cruising = at();
    const closing = mono(cruising).pace - speedLimits(cruising.behemoth).cruise;
    const cruise = gain(cruising, 4);
    expect(cruise).toBeCloseTo(-closing * 4, 0);

    expect(gain(at(), 4, { throttle: -1 })).toBeLessThan(cruise - 20);

    const river = at();
    lay(river, 'water', 60, 600);
    expect(gain(river, 4)).toBeLessThan(cruise - 20);

    const town = at();
    lay(town, 'building', 60, 600);
    expect(gain(town, 4)).toBeLessThan(cruise - 5);

    expect(gain(at(), 4, { throttle: 1 })).toBeGreaterThan(20);
  });

  it('has a ceiling: at it the Monolith keeps the hull’s pace', () => {
    const w = pursuit({ open: 3200 });
    const m = mono(w);
    run(w, 30, { throttle: 1 });
    expect(lead(w)).toBeCloseTo(m.ceiling, 6);
    const prow = m.x;
    const hull = rear(w);
    run(w, 3, { throttle: 1 });
    expect(lead(w)).toBeCloseTo(m.ceiling, 6);
    // Faster than its own pace: it's keeping the hull's.
    expect(m.x - prow).toBeCloseTo(rear(w) - hull, 6);
    expect(m.x - prow).toBeGreaterThan(m.pace * 3 * 1.1);
    // And it's lost again as soon as the hull only cruises.
    expect(gain(w, 8)).toBeLessThan(-10);
  }, 20_000);
});

describe('caught', () => {
  it('the prow holds at the hull’s rear and grinds: bites over seconds on the rear armor and the drive', () => {
    const w = pursuit({ monolith: { lead: 0 } });
    const b = w.behemoth;
    const armor = b.armor.rear.hp;
    const treads = b.treads.hp;
    const g = PURSUIT.grind;
    const first = run(w, 1 / 60);
    expect(mono(w).caught).toBe(true);
    expect(lead(w)).toBe(0);
    // One bite at contact, no more: nothing like the whole of it at once.
    expect(first.filter((e) => e.type === 'behemothHit')).toEqual([expect.objectContaining({ arc: 'rear', damage: g.damage * g.every })]);
    expect(armor - b.armor.rear.hp).toBeCloseTo(g.damage * g.every * (1 - g.drive), 6);
    const events = run(w, 4);
    expect(mono(w).caught).toBe(true);
    expect(mono(w).x).toBeCloseTo(rear(w), 6);
    const bites = events.filter((e) => e.type === 'behemothHit' && e.arc === 'rear').length;
    expect(bites).toBe(4 / g.every);
    expect(armor - b.armor.rear.hp).toBeCloseTo((bites + 1) * g.damage * g.every * (1 - g.drive), 4);
    expect(treads - b.treads.hp).toBeCloseTo((bites + 1) * g.damage * g.every * g.drive, 4);
    // The front is never touched.
    expect(b.armor.frontLeft.hp).toBe(b.armor.frontLeft.max);
    expect(b.destroyed).toBe(false);
  });

  it('a trailer in tow is what it reaches first: the hull behind it is untouched', () => {
    const w = pursuit({ addons: ['trailer'], monolith: { lead: 0 } });
    const b = w.behemoth;
    const t = hitched(b)!;
    const armor = t.armor.hp;
    const events = run(w, 4);
    expect(mono(w).caught).toBe(true);
    expect(events.some((e) => e.type === 'trailerHit')).toBe(true);
    expect(events.some((e) => e.type === 'behemothHit')).toBe(false);
    expect(t.armor.hp).toBeLessThan(armor - 30);
    expect(b.armor.rear.hp).toBe(b.armor.rear.max);
    expect(b.treads.hp).toBe(b.treads.max);
  });

  it('once the trailer is gone the grind is on the rear armor and the drive', () => {
    const w = pursuit({ addons: ['trailer'], monolith: { lead: 0 } });
    const b = w.behemoth;
    // Long enough to grind the trailer to a wreck (it goes up, and the rear takes its share) and go on to the hull.
    const events = run(w, 60);
    expect(events).toContainEqual(expect.objectContaining({ type: 'trailerLost', how: 'wrecked' }));
    expect(hitched(b)).toBeNull();
    expect(b.armor.rear.hp).toBe(0);
    expect(b.treads.hp).toBeLessThan(b.treads.max);
  }, 20_000);

  it('the shove carries a braking hull at the Monolith’s pace', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 0 } }));
    const b = w.behemoth;
    const pace = mono(w).pace;
    run(w, 1, { throttle: -1 });
    const from = b.x;
    run(w, 3, { throttle: -1 });
    expect(speedLimits(b).min).toBeLessThan(pace / 2);
    expect(b.x - from).toBeGreaterThan(pace * 3 * 0.99);
    expect(b.vx).toBeGreaterThan(pace * 0.99);
    expect(mono(w).caught).toBe(true);
  });

  it('getting the speed up gets away', () => {
    const w = pursuit({ monolith: { lead: 0 } });
    run(w, 1);
    expect(mono(w).caught).toBe(true);
    const armor = w.behemoth.armor.rear.hp;
    run(w, 0.5, { throttle: 1 });
    expect(mono(w).caught).toBe(false);
    const after = w.behemoth.armor.rear.hp;
    run(w, 3, { throttle: 1 });
    expect(lead(w)).toBeGreaterThan(20);
    // At most the bite that was already due as it pulled clear; none after.
    expect(armor - after).toBeLessThanOrEqual(PURSUIT.grind.damage * PURSUIT.grind.every);
    expect(w.behemoth.armor.rear.hp).toBe(after);
  });

  it('a hull that can no longer outrun it is worn down to Immobilized', () => {
    const w = pursuit({ monolith: { lead: 0 }, open: 3200 });
    const events = run(w, 40, { throttle: -1 });
    expect(events.some((e) => e.type === 'immobilized')).toBe(true);
  }, 20_000);
});

describe('what it rolls over is gone', () => {
  it('units behind the prow drop out with no kill and no salvage; buildings are razed and rock flattened', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 0 }, open: 0 }));
    const b = w.behemoth;
    lay(w, 'ground', -200, 600);
    // In the first rows only, off the hull's own track: only the Monolith can have flattened them.
    lay(w, 'building', 30, 60, 0, 3);
    lay(w, 'rock', 61, 76, 0, 3);
    const col = Math.floor((b.x + 45) / TS);
    const rock = Math.floor((b.x + 70) / TS);
    const row = 1;
    expect(w.terrain.obstacleAt(col, row)).not.toBe('none');
    expect(w.terrain.obstacleAt(rock, row)).toBe('immovable');
    b.y = w.terrain.height - 40;
    const tank = spawnEnemy(w, 'lightTank', mono(w).x - 5, 40);
    const ahead = spawnEnemy(w, 'gunEmplacement', b.x + 400, 40);
    const events = run(w, 6, { throttle: 1 });
    expect(tank.alive).toBe(false);
    expect(ahead.alive).toBe(true);
    expect(events.some((e) => e.type === 'enemyDestroyed')).toBe(false);
    expect(w.stats.kills).toBe(0);
    expect(w.stats.salvage).toBe(0);
    expect(mono(w).x).toBeGreaterThan((rock + 2) * TS);
    expect(w.terrain.tile(col, row)!.state).toBe('destroyed');
    expect(w.terrain.obstacleAt(rock, row)).toBe('none');
  });

  it('what burns or lies on the ground goes under with it: fire, smoke, plasma pools, oil', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 0 } }));
    const b = w.behemoth;
    b.y = w.terrain.height - 40;
    const plasma = WEAPONS.plasmaThrower.projectile as ShellSpec;
    // One lot the prow will pass in the first seconds, one far ahead of it; all off the hull's own track, and long-lived.
    const put = (dx: number) => {
      const col = Math.floor((b.x + dx) / TS);
      splashFuel(w, col, 2, 600);
      w.smoke.set(fireKey(col, 2), 600);
      spawnPool(w, b.x + dx, 100, plasma, { ...plasma.pool!, duration: 600, dps: 0, tileDps: 0 });
      spillOil(w, b.x + dx, 60, 12);
      return fireKey(col, 2);
    };
    const passed = b.x + 60;
    const near = put(60);
    const far = put(500);
    expect([w.fires.size, w.smoke.size, w.pools.length, w.spills.length]).toEqual([2, 2, 2, 2]);
    // Until the prow line has just passed the near lot: nothing of it is left behind the line.
    for (let i = 0; i < 60 * 10 && mono(w).x <= passed; i++) run(w, 1 / 60);
    expect(mono(w).x).toBeGreaterThan(passed);
    expect(w.fires.has(near)).toBe(false);
    expect(w.smoke.has(near)).toBe(false);
    expect(w.fires.has(far)).toBe(true);
    expect(w.smoke.has(far)).toBe(true);
    expect(w.pools.map((p) => p.x > mono(w).x)).toEqual([true]);
    expect(w.spills.map((p) => p.x > mono(w).x)).toEqual([true]);
  });
});

describe('the command post', () => {
  const short = { battleLength: 800 };

  it('has its place from the start: three quarters of the way, on dry open ground by the lane, the nearest defenders before it', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = createWorld({ ...OPTS, seed, objective: { mode: 'pursuit', strength: 'normal' } });
      const c = w.objective.command!;
      expect(c.state).toBe('waiting');
      expect(w.objective.total).toBe(1);
      const want = START_X + (w.exitX - START_X) * PURSUIT.post.at;
      expect(Math.abs(c.x - want)).toBeLessThanOrEqual(PURSUIT.post.search * TS);
      expect(Math.abs(c.y - w.terrain.laneY(c.x))).toBeLessThanOrEqual(6 * TS);
      expect(w.terrain.speedAt(c.x, c.y, 'tracked')).toBeGreaterThan(0);
      expect(['water', 'shallows']).not.toContain(w.terrain.tileAt(c.x, c.y)!.mat);
      // The garrison: a defenders' post stands just before it, and the posts are still in order.
      const xs = w.encounter.posts.map((p) => p.x);
      expect(xs).toContain(c.x - PURSUIT.post.garrison);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      // The same seed, the same post.
      expect(createWorld({ ...OPTS, seed, objective: { mode: 'pursuit', strength: 'normal' } }).objective.command).toEqual(c);
    }
  });

  it('is put on the field when the frame reaches it, and its garrison comes in with it', () => {
    const w = unbreakable(createWorld({ ...OPTS, ...short, objective: { mode: 'pursuit', strength: 'normal' } }));
    w.encounter.alert.next = 1e9;
    expect(w.enemies.some((e) => e.def.id === 'commandPost')).toBe(false);
    const post = reachPost(w);
    expect(post.objective).toBe(true);
    expect(w.objective.command).toMatchObject({ x: post.x, y: post.y, state: 'standing' });
    expect(w.enemies.filter((e) => e.alive && e !== post).length).toBeGreaterThan(0);
    expect(w.encounter.posts.some((p) => p.x === post.x - PURSUIT.post.garrison)).toBe(false);
  });

  it('destroyed: the Monolith stops and destroys itself, the bonus is paid, the lead ends, and the alert clock is cut', () => {
    const w = unbreakable(pursuit({ ...short, open: 0 }));
    const post = reachPost(w);
    const m = mono(w);
    const before = w.stats.salvage;
    w.encounter.alert.next = 0.5;
    w.encounter.alert.queue = 5;
    w.events.length = 0;
    destroyEnemy(w, post, 'shot');
    const prow = m.x;
    const events = [...w.events.splice(0), ...run(w, 3)];
    expect(events.filter((e) => e.type === 'monolithDestroyed')).toEqual([{ type: 'monolithDestroyed', x: prow, y: w.terrain.height / 2 }]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'destroyed', enemy: 'commandPost', done: true }));
    expect(m.alive).toBe(false);
    expect(m.caught).toBe(false);
    expect(m.x).toBe(prow);
    expect(pursuitLead(w)).toBeNull();
    expect(w.objective).toMatchObject({ total: 1, destroyed: 1, lost: 0, command: { state: 'destroyed' } });
    expect(objectiveBonus(w.objective)).toBe(MODES.pursuit.bonus);
    expect(w.stats.salvage - before).toBe(MODES.pursuit.bonus + post.def.salvage);
    expect(events).toContainEqual(expect.objectContaining({ type: 'salvage', amount: MODES.pursuit.bonus, source: 'objective' }));
    // As Decapitation's post: no wave after it, nothing queued, and the HUD's clock reads cut.
    expect(events.some((e) => e.type === 'alert')).toBe(false);
    expect(w.encounter.alert).toMatchObject({ cut: true, queue: 0 });
  });

  it('its blast takes the enemy units near the prow, and leaves the hull alone', () => {
    const w = pursuit({ monolith: { lead: 30 } });
    const b = w.behemoth;
    const near = spawnEnemy(w, 'gunEmplacement', mono(w).x + PURSUIT.blast - 10, 40);
    const far = spawnEnemy(w, 'gunEmplacement', mono(w).x + PURSUIT.blast + 40, 40);
    const armor = b.armor.rear.hp;
    destroyMonolith(w);
    expect(near.alive).toBe(false);
    expect(far.alive).toBe(true);
    expect(w.stats.kills).toBe(1);
    expect(b.armor.rear.hp).toBe(armor);
    expect(b.destroyed).toBe(false);
  });

  it('driven past: lost with no bonus, the Monolith follows, and extraction is an escape the report calls a miss', () => {
    const run0 = enterMapNode(newRun(3), { sector: 0, node: 0 });
    const w = unbreakable(pursuit({ ...short, open: 0 }));
    const c = w.objective.command!;
    // Wide of the post: the hull's own track would plow through it.
    w.behemoth.y = c.y < w.terrain.height / 2 ? w.terrain.height - 30 : 30;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 * 60 && w.extractedAt === null; i++) run(w, 1 / 60, { throttle: 1 }, events);
    expect(w.extractedAt).not.toBeNull();
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'lost', enemy: 'commandPost', done: true }));
    expect(w.objective).toMatchObject({ total: 1, destroyed: 0, lost: 1, command: { state: 'lost' } });
    expect(events.some((e) => e.type === 'monolithDestroyed')).toBe(false);
    expect(events.some((e) => e.type === 'salvage' && e.source === 'objective')).toBe(false);
    // Still alive and still behind him at the line, having come the whole way.
    const m = mono(w);
    expect(m.alive).toBe(true);
    expect(pursuitLead(w)).not.toBeNull();
    expect(m.x).toBeGreaterThan(c.x);
    expect(w.encounter.alert.cut).toBe(false);
    const won = completeBattle(run0, w);
    expect(won.lastBattle!.objective).toEqual({ mode: 'pursuit', destroyed: 0, total: 1, salvage: 0 });
    // And once the hull is out it comes no further.
    const prow = m.x;
    run(w, 1);
    expect(m.x).toBe(prow);
  });

  it('a won battle with the post destroyed reports it, and the bonus it paid', () => {
    const run0 = enterMapNode(newRun(3), { sector: 0, node: 0 });
    const w = unbreakable(pursuit({ ...short, open: 0 }));
    destroyEnemy(w, reachPost(w), 'shot');
    w.extractedAt = w.time;
    expect(completeBattle(run0, w).lastBattle!.objective).toEqual({ mode: 'pursuit', destroyed: 1, total: 1, salvage: MODES.pursuit.bonus });
  });
});

describe('the opening', () => {
  it('has the prow just inside the frame’s foot on every hull, and a hull that only cruises has about 5 s', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      expect(mono(w).x - w.frame.left, hull).toBeCloseTo(PURSUIT.frame.open, 6);
      let t = 0;
      for (; !mono(w).caught && t < 10; t += 1 / 60) {
        run(w, 1 / 60);
        // In the frame all the way in.
        expect(mono(w).x - w.frame.left, hull).toBeGreaterThanOrEqual(PURSUIT.frame.open);
      }
      expect(t, hull).toBeGreaterThan(4.5);
      expect(t, hull).toBeLessThan(5.5);
    }
  });

  it('with a trailer in tow the prow opens in the same place, behind the trailer', () => {
    const w = pursuit({ addons: ['trailer'] });
    expect(mono(w).x - w.frame.left).toBeCloseTo(PURSUIT.frame.open, 6);
    expect(lead(w)).toBeCloseTo(PURSUIT.lead * speedLimits(w.behemoth).cruise, 6);
  });

  it('a practice battle’s far-off prow leaves the frame where any battle’s begins', () => {
    const far = pursuit({ monolith: { lead: 200 } });
    const alone = createWorld({ ...OPTS, behemoth: newRun(1).behemoth });
    expect(far.frame.left).toBe(alone.frame.left);
    expect(far.frame.anchorNow).toBe(CAMERA.anchor);
    expect(mono(far).near).toBe(false);
  });
});

describe('the frame', () => {
  it('takes no notice of a Monolith well out of it: it sits exactly where it would with none', () => {
    // At the ceiling, and surging, so it stays there.
    const chased = pursuit({ monolith: { lead: 1e9 } });
    const alone = createWorld({ ...OPTS, behemoth: newRun(1).behemoth });
    alone.encounter.posts = [];
    alone.encounter.alert.next = 1e9;
    alone.behemoth.autoEnabled.fill(false);
    lay(alone, 'ground', -200, 1600);
    for (let i = 0; i < 60 * 6; i++) {
      run(chased, 1 / 60, { throttle: 1 });
      run(alone, 1 / 60, { throttle: 1 });
      expect(threatBehind(chased)).toBe(false);
      expect(chased.frame.left).toBe(alone.frame.left);
      expect(chased.frame.anchorNow).toBe(CAMERA.anchor);
    }
    expect(chased.behemoth.x).toBe(alone.behemoth.x);
  });

  it('gives the rear its room while the prow is in it: a caught machine has the prow plainly in view, trailer or none', () => {
    for (const addons of [[], ['trailer']] as AddonId[][]) {
      const w = unbreakable(pursuit({ addons, monolith: { lead: 0 } }));
      run(w, 6);
      expect(mono(w).caught).toBe(true);
      expect(threatBehind(w)).toBe(true);
      expect(w.frame.anchorNow).toBe(CAMERA.rearAnchor);
      // A quarter of the frame and more is prow (with the frame left alone it was 57 units, and 15 with a trailer).
      expect(mono(w).x - w.frame.left, addons.join()).toBeGreaterThan(OPTS.frameWidth * 0.25);
    }
  });

  it('never scrolls backward for it: closing from far off it comes into the frame once, and pulled away from it leaves once', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 1e9 }, open: 3000 }));
    const m = mono(w);
    let flips = 0;
    const watch = (seconds: number, cmd: Partial<PlayerCommand>, done: () => boolean): void => {
      for (let i = 0; i < seconds * 60 && !done(); i++) {
        const left = w.frame.left;
        const was = m.near;
        run(w, 1 / 60, cmd);
        expect(w.frame.left).toBeGreaterThanOrEqual(left);
        if (m.near !== was) flips++;
      }
    };
    // Cruising from the ceiling until it's caught: in once.
    watch(40, {}, () => m.caught);
    expect(m.caught).toBe(true);
    expect([flips, m.near]).toEqual([1, true]);
    // Surging until it's well behind: out once, and the frame back where it rests with nothing behind.
    watch(20, { throttle: 1 }, () => false);
    expect([flips, m.near]).toEqual([2, false]);
    expect(w.frame.anchorNow).toBe(CAMERA.anchor);
  });

  it('has two edges, so a prow hovering at the foot doesn’t flick it', () => {
    const w = pursuit({ monolith: { lead: 1e9 } });
    const m = mono(w);
    /** Half a minute with the prow held `under` the frame's foot, give or take a few units each step: how often `near` changed. */
    const hover = (under: number): number => {
      let flips = 0;
      for (let i = 0; i < 60 * 30; i++) {
        const was = m.near;
        m.x = w.frame.left - under + (i % 2 ? 4 : -4);
        run(w, 1 / 60);
        if (m.near !== was) flips++;
      }
      return flips;
    };
    expect(m.near).toBe(false);
    expect(hover(PURSUIT.frame.near)).toBe(1);
    expect(m.near).toBe(true);
    expect(hover(PURSUIT.frame.far)).toBe(1);
    expect(m.near).toBe(false);
  });
});

describe('Immobilized in a Pursuit', () => {
  it('while the Monolith lives there is no last stand: it rolls over the hull and the reactor’s detonation ends it', () => {
    const w = pursuit({ monolith: { lead: 150 } });
    const b = w.behemoth;
    run(w, 1);
    damageTreads(b, Infinity, w.events);
    const bystander = spawnEnemy(w, 'gunEmplacement', b.x + 60, b.y + 50);
    const events: SimEvent[] = [];
    let left = w.frame.left;
    for (let i = 0; i < 60 * 30 && !b.destroyed; i++) {
      run(w, 1 / 60, {}, events);
      expect(w.lastStand).toBeNull();
      // The frame holds: it never scrolls back to centre the hull.
      expect(w.frame.left).toBeGreaterThanOrEqual(left);
      left = w.frame.left;
    }
    expect(b.destroyed).toBe(true);
    const types = events.map((e) => e.type);
    expect(types).toContain('immobilized');
    expect(types).not.toContain('lastStand');
    expect(types).not.toContain('wave');
    // The prow reached the hull's middle, the reactor went under it, and its own fuse and blast followed.
    expect(mono(w).x).toBeCloseTo(b.x, 6);
    expect(events).toContainEqual({ type: 'componentDestroyed', component: 'reactor' });
    expect(types.indexOf('reactorCritical')).toBeGreaterThan(types.indexOf('immobilized'));
    expect(types.indexOf('detonation')).toBeGreaterThan(types.indexOf('reactorCritical'));
    // Its kills are counted as any final blast's are.
    expect(bystander.alive).toBe(false);
    expect(w.stats.blastKills).toBeGreaterThanOrEqual(1);
  });

  it('with the Monolith dead it is the ordinary last stand', () => {
    const w = pursuit({ monolith: { lead: 150 } });
    run(w, 1);
    destroyMonolith(w);
    damageTreads(w.behemoth, Infinity, w.events);
    const events = run(w, 2);
    expect(w.lastStand).not.toBeNull();
    expect(events.some((e) => e.type === 'lastStand')).toBe(true);
    expect(w.behemoth.destroyed).toBe(false);
  });

  it('the last stand begins when the Monolith dies over a hull already stopped', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 300 } }));
    run(w, 1);
    w.behemoth.immobilized = true;
    run(w, 1);
    expect(w.lastStand).toBeNull();
    destroyMonolith(w);
    run(w, 1 / 60);
    expect(w.lastStand).not.toBeNull();
  });
});

describe('determinism', () => {
  /** A whole Pursuit as fought (defenders, waves, the seed's own ground), the hull weaving and firing. */
  function fought(seed: number): string {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed).behemoth, objective: { mode: 'pursuit', strength: 'normal' } });
    for (let i = 0; i < 60 * 45; i++) {
      const t = Math.floor(i / 90);
      stepWorld(w, { ...IDLE_COMMAND, throttle: ([1, 0, 1, -1] as const)[t % 4]!, steer: ([0, 1, 0, -1] as const)[t % 4]!, aimX: w.behemoth.x + 150, aimY: w.behemoth.y, fireMain: true, fireSecondary: true });
      w.events.length = 0;
    }
    const b = w.behemoth;
    const m = mono(w);
    return JSON.stringify({
      hull: [b.x, b.y, b.vx, b.treads.hp, b.armor.rear.hp, b.reactor.hp],
      monolith: [m.x, m.pace, m.alive, m.caught, m.grindIn, m.flat, m.rng.state],
      lead: pursuitLead(w),
      rng: w.rng.state,
      enemies: w.enemies.map((e) => [e.id, e.def.id, e.x, e.y, e.hp]),
      stats: w.stats,
    });
  }

  it('the same seed gives the same battle', () => {
    expect(fought(7)).toBe(fought(7));
    expect(fought(7)).not.toBe(fought(8));
  }, 30_000);
});
