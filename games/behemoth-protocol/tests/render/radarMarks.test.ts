import { describe, expect, it, vi } from 'vitest';
import { ENEMIES } from '../../src/content/enemies';
import { demoCommand } from '../../src/input/demoBot';
import { VEIL_DEPTH } from '../../src/render/effects/weatherView';
import { Interp } from '../../src/render/interp';
import { ADDED_DEPTH, LIGHT_DEPTH } from '../../src/render/light/order';
import { hex, PAL } from '../../src/render/palette';
import { CHEVRON, COMMAND_DEPTH, CommandView } from '../../src/render/views/commandView';
import { JAMMED, RadarTraces, SIGNAL, TRACE_DEPTH, jammedMarks, markRow, servedMarks } from '../../src/render/views/radarView';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { commandedBy, commanders } from '../../src/sim/command';
import { devRadar } from '../../src/sim/dev';
import { stun } from '../../src/sim/emp';
import { battleForces } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { jammerAt } from '../../src/sim/projectiles';
import { served, stepRadars } from '../../src/sim/radar';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

/**
 * The marks over the units a mobile radar gives its track to and a jammer covers (render/views/radarView.ts;
 * the user, Dec 28, 2026: "show which units are affected by radar, similar to the command jeep", and
 * "mark the jammer's units too").
 */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const GREEN = 0x9cf7a8;
const CYAN = hex(PAL.glow);
const STRAW = 0xefe08a;
const DARK = hex(PAL.outline);
const REACH = ENEMIES.mobileRadar.radar!.reach;
const JAM = ENEMIES.hauler.ecm!.range;

type Px = { x: number; y: number; color: number; alpha: number };

/** A scene whose Graphics note their depth and every pixel laid, with its colour and strength; no light in it (as at quality off). */
function sceneOf() {
  const px: Px[] = [];
  const depths: number[] = [];
  const graphics = () => {
    let fill = { color: 0, alpha: 0 };
    const g = {
      setDepth: (d: number) => (depths.push(d), g),
      clear: () => ((px.length = 0), g),
      fillStyle: (color: number, alpha: number) => ((fill = { color, alpha }), g),
      fillRect: (x: number, y: number) => (px.push({ x, y, ...fill }), g),
    };
    return g;
  };
  return { scene: { add: { graphics } } as never, px, depths };
}

/** A quiet field levelled to open ground, nothing on it but the hull, the enemy held still. */
function world(seed = 1): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth });
  w.encounter.off = true;
  w.enemies = [];
  w.dev.frozen = true;
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

/**
 * A radar ahead of the hull; a field battery and a missile launcher in its reach and its jammer's; a light
 * tank in both (not a kind it serves); a battery in its reach beyond its jammer's; a battery beyond both.
 */
function field(w: World) {
  const b = w.behemoth;
  const radar = spawnEnemy(w, 'mobileRadar', b.x + 150, b.y);
  const battery = spawnEnemy(w, 'artillery', b.x + 120, b.y + 70);
  const launcher = spawnEnemy(w, 'missileLauncher', b.x + 120, b.y - 80);
  const tank = spawnEnemy(w, 'lightTank', b.x + 170, b.y + 40);
  const outer = spawnEnemy(w, 'artillery', b.x + 150, b.y - JAM - 40);
  const far = spawnEnemy(w, 'artillery', b.x + 150, b.y + REACH + 30);
  return { radar, battery, launcher, tank, outer, far };
}

const step = (w: World) => stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
const commanded = (w: World, e: Enemy) => !!commandedBy(commanders(w), e);

/** Each unit's marks as the sim's own rules have them (not the view's lists): shown, a track serving it, a jammer covering it, a jeep commanding it. */
function truth(w: World, e: Enemy) {
  const shown = e.alive && !e.hidden;
  return { served: shown && served(w, e) !== null, jammed: shown && jammerAt(w, e.x, e.y) !== null, commanded: commanded(w, e) };
}

/** The pixels of one of a unit's marks (from `markRow`) on the screen, as `color,x,y` keys. */
function placed(e: Enemy, f: { served: boolean; jammed: boolean; commanded: boolean }, color: number): string[] {
  const x = Math.round(viewX(e.x, e.y));
  const y = viewY(e.x);
  const m = markRow(e.def.radius, f.served, f.jammed, f.commanded).find((r) => r.color === color);
  return m ? m.pixels.map(([dx, dy]) => `${color},${x + m.dx + dx},${Math.round(y + m.dy) + dy}`) : [];
}

/**
 * Every unit's marks are drawn where they belong, at full, exactly when the sim's rules give it them:
 * a unit without one has no whole mark of that kind at the place it would stand.
 */
function holdsTo(w: World, px: readonly Px[], what: string): { served: number; jammed: number } {
  const laid = new Set(px.filter((p) => p.alpha === 1).map((p) => `${p.color},${p.x},${p.y}`));
  const n = { served: 0, jammed: 0 };
  for (const e of w.enemies) {
    const f = truth(w, e);
    for (const [kind, color] of [['served', GREEN], ['jammed', CYAN]] as const) {
      const keys = placed(e, { ...f, [kind]: true }, color);
      expect(keys.every((k) => laid.has(k)), `${what}: ${e.def.id} #${e.id} ${kind}`).toBe(f[kind]);
      if (f[kind]) n[kind]++;
    }
  }
  return n;
}

function drawn(w: World): Px[] {
  const s = sceneOf();
  new RadarTraces(s.scene).update(w, new Interp(), 0);
  return s.px;
}

describe("which units carry the radar's mark (servedMarks)", () => {
  it('a served gun in reach while the radar holds its track; not a kind it does not serve, nor one beyond its reach', () => {
    const w = world();
    const { battery, launcher, outer } = field(w);
    expect(servedMarks(w)).toEqual([]);
    stepRadars(w);
    expect(servedMarks(w)).toEqual([battery, launcher, outer]);
    holdsTo(w, drawn(w), 'tracking');
  });

  it('none without a track: before it has one, and the step its line to the hull is broken', () => {
    const w = world();
    const { radar, battery } = field(w);
    step(w);
    expect(servedMarks(w)).toContain(battery);
    // A wall of rock between the radar and the hull.
    const t = w.terrain;
    const b = w.behemoth;
    for (let x = b.x + 60; x < b.x + 70; x += t.tileSize / 2) {
      for (let y = b.y - 30; y <= b.y + 30; y += t.tileSize / 2) {
        const tile = t.tileAt(x, y);
        if (tile) Object.assign(tile, { mat: 'rock', state: 'intact', hp: 1e9 });
      }
    }
    step(w);
    expect(radar.ai.radar?.track).toBe(false);
    expect(servedMarks(w)).toEqual([]);
    holdsTo(w, drawn(w), 'line broken');
  });

  it('gone the step the radar dies or is stunned', () => {
    const killed = world();
    const a = field(killed);
    step(killed);
    expect(servedMarks(killed).length).toBe(3);
    destroyEnemy(killed, a.radar, 'shot');
    expect(servedMarks(killed)).toEqual([]);

    const stunned = world();
    const s = field(stunned);
    step(stunned);
    stun(s.radar, 5);
    step(stunned);
    expect(servedMarks(stunned)).toEqual([]);
    holdsTo(stunned, drawn(stunned), 'stunned');
  });

  it('gone the step the unit leaves its reach or dies, and back the step it comes in', () => {
    const w = world();
    const { radar, battery, launcher, outer, far } = field(w);
    step(w);
    expect(servedMarks(w)).not.toContain(far);
    far.y = radar.y + REACH - 1;
    expect(servedMarks(w)).toContain(far);
    battery.x = radar.x + REACH + 1;
    battery.y = radar.y;
    expect(servedMarks(w)).not.toContain(battery);
    destroyEnemy(w, launcher, 'shot');
    expect(servedMarks(w)).toEqual([outer, far]);
  });

  it('none over a unit hidden in cover (the mark must not give it away), though the track still serves it', () => {
    const w = world();
    const { battery, launcher, outer } = field(w);
    step(w);
    battery.hidden = true;
    expect(served(w, battery)).not.toBeNull();
    expect(servedMarks(w)).toEqual([launcher, outer]);
    holdsTo(w, drawn(w), 'hidden');
  });
});

describe("which units carry the jammer's mark (jammedMarks)", () => {
  it("every unit within a jammer's reach, the radar itself among them, whatever its kind; none beyond it", () => {
    const w = world();
    const { radar, battery, launcher, tank, outer, far } = field(w);
    // No track needed: the jammer is not the radar's track.
    expect(jammedMarks(w)).toEqual([radar, battery, launcher, tank]);
    for (const e of [outer, far]) expect(jammerAt(w, e.x, e.y)).toBeNull();
    // Just inside and just outside.
    outer.y = radar.y - JAM;
    expect(jammedMarks(w)).toContain(outer);
    outer.y = radar.y - JAM - 1;
    expect(jammedMarks(w)).not.toContain(outer);
    holdsTo(w, drawn(w), 'jammed');
  });

  it("a convoy hauler's units the same, the hauler too", () => {
    const w = world();
    const b = w.behemoth;
    const hauler = spawnEnemy(w, 'hauler', b.x + 100, b.y - 100);
    const near = spawnEnemy(w, 'gunTruck', b.x + 100 + JAM - 10, b.y - 100);
    const away = spawnEnemy(w, 'gunTruck', b.x + 100, b.y - 100 + JAM + 10);
    expect(jammedMarks(w)).toEqual([hauler, near]);
    expect(jammedMarks(w)).not.toContain(away);
    holdsTo(w, drawn(w), 'hauler');
  });

  it('gone the step the jammer dies; kept while it is stunned or past the frame, since it still turns a missile then', () => {
    const w = world();
    const { radar, battery } = field(w);
    stun(radar, 5);
    step(w);
    expect(jammedMarks(w)).toContain(battery);
    expect(servedMarks(w)).toEqual([]);
    radar.x = battery.x = w.frame.left + 2000;
    expect(jammedMarks(w)).toContain(battery);
    destroyEnemy(w, radar, 'shot');
    expect(jammedMarks(w)).toEqual([]);
    holdsTo(w, drawn(w), 'jammer dead');
  });

  it('none over a unit hidden in cover, though a missile would still be turned there', () => {
    const w = world();
    const { radar, battery, launcher, tank } = field(w);
    tank.hidden = true;
    expect(jammerAt(w, tank.x, tank.y)).toBe(radar);
    expect(jammedMarks(w)).toEqual([radar, battery, launcher]);
    holdsTo(w, drawn(w), 'hidden');
  });
});

describe('the marks as drawn (RadarTraces)', () => {
  const keys = (pixels: readonly (readonly [number, number])[]) => pixels.map(([x, y]) => `${x},${y}`).sort();
  const size = (pixels: readonly (readonly [number, number])[]) => [Math.max(...pixels.map(([x]) => x)) - Math.min(...pixels.map(([x]) => x)) + 1, Math.max(...pixels.map(([, y]) => y)) + 1];

  it("the radar's: five wide and three high like the jeep's chevron, and plainly not it, an arc over a dot", () => {
    expect(size(SIGNAL)).toEqual([5, 3]);
    expect(size(SIGNAL)).toEqual(size(CHEVRON));
    expect(keys(SIGNAL)).not.toEqual(keys(CHEVRON));
    expect(new Set(keys(SIGNAL)).size).toBe(SIGNAL.length);
    expect(keys(SIGNAL.filter(([, y]) => y === 0))).toEqual(['-1,0', '0,0', '1,0']);
    expect(keys(SIGNAL.filter(([, y]) => y === 1))).toEqual(['-2,1', '2,1']);
    expect(SIGNAL.filter(([, y]) => y === 2)).toEqual([[0, 2]]);
  });

  it("the jammer's: a cross three wide and three high, plainly neither", () => {
    expect(size(JAMMED)).toEqual([3, 3]);
    expect(keys(JAMMED)).toEqual(['-1,0', '-1,2', '0,1', '1,0', '1,2']);
    for (const other of [SIGNAL, CHEVRON]) expect(keys(JAMMED)).not.toEqual(keys(other));
  });

  it('each its own colour at full, the trace\'s green and the jammer\'s cyan, every pixel with a dark one under it to the lower right', () => {
    const w = world();
    const { launcher } = field(w);
    stepRadars(w);
    const px = drawn(w);
    const f = { served: true, jammed: true, commanded: false };
    const laid = new Map(px.map((p) => [`${p.color},${p.x},${p.y}`, p.alpha]));
    const dark = new Set(px.filter((p) => p.color === DARK).map((p) => `${p.x},${p.y}`));
    for (const color of [GREEN, CYAN]) {
      const mark = placed(launcher, f, color);
      expect(mark.length).toBe(color === GREEN ? SIGNAL.length : JAMMED.length);
      for (const k of mark) {
        expect(laid.get(k)).toBe(1);
        const [, x, y] = k.split(',').map(Number);
        expect(dark.has(`${x! + 1},${y! + 1}`)).toBe(true);
      }
    }
    // Neither is the jeep's straw, the scrambler's magenta, or the laser's pink.
    for (const not of [STRAW, hex(PAL.scrambler)]) expect(px.some((p) => p.color === not)).toBe(false);
  });

  it("stand where the chevron stands, side by side, their foot the jeep's lift and a row for the dark pixels over the unit's top edge", () => {
    for (const r of [4, 8, 12]) {
      const alone = markRow(r, true, false, false);
      expect(alone.length).toBe(1);
      expect(alone[0]!.dx).toBe(0);
      expect(alone[0]!.dy + 3 + 3).toBe(-r);
      expect(markRow(r, false, true, false)[0]!.dx).toBe(0);
      const both = markRow(r, true, true, false);
      expect(both.map((m) => m.color)).toEqual([GREEN, CYAN]);
      expect(both[0]!.dy).toBe(both[1]!.dy);
      // The arc's right foot, a pixel for its dark one and a clear one, then the cross; the pair about the middle.
      expect(both[1]!.dx - 1 - (both[0]!.dx + 2)).toBe(3);
      expect(Math.abs(both[0]!.dx - 2 + (both[1]!.dx + 1))).toBeLessThanOrEqual(1);
      expect(markRow(r, false, false, false)).toEqual([]);
    }
  });

  it("are drawn over the light and its colour, the night's veil, and a storm's rain, at the jeep's depth, by a view that asks for no light (so at quality off too)", () => {
    const s = sceneOf();
    new RadarTraces(s.scene);
    expect(s.depths).toEqual([TRACE_DEPTH]);
    expect(TRACE_DEPTH).toBe(COMMAND_DEPTH);
    expect(TRACE_DEPTH).toBeGreaterThan(LIGHT_DEPTH);
    expect(TRACE_DEPTH).toBeGreaterThan(ADDED_DEPTH);
    expect(TRACE_DEPTH).toBeGreaterThan(VEIL_DEPTH + 0.1);
  });

  it('a unit a jeep commands, a radar serves, and a jammer covers shows all three: the radar\'s and the jammer\'s on the row over the chevron, no pixel of one on another', () => {
    const w = world();
    const { battery, launcher } = field(w);
    spawnEnemy(w, 'commandJeep', w.behemoth.x + 130, w.behemoth.y + 150);
    stepRadars(w);
    expect(truth(w, battery)).toEqual({ served: true, jammed: true, commanded: true });
    expect(truth(w, launcher)).toEqual({ served: true, jammed: true, commanded: false });
    const radarScene = sceneOf();
    const jeepScene = sceneOf();
    new RadarTraces(radarScene.scene).update(w, new Interp(), 0);
    new CommandView(jeepScene.scene).update(w, new Interp());
    holdsTo(w, radarScene.px, 'all three');
    // Round the battery: the green, the cyan, and the straw marks, each with its dark pixels, never share a place.
    const bx = Math.round(viewX(battery.x, battery.y));
    const by = Math.round(viewY(battery.x));
    const round = (p: Px) => Math.abs(p.x - bx) <= 8 && p.y < by && p.y > by - 30;
    const own = (px: Px[], color: number) => {
      const lit = px.filter((p) => round(p) && p.color === color);
      return new Set([...lit.map((p) => `${p.x},${p.y}`), ...lit.map((p) => `${p.x + 1},${p.y + 1}`)]);
    };
    const count = (px: Px[], color: number) => px.filter((p) => round(p) && p.color === color).length;
    expect([count(radarScene.px, GREEN), count(radarScene.px, CYAN), count(jeepScene.px, STRAW)]).toEqual([SIGNAL.length, JAMMED.length, CHEVRON.length]);
    const sets = [own(radarScene.px, GREEN), own(radarScene.px, CYAN), own(jeepScene.px, STRAW)];
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) for (const k of sets[i]!) expect(sets[j]!.has(k), `${i} ${j} at ${k}`).toBe(false);
    // Both wholly over the chevron, a clear row between.
    const ys = (s: Set<string>) => [...s].map((k) => Number(k.split(',')[1]));
    expect(Math.max(...ys(sets[0]!), ...ys(sets[1]!))).toBeLessThan(Math.min(...ys(sets[2]!)) - 1);
  });
});

/** A long guns battle at threat 12, the autopilot driving, with a radar beside a battery and one beside a launcher put down as it starts (the `?radar=` lever's setups). */
function radarBattle(seed: number): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 12, mix: battleForces(12, 'longGuns', 'temperate', null).mix, recipe: { biome: 'temperate', approach: null } });
  stepWorld(w, demoCommand(w));
  devRadar(w, 'battery');
  devRadar(w, 'launcher');
  w.events.length = 0;
  return w;
}

/** A convoy chase, the autopilot driving. */
function chaseBattle(seed: number): World {
  return createWorld({ seed, frameWidth: 324, fieldRows: 21, behemoth: newRun(seed, 'class2').behemoth, objective: { mode: 'chase', strength: 'normal' } });
}

describe('in seeded battles', () => {
  it('every step, each unit carries the marks the sim gives it and no others (long guns with radars, and convoy chases)', () => {
    for (const [make, seeds] of [[radarBattle, [1, 2, 3, 4]], [chaseBattle, [1, 2, 3]]] as const) {
      for (const seed of seeds) {
        const w = make(seed);
        const s = sceneOf();
        const view = new RadarTraces(s.scene);
        const ip = new Interp();
        const n = { served: 0, jammed: 0 };
        for (let i = 0; i < 15 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
          stepWorld(w, demoCommand(w));
          w.events.length = 0;
          view.update(w, ip, w.time);
          if (i % 3) continue;
          const got = holdsTo(w, s.px, `${make.name} ${seed} step ${i}`);
          n.served += got.served;
          n.jammed += got.jammed;
        }
        expect(n.jammed, `${make.name} ${seed}`).toBeGreaterThan(0);
        if (make === radarBattle) expect(n.served, `${make.name} ${seed}`).toBeGreaterThan(0);
      }
    }
  }, 90_000);

  it('drawing the marks reads the battle and changes nothing: it plays the same with the view drawn every step as without', () => {
    const print = (make: (seed: number) => World, seed: number, drawn: boolean) => {
      const w = make(seed);
      const s = sceneOf();
      const view = drawn ? new RadarTraces(s.scene) : null;
      const ip = new Interp();
      let marks = 0;
      for (let i = 0; i < 20 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
        stepWorld(w, demoCommand(w));
        w.events.length = 0;
        view?.update(w, ip, w.time);
        if (drawn) marks += servedMarks(w).length + jammedMarks(w).length;
      }
      const b = w.behemoth;
      return { marks, print: JSON.stringify([w.tick, w.stats.kills, b.x, b.y, b.heading, w.projectiles.length, w.enemies.map((e) => [e.id, e.def.id, e.alive, e.x, e.y, e.hp, e.ai.radar?.track ?? null])]) };
    };
    for (const make of [radarBattle, chaseBattle]) {
      for (const seed of [1, 2, 3]) {
        const drawn = print(make, seed, true);
        expect(drawn.marks, `${make.name} ${seed}`).toBeGreaterThan(0);
        expect(drawn.print, `${make.name} ${seed}`).toBe(print(make, seed, false).print);
      }
    }
  }, 90_000);
});
