import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { battleLayout, RESOLUTION } from '../../src/config';
import type { ConditionId } from '../../src/content/conditions';
import { CONDITION, LIGHT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { CommandView } from '../../src/render/views/commandView';
import { FireView } from '../../src/render/views/fireView';
import { Interp } from '../../src/render/interp';
import { markerAlpha } from '../../src/render/views/jumpView';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { startLight } from '../../src/render/light/lightSwitch';
import { LockViews } from '../../src/render/views/lockView';
import { byNight, COVER_FADE, onBeat, onFade, revealed, stepReveal } from '../../src/render/reveal';
import { UnitFx, type StatusEmitter } from '../../src/render/effects/statusFx';
import { ThreatIndicators } from '../../src/render/hud/threatIndicators';
import { TILE } from '../../src/render/views/tileFrames';
import { UnitViews } from '../../src/render/views/unitViews';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { hiddenNow } from '../../src/sim/concealment';
import { createCondition, sightRadius } from '../../src/sim/conditions';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { Rng } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * What the dark hid fades in (SPEC §11.5 "Night"; render/reveal.ts): by night a unit the sim shows
 * comes up from nothing over `LIGHT.reveal.seconds`, with everything drawn with it, and goes out the
 * same way; by day, and in a clear battle, everything is drawn as before. Nothing here draws: the
 * views draw into stand-ins that keep what they were last set to.
 */

vi.mock('phaser', () => ({
  default: { Math: { Clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)) }, Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} },
}));

afterEach(() => vi.unstubAllGlobals());

const DT = 1 / 60;
/** The most a unit's share may change in a frame. */
const STEP = DT / LIGHT.reveal.seconds;
const EPS = 1e-9;
const LAYOUT = battleLayout(RESOLUTION, TILE);

/** A Phaser image as the views use it: what it was last set to (its alpha, whether it is shown, whether it is tinted white); every other call is taken and gives it back. */
class Picture {
  alpha = 1;
  visible = true;
  white = false;
  width = 8;
  height = 8;
  rotation = 0;
  constructor(readonly scene: unknown) {}
  setAlpha(a: number): this {
    this.alpha = a;
    return this;
  }
  setVisible(v: boolean): this {
    this.visible = v;
    return this;
  }
  setTint(): this {
    this.white = true;
    return this;
  }
  clearTint(): this {
    this.white = false;
    return this;
  }
  setRotation(r: number): this {
    this.rotation = r;
    return this;
  }
  /** How strongly it is drawn: nothing while it is not shown. */
  get drawn(): number {
    return this.visible ? this.alpha : 0;
  }
}

/** A Phaser graphics as the marks use it: the alpha of every line and fill since it was last cleared. */
class Strokes {
  alphas: number[] = [];
  clear(): this {
    this.alphas = [];
    return this;
  }
  lineStyle(_w: number, _c: number, a: number): this {
    this.alphas.push(a);
    return this;
  }
  fillStyle(_c: number, a: number): this {
    this.alphas.push(a);
    return this;
  }
  /** The strongest drawn (0: none). */
  get most(): number {
    return Math.max(0, ...this.alphas);
  }
}

/** `o` with every method it has not got taken and giving it back. */
function standIn<T extends object>(o: T): T {
  const proxy: T = new Proxy(o, { get: (t, k) => (k in t ? Reflect.get(t, k, proxy) : () => proxy) });
  return proxy;
}

/** A scene whose `add` makes stand-ins, and every graphics it made. */
function fakeScene(): Phaser.Scene & { graphics: Strokes[] } {
  const graphics: Strokes[] = [];
  const scene = {
    graphics,
    add: {
      image: () => standIn(new Picture(scene)),
      graphics: () => {
        const g = standIn(new Strokes());
        graphics.push(g);
        return g;
      },
    },
  };
  return scene as unknown as Phaser.Scene & { graphics: Strokes[] };
}

/** The page at a quality, its light layer stood in for (none at off). */
async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} }, rides: () => {}, still: () => {} } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

/** Each unit's view, and every picture of it by name. */
function picturesOf(views: UnitViews): Map<number, Map<string, Picture>> {
  const out = new Map<number, Map<string, Picture>>();
  for (const [id, view] of (views as unknown as { enemies: Map<number, Record<string, unknown>> }).enemies) {
    const pics = new Map<string, Picture>();
    for (const [name, v] of Object.entries(view)) {
      if (v instanceof Picture) pics.set(name, v);
      if (Array.isArray(v)) v.forEach((x: Record<string, unknown>, i) => Object.entries(x).forEach(([part, p]) => p instanceof Picture && pics.set(`${name}.${i}.${part}`, p)));
    }
    out.set(id, pics);
  }
  return out;
}
/** A glint is a telegraph: it comes and goes with the shot it tells of, as strong as its unit is drawn. */
const isGlint = (name: string) => name.endsWith('glint');

function world(condition?: ConditionId): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 3, behemoth: newRun(3, 'class2').behemoth, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

/** The pilot battle's ground by night (as tests/dev/quality.test.ts), with units of every kind of picture out past sight ahead, its standard bot driving. */
function nightBattle(): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'night' });
  const b = w.behemoth;
  const far = sightRadius(w)! + 30;
  const kinds = ['lightTank', 'infantry', 'jumpTroops', 'siegeTank', 'commandJeep', 'spiderWalker', 'apc', 'weaponsTeam', 'lightTank', 'infantry'] as const;
  kinds.forEach((id, i) => spawnEnemy(w, id, b.x + far + 12 * i, b.y - 70 + 16 * i));
  return w;
}

/** A storm battle on the same ground, a squall building from its first second, with the same units out past the squall's sight at its height, its standard bot driving. */
function stormBattle(): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'storm' });
  const c = (w.condition = createCondition('storm', 11, 1))!;
  c.squall = 1;
  const far = sightRadius(w)! + 30;
  c.squall = 0;
  const b = w.behemoth;
  const kinds = ['lightTank', 'infantry', 'jumpTroops', 'siegeTank', 'commandJeep', 'spiderWalker', 'apc', 'weaponsTeam', 'lightTank', 'infantry'] as const;
  kinds.forEach((id, i) => spawnEnemy(w, id, b.x + far + 12 * i, b.y - 70 + 16 * i));
  return w;
}

/** A battle in `id` with a squall at its height from the start (and nothing scheduled to strike), its world not stepped: the sim's sight is the squall's. */
function inSquall(id: 'storm' | 'thunderstorm' = 'storm'): World {
  const w = world(id);
  const c = (w.condition = createCondition(id, 3, -CONDITION.storm.ramp))!;
  c.squall = 1;
  if (c.lightning) c.lightning.next = Infinity;
  return w;
}

/** One frame of a unit as drawn: whether the sim hides it, its share, whether it is on the fade, its hit points, whether its body is white, and how strongly each of its pictures is drawn. */
interface Seen {
  hidden: boolean;
  share: number;
  fade: boolean;
  hp: number;
  white: boolean;
  pics: Record<string, number>;
}

/**
 * The night battle (or `battle`) played `frames` frames at `quality`, one sim step a frame, its units
 * drawn each frame: what was drawn of each, and a hash of the sim's state at the end.
 */
async function played(quality: 'full' | 'low' | 'off', frames = 1500, battle = nightBattle): Promise<{ seen: Map<number, Seen>[]; hash: string }> {
  await at(quality);
  const w = battle();
  const views = new UnitViews(fakeScene());
  const ip = new Interp();
  const seen: Map<number, Seen>[] = [];
  for (let i = 0; i < frames; i++) {
    stepWorld(w, demoCommand(w));
    stepReveal(w, DT);
    views.update(w, ip, DT, w.frame.left - 64);
    const pics = picturesOf(views);
    const now = new Map<number, Seen>();
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const p = pics.get(e.id)!;
      now.set(e.id, { hidden: e.hidden, share: revealed(e), fade: onFade(e), hp: e.hp, white: p.get('body')!.white, pics: Object.fromEntries([...p].map(([name, pic]) => [name, pic.drawn])) });
    }
    seen.push(now);
  }
  const b = w.behemoth;
  const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp, e.heading, e.hidden]), w.projectiles.length]));
  return { seen, hash };
}

/** The units drawn in each frame (their body drawn at all). */
const drawnSets = (seen: Map<number, Seen>[]) => seen.map((f) => [...f].filter(([, s]) => s.pics.body! > 0).map(([id]) => id).join(','));

describe('the share (render/reveal.ts)', () => {
  it('by night: from the step the sim shows a unit it rises by a frame\'s share of the fade to 1, never in one frame; from the step it hides it, down the same way; it holds while paused', () => {
    const w = world('night');
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + 60, b.y);
    tank.hidden = true;
    stepReveal(w, DT);
    expect(revealed(tank)).toBe(0);
    tank.hidden = false;
    const up: number[] = [];
    for (let i = 0; i < 30; i++) {
      stepReveal(w, DT);
      up.push(revealed(tank));
    }
    expect(up[0]).toBeCloseTo(STEP, 12);
    expect(up[0]).toBeLessThan(1);
    up.forEach((s, i) => expect(s).toBeCloseTo(Math.min(1, (i + 1) * STEP), 12));
    // Full over the fade's length, and not before.
    expect(up.findIndex((s) => s === 1)).toBe(Math.ceil(LIGHT.reveal.seconds / DT - EPS) - 1);
    tank.hidden = true;
    stepReveal(w, DT);
    expect(revealed(tank)).toBeCloseTo(1 - STEP, 12);
    // Paused: the battle scene steps it with nothing.
    for (let i = 0; i < 10; i++) stepReveal(w, 0);
    expect(revealed(tank)).toBeCloseTo(1 - STEP, 12);
    for (let i = 0; i < 30; i++) stepReveal(w, DT);
    expect(revealed(tank)).toBe(0);
  });

  it('a unit in view when it is first counted (the battle\'s start, one made in plain sight) is drawn at once, and one hidden then is not drawn at all', () => {
    const w = world('night');
    const b = w.behemoth;
    const near = spawnEnemy(w, 'lightTank', b.x + 60, b.y);
    const far = spawnEnemy(w, 'lightTank', b.x + sightRadius(w)! + 40, b.y);
    expect([near.hidden, far.hidden]).toEqual([false, true]);
    stepReveal(w, DT);
    expect([revealed(near), revealed(far)]).toEqual([1, 0]);
  });

  it('by day, in a clear battle (`?sun=night` included: it hides nothing by the dark), and before it is stepped: what the sim says, at once', () => {
    const w = world();
    expect(byNight(w)).toBe(false);
    expect(byNight(world('night'))).toBe(true);
    const tank = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    for (const hidden of [true, false, true]) {
      tank.hidden = hidden;
      stepReveal(w, DT);
      expect(revealed(tank)).toBe(hidden ? 0 : 1);
    }
    // A night battle's unit never stepped reads as the sim says (the views' own tests set `hidden` by hand).
    const n = world('night');
    const lone = spawnEnemy(n, 'lightTank', n.behemoth.x + 60, n.behemoth.y);
    lone.hidden = true;
    expect(revealed(lone)).toBe(0);
  });
});

describe('a night battle as drawn', () => {
  it('at full, low, and off: the same units drawn frame for frame; none the sim hides but one fading out, from the step it was hidden, for no longer than the fade; each never fully drawn in its first frame, and everything drawn with it rising and falling by no more than a step a frame, never stronger than the unit', async () => {
    const runs = { full: await played('full'), low: await played('low'), off: await played('off') };
    expect(drawnSets(runs.low.seen)).toEqual(drawnSets(runs.full.seen));
    expect(drawnSets(runs.off.seen)).toEqual(drawnSets(runs.full.seen));
    for (const { seen } of Object.values(runs)) {
      let ins = 0;
      let outs = 0;
      const hiddenSince = new Map<number, number>();
      seen.forEach((now, i) => {
        for (const [id, s] of now) {
          const was = seen[i - 1]?.get(id);
          if (s.hidden && !(was?.hidden ?? true)) hiddenSince.set(id, i);
          if (!s.hidden) hiddenSince.delete(id);
          // Hidden: nothing of it, or fading out from the step it was hidden for no longer than the fade.
          if (s.hidden && s.share > 0) expect(i - hiddenSince.get(id)!, `unit ${id}, frame ${i}`).toBeLessThan(LIGHT.reveal.seconds / DT + 1);
          // (A glint on a unit the sim hides while it lines up a shot is a warning, shown whole: tested on its own below.)
          if (s.share === 0) for (const [name, d] of Object.entries(s.pics)) if (!(s.hidden && isGlint(name))) expect(d, `unit ${id} ${name}, frame ${i}`).toBe(0);
          // Its body is its share; nothing of it is drawn stronger.
          expect(s.pics.body, `unit ${id}, frame ${i}`).toBeCloseTo(s.share, 12);
          for (const [name, d] of Object.entries(s.pics)) if (!(s.hidden && isGlint(name))) expect(d, `unit ${id} ${name}, frame ${i}`).toBeLessThanOrEqual(s.share + EPS);
          if (!was) continue;
          if (was.share === 0 && s.share > 0) {
            ins++;
            expect(s.pics.body, `unit ${id} in its first frame, ${i}`).toBeLessThan(1);
          }
          if (was.share === 1 && s.share < 1) outs++;
          for (const [name, d] of Object.entries(s.pics)) if (!isGlint(name)) expect(Math.abs(d - (was.pics[name] ?? 0)), `unit ${id} ${name}, frame ${i}`).toBeLessThanOrEqual(STEP + EPS);
        }
      });
      // The battle had units coming into sight and going out of it.
      expect(ins).toBeGreaterThanOrEqual(3);
      expect(outs).toBeGreaterThanOrEqual(1);
    }
  }, 60_000);

  it('the same battle, stepped twice, draws the same shares frame for frame', async () => {
    const one = await played('full', 300);
    const two = await played('full', 300);
    expect(JSON.stringify(two.seen.map((f) => [...f]))).toBe(JSON.stringify(one.seen.map((f) => [...f])));
  }, 30_000);

  it('the sim is untouched: the same state hash at full, low, and off, and with the fade set very short', async () => {
    const full = (await played('full', 400)).hash;
    expect((await played('low', 400)).hash).toBe(full);
    expect((await played('off', 400)).hash).toBe(full);
    const was = LIGHT.reveal.seconds;
    try {
      (LIGHT.reveal as { seconds: number }).seconds = 0.001;
      expect((await played('full', 400)).hash).toBe(full);
    } finally {
      (LIGHT.reveal as { seconds: number }).seconds = was;
    }
  }, 60_000);
});

describe('the white flash', () => {
  /** A tank drawn frame by frame as the sim hides it and shows it: whether its body is tinted white, and how strongly it is drawn. */
  async function tank(make: () => World, script: (e: Enemy, i: number, w: World) => void, frames: number): Promise<{ white: boolean; drawn: number }[]> {
    await at('full');
    const w = make();
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    e.hidden = true;
    const views = new UnitViews(fakeScene());
    const out: { white: boolean; drawn: number }[] = [];
    for (let i = 0; i < frames; i++) {
      script(e, i, w);
      stepReveal(w, DT);
      views.update(w, new Interp(), DT, -Infinity);
      const body = picturesOf(views).get(e.id)!.get('body')!;
      out.push({ white: body.white, drawn: body.drawn });
    }
    return out;
  }

  it('by night a unit coming into sight gives none; one hit still does', async () => {
    const f = await tank(() => world('night'), (e, i) => {
      if (i === 5) e.hidden = false;
      if (i === 40) e.hp -= 1;
    }, 50);
    expect(f.slice(0, 40).some((x) => x.white)).toBe(false);
    expect(f[40]!.white).toBe(true);
  });

  it('by day a unit leaving a wood draws exactly as before, in a clear battle and inside a squall\'s sight: the 0.12 s reveal with its flash, the 0.5 s fade out; a hit flashes', async () => {
    for (const make of [() => world(), () => inSquall()]) {
      const f = await tank(make, (e, i) => {
        if (i === 5) e.hidden = false;
        if (i === 30) e.hidden = true;
        if (i === 70) e.hp -= 1;
      }, 72);
      // Before: hidden from the start, never drawn.
      expect(f.slice(0, 5).every((x) => x.drawn === 0 && !x.white)).toBe(true);
      // Spotted: white at once, up by a frame's share of 0.12 s.
      expect(f[5]!.white).toBe(true);
      for (let i = 5; i < 30; i++) expect(f[i]!.drawn, `frame ${i}`).toBeCloseTo(Math.min(1, ((i - 4) * DT) / 0.12), 9);
      // The flash lasts 0.06 s.
      expect(f.slice(5, 30).filter((x) => x.white).length).toBe(Math.floor(0.06 / DT));
      // Hidden again: down by a frame's share of 0.5 s, with no flash.
      for (let i = 30; i < 60; i++) expect(f[i]!.drawn, `frame ${i}`).toBeCloseTo(Math.max(0, 1 - ((i - 29) * DT) / 0.5), 9);
      expect(f.slice(30, 70).some((x) => x.white)).toBe(false);
      expect(f[70]!.white).toBe(true);
    }
  });

  it('in a squall a unit coming inside its sight gives none, and none going out; one hit still does', async () => {
    const f = await tank(inSquall, (e, i, w) => {
      const b = w.behemoth;
      const sight = sightRadius(w)!;
      if (i === 0) e.x = b.x + sight + 30;
      if (i === 5) e.x = b.x + 60;
      if (i === 30) e.x = b.x + sight + 30;
      if (i === 60) e.x = b.x + 60;
      if (i === 90) e.hp -= 1;
      e.hidden = hiddenNow(w, e);
    }, 95);
    expect(f.slice(0, 90).some((x) => x.white)).toBe(false);
    // Up and out on the fade, never in one frame.
    expect(f[5]!.drawn).toBeCloseTo(STEP, 12);
    expect(f[30]!.drawn).toBeCloseTo(1 - STEP, 12);
    expect(f[90]!.white).toBe(true);
  });
});

describe('everything drawn with a unit comes and goes with it', () => {
  /** Hidden for 5 frames, shown for 40, hidden for 40: the frames a unit is shown and hidden in. */
  const script = (i: number) => i < 5 || i >= 45;
  /** Each frame's value against the unit's share: never stronger than it, never fully drawn in its first frame, and changing by no more than a step a frame (`full`: what it is at a share of 1). */
  function follows(values: number[], shares: number[], full: number, what: string): void {
    expect(full, what).toBeGreaterThan(0);
    values.forEach((v, i) => {
      expect(v, `${what}, frame ${i}`).toBeCloseTo(full * shares[i]!, 9);
      if (i > 0) expect(Math.abs(v - values[i - 1]!), `${what}, frame ${i}`).toBeLessThanOrEqual(full * STEP + EPS);
    });
    expect(values[5]!, `${what}: its first frame`).toBeLessThan(full);
    expect(Math.max(...values), what).toBeCloseTo(full, 9);
  }

  it('a commanding jeep\'s ring and rank, and the chevron over what it commands; a team\'s lock (its ring, its line, the brackets on the hull); an off-screen arrow; a lock bracket on a soldier and in the air: at full, low, and off, by night and in a squall', async () => {
    for (const where of ['night', 'squall'] as const)
    for (const quality of ['full', 'low', 'off'] as const) {
      await at(quality);
      const w = where === 'night' ? world('night') : inSquall();
      const b = w.behemoth;
      // In a squall, out past its sight (shown by hand there, as a unit giving itself away is).
      const ahead = where === 'night' ? 0 : sightRadius(w)!;
      const jeep = spawnEnemy(w, 'commandJeep', b.x + ahead + 70, b.y + 20);
      const commanded = spawnEnemy(w, 'lightTank', b.x + ahead + 80, b.y + 30);
      const team = spawnEnemy(w, 'weaponsTeam', b.x + ahead + 90, b.y - 40);
      // In a squall the sim shows a unit that lines up a shot, so the team aims only while shown: its lock comes up with it, and has ended when it is lost.
      const aim = (hidden: boolean) => (team.windup = where === 'squall' && hidden ? 0 : team.def.aimTime / 2);
      // Past the frame's leading edge: its arrow.
      spawnEnemy(w, 'lightTank', frameRight(w.frame) + 60, b.y);
      const flier = spawnEnemy(w, 'jumpTroops', b.x + ahead + 60, b.y - 20);
      const what = `${where} at ${quality}`;
      const units = [...w.enemies];
      const scene = fakeScene();
      const command = new CommandView(scene);
      const locks = new LockViews(scene);
      const threats = new ThreatIndicators(scene, LAYOUT);
      const [cmdG, lockG] = scene.graphics as [Strokes, Strokes];
      const ip = new Interp();
      const rows = { ring: [] as number[], marks: [] as number[], lock: [] as number[], arrow: [] as number[], bracket: [] as number[], shares: [] as number[] };
      for (let i = 0; i < 85; i++) {
        for (const e of units) e.hidden = script(i);
        aim(script(i));
        stepReveal(w, DT);
        // Time held still, so the marks' own pulses hold too and only the share moves them.
        command.update(w, ip, 0);
        locks.update(w.enemies, b, ip, 0);
        threats.update(w.enemies, w.frame, 0);
        rows.shares.push(revealed(jeep));
        // The ring's dots are the faint ones; the chevron and the rank the strong.
        rows.ring.push(cmdG.alphas.length > 0 ? Math.min(...cmdG.alphas) : 0);
        rows.marks.push(cmdG.most);
        rows.lock.push(lockG.most);
        const arrows = (threats as unknown as { pool: Picture[] }).pool;
        rows.arrow.push(arrows[0]?.drawn ?? 0);
        rows.bracket.push(markerAlpha(commanded));
      }
      follows(rows.marks, rows.shares, 1, `${what}: chevron and rank`);
      follows(rows.ring, rows.shares, rows.ring[30]!, `${what}: the ring`);
      if (where === 'night') follows(rows.lock, rows.shares, rows.lock[30]!, `${what}: the lock`);
      else {
        follows(rows.lock.slice(0, 45), rows.shares.slice(0, 45), rows.lock[30]!, `${what}: the lock`);
        expect(rows.lock.slice(45).every((a) => a === 0), `${what}: the lock`).toBe(true);
      }
      follows(rows.arrow, rows.shares, rows.arrow[30]!, `${what}: the arrow`);
      follows(rows.bracket, rows.shares, 1, `${what}: a lock bracket`);
      // In the air, dimmed as before, by the same share.
      flier.air = 0.4;
      expect(markerAlpha(flier)).toBeCloseTo(markerAlpha({ air: 0.4 } as Enemy) * revealed(flier), 12);
      // Out: nothing of any of them.
      expect([rows.marks.at(-1), rows.ring.at(-1), rows.lock.at(-1), rows.arrow.at(-1), rows.bracket.at(-1)]).toEqual([0, 0, 0, 0, 0]);
    }
  });

  it("a burning unit's flames come up cooler and its smoke and sparks fewer while it fades; a damaged vehicle gives off its share", async () => {
    await at('full');
    const w = world('night');
    const b = w.behemoth;
    const burning = spawnEnemy(w, 'lightTank', b.x + 70, b.y);
    burning.burn = { dps: 0, left: 99, spec: WEAPONS.heavyCannon.projectile as never };
    let hottest = 0;
    const flames = { spot: (_x: number, _y: number, _r: number, heat: number) => (hottest = Math.max(hottest, heat)), smoke: () => {} };
    const fire = new FireView(flames as never);
    const fx = { arc: () => {} };
    const ip = new Interp();
    for (let i = 0; i < 85; i++) {
      burning.hidden = script(i);
      stepReveal(w, DT);
      hottest = 0;
      fire.update(w, ip, DT, fx as never, () => null, () => {});
      expect(hottest, `frame ${i}`).toBeLessThanOrEqual(255 * revealed(burning) + EPS);
    }
    // What a damaged vehicle gives off, at half of it drawn and whole, from the same dice.
    const emitted = (shown: number) => {
      const rng = new Rng(7);
      const fxs = new UnitFx(() => rng.next());
      let n = 0;
      const count = () => n++;
      const out: StatusEmitter = { sparks: count, smokePuff: count, heavySmoke: count, flame: count, ember: count };
      for (let i = 0; i < 1200; i++) fxs.update([{ id: 1, x: 0, y: 0, frac: 0.1, radius: 7, shown }], DT, out);
      return n;
    };
    const ratio = emitted(0.5) / emitted(1);
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.6);
  });

  it('the hull of a unit and every picture of it (its turret, its guns, its point defence, its nest, a jump trooper\'s shadow at off) at full, low, and off, by night and past a squall\'s sight', async () => {
    for (const where of ['night', 'squall'] as const)
    for (const quality of ['full', 'low', 'off'] as const) {
      await at(quality);
      const w = where === 'night' ? world('night') : inSquall();
      const b = w.behemoth;
      const ahead = where === 'night' ? 0 : sightRadius(w)!;
      (['lightTank', 'siegeTank', 'spiderWalker', 'jumpTroops', 'infantry', 'apc'] as const).forEach((id, i) => spawnEnemy(w, id, b.x + ahead + 60 + 10 * i, b.y - 50 + 20 * i));
      // Every unit there (a jump squad is two soldiers).
      const units = [...w.enemies];
      const views = new UnitViews(fakeScene());
      const ip = new Interp();
      const rows = new Map<string, number[]>();
      const shares: number[] = [];
      for (let i = 0; i < 85; i++) {
        for (const e of units) e.hidden = script(i);
        stepReveal(w, DT);
        views.update(w, ip, DT, -Infinity);
        shares.push(revealed(units[0]!));
        for (const [id, pics] of picturesOf(views)) for (const [name, p] of pics) if (!isGlint(name)) (rows.get(`${id} ${name}`) ?? rows.set(`${id} ${name}`, []).get(`${id} ${name}`)!).push(p.drawn);
      }
      expect(rows.size).toBeGreaterThan(units.length);
      for (const [what, values] of rows) if (Math.max(...values) > 0) follows(values, shares, Math.max(...values), `${where} at ${quality}: ${what}`);
    }
  });
});

describe('a warning is never taken away', () => {
  /** A tank lining up a shot, half way through its aim, the sim hiding it all along (as it leaves a rider on a hidden carrier): its glint, drawn for 30 frames. */
  async function hiddenAiming(condition: 'night' | undefined): Promise<number[]> {
    await at('full');
    const w = world(condition);
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    e.hidden = true;
    e.windup = e.def.aimTime / 2;
    const views = new UnitViews(fakeScene());
    const out: number[] = [];
    for (let i = 0; i < 30; i++) {
      stepReveal(w, DT);
      views.update(w, new Interp(), DT, -Infinity);
      out.push(picturesOf(views).get(e.id)!.get('glint')!.drawn);
    }
    expect(revealed(e)).toBe(0);
    return out;
  }

  it('a unit the sim hides while it lines up a shot shows its aiming glint whole, by day and by night, as before', async () => {
    // Half way through its aim: the glint at 0.5 + 0.5 × a half.
    for (const condition of ['night', undefined] as const) expect(await hiddenAiming(condition), String(condition)).toEqual(Array(30).fill(0.75));
  });

  it('one coming into sight while it aims brings its glint up with it', async () => {
    await at('full');
    const w = world('night');
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    e.hidden = true;
    stepReveal(w, DT);
    e.hidden = false;
    e.windup = e.def.aimTime / 2;
    const views = new UnitViews(fakeScene());
    stepReveal(w, DT);
    views.update(w, new Interp(), DT, -Infinity);
    expect(picturesOf(views).get(e.id)!.get('glint')!.drawn).toBeCloseTo(0.75 * STEP, 12);
  });
});

describe("a train engine's stack smoke by night (onBeat, as the battle scene gives it off)", () => {
  /** Of `n` beats at a share each beat, which give a puff. */
  const puffs = (shares: number[]) => {
    const carry = new Map<number, number>();
    return shares.map((s) => onBeat(carry, 1, s));
  };

  it('every beat while the engine is drawn whole, none once its share is 0, and that share of the beats between, evenly, with no dice', () => {
    expect(puffs(Array(20).fill(1)).every(Boolean)).toBe(true);
    expect(puffs(Array(20).fill(0)).some(Boolean)).toBe(false);
    const quarter = puffs(Array(40).fill(0.25));
    expect(quarter.filter(Boolean).length).toBe(10);
    expect(quarter.map((p, i) => (p ? i : -1)).filter((i) => i >= 0)).toEqual([3, 7, 11, 15, 19, 23, 27, 31, 35, 39]);
    // Coming into sight: more as it rises (each beat a frame's step of the share), the same twice.
    const rising = Array.from({ length: 40 }, (_, i) => Math.min(1, (i + 1) * STEP));
    const up = puffs(rising);
    expect(up.slice(0, 10).filter(Boolean).length).toBeLessThan(up.slice(30).filter(Boolean).length);
    expect(puffs(rising)).toEqual(up);
    // Hidden from the start: none. Each engine keeps its own part of a beat.
    const carry = new Map<number, number>();
    expect([onBeat(carry, 1, 0.5), onBeat(carry, 2, 0.6), onBeat(carry, 1, 0.5), onBeat(carry, 2, 0.6)]).toEqual([false, false, true, true]);
  });
});

describe('a train going under the ground in a tunnel', () => {
  /** A vehicle drawn frame by frame as it goes under the ground at frame 10 and comes out at 50 (the sim's `ai.under`, as a train's vehicles have it): how strongly its body is drawn. */
  async function tunnel(make: () => World): Promise<number[]> {
    await at('full');
    const w = make();
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    const views = new UnitViews(fakeScene());
    const out: number[] = [];
    for (let i = 0; i < 80; i++) {
      if (i === 10) e.ai.under = true;
      if (i === 50) delete e.ai.under;
      stepReveal(w, DT);
      views.update(w, new Interp(), DT, -Infinity);
      out.push(picturesOf(views).get(e.id)!.get('body')!.drawn);
    }
    return out;
  }

  it('by night goes under and comes out with its share, a step a frame; by day and in a squall as before, gone and back at once', async () => {
    const night = await tunnel(() => world('night'));
    night.forEach((d, i) => i > 0 && expect(Math.abs(d - night[i - 1]!), `frame ${i}`).toBeLessThanOrEqual(STEP + EPS));
    expect(night[10]).toBeCloseTo(1 - STEP, 12);
    expect(night[49]).toBe(0);
    expect(night[50]).toBeCloseTo(STEP, 12);
    expect(night.at(-1)).toBe(1);
    for (const make of [() => world(), () => inSquall()]) {
      const day = await tunnel(make);
      expect(day.slice(10, 50).every((d) => d === 0)).toBe(true);
      expect([day[9], day[50]]).toEqual([1, 1]);
    }
  });
});

describe("a unit under an overpass's deck (the deck's picture drawn over it)", () => {
  /** A tank, in view, that drives under a standing deck at frame 10 (the sim hides it there, and quiets its guns) and out at frame 50: its body, whether it is white, and its share, each frame. */
  async function underDeck(make: () => World, quality: 'full' | 'off' = 'full', inView = true) {
    await at(quality);
    const w = make();
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    const views = new UnitViews(fakeScene());
    const out: { body: number; white: boolean; share: number }[] = [];
    for (let i = 0; i < 90; i++) {
      if (i === 10) e.ai.deck = true;
      if (i === 50) delete e.ai.deck;
      e.hidden = !!e.ai.deck || !inView;
      stepReveal(w, DT);
      views.update(w, new Interp(), DT, -Infinity);
      const p = picturesOf(views).get(e.id)!;
      out.push({ body: p.get('body')!.drawn, white: p.get('body')!.white, share: revealed(e) });
    }
    return out;
  }

  it('by day, by night, and in a squall, at full and at off: its body goes on drawn as it went in, never fading out at the deck\'s edge nor popping back, with no white flash coming out', async () => {
    for (const quality of ['full', 'off'] as const) {
      for (const make of [() => world(), () => world('night'), () => inSquall()]) {
        const seen = await underDeck(make, quality);
        expect(seen.map((f) => f.body).every((d) => d === 1), quality).toBe(true);
        expect(seen.some((f) => f.white)).toBe(false);
      }
    }
  });

  it('shows no more of it than before: its share (its marks, flames, smoke, and lights) goes as the sim hides it, as it did', async () => {
    const day = await underDeck(() => world());
    expect(day.slice(10, 50).every((f) => f.share === 0)).toBe(true);
    expect([day[9]!.share, day[50]!.share]).toEqual([1, 1]);
    const night = await underDeck(() => world('night'));
    expect(night[10]!.share).toBeCloseTo(1 - STEP, 12);
    expect(night[49]!.share).toBe(0);
    expect(night[50]!.share).toBeCloseTo(STEP, 12);
  });

  it('one that went in out of sight (by night, past it) stays undrawn under the deck and after', async () => {
    const seen = await underDeck(() => world('night'), 'full', false);
    expect(seen.every((f) => f.body === 0 && f.share === 0)).toBe(true);
  });
});

describe("a unit's lights come and go with it", () => {
  /** Node has no ImageData: one that holds a size. */
  function standInImageData(): void {
    vi.stubGlobal(
      'ImageData',
      class {
        readonly data: Uint8ClampedArray;
        constructor(
          readonly width: number,
          readonly height: number,
        ) {
          this.data = new Uint8ClampedArray(width * height * 4);
        }
      },
    );
  }

  /** The breaths of fire and the flames held still, so what is handed is measured against the share alone. */
  function still<T>(fn: () => T): T {
    const was = [LIGHT.fire.breath, LIGHT.flames.breath];
    (LIGHT.fire as { breath: number }).breath = 0;
    (LIGHT.flames as { breath: number }).breath = 0;
    try {
      return fn();
    } finally {
      (LIGHT.fire as { breath: number }).breath = was[0]!;
      (LIGHT.flames as { breath: number }).breath = was[1]!;
    }
  }

  for (const where of ['night', 'squall'] as const)
  for (const quality of ['full', 'low'] as const) {
    it(`its headlights, its fire's light, and its critical flames' light, as handed to the layer at ${quality} ${where === 'night' ? 'by night' : 'in a squall (under `?sun=night`, so its lamps are on)'}: never in one frame, as strong as it is drawn, gone with it`, async () => {
      await at(quality);
      standInImageData();
      const w = where === 'night' ? world('night') : inSquall();
      const b = w.behemoth;
      const lit = spawnEnemy(w, 'lightTank', b.x + 60, b.y - 30);
      const burning = spawnEnemy(w, 'lightTank', b.x + 70, b.y + 20);
      burning.burn = { dps: 0, left: 99, spec: WEAPONS.heavyCannon.projectile as never };
      const critical = spawnEnemy(w, 'heavyTank', b.x + 80, b.y);
      critical.hp = critical.def.hp * 0.1;
      const units = [lit, burning, critical];
      // In a squall each comes inside its sight as it is shown and goes out past it as it is hidden (a vehicle's headlights are none past sight).
      const home = units.map((e) => e.x);
      const sight = sightRadius(w);
      const place = (hidden: boolean) => where === 'squall' && units.forEach((e, k) => (e.x = hidden ? b.x + sight! + 20 + 10 * k : home[k]!));
      const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w);
      light.time = 'night';
      const keys = { head: `head:${lit.id}:1`, fire: `fire:u${burning.id}`, flame: `fire:vehicle:${critical.id}` };
      const rows = { head: [] as number[], fire: [] as number[], flame: [] as number[], shares: [] as number[] };
      still(() => {
        for (let i = 0; i < 85; i++) {
          for (const e of units) e.hidden = i < 5 || i >= 45;
          place(i < 5 || i >= 45);
          stepReveal(w, DT);
          light.light(-104, Math.floor(-b.x - 0.75 * LAYOUT.height) - 104, w, DT);
          const handed = new Map(light.lastKeys.lights.map((k, j) => [k, light.last!.lights![j]!.strength]));
          rows.head.push(handed.get(keys.head) ?? 0);
          rows.fire.push(handed.get(keys.fire) ?? 0);
          rows.flame.push(handed.get(keys.flame) ?? 0);
          rows.shares.push(revealed(lit));
        }
      });
      const fade = DT / LIGHT.fade.seconds;
      for (const [what, values] of Object.entries({ head: rows.head, fire: rows.fire, flame: rows.flame })) {
        const full = Math.max(...values);
        expect(full, what).toBeGreaterThan(0);
        // Nothing while it is hidden from the start; never at full in its first frame.
        expect(values.slice(0, 5), what).toEqual([0, 0, 0, 0, 0]);
        expect(values[5]!, what).toBeLessThan(full * 0.1);
        values.forEach((v, i) => {
          // Never stronger than the unit is drawn (the headlights' last share as the layer's fade lets them go: one step of it).
          expect(v, `${what}, frame ${i}`).toBeLessThanOrEqual(full * (rows.shares[i]! + (what === 'head' && rows.shares[i] === 0 ? STEP : 0)) + EPS);
          // By no more than the share's step a frame (the headlights, held lights, by the layer's fade's step as well).
          if (i > 0) expect(Math.abs(v - values[i - 1]!), `${what}, frame ${i}`).toBeLessThanOrEqual(full * (STEP + (what === 'head' ? fade : 0)) + EPS);
        });
        // What burns on it is the share of itself, exactly: no catching again.
        if (what !== 'head') values.forEach((v, i) => expect(v, `${what}, frame ${i}`).toBeCloseTo(full * rows.shares[i]!, 9));
        // Gone with it: nothing a fade's length after its share is.
        expect(values.at(-1), what).toBe(0);
      }
    });
  }
});

describe('the share in a storm (what a squall hid)', () => {
  it("a unit past the squall's sight that comes inside it rises by a frame's share of the night's fade, never in one frame; as the squall closes on it, down the same way; it holds while paused", () => {
    const w = inSquall();
    const b = w.behemoth;
    const sight = sightRadius(w)!;
    const tank = spawnEnemy(w, 'lightTank', b.x + sight + 30, b.y);
    expect(tank.hidden).toBe(true);
    stepReveal(w, DT);
    expect([revealed(tank), onFade(tank)]).toEqual([0, true]);
    // Inside sight (the hull closing on it, or the squall opening out: the same to the share).
    tank.x = b.x + 60;
    tank.hidden = hiddenNow(w, tank);
    const up: number[] = [];
    for (let i = 0; i < 30; i++) {
      stepReveal(w, DT);
      up.push(revealed(tank));
    }
    expect(up[0]).toBeLessThan(1);
    up.forEach((s, i) => expect(s).toBeCloseTo(Math.min(1, (i + 1) * STEP), 12));
    expect(up.findIndex((s) => s === 1)).toBe(Math.ceil(LIGHT.reveal.seconds / DT - EPS) - 1);
    tank.x = b.x + sight + 30;
    tank.hidden = hiddenNow(w, tank);
    stepReveal(w, DT);
    expect(revealed(tank)).toBeCloseTo(1 - STEP, 12);
    for (let i = 0; i < 10; i++) stepReveal(w, 0);
    expect(revealed(tank)).toBeCloseTo(1 - STEP, 12);
    for (let i = 0; i < 30; i++) stepReveal(w, DT);
    expect(revealed(tank)).toBe(0);
  });

  it('given away past sight by firing or by lining up a shot: up on the fade, and down on it once it is lost again', () => {
    const w = inSquall();
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + sightRadius(w)! + 30, b.y);
    stepReveal(w, DT);
    for (const give of [(e: Enemy) => (e.exposed = 2.5), (e: Enemy) => (e.windup = e.def.aimTime / 2)]) {
      give(tank);
      tank.hidden = hiddenNow(w, tank);
      expect(tank.hidden).toBe(false);
      stepReveal(w, DT);
      expect([revealed(tank), onFade(tank)]).toEqual([STEP, true]);
      for (let i = 0; i < 30; i++) stepReveal(w, DT);
      tank.exposed = tank.windup = 0;
      tank.hidden = hiddenNow(w, tank);
      stepReveal(w, DT);
      expect(revealed(tank)).toBeCloseTo(1 - STEP, 12);
      for (let i = 0; i < 30; i++) stepReveal(w, DT);
      expect(revealed(tank)).toBe(0);
    }
  });

  it("a unit only cover hides inside the squall's sight (a wood, smoke, its own concealment) is as by day: what the sim says, at once, off the fade", () => {
    const w = inSquall();
    const squad = spawnEnemy(w, 'infantry', w.behemoth.x + 60, w.behemoth.y);
    for (const hidden of [true, false, true, false]) {
      squad.hidden = hidden;
      stepReveal(w, DT);
      expect([revealed(squad), onFade(squad)]).toEqual([hidden ? 0 : 1, false]);
    }
  });

  it("hidden by a wood and the squall at once: the squall's while it is past sight (given away there, it comes and goes on the fade); inside sight and still in the trees, cover's again", () => {
    const w = inSquall();
    const b = w.behemoth;
    const sight = sightRadius(w)!;
    // In a wood past sight (the sim's `hidden` set by hand: cover hides it wherever it stands).
    const squad = spawnEnemy(w, 'infantry', b.x + sight + 30, b.y);
    squad.hidden = true;
    stepReveal(w, DT);
    expect(onFade(squad)).toBe(true);
    squad.exposed = 1.5;
    squad.hidden = false;
    stepReveal(w, DT);
    expect(revealed(squad)).toBeCloseTo(STEP, 12);
    squad.exposed = 0;
    squad.hidden = true;
    stepReveal(w, DT);
    expect([revealed(squad), onFade(squad)]).toEqual([0, true]);
    // The squall opens out past it, the trees still over it: when it leaves them it is spotted as by day.
    squad.x = b.x + 60;
    stepReveal(w, DT);
    expect(onFade(squad)).toBe(false);
    squad.hidden = false;
    stepReveal(w, DT);
    expect([revealed(squad), onFade(squad)]).toEqual([1, false]);
  });

  it('a unit in view when it is first counted in a storm (the battle\'s start, one made in plain sight) is drawn at once, and one past sight then is not drawn at all; a clear battle keeps none', () => {
    const w = inSquall();
    const b = w.behemoth;
    const near = spawnEnemy(w, 'lightTank', b.x + 60, b.y);
    const far = spawnEnemy(w, 'lightTank', b.x + sightRadius(w)! + 40, b.y);
    stepReveal(w, DT);
    expect([revealed(near), revealed(far)]).toEqual([1, 0]);
    // The weather lever clears it: what the sim says, off the fade.
    w.condition = null;
    stepReveal(w, DT);
    expect([revealed(far), onFade(far)]).toEqual([0, false]);
  });
});

describe('a lightning flash', () => {
  /**
   * How far up a unit glimpsed only for a lightning flash gets, at 60 frames a second: shown by the
   * sim for `CONDITION.lightning.flash` (0.3 s), so about that share of the fade's 0.33 s.
   */
  const GLIMPSE = 0.9090909090909;

  it('a unit past sight glimpsed only by a flash (a thunderstorm, the real strike and sight) rises on the fade while the sim shows it and falls after, never fully drawn; how far up it gets is pinned', () => {
    const w = inSquall('thunderstorm');
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + sightRadius(w)! + 80, b.y);
    tank.cooldown = 1e9;
    expect(tank.x).toBeLessThanOrEqual(frameRight(w.frame));
    // A strike on open ground behind the hull, marked ten frames ahead as the sim marks one.
    w.condition!.lightning!.marks.push({ x: b.x - 40, y: b.y + 40, lands: w.time + 10 * DT });
    const rows: { hidden: boolean; share: number }[] = [];
    for (let i = 0; i < 80; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
      w.events.length = 0;
      stepReveal(w, DT);
      rows.push({ hidden: tank.hidden, share: revealed(tank) });
    }
    const shown = rows.filter((r) => !r.hidden).length;
    expect(shown).toBe(Math.round(CONDITION.lightning.flash / DT));
    const first = rows.findIndex((r) => !r.hidden);
    expect(rows.slice(0, first).every((r) => r.share === 0)).toBe(true);
    rows.forEach((r, i) => i > 0 && expect(Math.abs(r.share - rows[i - 1]!.share), `frame ${i}`).toBeLessThanOrEqual(STEP + EPS));
    const most = Math.max(...rows.map((r) => r.share));
    expect(most).toBeLessThan(1);
    expect(most).toBeCloseTo(GLIMPSE, 9);
    expect(most).toBeCloseTo(shown * STEP, 9);
    expect(rows.at(-1)!.share).toBe(0);
  });

  it("a squad a wood hid inside the squall's sight, shown by a flash, comes and goes on the fade too (the flash is the storm's); spotted there by its own fire, as by day", () => {
    const w = inSquall('thunderstorm');
    const lt = w.condition!.lightning!;
    const squad = spawnEnemy(w, 'infantry', w.behemoth.x + 60, w.behemoth.y);
    squad.hidden = true;
    stepReveal(w, DT);
    expect(onFade(squad)).toBe(false);
    // A strike marked, then landing: every unit in the frame shown for the flash.
    lt.marks.push({ x: 0, y: 0, lands: w.time + 1 });
    stepReveal(w, DT);
    lt.marks = [];
    squad.exposed = CONDITION.lightning.flash;
    squad.hidden = false;
    stepReveal(w, DT);
    expect([revealed(squad), onFade(squad)]).toEqual([STEP, true]);
    for (let i = 0; i < 17; i++) stepReveal(w, DT);
    squad.exposed = 0;
    squad.hidden = true;
    stepReveal(w, DT);
    expect(revealed(squad)).toBeCloseTo(17 * STEP, 9);
    for (let i = 0; i < 30; i++) stepReveal(w, DT);
    expect(revealed(squad)).toBe(0);
    // Out of the picture, the trees over it: cover's again. Its own shot gives it away as by day.
    stepReveal(w, DT);
    squad.exposed = 2.5;
    squad.hidden = false;
    stepReveal(w, DT);
    expect([revealed(squad), onFade(squad)]).toEqual([1, false]);
  });
});

describe('a storm battle as drawn', () => {
  it("at full, low, and off, a squall building from the start: the same units drawn frame for frame; none the sim hides but one fading out from the step it was hidden, for no longer than its fade; one the squall hid never fully drawn in its first frame, with no white flash, everything drawn with it by no more than a step a frame", async () => {
    const runs = { full: await played('full', 1500, stormBattle), low: await played('low', 1500, stormBattle), off: await played('off', 1500, stormBattle) };
    expect(drawnSets(runs.low.seen)).toEqual(drawnSets(runs.full.seen));
    expect(drawnSets(runs.off.seen)).toEqual(drawnSets(runs.full.seen));
    for (const { seen } of Object.values(runs)) {
      let ins = 0;
      let outs = 0;
      const hiddenSince = new Map<number, number>();
      const hitAt = new Map<number, number>();
      seen.forEach((now, i) => {
        for (const [id, s] of now) {
          const was = seen[i - 1]?.get(id);
          if (was && s.hp < was.hp) hitAt.set(id, i);
          if (s.hidden && !(was?.hidden ?? true)) hiddenSince.set(id, i);
          if (!s.hidden) hiddenSince.delete(id);
          // Hidden: nothing of it, or fading out from the step it was hidden for no longer than its fade (the squall's, or a wood's 0.5 s).
          if (s.hidden && s.pics.body! > 0) expect(i - hiddenSince.get(id)!, `unit ${id}, frame ${i}`).toBeLessThan((s.fade ? LIGHT.reveal.seconds : COVER_FADE.out) / DT + 1);
          if (!s.fade || !was) continue;
          if (s.share === 0) for (const [name, d] of Object.entries(s.pics)) if (!(s.hidden && isGlint(name))) expect(d, `unit ${id} ${name}, frame ${i}`).toBe(0);
          expect(s.pics.body, `unit ${id}, frame ${i}`).toBeCloseTo(s.share, 12);
          for (const [name, d] of Object.entries(s.pics)) if (!(s.hidden && isGlint(name))) expect(d, `unit ${id} ${name}, frame ${i}`).toBeLessThanOrEqual(s.share + EPS);
          if (was.share === 0 && s.share > 0) {
            ins++;
            expect(s.pics.body, `unit ${id} in its first frame, ${i}`).toBeLessThan(1);
            if (i - (hitAt.get(id) ?? -Infinity) > 4) expect(s.white, `unit ${id} in its first frame, ${i}`).toBe(false);
          }
          if (was.share === 1 && s.share < 1) outs++;
          for (const [name, d] of Object.entries(s.pics)) if (!isGlint(name)) expect(Math.abs(d - (was.pics[name] ?? 0)), `unit ${id} ${name}, frame ${i}`).toBeLessThanOrEqual(STEP + EPS);
        }
      });
      // The squall hid units and showed them again.
      expect(ins).toBeGreaterThanOrEqual(3);
      expect(outs).toBeGreaterThanOrEqual(3);
    }
  }, 60_000);

  it('the same storm battle, stepped twice, draws the same shares frame for frame', async () => {
    const one = await played('full', 400, stormBattle);
    const two = await played('full', 400, stormBattle);
    expect(JSON.stringify(two.seen.map((f) => [...f]))).toBe(JSON.stringify(one.seen.map((f) => [...f])));
  }, 30_000);

  it('the sim is untouched: the same state hash at full, low, and off, and with the fade set very short', async () => {
    const full = (await played('full', 600, stormBattle)).hash;
    expect((await played('low', 600, stormBattle)).hash).toBe(full);
    expect((await played('off', 600, stormBattle)).hash).toBe(full);
    const was = LIGHT.reveal.seconds;
    try {
      (LIGHT.reveal as { seconds: number }).seconds = 0.001;
      expect((await played('full', 600, stormBattle)).hash).toBe(full);
    } finally {
      (LIGHT.reveal as { seconds: number }).seconds = was;
    }
  }, 60_000);
});

describe('what it costs', () => {
  it('sixty units on the field: the share stepped and read by every view and light that reads it, well under a tenth of a millisecond a frame', () => {
    const w = world('night');
    const b = w.behemoth;
    for (let i = 0; i < 60; i++) spawnEnemy(w, i % 2 ? 'lightTank' : 'infantry', b.x + 40 + (i % 10) * 25, b.y - 100 + Math.floor(i / 10) * 30);
    const frames = 2000;
    let sum = 0;
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      for (const e of w.enemies) e.hidden = (i + e.id) % 50 < 20;
      stepReveal(w, DT);
      // Each unit read as often as the frame reads it: its pictures, its marks (four), its flames and smoke, its fire, its flames' light, its headlights (two), its damage.
      for (const e of w.enemies) for (let r = 0; r < 12; r++) sum += revealed(e);
    }
    const ms = (performance.now() - t0) / frames;
    expect(sum).toBeGreaterThan(0);
    expect(ms).toBeLessThan(0.1);
  });
});
