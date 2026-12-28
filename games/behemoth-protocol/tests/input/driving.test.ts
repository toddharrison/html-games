import { describe, expect, it } from 'vitest';
import type { BotStyleId } from '../../src/content/botStyles';
import type { ChassisId } from '../../src/content/chassis';
import type { MaterialId } from '../../src/content/terrain';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand } from '../../src/input/demoBot';
import { DRIVE } from '../../src/input/bot/drive';
import type { PlayerCommand } from '../../src/sim/behemoth';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The autopilot's driving on staged ground (SPEC §12 "Playtest bots"): every hull driven by what its
 * data says it pays, holding a line it picked once.
 */

const TS = TERRAIN_GEN.tileSize;

/**
 * A quiet battle on `hull` (a copy of its chassis under a new id with `renamed`): no enemies, the hull
 * on the lane's line, and open ground for `ahead` units past its nose.
 */
function staged(hull: ChassisId, renamed = false, ahead = 900): World {
  const w = createWorld({ seed: 2, frameWidth: 324, fieldRows: 36, behemoth: newRun(2, hull).behemoth });
  w.encounter.posts = [];
  w.enemies.length = 0;
  const b = w.behemoth;
  if (renamed) b.chassis = { ...b.chassis, id: 'renamed' as ChassisId };
  b.y = w.terrain.laneY(b.x + DRIVE.lookAhead);
  w.terrain.ensure(b.x - 64, b.x + ahead + 64);
  for (let col = Math.floor(b.x / TS) - 4; col <= Math.floor((b.x + ahead) / TS); col++)
    for (let row = 0; row < w.terrain.rows; row++) {
      const t = w.terrain.tile(col, row)!;
      t.mat = 'ground';
      t.state = 'intact';
      t.seen = false;
      delete t.art;
    }
  return w;
}

/** Fills tiles from `dx0` to `dx1` past the nose, across rows covering [y0, y1). */
function lay(w: World, mat: MaterialId, dx0: number, dx1: number, y0: number, y1: number, seen = true): void {
  const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
  for (let col = Math.floor((nose + dx0) / TS); col <= Math.floor((nose + dx1) / TS); col++)
    for (let row = Math.max(0, Math.floor(y0 / TS)); row < Math.min(w.terrain.rows, Math.ceil(y1 / TS)); row++) {
      const t = w.terrain.tile(col, row)!;
      t.mat = mat;
      t.state = 'intact';
      t.seen = seen;
    }
}

/** What the bot did over `seconds` of driving: each command, the sideways spread, and what it rammed (by the class it paid). */
function drive(w: World, seconds: number, style: BotStyleId = 'standard') {
  const cmds: PlayerCommand[] = [];
  const rams: string[] = [];
  const ys: number[] = [];
  for (let i = 0; i < seconds * 60 && !w.behemoth.destroyed; i++) {
    w.enemies.length = 0;
    const cmd = botCommand(w, style);
    cmds.push(cmd);
    stepWorld(w, cmd);
    for (const e of w.events) if (e.type === 'collision' && !e.trailer) rams.push(e.obstacle);
    w.events.length = 0;
    ys.push(w.behemoth.y);
  }
  const steers = cmds.map((c) => c.steer).filter((s) => s !== 0);
  return {
    cmds,
    rams,
    ys,
    /** Sign changes between steering commands. */
    reversals: steers.filter((s, i) => i > 0 && s !== steers[i - 1]).length,
    /** Times it took up the steering after leaving it alone. */
    moves: cmds.filter((c, i) => c.steer !== 0 && (i === 0 || cmds[i - 1]!.steer === 0)).length,
    braked: cmds.some((c) => c.throttle === -1),
  };
}

/** The side of the hull with more room across the field. */
const roomier = (w: World) => (w.behemoth.y < w.terrain.height / 2 ? 1 : -1);

describe('autopilot driving: it holds a line', () => {
  it('a Class II holds its line through scattered cars instead of swerving round each', () => {
    const w = staged('class2');
    const y = w.behemoth.y;
    // A car every 20 units, scattered across 160 units either side of its line.
    for (let i = 0; i < 40; i++) {
      const off = ((i * 53) % 160) - 80;
      lay(w, 'car', 50 + i * 20, 50 + i * 20, y + off, y + off + 1);
    }
    const r = drive(w, 5);
    expect(r.reversals).toBe(0);
    expect(r.moves).toBeLessThanOrEqual(1);
    expect(Math.max(...r.ys) - Math.min(...r.ys)).toBeLessThan(24);
  });
});

describe('autopilot driving: every hull by its own data', () => {
  it('a Strider walks straight over rock, a river, and buildings that a Class II goes round to a gap', () => {
    for (const mat of ['rock', 'water', 'building'] as const) {
      const run = (hull: ChassisId) => {
        const w = staged(hull);
        // A band across the field but for a gap well off to one side.
        const gap = w.behemoth.y + roomier(w) * 90;
        lay(w, mat, 160, 220, 0, gap - 30);
        lay(w, mat, 160, 220, gap + 30, w.terrain.height);
        return drive(w, 3);
      };
      expect(run('strider').moves, mat).toBe(0);
      expect(run('class2').moves, mat).toBeGreaterThan(0);
    }
  });

  it('a Strider keeps its legs out of a wall, a bunker, and a swept mine on its line', () => {
    for (const mat of ['wall', 'bunker', 'mine'] as const) {
      const w = staged('strider');
      const y = w.behemoth.y;
      lay(w, mat, 60, 100, y - 24, y + 24);
      const r = drive(w, 4);
      expect(r.moves, mat).toBeGreaterThan(0);
      expect(r.rams.filter((c) => c === 'medium' || c === 'heavy'), mat).toEqual([]);
    }
  });

  it("a Skimmer goes round a block of cars it can't crush, the long way, where a Class II drives through", () => {
    const run = (hull: ChassisId) => {
      const w = staged(hull);
      const y = w.behemoth.y;
      // Cars across most of the field, in sight but beyond its turn-in, a way round only well off to one side.
      const side = roomier(w);
      const [y0, y1] = side > 0 ? [0, y + 100] : [y - 100, w.terrain.height];
      lay(w, 'car', 200, 280, y0, y1);
      return drive(w, 6);
    };
    const skimmer = run('skimmer');
    expect(skimmer.moves).toBeGreaterThan(0);
    expect(skimmer.rams.filter((c) => c === 'medium' || c === 'heavy')).toEqual([]);
    const class2 = run('class2');
    expect(class2.moves).toBe(0);
    expect(class2.rams.length).toBeGreaterThan(0);
  });

  it('a Skimmer takes water, ice, and a swept minefield beside its line as a road; a Class II keeps off them', () => {
    for (const [mat, seen] of [['water', false], ['ice', false], ['thinIce', false], ['mine', true]] as const) {
      const steer = (hull: ChassisId) => {
        const w = staged(hull);
        const side = roomier(w);
        const y = w.behemoth.y;
        lay(w, mat, 0, 700, side > 0 ? y + 30 : y - 90, side > 0 ? y + 90 : y - 30, seen);
        const r = drive(w, 2);
        return { first: r.cmds.find((c) => c.steer !== 0)?.steer ?? 0, side };
      };
      const sk = steer('skimmer');
      expect(sk.first, mat).toBe(sk.side);
      expect(steer('class2').first, mat).toBe(0);
    }
  });

  it('a Skimmer, slow into and out of a turn, starts moving off a rock further out than a Class II', () => {
    const startsAt = (hull: ChassisId) => {
      const w = staged(hull);
      const y = w.behemoth.y;
      const nose = () => w.behemoth.x + w.behemoth.chassis.length / 2;
      // Out of sight at first: it comes into view as the hull drives on.
      const rock = nose() + 400;
      lay(w, 'rock', 400, 416, y - 16, y + 16);
      for (let i = 0; i < 60 * 8; i++) {
        w.enemies.length = 0;
        const cmd = botCommand(w, 'standard');
        if (cmd.steer !== 0) return rock - nose();
        stepWorld(w, cmd);
        w.events.length = 0;
      }
      return 0;
    };
    expect(startsAt('skimmer')).toBeGreaterThan(startsAt('class2'));
  });

  it("a Dreadnought drives straight through a town block it flattens, never braking for it, where a Class II goes round", () => {
    const run = (hull: ChassisId) => {
      const w = staged(hull);
      const y = w.behemoth.y;
      lay(w, 'building', 60, 140, y - 40, y + 40);
      return drive(w, 4);
    };
    const dreadnought = run('dreadnought');
    expect(dreadnought.moves).toBe(0);
    expect(dreadnought.braked).toBe(false);
    expect(dreadnought.rams.length).toBeGreaterThan(0);
    expect(run('class2').moves).toBeGreaterThan(0);
  });

  it('drives a hull built from another hull’s data under a new id just as it drives that hull', () => {
    const cases: [ChassisId, (w: World) => void][] = [
      ['strider', (w) => lay(w, 'rock', 60, 120, w.behemoth.y - 40, w.behemoth.y + 40)],
      ['skimmer', (w) => lay(w, 'car', 200, 280, w.behemoth.y - 60, w.behemoth.y + 60)],
      ['dreadnought', (w) => lay(w, 'building', 60, 140, w.behemoth.y - 40, w.behemoth.y + 40)],
    ];
    for (const [hull, stage] of cases) {
      const commands = (renamed: boolean) => {
        const w = staged(hull, renamed);
        expect(w.behemoth.chassis.id === hull).toBe(!renamed);
        stage(w);
        return drive(w, 3).cmds;
      };
      expect(commands(true), hull).toEqual(commands(false));
    }
  });
});

describe('autopilot driving: the three styles drive differently', () => {
  it('cautious brakes for a row of cars across the field that standard drives through at speed', () => {
    const throttle = (style: BotStyleId) => {
      const w = staged('class2');
      lay(w, 'car', 40, 56, 0, w.terrain.height);
      return botCommand(w, style).throttle;
    };
    expect(throttle('cautious')).toBe(-1);
    expect(throttle('standard')).not.toBe(-1);
  });

  it('aggressive rams a block of cars its hull can crush, where standard goes round', () => {
    const run = (style: BotStyleId) => {
      const w = staged('class2');
      lay(w, 'car', 100, 220, w.behemoth.y - 40, w.behemoth.y + 40);
      return drive(w, 3, style);
    };
    expect(run('standard').moves).toBeGreaterThan(0);
    const aggressive = run('aggressive');
    expect(aggressive.moves).toBe(0);
    expect(aggressive.rams.length).toBeGreaterThan(0);
  });

  it('over a field strewn with cars, cautious brakes, standard cruises, and aggressive surges', () => {
    const run = (style: BotStyleId) => {
      const w = staged('class2');
      // A car every 48 units on and every 64 across, staggered: no line misses them all.
      for (let dx = 60; dx < 600; dx += 48) for (let y = ((dx / 48) % 2) * 32; y < w.terrain.height; y += 64) lay(w, 'car', dx, dx, y, y + 1);
      const r = drive(w, 4, style);
      return { braked: r.braked, surging: r.cmds.filter((c) => c.throttle === 1).length / r.cmds.length };
    };
    const [cautious, standard, aggressive] = [run('cautious'), run('standard'), run('aggressive')];
    expect(cautious.braked).toBe(true);
    expect(standard.braked).toBe(false);
    expect(aggressive.surging).toBeGreaterThan(0.9);
    expect(standard.surging).toBeLessThan(aggressive.surging);
  });
});

describe('autopilot driving: deep water', () => {
  // The user's playtest (Dec 12, 2026): "the bot doesn't avoid deep water that damage the treads". Seen
  // in its runs: a line through the edge of a river, a row off the ford, held all the way across.
  it('a Class II that has just steered off its line swings back onto a ford rather than wade beside it, under every style', () => {
    for (const style of ['cautious', 'standard', 'aggressive'] as const) {
      const w = staged('class2');
      const b = w.behemoth;
      const row = Math.floor(b.y / TS);
      b.y = row * TS + 8;
      // Rock under the lower half of its ground box sends it up the field; then a river with a ford three
      // rows wide, back where it came from: taking it is a swing back, which it otherwise holds out against.
      lay(w, 'rock', 150, 180, b.y + 4, b.y + 60);
      lay(w, 'water', 420, 460, 0, w.terrain.height);
      lay(w, 'shallows', 420, 460, row * TS, (row + 3) * TS);
      const far = b.x + b.chassis.length / 2 + 460 + TS;
      let wettest = 0;
      let highest = b.y;
      for (let i = 0; i < 20 * 60 && b.x - b.chassis.length / 2 < far; i++) {
        w.enemies.length = 0;
        stepWorld(w, botCommand(w, style));
        w.events.length = 0;
        wettest = Math.max(wettest, b.wading.min);
        highest = Math.min(highest, b.y);
      }
      // It went up round the rock, came back down, and crossed with its tracks out of the deep.
      expect(highest, style).toBeLessThan(row * TS);
      expect(b.x - b.chassis.length / 2, style).toBeGreaterThanOrEqual(far);
      expect(wettest, style).toBeLessThan(0.05);
    }
  });

  it('with no crossing in sight a Class II fords all the same; a Strider and a Skimmer cross where they are', () => {
    for (const hull of ['strider', 'skimmer'] as const) {
      const w = staged(hull);
      lay(w, 'water', 170, 250, 0, w.terrain.height);
      expect(drive(w, 4).moves, hull).toBe(0);
    }
    const w = staged('class2');
    lay(w, 'water', 170, 250, 0, w.terrain.height);
    const far = w.behemoth.x + w.behemoth.chassis.length / 2 + 250 + TS;
    drive(w, 20);
    expect(w.behemoth.x - w.behemoth.chassis.length / 2).toBeGreaterThan(far);
  });
});

describe('autopilot driving: an overpass across its road', () => {
  /** A deck 3 columns long over rows covering [y0, y1), `dx` past the nose, a 3-row ramp either side; the tiles' rows. */
  function overpass(w: World, dx: number, y0: number, y1: number) {
    lay(w, 'overpass', dx, dx + 2 * TS, y0, y1);
    const deck = { r0: Math.floor(y0 / TS), r1: Math.ceil(y1 / TS) - 1 };
    lay(w, 'overpassRamp', dx, dx + 2 * TS, (deck.r0 - 3) * TS, deck.r0 * TS);
    lay(w, 'overpassRamp', dx, dx + 2 * TS, (deck.r1 + 1) * TS, (deck.r1 + 4) * TS);
    const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
    const c0 = Math.floor((nose + dx) / TS);
    for (let c = c0; c <= c0 + 2; c++)
      for (let r = deck.r0 - 3; r <= deck.r1 + 3; r++) {
        const t = w.terrain.tile(c, r)!;
        t.hp = 120;
        if (t.mat === 'overpass') t.under = 'road';
      }
    return { c0, ...deck };
  }
  const plowed = (w: World, o: { c0: number; r0: number; r1: number }) => {
    let n = 0;
    for (let c = o.c0; c <= o.c0 + 2; c++) for (let r = o.r0 - 3; r <= o.r1 + 3; r++) if (w.terrain.tile(c, r)!.mat === 'overpassRamp' && w.terrain.tile(c, r)!.state !== 'intact') n++;
    return n;
  };

  it('every hull holds its line down the road and takes the deck on the prow, once: no brake, no ramp, the span down', { timeout: 30_000 }, () => {
    for (const hull of ['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier'] as ChassisId[]) {
      const w = staged(hull);
      const y = w.behemoth.y;
      const o = overpass(w, 150, y - 36, y + 36);
      const r = drive(w, 10);
      expect(r.braked, hull).toBe(false);
      expect(r.moves, hull).toBe(0);
      expect(r.rams.filter((k) => k === 'heavy'), hull).toHaveLength(1);
      expect(plowed(w, o), hull).toBe(0);
      expect(w.terrain.tile(o.c0, o.r0)!.sunk, hull).toBe('overpass');
      expect(w.behemoth.x - w.behemoth.chassis.length / 2, hull).toBeGreaterThan((o.c0 + 3) * TS);
    }
  });

  it("a hull off the deck's middle moves onto it, between the ramps, rather than plow a ramp", () => {
    const w = staged('dreadnought');
    const y = w.behemoth.y;
    // A four-row deck centered a row and a half off the hull's line, its ramp across the line it holds.
    const o = overpass(w, 220, y - 8, y + 56);
    const r = drive(w, 14);
    expect(r.moves).toBeGreaterThan(0);
    expect(r.braked).toBe(false);
    expect(plowed(w, o)).toBe(0);
    expect(w.terrain.tile(o.c0, o.r0)!.sunk).toBe('overpass');
  });
});
