import { describe, expect, it } from 'vitest';
import { BOT_STYLE_IDS, BOT_STYLES } from '../../src/content/botStyles';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { MaterialId } from '../../src/content/terrain';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand } from '../../src/input/demoBot';
import { DRIVE } from '../../src/input/bot/drive';
import { mountPosition } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { pursuitLead } from '../../src/sim/monolith';
import { newRun } from '../../src/sim/run';
import { aimsByHull } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The bot in a Pursuit (SPEC §4.4): it keeps its lead, and goes for the command post. */

const OPTS = { seed: 2, frameWidth: 324, fieldRows: 36 };
const TS = TERRAIN_GEN.tileSize;

/**
 * A Pursuit on open ground with nothing on the field, the hull on its lane, the Monolith `lead` seconds
 * of the hull's rated cruise behind (the bot's own measure; capped at the ceiling).
 */
function pursuit(lead: number, hull: ChassisId = 'class2'): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(2, hull).behemoth, objective: { mode: 'pursuit', strength: 'normal', monolith: { lead: lead * CHASSIS[hull].speed.cruise } } });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.enemies.length = 0;
  const b = w.behemoth;
  b.y = w.terrain.laneY(b.x + DRIVE.lookAhead);
  for (let col = Math.floor(b.x / TS) - 2; col < Math.floor((frameRight(w.frame) + 80) / TS); col++)
    for (let row = 0; row < w.terrain.rows; row++) Object.assign(w.terrain.tile(col, row)!, { mat: 'ground', state: 'intact', seen: false });
  return w;
}

/** Fills tiles `dx0` to `dx1` ahead of the nose, across the whole field. */
function across(w: World, mat: MaterialId, dx0: number, dx1: number, seen = false): void {
  const nose = w.behemoth.x + w.behemoth.chassis.length / 2;
  for (let col = Math.floor((nose + dx0) / TS); col <= Math.floor((nose + dx1) / TS); col++)
    for (let row = 0; row < w.terrain.rows; row++) Object.assign(w.terrain.tile(col, row)!, { mat, state: 'intact', seen });
}

/** A unit in sight ahead (in view, not hidden). */
function unit(w: World, id: Parameters<typeof spawnEnemy>[1], dx: number, dy: number): Enemy {
  const e = spawnEnemy(w, id, w.behemoth.x + dx, w.behemoth.y + dy);
  e.hidden = false;
  return e;
}

/** A command post standing ahead, as the sim stands a Pursuit's. */
function post(w: World, dx: number, dy: number): Enemy {
  const e = unit(w, 'commandPost', dx, dy);
  e.objective = true;
  e.heading = e.turret = Math.PI;
  return e;
}

/** A side of the field with room for `dy` across it. */
const side = (w: World, dy: number) => (w.behemoth.y + dy < w.terrain.height - 40 ? 1 : -1);

describe('the bot keeps its lead', () => {
  it('surges for a short lead over open ground under every style, a unit in sight or not', () => {
    for (const style of BOT_STYLE_IDS) {
      const { surge, press } = BOT_STYLES[style].drive.lead;
      for (const lead of [(surge + press) / 2, press / 2]) {
        const w = pursuit(lead);
        unit(w, 'lightTank', 220, side(w, 80) * 80);
        expect(pursuitLead(w)! / w.behemoth.chassis.speed.cruise).toBeCloseTo(lead, 1);
        expect(botCommand(w, style).throttle, `${style} at ${lead} s`).toBe(1);
      }
    }
    // Were nothing behind it, the cautious style would not surge with a unit in sight.
    const calm = pursuit(1);
    unit(calm, 'lightTank', 220, side(calm, 80) * 80);
    calm.monolith = null;
    expect(botCommand(calm, 'cautious').throttle).not.toBe(1);
  });

  it('with a long lead drives as it would with no Monolith at all', () => {
    for (const style of BOT_STYLE_IDS) {
      const w = pursuit(1e3);
      unit(w, 'lightTank', 220, side(w, 80) * 80);
      across(w, 'car', 40, 56);
      expect(pursuitLead(w)! / w.behemoth.chassis.speed.cruise).toBeGreaterThan(BOT_STYLES[style].drive.lead.surge);
      const cmd = botCommand(w, style);
      w.monolith = null;
      expect(botCommand(w, style), style).toEqual(cmd);
    }
  });

  it('short of its lead holds cruise into what it pays for and brakes only for what it can’t crush; pressed, it surges into either', () => {
    const throttle = (lead: number, mat: MaterialId, seen = false) => {
      const w = pursuit(lead);
      across(w, mat, 40, 56, seen);
      return botCommand(w, 'cautious').throttle;
    };
    const { surge, press } = BOT_STYLES.cautious.drive.lead;
    // A row of cars across the field: the cautious style brakes for it with the lead long.
    expect(throttle(1e3, 'car')).toBe(-1);
    expect(throttle((surge + press) / 2, 'car')).toBe(0);
    expect(throttle(press / 2, 'car')).toBe(1);
    // A row of swept mines across it: still braked for while the lead is only short.
    expect(throttle((surge + press) / 2, 'mine', true)).toBe(-1);
    expect(throttle(press / 2, 'mine', true)).toBe(1);
  });
});

describe('the bot goes for the command post', () => {
  it('aims at the post in sight before a nearer unit', () => {
    const w = pursuit(1e3);
    const tank = unit(w, 'lightTank', 90, 0);
    const p = post(w, 260, side(w, 40) * 40);
    const cmd = botCommand(w, 'standard');
    expect(cmd.aimX).toBeCloseTo(p.x);
    expect(cmd.aimY).toBeCloseTo(p.y);
    expect(cmd.fireMissile).toBe(true);
    expect(tank.alive).toBe(true);
  });

  it('a hull with no turret turns onto the post and brings its forward guns to bear', () => {
    const w = pursuit(1e3, 'lance');
    const b = w.behemoth;
    expect(aimsByHull(b)).toBe(true);
    const casemate = b.hardpoints.find((h) => h.slot.id === 'casemate')!;
    const p = post(w, 260, side(w, 110) * 110);
    const off = () => {
      const m = mountPosition(b, casemate);
      return Math.abs(Math.atan2(p.y - m.y, p.x - m.x) - b.heading);
    };
    const before = off();
    let closest = before;
    for (let i = 0; i < 60 * 4 && p.alive && p.x > b.x + 60; i++) {
      stepWorld(w, botCommand(w, 'standard'));
      w.events.length = 0;
      closest = Math.min(closest, off());
    }
    expect(closest).toBeLessThan(before / 2);
  });

  it('with no gun that could shoot it, steers onto the post and plows it', () => {
    const run = (chase: boolean) => {
      const w = pursuit(1e3);
      const b = w.behemoth;
      for (const h of b.hardpoints) Object.assign(h, { weapon: null, ammo: null, shell: null, binding: null });
      const p = post(w, 240, side(w, 50) * 50);
      if (!chase) w.monolith = null;
      for (let i = 0; i < 60 * 10 && p.alive && p.x > b.x - 40; i++) {
        stepWorld(w, botCommand(w, 'standard'));
        w.events.length = 0;
      }
      return p.alive;
    };
    expect(run(true)).toBe(false);
    // With no Monolith behind it the same unarmed hull drives its own line past the post.
    expect(run(false)).toBe(true);
  });
});
