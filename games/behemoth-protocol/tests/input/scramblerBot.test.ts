import { describe, expect, it } from 'vitest';
import type { MaterialId } from '../../src/content/terrain';
import { SCRAMBLER, TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand, demoCommand } from '../../src/input/demoBot';
import type { ChassisId } from '../../src/content/chassis';
import type { EnemyId } from '../../src/content/enemies';
import type { PlayerCommand } from '../../src/sim/behemoth';
import { devScrambler } from '../../src/sim/dev';
import { WEAPONS, type ShellSpec } from '../../src/content/weapons';
import { newTally, scramblerTallyReport, tallyStep } from '../../src/dev/bench';
import { battleForces } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { damageEnemy } from '../../src/sim/projectiles';
import { unitThreat } from '../../src/sim/spawner';
import type { Enemy } from '../../src/sim/entities';
import { newRun } from '../../src/sim/run';
import { controlsSwitched, drivenCommand } from '../../src/sim/scrambler';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The autopilot under a scrambler's switch (SPEC §7.15): it answers as a player would, a reaction time
 * late both ways, reading only whether the controls are switched now; its fighting is untouched.
 */

const TS = TERRAIN_GEN.tileSize;
const REACT = Math.round(SCRAMBLER.botReaction * 60);

/** A quiet field of open ground (no posts, no waves), with a hull that can't break. */
function world(hull: ChassisId = 'class2'): World {
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, hull).behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  for (let c = 0; c < 400; c++)
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0, seen: false });
    }
  return w;
}

function lay(w: World, mat: MaterialId, dx0: number, dx1: number, y0: number, y1: number): void {
  const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
  for (let col = Math.floor((nose + dx0) / TS); col <= Math.floor((nose + dx1) / TS); col++)
    for (let row = Math.max(0, Math.floor(y0 / TS)); row < Math.min(w.terrain.rows, Math.ceil(y1 / TS)); row++) Object.assign(w.terrain.tile(col, row)!, { mat, state: 'intact', hp: 1e6, seen: true });
}

/** The scrambler `devScrambler` puts down, held where it was put off the hull (it can't be killed but by the test). */
function putDown(w: World): Enemy {
  expect(devScrambler(w)).toMatch(/^Scrambler/);
  const e = w.enemies.find((u) => u.def.id === 'scrambler')!;
  e.hp = 1e9;
  e.def = { ...e.def, maxSpeed: 0, accel: 0 };
  held.set(e, { dx: e.x - w.behemoth.x, y: e.y });
  return e;
}
const held = new WeakMap<Enemy, { dx: number; y: number }>();

/** Each held truck kept as far ahead of the hull as it was put down, at the same place across the field. */
function pin(w: World): void {
  for (const e of w.enemies) {
    const at = held.get(e);
    if (at) Object.assign(e, { x: w.behemoth.x + at.dx, y: at.y, vx: 0, vy: 0 });
  }
}

/**
 * Twin battles, step by step: in `a` the scrambler takes its lock and switches the controls; in `b` the
 * same truck at the same place has no emitter, so the controls are never switched and its bot asks what
 * the bot means. `b`'s hull is given the command `a`'s took, so the two hulls go the same way and the two
 * bots look at the same battle. Each step: what `a`'s bot asked, what it meant (`b`'s), what `a`'s hull
 * took, and whether the controls were switched as `a`'s bot looked.
 */
interface Step {
  asked: PlayerCommand;
  meant: PlayerCommand;
  took: PlayerCommand;
  shown: boolean;
}

function twins(killAt: number, steps: number): { log: Step[]; switchedAt: number; backAt: number } {
  const a = world();
  const b = world();
  const ea = putDown(a);
  const eb = putDown(b);
  for (const w of [a, b]) {
    // A swept minefield across the hull's line ahead, reaching far out on the side away from the truck and only just past the
    // line on its side, so the bot means to steer round it toward the truck (the mines break no line to the hull).
    const y = w.behemoth.y;
    const s = Math.sign(ea.y - y);
    lay(w, 'mine', 60, 160, Math.min(y - 60 * s, y + 8 * s), Math.max(y - 60 * s, y + 8 * s));
  }
  eb.def = { ...eb.def, scrambler: undefined };
  delete eb.ai.scrambler;
  const log: Step[] = [];
  let switchedAt = -1;
  let backAt = -1;
  for (let i = 0; i < steps; i++) {
    if (i === killAt) {
      destroyEnemy(a, ea, 'shot');
      destroyEnemy(b, eb, 'shot');
    }
    pin(a);
    pin(b);
    const shown = controlsSwitched(a);
    const asked = botCommand(a, 'standard');
    const meant = botCommand(b, 'standard');
    stepWorld(a, asked);
    const took = drivenCommand(a, asked);
    stepWorld(b, took);
    if (switchedAt < 0 && a.events.some((ev) => ev.type === 'scramblerSwitch')) switchedAt = i;
    if (backAt < 0 && a.events.some((ev) => ev.type === 'scramblerRelease')) backAt = i;
    a.events.length = 0;
    b.events.length = 0;
    expect(b.behemoth.x).toBe(a.behemoth.x);
    expect(b.behemoth.y).toBe(a.behemoth.y);
    log.push({ asked, meant, took, shown });
  }
  return { log, switchedAt, backAt };
}

const drive = (c: PlayerCommand) => ({ throttle: c.throttle, steer: c.steer });
const opposite = (c: PlayerCommand) => ({ throttle: 0 - c.throttle, steer: 0 - c.steer });

describe('the autopilot under a scrambler', () => {
  it('drives the wrong way for its reaction time after the switch, then by the switched controls; wrong again as they come back, then straight', { timeout: 20_000 }, () => {
    const kill = 160;
    const { log, switchedAt, backAt } = twins(kill, 260);
    expect(switchedAt).toBeGreaterThan(0);
    expect(backAt).toBe(kill);
    const seen = switchedAt + 1;
    const free = backAt + 1;
    for (let i = 0; i < log.length; i++) {
      const s = log[i]!;
      const wrong = (i >= switchedAt && i < seen + REACT) || (i >= backAt && i < free + REACT);
      const answering = i >= seen + REACT && i < free;
      // The hull takes the opposite of what the bot means while it is wrong, what it means otherwise.
      expect(drive(s.took), `step ${i}`).toEqual(wrong ? opposite(s.meant) : drive(s.meant));
      // What it asked: as unswitched until it has seen the switch for its reaction time, then the opposite until it has seen them back as long.
      expect(drive(s.asked), `step ${i}`).toEqual(answering || (i >= free && i < free + REACT) ? opposite(s.meant) : drive(s.meant));
      expect(s.shown).toBe(i >= seen && i < free);
    }
    // Both inputs, both ways: in each wrong stretch the bot meant to surge or brake and to steer, and the hull did the opposite.
    for (const [from, to] of [
      [switchedAt, seen + REACT],
      [backAt, free + REACT],
    ] as const) {
      const stretch = log.slice(from, to);
      expect(stretch.some((s) => s.meant.throttle !== 0 && s.took.throttle === -s.meant.throttle), `throttle ${from}`).toBe(true);
      expect(stretch.some((s) => s.meant.steer !== 0 && s.took.steer === -s.meant.steer), `steer ${from}`).toBe(true);
    }
    const answered = log.slice(seen + REACT, free);
    expect(answered.some((s) => s.meant.throttle !== 0 && s.took.throttle === s.meant.throttle)).toBe(true);
    expect(answered.some((s) => s.meant.steer !== 0 && s.took.steer === s.meant.steer)).toBe(true);
  });

  it('its aim and triggers are the same switched or not', { timeout: 20_000 }, () => {
    const { log } = twins(160, 260);
    const fight = (c: PlayerCommand) => ({ ...c, throttle: 0, steer: 0 });
    for (const s of log) expect(fight(s.asked)).toEqual(fight(s.meant));
    expect(log.some((s) => s.asked.fireMain)).toBe(true);
  });

  it('a scrambler and a mobile radar at the same place and range are chosen as targets alike', () => {
    expect(unitThreat(spawnEnemy(world(), 'scrambler', 0, 0))).toBe(unitThreat(spawnEnemy(world(), 'mobileRadar', 0, 0)));
    // Alone, and beside another unit nearer or farther; on a turreted hull and on one that aims by steering.
    for (const hull of ['class2', 'lance'] as const)
      for (const [other, dx, dy] of [[null, 0, 0], ['lightTank', 150, 70], ['gunTruck', 200, -40], ['infantry', 90, 50], ['heavyTank', 230, 0]] as const) {
        const picks = (['scrambler', 'mobileRadar'] as const).map((kind) => {
          const w = world(hull);
          const b = w.behemoth;
          const at = putDown(w);
          w.enemies.length = 0;
          const unit = spawnEnemy(w, kind, at.x, at.y);
          const near = other ? spawnEnemy(w, other as EnemyId, b.x + dx, b.y + dy) : null;
          const cmd = demoCommand(w);
          // (The aim leads it for the hull's own motion, so it is near the truck, not on it.)
          const off = (u: Enemy) => Math.hypot(cmd.aimX - u.x, cmd.aimY - u.y);
          return { aimX: cmd.aimX, aimY: cmd.aimY, steer: cmd.steer, onTruck: off(unit) < 30 && (!near || off(unit) < off(near)) };
        });
        expect(picks[1], `${hull} ${other}`).toEqual(picks[0]);
        if (!other) expect(picks[0]!.onTruck, hull).toBe(true);
      }
  });

  it('two seeded battles with a scrambler, played twice, give the same commands step for step', { timeout: 90_000 }, () => {
    // Mobile raiders at threat 15: their posts buy scramblers, which switch the controls for many seconds in these two.
    const play = (seed: number) => {
      const w = createWorld({ seed, frameWidth: 324, fieldRows: 21, ...battleForces(15, 'raiders', 'temperate', null), objective: { mode: 'assault', strength: 'normal' } });
      const cmds: PlayerCommand[] = [];
      let switched = 0;
      for (let i = 0; i < 90 * 60 && !w.behemoth.destroyed; i++) {
        const cmd = botCommand(w, 'standard');
        cmds.push(cmd);
        stepWorld(w, cmd);
        if (controlsSwitched(w)) switched++;
        w.events.length = 0;
      }
      return { cmds, switched };
    };
    for (const seed of [2, 5]) {
      const first = play(seed);
      expect(first.switched, `seed ${seed}`).toBeGreaterThan(REACT);
      expect(play(seed).cmds).toEqual(first.cmds);
    }
  });
});

describe('the bench tally of scramblers', () => {
  it('counts one fielded, its lock held, the time switched, and its death by cause; a battle without one adds nothing', () => {
    const w = world();
    const t = newTally();
    const step = (n: number) => {
      for (let i = 0; i < n; i++) {
        pin(w);
        stepWorld(w, botCommand(w, 'standard'));
        tallyStep(w, t);
        w.events.length = 0;
      }
    };
    const e = putDown(w);
    step(150);
    const lock = t.scrambler.lock;
    expect(lock).toBeGreaterThan(0.9);
    expect(t.scrambler.switched).toBeCloseTo(lock, 6);
    w.time += 1;
    e.hp = 1;
    damageEnemy(w, e, WEAPONS.heavyCannon.projectile as ShellSpec, 1e3, 'top', 'shot');
    step(2);
    expect(t.scrambler).toMatchObject({ fielded: 1, killed: 1, by: { crushed: 0, missile: 0, shell: 1, gun: 0, beam: 0, other: 0 } });
    expect(t.scrambler.lock).toBeCloseTo(lock, 6);
    expect(t.scrambler.lives).toHaveLength(1);
    expect(t.scrambler.lives[0]).toBeCloseTo(150 / 60 + 1, 1);
    const report = scramblerTallyReport([{ name: 'Class II', tallies: [t, newTally()] }]).split('\n');
    expect(report[1]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'scramblers', 'lock s', 'switched s', 'killed', 'crushed', 'missiles', 'shells', 'guns', 'beams', 'other', 'life']);
    expect(report[2]!.split(/\s{2,}/).slice(0, 7)).toEqual(['Class II', '2', '1', '0.50', (lock / 2).toFixed(2), (t.scrambler.switched / 2).toFixed(2), '0.50']);

    // No scrambler: nothing on its table.
    const quiet = createWorld({ seed: 2, frameWidth: 324, fieldRows: 21, threat: 10 });
    const none = newTally();
    for (let i = 0; i < 600; i++) {
      stepWorld(quiet, botCommand(quiet, 'standard'));
      tallyStep(quiet, none);
      quiet.events.length = 0;
    }
    expect(none.scrambler).toEqual(newTally().scrambler);
  });
});
