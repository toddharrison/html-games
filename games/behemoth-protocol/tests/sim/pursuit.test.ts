import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { MaterialId } from '../../src/content/terrain';
import { MODES } from '../../src/content/modes';
import { WEAPONS, type ShellSpec } from '../../src/content/weapons';
import { CAMERA, OBJECTIVE, PURSUIT, TERRAIN_GEN } from '../../src/content/tuning';
import { damageTreads, hitched, hullWidth, IDLE_COMMAND, speedLimits, towedFootprint, type PlayerCommand } from '../../src/sim/behemoth';
import { ENEMIES } from '../../src/content/enemies';
import { devMonolith } from '../../src/sim/dev';
import { entryPoint } from '../../src/sim/spawner';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { fireKey, splashFuel } from '../../src/sim/fire';
import { spawnPool } from '../../src/sim/pools';
import { spillOil } from '../../src/sim/spills';
import type { SimEvent } from '../../src/sim/events';
import { bayMouths, clearTime, destroyMonolith, pursuitLead, type MonolithSetup, type MonolithState } from '../../src/sim/monolith';
import { isCommandPost, objectiveBonus, pullOut } from '../../src/sim/objective';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { completeBattle, enterMapNode, mobileCommand, newRun, type RunState } from '../../src/sim/run';
import { objectiveNode } from '../../src/sim/sectorMap';
import { RUN_SAVE_VERSION } from '../../src/save/runSave';
import type { Enemy } from '../../src/sim/entities';
import { createWorld, START_X, stepWorld, threatBehind, type World, type WorldOptions } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const TS = TERRAIN_GEN.tileSize;
const HULLS = Object.keys(CHASSIS) as ChassisId[];

interface Setup extends Partial<WorldOptions> {
  hull?: ChassisId;
  addons?: AddonId[];
  /** The Monolith's starting lead (world units) and pace share, and the seconds between its volleys, its bays' releases, and its rockets (all off unless given). */
  monolith?: MonolithSetup;
  /** Units of plain open ground laid from behind the hull forward (0: the seed's own terrain). */
  open?: number;
  /** `false`: the static command post (practice, `?post=static`); missing, a Pursuit's own, the mobile one. */
  mobile?: false;
}

/** A Pursuit on a quiet field (no posts, no waves, and the Monolith's batteries, bays, and rockets off unless asked for), the hull holding its fire, on open ground. */
function pursuit({ hull = 'class2', addons = [], monolith, open = 1600, mobile, ...opts }: Setup = {}): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, hull, addons).behemoth, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0, ...monolith }, ...(mobile === false ? { mobile } : {}) }, ...opts });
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
/** Steps (surging) until the command post stands on the field, and returns it (either kind). */
function reachPost(w: World) {
  for (let i = 0; i < 60 * 120 && w.objective.command?.state === 'waiting'; i++) run(w, 1 / 60, { throttle: 1 });
  return w.enemies.find((e) => e.objective && isCommandPost(e.def.id) && e.alive)!;
}

describe('the Monolith’s pace', () => {
  it('is a share of the cruise each of the six hulls enters with, between its cruise and its top speed', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      const lim = speedLimits(w.behemoth);
      expect(mono(w).pace, hull).toBeCloseTo(PURSUIT.pace * lim.cruise, 6);
      expect(mono(w).pace, hull).toBeGreaterThan(lim.cruise);
      expect(mono(w).pace, hull).toBeLessThan(lim.top);
      // The lead its entrance ends at and the ceiling are in the hull's terms too: seconds of that cruise.
      expect(mono(w).enter!.to, hull).toBeCloseTo(PURSUIT.lead * lim.cruise, 6);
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
    damageTreads(hurt.behemoth, 60, hurt.events, 'none');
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
    // Overtaken, not rolling out of a bay (a unit that starts under the prow is: "its bays").
    const tank = spawnEnemy(w, 'lightTank', b.x + 300, 40);
    tank.x = mono(w).x - 5;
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
      // The same seed, the same post; the mobile one, parked, and the static one in the same place (practice).
      expect(createWorld({ ...OPTS, seed, objective: { mode: 'pursuit', strength: 'normal' } }).objective.command).toEqual(c);
      expect(c.mobile).toEqual({ state: 'parked' });
      const fixed = createWorld({ ...OPTS, seed, objective: { mode: 'pursuit', strength: 'normal', mobile: false } });
      expect(fixed.objective.command).toEqual({ x: c.x, y: c.y, state: 'waiting' });
      expect(fixed.encounter.posts).toEqual(w.encounter.posts);
    }
  });

  it('is put on the field when the frame reaches it, and its garrison comes in with it', () => {
    const w = unbreakable(createWorld({ ...OPTS, ...short, objective: { mode: 'pursuit', strength: 'normal' } }));
    w.encounter.alert.next = 1e9;
    expect(w.enemies.some((e) => isCommandPost(e.def.id))).toBe(false);
    const post = reachPost(w);
    expect(post.def.id).toBe('mobilePost');
    expect(post.objective).toBe(true);
    expect(w.objective.command).toMatchObject({ x: post.x, y: post.y, state: 'standing' });
    expect(w.enemies.filter((e) => e.alive && e !== post).length).toBeGreaterThan(0);
    expect(w.encounter.posts.some((p) => p.x === post.x - PURSUIT.post.garrison)).toBe(false);
  });

  it('destroyed: the Monolith stops and destroys itself, the bonus is paid, the lead ends, and the alert clock is cut', () => {
    const w = unbreakable(pursuit({ ...short, open: 0, mobile: false }));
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
    const w = unbreakable(pursuit({ ...short, open: 0, mobile: false }));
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
    const w = unbreakable(pursuit({ ...short, open: 0, mobile: false }));
    destroyEnemy(w, reachPost(w), 'shot');
    w.extractedAt = w.time;
    expect(completeBattle(run0, w).lastBattle!.objective).toEqual({ mode: 'pursuit', destroyed: 1, total: 1, salvage: MODES.pursuit.bonus });
  });
});

describe('the mobile command post in a Pursuit (Dec 22)', () => {
  // The user (Dec 22, 2026): "one more thing, the monolity command base should always be mobile".
  const short = { battleLength: 800 };
  const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

  /** The run at Decapitation's last objective, the Monolith's battle, on the map. */
  function finale(seed: number): RunState {
    const run = newRun(seed, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);
    const at = { sector: 2, node: objectiveNode(run.map, 2)!.id };
    return { ...run, at, path: [at], next: 'battle' };
  }

  /** Steps until the post pulls out (or `seconds` pass), holding `cmd`; returns the hull's nose and the post's x when it did, or null. */
  function untilRunning(w: World, post: Enemy, seconds: number, cmd: Partial<PlayerCommand> = {}): { nose: number; x: number } | null {
    for (let i = 0; i < seconds * 60; i++) {
      run(w, 1 / 60, cmd);
      if (post.ai.running) return { nose: w.behemoth.x + w.behemoth.chassis.length / 2, x: post.x };
    }
    return null;
  }

  it('is the post on every path to a Pursuit, for every seed: the map’s finale, ?mode=pursuit, and a bare Pursuit; ?post=static stands the old one', { timeout: 30_000 }, () => {
    for (const seed of SEEDS) {
      const fin = finale(seed);
      const intel = objectiveNode(fin.map, 2)!.battle!;
      expect(intel.mode).toBe('pursuit');
      expect(mobileCommand('decapitation', intel), `seed ${seed}`).toBe(true);
      const paths = [
        createWorld(battleWorldOptions(fin, OPTS.frameWidth, OPTS.fieldRows)),
        createWorld(battleWorldOptions(newRun(seed), OPTS.frameWidth, OPTS.fieldRows, { mode: 'pursuit' })),
        createWorld(battleWorldOptions(newRun(seed), OPTS.frameWidth, OPTS.fieldRows, { mode: 'pursuit', post: 'mobile' })),
        createWorld({ ...OPTS, seed, objective: { mode: 'pursuit', strength: 'normal' } }),
      ];
      for (const w of paths) expect(w.objective.command, `seed ${seed}`).toMatchObject({ state: 'waiting', mobile: { state: 'parked' } });
      const fixed = [
        createWorld(battleWorldOptions(fin, OPTS.frameWidth, OPTS.fieldRows, { post: 'static' })),
        createWorld(battleWorldOptions(newRun(seed), OPTS.frameWidth, OPTS.fieldRows, { mode: 'pursuit', post: 'static' })),
      ];
      fixed.forEach((w, i) => {
        // The static one, in the same place either way.
        const { x, y } = paths[i]!.objective.command!;
        expect(w.objective.command, `seed ${seed}`).toEqual({ x, y, state: 'waiting' });
      });
    }
    // The run save is untouched: nothing new is drawn or kept.
    expect(RUN_SAVE_VERSION).toBe(18);
  });

  it('waits where the static post would stand, behind the same garrison, known from the start, and is parked when the frame reaches it', () => {
    const w = unbreakable(createWorld({ ...OPTS, ...short, objective: { mode: 'pursuit', strength: 'normal' } }));
    w.encounter.alert.next = 1e9;
    const c = w.objective.command!;
    const fixed = createWorld({ ...OPTS, ...short, objective: { mode: 'pursuit', strength: 'normal', mobile: false } }).objective.command!;
    expect({ x: c.x, y: c.y }).toEqual({ x: fixed.x, y: fixed.y });
    expect(w.encounter.posts.map((p) => p.x)).toContain(c.x - PURSUIT.post.garrison);
    for (let i = 0; i < 60 * 60 && c.state === 'waiting'; i++) run(w, 1 / 60);
    const post = w.enemies.find((e) => e.def.id === 'mobilePost')!;
    expect(post).toMatchObject({ objective: true, x: c.x, y: c.y, vx: 0 });
    expect(post.ai.running).toBeFalsy();
    expect(c).toMatchObject({ state: 'standing', mobile: { state: 'parked' } });
  });

  it('pulls out on sight of the hull, called, and runs up the field slower than its cruise', () => {
    const w = unbreakable(pursuit({ ...short }));
    const c = w.objective.command!;
    w.behemoth.y = c.y;
    const post = reachPost(w);
    const events: SimEvent[] = [];
    const at = untilRunning(w, post, 60);
    expect(at).not.toBeNull();
    expect(c.mobile!.state).toBe('running');
    // In its sight (220), and well before the hull drew level.
    expect(Math.hypot(w.behemoth.x - post.x, w.behemoth.y - post.y)).toBeLessThanOrEqual(220);
    expect(at!.x - at!.nose).toBeGreaterThan(100);
    run(w, 1 / 60, {}, events);
    const from = post.x;
    run(w, 10, { throttle: -1 }, events);
    expect(post.x - from).toBeGreaterThan(100);
    expect(post.x - from).toBeLessThanOrEqual(0.8 * w.behemoth.chassis.speed.cruise * 10 + 1);
  });

  it('a post that never sees the hull pulls out as the hull draws level with it: wide of its sight, and by night', () => {
    // Wide of it: across the field, further than it can see.
    const wide = unbreakable(pursuit({ ...short }));
    const c = wide.objective.command!;
    c.y = 24;
    wide.behemoth.y = wide.terrain.height - 24;
    expect(wide.behemoth.y - c.y).toBeGreaterThan(220);
    const post = reachPost(wide);
    const at = untilRunning(wide, post, 60);
    expect(at).not.toBeNull();
    expect(at!.nose).toBeGreaterThanOrEqual(at!.x);
    expect(at!.nose - at!.x).toBeLessThan(2);
    // By night, in the hull's own lane, holding its fire: no later than level.
    const night = unbreakable(pursuit({ ...short, condition: 'night' }));
    night.behemoth.y = night.objective.command!.y;
    const dark = reachPost(night);
    const seen = untilRunning(night, dark, 60);
    expect(seen).not.toBeNull();
    expect(seen!.nose).toBeLessThanOrEqual(seen!.x + 1);
  });

  it('killed by gunfire: the objective is taken and the Monolith destroys itself in the same step', () => {
    const w = unbreakable(pursuit({ ...short, open: 0 }));
    const post = reachPost(w);
    pullOut(w, post);
    run(w, 2);
    const before = w.stats.salvage;
    w.events.length = 0;
    destroyEnemy(w, post, 'shot');
    const events = w.events.splice(0);
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'destroyed', enemy: 'mobilePost', done: true }));
    expect(events.some((e) => e.type === 'monolithDestroyed')).toBe(true);
    expect(mono(w).alive).toBe(false);
    expect(w.objective).toMatchObject({ total: 1, destroyed: 1, lost: 0, command: { state: 'destroyed', mobile: { state: 'running' } } });
    expect(w.stats.salvage - before).toBe(MODES.pursuit.bonus + post.def.salvage);
    expect(w.encounter.alert).toMatchObject({ cut: true, queue: 0 });
  });

  it('killed by a ram: the same', () => {
    const w = unbreakable(pursuit({ ...short }));
    const b = w.behemoth;
    const post = reachPost(w);
    pullOut(w, post);
    // Its last few points, just ahead of the nose on the hull's line.
    post.hp = 40;
    post.x = b.x + b.chassis.length / 2 + post.def.radius + 4;
    post.y = b.y;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 * 10 && post.alive; i++) run(w, 1 / 60, { throttle: 1 }, events);
    expect(post.alive).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'enemyDestroyed', enemy: 'mobilePost' }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'destroyed', enemy: 'mobilePost' }));
    expect(events.some((e) => e.type === 'monolithDestroyed')).toBe(true);
    expect(mono(w).alive).toBe(false);
  });

  it('over the extraction line first: missed, escaped, and the Monolith follows the hull to the line', () => {
    const w = unbreakable(pursuit({ ...short, open: 0 }));
    const post = reachPost(w);
    pullOut(w, post);
    post.x = w.exitX + OBJECTIVE.escapeBeyond + 1;
    const events: SimEvent[] = [];
    run(w, 1 / 60, {}, events);
    expect(post.alive).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'lost', enemy: 'mobilePost', done: true }));
    expect(w.objective).toMatchObject({ destroyed: 0, lost: 1, command: { state: 'lost', mobile: { state: 'escaped' } } });
    for (let i = 0; i < 60 * 60 && w.extractedAt === null; i++) run(w, 1 / 60, { throttle: 1 }, events);
    expect(w.extractedAt).not.toBeNull();
    expect(mono(w).alive).toBe(true);
    expect(pursuitLead(w)).not.toBeNull();
    expect(events.some((e) => e.type === 'monolithDestroyed')).toBe(false);
  });

  it('passed by and gone under the prow: missed, not escaped', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 0 } }));
    const e = spawnEnemy(w, 'mobilePost', w.behemoth.x, 30);
    e.objective = true;
    w.objective.command = { x: e.x, y: e.y, state: 'standing', mobile: { state: 'running' } };
    e.ai.running = true;
    e.x = mono(w).x - 2;
    const events = run(w, 1 / 60);
    expect(e.alive).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'lost', enemy: 'mobilePost' }));
    expect(w.objective.command).toMatchObject({ state: 'lost', mobile: { state: 'running' } });
    expect(mono(w).alive).toBe(true);
  });
});

describe('the opening', () => {
  it('begins out of sight under the frame’s foot on every hull, runs up into view, and from there a hull that only cruises has about 4 s', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      const alone = createWorld({ ...OPTS, behemoth: newRun(1, hull).behemoth });
      // The frame is any battle's, and the prow is under its foot.
      expect(w.frame.left, hull).toBe(alone.frame.left);
      expect(mono(w).x - w.frame.left, hull).toBeLessThan(-PURSUIT.frame.far);
      const to = mono(w).enter!.to;
      expect(lead(w), hull).toBeCloseTo(PURSUIT.enter.lead * speedLimits(w.behemoth).cruise, 6);
      expect(lead(w), hull).toBeGreaterThan(to);
      // It closes all the way in, and the frame makes room for it from the first step.
      let t = 0;
      for (let was = lead(w); mono(w).enter; t += 1 / 60) {
        run(w, 1 / 60);
        expect(mono(w).near, hull).toBe(true);
        expect(lead(w), hull).toBeLessThanOrEqual(was + 1e-6);
        was = lead(w);
      }
      expect(t, hull).toBeCloseTo(PURSUIT.enter.over, 1);
      // In: at the opening lead (its own pace takes over a little before the run-up's last, slowest part), its prow inside the frame's foot.
      expect(lead(w), hull).toBeLessThanOrEqual(to + 1e-6);
      expect(lead(w), hull).toBeGreaterThan(to * 0.9);
      expect(mono(w).x - w.frame.left, hull).toBeGreaterThanOrEqual(PURSUIT.frame.open);
      for (; !mono(w).caught && t < 12; t += 1 / 60) run(w, 1 / 60);
      // The opening lead at the rate a cruising hull loses it: about 4.3 s at a pace of 1.35 (5 s at 1.3).
      const grace = PURSUIT.lead / (PURSUIT.pace - 1);
      expect(t, hull).toBeGreaterThan(PURSUIT.enter.over + grace - 0.5);
      expect(t, hull).toBeLessThan(PURSUIT.enter.over + grace + 0.5);
    }
  });

  it('runs up whatever the hull does, then falls back to its own pace', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      const m = mono(w);
      const to = m.enter!.to;
      // Flat out from the first step: it still arrives, faster than its pace could bring it.
      const x0 = m.x;
      run(w, PURSUIT.enter.over + 1 / 60, { throttle: 1 });
      expect(m.enter, hull).toBeNull();
      expect(lead(w), hull).toBeLessThanOrEqual(to + 1);
      expect((m.x - x0) / PURSUIT.enter.over, hull).toBeGreaterThan(m.pace);
      // From here it is its pace and no more: a surging hull pulls away.
      const x1 = m.x;
      const before = lead(w);
      run(w, 2, { throttle: 1 });
      expect((m.x - x1) / 2, hull).toBeCloseTo(m.pace, 3);
      expect(lead(w), hull).toBeGreaterThan(before);
    }
  });

  it('with a trailer in tow it runs up to the same lead, behind the trailer', () => {
    const w = pursuit({ addons: ['trailer'] });
    expect(mono(w).x - w.frame.left).toBeLessThan(-PURSUIT.frame.far);
    expect(lead(w)).toBeCloseTo(PURSUIT.enter.lead * speedLimits(w.behemoth).cruise, 6);
    run(w, PURSUIT.enter.over + 1 / 60);
    expect(hitched(w.behemoth)).toBeTruthy();
    const to = PURSUIT.lead * speedLimits(w.behemoth).cruise;
    expect(lead(w)).toBeLessThanOrEqual(to + 1e-6);
    expect(lead(w)).toBeGreaterThan(to * 0.9);
  });

  it('a practice battle given its own lead opens there, with no entrance', () => {
    const w = pursuit({ monolith: { lead: 54 } });
    expect(mono(w).enter).toBeNull();
    expect(lead(w)).toBeCloseTo(54, 6);
    // Close enough to show: the frame opens on it.
    expect(mono(w).x - w.frame.left).toBeCloseTo(PURSUIT.frame.open, 6);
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
    damageTreads(b, Infinity, w.events, 'none');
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
    damageTreads(w.behemoth, Infinity, w.events, 'none');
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

describe('its batteries', () => {
  const B = PURSUIT.battery;
  const shells = (events: SimEvent[]) => events.filter((e) => e.type === 'fire' && e.weapon === 'monolithShells');
  /** A Pursuit with the batteries on (a volley every `every` s, the first as the battle opens) and the bays off, the prow well back. */
  const shelled = (setup: Setup = {}, every = 1000) => {
    const w = pursuit({ ...setup, monolith: { lead: 250, battery: every, ...setup.monolith } });
    mono(w).volleyIn = 0;
    return w;
  };

  it('the warning is each hull’s own: the time it needs to slide clear of a mark, and never under the least', () => {
    for (const hull of HULLS) {
      const w = pursuit({ hull });
      expect(mono(w).warning, hull).toBeCloseTo(Math.max(B.least, clearTime(w.behemoth, B.radius) * B.margin), 6);
      expect(mono(w).warning, hull).toBeGreaterThanOrEqual(B.least);
    }
    // The slowest hull to turn is warned longest.
    const of = (hull: ChassisId) => mono(pursuit({ hull })).warning;
    for (const hull of HULLS) if (hull !== 'dreadnought') expect(of('dreadnought'), hull).toBeGreaterThan(of(hull));
  });

  it('a volley marks the ground where the hull is headed and shells each mark, a warning later', () => {
    const w = shelled();
    const b = w.behemoth;
    const at = { x: b.x, y: b.y, vx: b.vx };
    const events = run(w, 1 / 60);
    expect(w.barrages).toHaveLength(B.marks);
    const [first, second] = w.barrages;
    const m = mono(w);
    // The first: on its course, where it will be as the middle of the volley lands.
    expect(first!.y).toBeCloseTo(at.y, 0);
    expect(first!.x).toBeCloseTo(at.x + at.vx * (m.warning + ((B.rounds - 1) * B.interval) / 2), -1);
    expect(first!.lands - first!.from).toBeCloseTo(m.warning, 6);
    // The second: beside it, a gap between their edges.
    expect(Math.abs(second!.y - first!.y)).toBeCloseTo(2 * B.radius + B.gap, 6);
    expect(events.filter((e) => e.type === 'barrage')).toHaveLength(B.marks);
    // Its rounds: `rounds` to a mark, each bound for somewhere inside one.
    run(w, (B.rounds - 1) * B.interval + 0.1, {}, events);
    expect(shells(events)).toHaveLength(B.marks * B.rounds);
    const inAir = w.projectiles.filter((p) => p.weapon.id === 'monolithShells');
    expect(inAir).toHaveLength(B.marks * B.rounds);
    for (const p of inAir) expect(w.barrages.some((z) => Math.hypot(p.tx - z.x, p.ty - z.y) <= z.radius + 1e-6)).toBe(true);
    // They come from behind the prow.
    for (const e of shells(events)) expect((e as Extract<SimEvent, { type: 'fire' }>).x).toBeLessThan(m.x);
    // And the marks are gone once the last has landed.
    run(w, m.warning + 0.5);
    expect(w.barrages).toHaveLength(0);
    expect(w.projectiles.some((p) => p.weapon.id === 'monolithShells')).toBe(false);
  });

  it('a hull that holds its course is hit; one that turns aside as the mark shows is clear before the first round, on every hull', () => {
    const struck = shelled();
    const armor = () => Object.values(struck.behemoth.armor).reduce((s, a) => s + a.hp, 0);
    const before = armor();
    run(struck, mono(struck).warning + 2);
    expect(armor()).toBeLessThan(before);

    for (const hull of HULLS) {
      const w = shelled({ hull });
      run(w, 1 / 60);
      const [first, second] = w.barrages;
      // Away from the second mark, hard over, from the frame the marks show.
      const steer = second!.y > first!.y ? -1 : 1;
      run(w, first!.lands - w.time, { steer });
      expect(Math.abs(w.behemoth.y - first!.y), hull).toBeGreaterThan(B.radius + hullWidth(w.behemoth) / 2);
    }
  });

  it('never boxes a hull against the field’s edge: the other marks go to the edge side, or off the field', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const edge of [-1, 1]) {
        const near = shelled({ seed });
        near.behemoth.y = edge < 0 ? 50 : near.terrain.height - 50;
        run(near, 1 / 60);
        const [first, second] = near.barrages;
        expect(Math.sign(second!.y - first!.y), `seed ${seed} edge ${edge}`).toBe(edge);
        // Hard against the edge the second mark would lie off the field: it isn't laid.
        const hard = shelled({ seed });
        hard.behemoth.y = edge < 0 ? 24 : hard.terrain.height - 24;
        run(hard, 1 / 60);
        expect(hard.barrages, `seed ${seed} edge ${edge}`).toHaveLength(1);
      }
    }
  });

  it('holds its fire while the prow is on the machine, and fires again once it is off', () => {
    const w = unbreakable(shelled({ monolith: { lead: 0 } }, 4));
    const caught = run(w, 6);
    expect(mono(w).caught).toBe(true);
    expect(shells(caught)).toHaveLength(0);
    expect(w.barrages).toHaveLength(0);
    devMonolith(w, 'back');
    expect(shells(run(w, 2)).length).toBeGreaterThan(0);
  });

  it('volleys come on its clock, none with the batteries off, none once it has destroyed itself', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 250, battery: 5 } }));
    const marks = (events: SimEvent[]) => events.filter((e) => e.type === 'barrage').length;
    // The first after `first` s or its own interval, whichever is sooner; then one every interval.
    expect(marks(run(w, 4.9, { throttle: 1 }))).toBe(0);
    expect(marks(run(w, 10.2, { throttle: 1 }))).toBe(3 * B.marks);
    destroyMonolith(w);
    expect(mono(w).shots).toHaveLength(0);
    expect(marks(run(w, 12, { throttle: 1 }))).toBe(0);
    expect(marks(run(pursuit({ monolith: { lead: 250 } }), 30, { throttle: 1 }))).toBe(0);
    // The dev lever fires one now, batteries or none.
    const off = pursuit({ monolith: { lead: 250 } });
    expect(devMonolith(off, 'volley')).toBe(true);
    expect(marks(run(off, 0.1))).toBe(B.marks);
    expect(marks(run(off, 30, { throttle: 1 }))).toBe(0);
  });
});

describe('its heavy rocket', () => {
  const R = PURSUIT.rocket;
  const heavy = (events: SimEvent[]) => events.filter((e): e is Extract<SimEvent, { type: 'barrage' }> => e.type === 'barrage' && !!e.heavy);
  const inAir = (w: World) => w.projectiles.filter((p) => p.weapon.id === 'monolithRocket');
  /** A Pursuit with the rocket on (one every `every` s, the first as the battle opens), the prow well back. */
  const rocketed = (setup: Setup = {}, every = 1000) => {
    const w = pursuit({ ...setup, monolith: { lead: 250, rocket: every, ...setup.monolith } });
    mono(w).rocketIn = 0;
    return w;
  };

  it('comes on its clock, none with it off, none once the Monolith has destroyed itself', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 250, rocket: 5 } }));
    expect(heavy(run(w, 4.9, { throttle: 1 }))).toHaveLength(0);
    expect(heavy(run(w, 10.2, { throttle: 1 }))).toHaveLength(3);
    destroyMonolith(w);
    expect(heavy(run(w, 12, { throttle: 1 }))).toHaveLength(0);
    expect(heavy(run(pursuit({ monolith: { lead: 250 } }), 40, { throttle: 1 }))).toHaveLength(0);
    // A battle's own Monolith has one: the first `first` s in.
    const own = unbreakable(createWorld({ ...OPTS, behemoth: newRun(1).behemoth, objective: { mode: 'pursuit', strength: 'normal' } }));
    expect(mono(own).rocketEvery).toBe(R.every);
    expect(mono(own).rocketIn).toBe(R.first);
    // The dev lever launches one now, rockets or none.
    const off = pursuit({ monolith: { lead: 250 } });
    expect(devMonolith(off, 'rocket')).toBe(true);
    expect(heavy(run(off, 0.1))).toHaveLength(1);
  });

  it('one rocket, one larger mark where the hull is headed, with a warning that is each hull’s own', () => {
    for (const hull of HULLS) {
      const w = rocketed({ hull });
      const m = mono(w);
      expect(m.rocketWarning, hull).toBeCloseTo(Math.max(R.least, clearTime(w.behemoth, R.radius) * R.margin), 6);
      // A bigger mark takes longer to clear than a battery's.
      expect(m.rocketWarning, hull).toBeGreaterThan(m.warning);
      const b = w.behemoth;
      const at = { x: b.x, y: b.y, vx: b.vx };
      const events = run(w, 1 / 60);
      expect(heavy(events), hull).toHaveLength(1);
      expect(w.barrages, hull).toHaveLength(1);
      const z = w.barrages[0]!;
      expect(z.heavy).toBe(true);
      expect(z.radius).toBe(R.radius);
      expect(z.radius).toBeGreaterThan(PURSUIT.battery.radius);
      expect(z.lands - z.from, hull).toBeCloseTo(m.rocketWarning, 6);
      expect(z.y, hull).toBeCloseTo(at.y, 0);
      expect(z.x, hull).toBeCloseTo(at.x + at.vx * m.rocketWarning, -1);
      // The rocket: from behind the prow, bound for the middle of its mark, its blast the mark's size.
      const [p] = inAir(w);
      expect(inAir(w), hull).toHaveLength(1);
      expect(p!.x, hull).toBeLessThan(m.x);
      expect(Math.hypot(p!.tx - z.x, p!.ty - z.y), hull).toBeLessThan(1e-6);
      expect((WEAPONS.monolithRocket.projectile as ShellSpec).blastRadius).toBe(R.radius);
      // It lands on time, and the mark goes with it.
      run(w, m.rocketWarning - 0.2);
      expect(inAir(w), hull).toHaveLength(1);
      run(w, 0.4);
      expect(inAir(w), hull).toHaveLength(0);
      expect(w.barrages, hull).toHaveLength(0);
    }
  });

  it('a hull that holds its course is hit; one that turns aside as the mark shows is clear when it lands, on every hull', () => {
    const struck = rocketed();
    const armor = () => Object.values(struck.behemoth.armor).reduce((s, a) => s + a.hp, 0);
    const before = armor();
    run(struck, mono(struck).rocketWarning + 0.5);
    expect(armor()).toBeLessThan(before);

    for (const hull of HULLS) {
      for (const steer of [-1, 1] as const) {
        const w = rocketed({ hull });
        const whole = Object.values(w.behemoth.armor).reduce((s, a) => s + a.hp, 0);
        run(w, 1 / 60);
        const z = w.barrages[0]!;
        run(w, z.lands - w.time, { steer });
        expect(Math.abs(w.behemoth.y - z.y), `${hull} ${steer}`).toBeGreaterThan(R.radius + hullWidth(w.behemoth) / 2);
        run(w, 0.5, { steer });
        expect(Object.values(w.behemoth.armor).reduce((s, a) => s + a.hp, 0), `${hull} ${steer}`).toBe(whole);
      }
    }
  });

  it('takes turns with the batteries: neither marks the ground while the other’s mark is down', () => {
    const w = unbreakable(pursuit({ monolith: { lead: 250, battery: 3, rocket: 4 } }));
    let rockets = 0;
    let volleys = 0;
    for (let i = 0; i < 60 * 60; i++) {
      // (Marks that will still be down once this step's clock has moved on.)
      const before = w.barrages.filter((z) => z.until > w.time + 1 / 60 + 1e-9);
      const events = run(w, 1 / 60, { throttle: 1 });
      const laid = events.filter((e) => e.type === 'barrage');
      if (laid.length === 0) continue;
      // Whatever was laid this step is all of one kind, with none of the other kind's marks still down.
      const rocket = heavy(laid).length > 0;
      expect(heavy(laid).length === 0 || heavy(laid).length === laid.length).toBe(true);
      expect(before.filter((z) => !!z.heavy !== rocket)).toHaveLength(0);
      if (rocket) rockets++;
      else volleys++;
    }
    expect(rockets).toBeGreaterThan(3);
    expect(volleys).toBeGreaterThan(3);
  });

  it('holds while the prow is on the machine, and flies once it is off', () => {
    const w = unbreakable(rocketed({ monolith: { lead: 0 } }, 4));
    expect(heavy(run(w, 6))).toHaveLength(0);
    expect(mono(w).caught).toBe(true);
    devMonolith(w, 'back');
    expect(heavy(run(w, 2))).toHaveLength(1);
  });
});

describe('its bays', () => {
  const Y = PURSUIT.bays;
  const born = (w: World) => w.enemies.filter((e) => e.bay !== undefined);
  /** A Pursuit with the bays on (a release every `every` s) and the batteries off, the prow `lead` behind. */
  const bayed = (setup: Setup = {}, every = 1000, lead = 60) => unbreakable(pursuit({ ...setup, monolith: { lead, bays: every, ...setup.monolith } }));

  it('opens its doors, and a warning later rolls a unit out of each mouth, under the prow at first and then clear of it', () => {
    const w = bayed();
    expect(devMonolith(w, 'bays')).toBe(true);
    run(w, 1 / 60, { throttle: 1 });
    expect(mono(w).doors.every((d) => d > Y.warn)).toBe(true);
    run(w, Y.warn - 0.1, { throttle: 1 });
    expect(born(w)).toHaveLength(0);
    run(w, 0.2, { throttle: 1 });
    const out = born(w);
    expect(out).toHaveLength(2);
    const ys = out.map((e) => e.y).sort((a, b) => a - b);
    bayMouths(w).forEach((y, i) => expect(Math.abs(ys[i]! - y)).toBeLessThan(4));
    for (const e of out) {
      expect(e.x).toBeLessThan(mono(w).x);
      expect(e.bay).toBeGreaterThan(0);
      expect(Object.keys(Y.mix)).toContain(e.def.id);
    }
    // Rolling out isn't being rolled over: they get clear, and the doors shut behind them.
    run(w, Y.grace + Y.hold + 0.5, { throttle: 1 });
    for (const e of out) {
      expect(e.alive).toBe(true);
      expect(e.bay).toBe(0);
      expect(e.x).toBeGreaterThan(mono(w).x);
    }
    expect(mono(w).doors).toEqual([0, 0]);
  });

  it('sends only what can outrun it, on every hull', () => {
    for (const hull of HULLS) {
      const w = bayed({ hull }, 3);
      run(w, 14, { throttle: 1 });
      expect(born(w).length, hull).toBeGreaterThan(0);
      for (const e of born(w)) expect(e.def.maxSpeed, `${hull} ${e.def.id}`).toBeGreaterThanOrEqual(mono(w).pace * Y.outrun);
      // None was lost under the prow on its way out.
      expect(born(w).every((e) => e.alive), hull).toBe(true);
    }
  });

  it('keeps no more than its limit on the field, and sends more once some are gone', () => {
    const w = bayed({}, 2);
    run(w, 12, { throttle: 1 });
    expect(born(w).filter((e) => e.alive)).toHaveLength(Y.max);
    for (const e of born(w)) destroyEnemy(w, e, 'shot');
    run(w, 6, { throttle: 1 });
    expect(born(w).filter((e) => e.alive).length).toBeGreaterThan(0);
  });

  it('with the prow far behind the frame its units start just under the frame’s foot, in the mouths’ lanes', () => {
    const w = bayed({}, 1000, 320);
    devMonolith(w, 'bays');
    run(w, Y.warn + 0.1, { throttle: 1 });
    const out = born(w);
    expect(out).toHaveLength(2);
    for (const e of out) {
      expect(e.x).toBeGreaterThan(mono(w).x);
      expect(e.x).toBeLessThan(w.frame.left);
      expect(e.bay).toBe(0);
    }
    // They aren't dropped as left behind: they come up into the frame.
    run(w, 4, { throttle: 1 });
    expect(out.every((e) => e.alive && w.enemies.includes(e))).toBe(true);
  });

  it('a mouth the machine is sitting in sends nothing', () => {
    const w = bayed({ monolith: { lead: 0 } });
    w.behemoth.y = bayMouths(w)[0];
    run(w, 0.5);
    devMonolith(w, 'bays');
    run(w, Y.warn + 0.2);
    expect(born(w)).toHaveLength(1);
    expect(Math.abs(born(w)[0]!.y - bayMouths(w)[1])).toBeLessThan(4);
  });

  it('a unit too slow to get clear of the prow is rolled over when its time is up', () => {
    const w = bayed();
    const slow = spawnEnemy(w, 'heavyTank', mono(w).x - 12, 60);
    expect(ENEMIES.heavyTank.maxSpeed).toBeLessThan(mono(w).pace * Y.outrun);
    run(w, Y.grace - 0.5, { throttle: 1 });
    expect(slow.alive).toBe(true);
    run(w, 1, { throttle: 1 });
    expect(slow.alive).toBe(false);
    expect(w.stats.kills).toBe(0);
  });

  it('a rear alert wave comes out of the bays too, and what is too slow for them comes in across a side', () => {
    const w = bayed();
    const mouths = bayMouths(w).map(Math.round);
    // The prow is close under the frame's foot: behind the frame is under it.
    for (let i = 0; i < 12; i++) {
      const at = entryPoint(w, ENEMIES.lightTank, 'behind')!;
      expect(mouths).toContain(Math.round(at.y));
      expect(at.x).toBeLessThan(mono(w).x);
      const side = entryPoint(w, ENEMIES.heavyTank, 'behind')!;
      expect(side.y < 0 || side.y > w.terrain.height).toBe(true);
    }
    // With the prow far off, the ground behind the frame is open as in any battle.
    const far = bayed({}, 1000, 320);
    const at = entryPoint(far, ENEMIES.lightTank, 'behind')!;
    expect(at.x).toBeGreaterThan(mono(far).x);
    expect(at.x).toBeLessThan(far.frame.left);
  });

  it('releases on its clock, none with the bays off, none once it has destroyed itself', () => {
    const w = bayed({}, 5);
    run(w, 5 + Y.warn + 0.2, { throttle: 1 });
    expect(born(w)).toHaveLength(2);
    // Its self-destruct takes what is still near its prow, and nothing more comes out.
    destroyMonolith(w);
    run(w, 12, { throttle: 1 });
    expect(born(w).filter((e) => e.alive)).toHaveLength(0);
    const off = unbreakable(pursuit({ monolith: { lead: 60 } }));
    run(off, 40, { throttle: 1 });
    expect(born(off)).toHaveLength(0);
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
      monolith: [m.x, m.pace, m.alive, m.caught, m.grindIn, m.flat, m.rng.state, m.volleyIn, m.bayIn, m.releaseIn, m.doors, m.shots, m.arms.state],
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
