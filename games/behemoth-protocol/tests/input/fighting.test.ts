import { describe, expect, it } from 'vitest';
import type { BotStyleId } from '../../src/content/botStyles';
import type { ChassisId } from '../../src/content/chassis';
import type { EnemyId } from '../../src/content/enemies';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand } from '../../src/input/demoBot';
import { DRIVE } from '../../src/input/bot/drive';
import { runBench } from '../../src/dev/bench';
import type { PlayerCommand } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The autopilot's fighting on staged ground (SPEC §12 "Playtest bots"): each hull fights by what its
 * data says it carries (its arcs, its turrets and their bindings, its bays, its armor by side), and
 * the three styles fight differently.
 */

const TS = TERRAIN_GEN.tileSize;

/** A quiet battle on `hull` (`run` for a fitted one; renamed: its chassis copied under a new id), the hull on the lane's line, open ground ahead. */
function staged(hull: ChassisId, opts: { renamed?: boolean; run?: ReturnType<typeof newRun> } = {}): World {
  const w = createWorld({ seed: 2, frameWidth: 324, fieldRows: 36, behemoth: (opts.run ?? newRun(2, hull)).behemoth });
  w.encounter.posts = [];
  w.enemies.length = 0;
  const b = w.behemoth;
  b.invulnerable = true;
  if (opts.renamed) b.chassis = { ...b.chassis, id: 'renamed' as ChassisId };
  b.y = w.terrain.laneY(b.x + DRIVE.lookAhead);
  w.terrain.ensure(b.x - 200, b.x + 1000);
  for (let col = Math.floor((b.x - 200) / TS); col <= Math.floor((b.x + 1000) / TS); col++)
    for (let row = 0; row < w.terrain.rows; row++) {
      const t = w.terrain.tile(col, row)!;
      t.mat = 'ground';
      t.state = 'intact';
      t.seen = false;
      delete t.art;
    }
  return w;
}

/** The side of the hull with more room across the field (+1 down, -1 up). */
const roomier = (w: World) => (w.behemoth.y < w.terrain.height / 2 ? 1 : -1);

/** A unit at (`dx`, `dy`) from the hull's middle, in sight and standing still. */
function unit(w: World, id: EnemyId, dx: number, dy: number): Enemy {
  const e = spawnEnemy(w, id, w.behemoth.x + dx, w.behemoth.y + dy);
  e.hidden = false;
  e.vx = e.vy = 0;
  return e;
}

/**
 * `seconds` of the bot at the controls, each unit held where it was staged against the hull (and
 * whole), so the staging holds while the hull drives: its commands, and the slots that fired.
 */
function play(w: World, seconds: number, style: BotStyleId = 'standard') {
  const b = w.behemoth;
  const held = w.enemies.map((e) => ({ e, dx: e.x - b.x, y: e.y }));
  const cmds: PlayerCommand[] = [];
  const fired = new Map<string, number>();
  for (let i = 0; i < seconds * 60; i++) {
    for (const { e, dx, y } of held) {
      Object.assign(e, { x: b.x + dx, y, vx: 0, vy: 0, hp: e.def.hp, alive: true, hidden: false });
    }
    const cmd = botCommand(w, style);
    cmds.push(cmd);
    stepWorld(w, cmd);
    for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'player' && ev.slot) fired.set(ev.slot, (fired.get(ev.slot) ?? 0) + 1);
    w.events.length = 0;
  }
  return { cmds, fired, firstSteer: cmds.find((c) => c.steer !== 0)?.steer ?? 0, steered: cmds.some((c) => c.steer !== 0) };
}

describe('autopilot fighting: the Lance', () => {
  it('holds its line while its face and shoulder guns take light units in their arcs, and turns onto a heavy one ahead off its line', () => {
    // Light tanks on the left, ahead 20° off (inside the left face's arc and its autocannon's reach) and
    // abeam (inside the left shoulder's arc, out to 90°, and its laser's reach).
    const lights = (w: World) => [unit(w, 'lightTank', 150, -55), unit(w, 'lightTank', 20, -70)];
    let w = staged('lance');
    const [ahead] = lights(w);
    const r = play(w, 2);
    // It used to turn onto anything ahead; now the guns that bear take it.
    expect(r.steered).toBe(false);
    expect(Math.abs(r.cmds[0]!.aimY - ahead!.y)).toBeLessThan(5);
    expect(r.fired.get('faceL') ?? 0).toBeGreaterThan(0);
    expect(r.fired.get('shoulderL') ?? 0).toBeGreaterThan(0);

    // A heavy tank ahead on the right, 20° off: worth the casemate, so it turns onto it, the cursor on
    // the light ones until the casemate bears on it and is ready, and its casemate fires.
    w = staged('lance');
    lights(w);
    const heavy = unit(w, 'heavyTank', 240, 90);
    const turned = play(w, 3);
    expect(turned.firstSteer).toBe(1);
    expect(Math.abs(turned.cmds[0]!.aimY - heavy.y)).toBeGreaterThan(50);
    expect(turned.cmds.some((c) => Math.abs(c.aimY - heavy.y) < 5)).toBe(true);
    expect(turned.fired.get('casemate') ?? 0).toBeGreaterThan(0);
  });

  it('turns onto a battle mode’s target ahead, light as it is', () => {
    const w = staged('lance');
    unit(w, 'lightTank', 150, -55);
    const target = unit(w, 'lightTank', 240, 110);
    target.objective = true;
    expect(play(w, 2).firstSteer).toBe(1);
  });

  it('with a tail sponson fitted, lets it take a unit behind without turning for it', () => {
    const w = staged('lance', { run: newRun(2, 'lance', ['tailSponson'], { tailSponson: 'autocannon' }) });
    unit(w, 'lightTank', -90, 0);
    const r = play(w, 2);
    expect(r.steered).toBe(false);
    expect(r.fired.get('tailSponson') ?? 0).toBeGreaterThan(0);
  });

  it('cautious, keeps its thin flank and rear away from a heavy gun beside it, where a Class II holds its line; standard holds its line', () => {
    const run = (hull: ChassisId, style: BotStyleId) => {
      const w = staged(hull);
      const side = roomier(w);
      // A gun emplacement just abeam, the room to move off it on the other side.
      unit(w, 'gunEmplacement', 0, -side * 60);
      return { ...play(w, 2, style), side };
    };
    const lance = run('lance', 'cautious');
    expect(lance.firstSteer).toBe(lance.side);
    expect(run('class2', 'cautious').steered).toBe(false);
    // Moving off a line for it measured worse on the bench (the units passed wider hit the flanks and rear longer).
    expect(run('lance', 'standard').steered).toBe(false);
  });

  it('reverses its steering at most 6 times a minute over a bench Assault and Chase (SPEC §12)', { timeout: 30_000 }, () => {
    // The bench's first two battles, 60 s each (~2 s here); the whole bench's rate is in FEATURES §14 "The Lance".
    const rows = runBench({ hull: 'lance', first: 0, count: 2, seconds: 60 });
    const mean = rows.reduce((t, r) => t + r.reversals * r.seconds, 0) / rows.reduce((t, r) => t + r.seconds, 0);
    expect(mean).toBeLessThanOrEqual(6);
  });
});

describe('autopilot fighting: the Dreadnought', () => {
  it('with the aft turret on Auto, keeps the cursor on what the fore turret faces, not on what is astern', () => {
    const aim = (aft: 'auto' | 'lmb') => {
      const w = staged('dreadnought');
      w.behemoth.hardpoints.find((h) => h.slot.id === 'aftTurret')!.binding = aft;
      // The nearer one abeam of the aft turret (nearer it than the fore turret), the farther ahead.
      const astern = unit(w, 'heavyTank', -40, 60);
      const ahead = unit(w, 'heavyTank', 200, -30);
      const cmd = botCommand(w, 'standard');
      return Math.hypot(cmd.aimX - ahead.x, cmd.aimY - ahead.y) < Math.hypot(cmd.aimX - astern.x, cmd.aimY - astern.y) ? 'ahead' : 'astern';
    };
    expect(aim('auto')).toBe('ahead');
    // Both turrets on the cursor: the nearer one astern is the one it aims at.
    expect(aim('lmb')).toBe('astern');
  });
});

describe('autopilot fighting: the Carrier', () => {
  it('fights at its drones’ reach: opens the range from a unit at point-blank, closes on one beyond their reach', () => {
    const run = (across: number) => {
      const w = staged('carrier');
      const side = roomier(w);
      unit(w, 'lightTank', 160, side * across);
      return { ...play(w, 2), side };
    };
    const close = run(40);
    expect(close.firstSteer).toBe(-close.side);
    const far = run(250);
    expect(far.firstSteer).toBe(far.side);
  });

  it('doesn’t close to bring its island gun to bear on a unit already within its drones’ reach', () => {
    const w = staged('carrier');
    const target = unit(w, 'lightTank', 260, roomier(w) * 150);
    const r = play(w, 2);
    expect(r.steered).toBe(false);
    expect(Math.abs(r.cmds[0]!.aimY - target.y)).toBeLessThan(5);
  });
});

describe('autopilot fighting: by data, never the id', () => {
  it('fights a hull built from another hull’s data under a new id just as it fights that hull', () => {
    const cases: [ChassisId, (w: World) => void][] = [
      ['lance', (w) => (unit(w, 'lightTank', 150, -55), unit(w, 'lightTank', 20, -70), unit(w, 'heavyTank', 240, 90))],
      ['dreadnought', (w) => (unit(w, 'heavyTank', -40, 60), unit(w, 'heavyTank', 200, -30))],
      ['carrier', (w) => unit(w, 'lightTank', 160, 40)],
    ];
    for (const [hull, stage] of cases) {
      const commands = (renamed: boolean) => {
        const w = staged(hull, { renamed });
        expect(w.behemoth.chassis.id === hull).toBe(!renamed);
        stage(w);
        return play(w, 2).cmds;
      };
      expect(commands(true), hull).toEqual(commands(false));
    }
  });
});

describe('autopilot fighting: the three styles', () => {
  it('cautious holds back from a gun it outreaches, just outside that gun’s reach, where aggressive drives on at it', () => {
    const throttle = (style: BotStyleId) => {
      const w = staged('class2');
      // A rocket bunker (reach 190) on its line 210 out: inside the cannon's 320.
      unit(w, 'rocketBunker', 210 + 10, 0);
      return botCommand(w, style).throttle;
    };
    expect(throttle('cautious')).toBe(-1);
    expect(throttle('standard')).not.toBe(-1);
    expect(throttle('aggressive')).toBe(1);
  });

  it('aggressive runs down a gun emplacement on its line that its hull can crush, where standard steers round it', { timeout: 15_000 }, () => {
    const run = (style: BotStyleId) => {
      const w = staged('dreadnought');
      const y = w.behemoth.y;
      const gun = unit(w, 'gunEmplacement', 200, 0);
      // Kept whole against the guns, so only the hull's own weight decides it.
      let steered = false;
      for (let i = 0; i < 60 * 8 && gun.alive && gun.x > w.behemoth.x - 60; i++) {
        gun.hp = gun.def.hp;
        const cmd = botCommand(w, style);
        steered ||= cmd.steer !== 0;
        stepWorld(w, cmd);
        w.events.length = 0;
      }
      return { steered, crushed: !gun.alive, moved: Math.abs(w.behemoth.y - y) };
    };
    const standard = run('standard');
    expect(standard.steered).toBe(true);
    expect(standard.crushed).toBe(false);
    const aggressive = run('aggressive');
    expect(aggressive.steered).toBe(false);
    expect(aggressive.crushed).toBe(true);
  });
});
