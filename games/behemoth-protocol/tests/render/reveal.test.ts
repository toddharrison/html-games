import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { battleLayout, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { CommandView } from '../../src/render/commandView';
import { FireView } from '../../src/render/fireView';
import { Interp } from '../../src/render/interp';
import { markerAlpha } from '../../src/render/jumpView';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { startLight } from '../../src/render/lightSwitch';
import { LockViews } from '../../src/render/lockView';
import { byNight, onBeat, revealed, stepReveal } from '../../src/render/reveal';
import { UnitFx, type StatusEmitter } from '../../src/render/statusFx';
import { ThreatIndicators } from '../../src/render/threatIndicators';
import { TILE } from '../../src/render/tileFrames';
import { UnitViews } from '../../src/render/unitViews';
import { sightRadius } from '../../src/sim/conditions';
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

function world(condition?: 'night'): World {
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

/** One frame of a unit as drawn: whether the sim hides it, its share, and how strongly each of its pictures is drawn. */
interface Seen {
  hidden: boolean;
  share: number;
  pics: Record<string, number>;
}

/**
 * The night battle played `frames` frames at `quality`, one sim step a frame, its units drawn each
 * frame: what was drawn of each, and a hash of the sim's state at the end.
 */
async function played(quality: 'full' | 'low' | 'off', frames = 1500): Promise<{ seen: Map<number, Seen>[]; hash: string }> {
  await at(quality);
  const w = nightBattle();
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
      now.set(e.id, { hidden: e.hidden, share: revealed(e), pics: Object.fromEntries([...p].map(([name, pic]) => [name, pic.drawn])) });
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
  async function tank(condition: 'night' | undefined, script: (e: Enemy, i: number) => void, frames: number): Promise<{ white: boolean; drawn: number }[]> {
    await at('full');
    const w = world(condition);
    const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 60, w.behemoth.y);
    e.hidden = true;
    const views = new UnitViews(fakeScene());
    const out: { white: boolean; drawn: number }[] = [];
    for (let i = 0; i < frames; i++) {
      script(e, i);
      stepReveal(w, DT);
      views.update(w, new Interp(), DT, -Infinity);
      const body = picturesOf(views).get(e.id)!.get('body')!;
      out.push({ white: body.white, drawn: body.drawn });
    }
    return out;
  }

  it('by night a unit coming into sight gives none; one hit still does', async () => {
    const f = await tank('night', (e, i) => {
      if (i === 5) e.hidden = false;
      if (i === 40) e.hp -= 1;
    }, 50);
    expect(f.slice(0, 40).some((x) => x.white)).toBe(false);
    expect(f[40]!.white).toBe(true);
  });

  it('by day a unit leaving a wood draws exactly as before: the 0.12 s reveal with its flash, the 0.5 s fade out; a hit flashes', async () => {
    const f = await tank(undefined, (e, i) => {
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

  it('a commanding jeep\'s ring and rank, and the chevron over what it commands; a team\'s lock (its ring, its line, the brackets on the hull); an off-screen arrow; a lock bracket on a soldier and in the air: at full, low, and off', async () => {
    for (const quality of ['full', 'low', 'off'] as const) {
      await at(quality);
      const w = world('night');
      const b = w.behemoth;
      const jeep = spawnEnemy(w, 'commandJeep', b.x + 70, b.y + 20);
      const commanded = spawnEnemy(w, 'lightTank', b.x + 80, b.y + 30);
      const team = spawnEnemy(w, 'weaponsTeam', b.x + 90, b.y - 40);
      team.windup = team.def.aimTime / 2;
      // Past the frame's leading edge: its arrow.
      spawnEnemy(w, 'lightTank', frameRight(w.frame) + 60, b.y);
      const flier = spawnEnemy(w, 'jumpTroops', b.x + 60, b.y - 20);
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
      follows(rows.marks, rows.shares, 1, `${quality}: chevron and rank`);
      follows(rows.ring, rows.shares, rows.ring[30]!, `${quality}: the ring`);
      follows(rows.lock, rows.shares, rows.lock[30]!, `${quality}: the lock`);
      follows(rows.arrow, rows.shares, rows.arrow[30]!, `${quality}: the arrow`);
      follows(rows.bracket, rows.shares, 1, `${quality}: a lock bracket`);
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

  it('the hull of a unit and every picture of it (its turret, its guns, its point defence, its nest, a jump trooper\'s shadow at off) at full, low, and off', async () => {
    for (const quality of ['full', 'low', 'off'] as const) {
      await at(quality);
      const w = world('night');
      const b = w.behemoth;
      (['lightTank', 'siegeTank', 'spiderWalker', 'jumpTroops', 'infantry', 'apc'] as const).forEach((id, i) => spawnEnemy(w, id, b.x + 60 + 10 * i, b.y - 50 + 20 * i));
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
      for (const [what, values] of rows) if (Math.max(...values) > 0) follows(values, shares, Math.max(...values), `${quality}: ${what}`);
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
  async function tunnel(condition: 'night' | undefined): Promise<number[]> {
    await at('full');
    const w = world(condition);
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

  it('by night goes under and comes out with its share, a step a frame; by day as before, gone and back at once', async () => {
    const night = await tunnel('night');
    night.forEach((d, i) => i > 0 && expect(Math.abs(d - night[i - 1]!), `frame ${i}`).toBeLessThanOrEqual(STEP + EPS));
    expect(night[10]).toBeCloseTo(1 - STEP, 12);
    expect(night[49]).toBe(0);
    expect(night[50]).toBeCloseTo(STEP, 12);
    expect(night.at(-1)).toBe(1);
    const day = await tunnel(undefined);
    expect(day.slice(10, 50).every((d) => d === 0)).toBe(true);
    expect([day[9], day[50]]).toEqual([1, 1]);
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

  for (const quality of ['full', 'low'] as const) {
    it(`its headlights, its fire's light, and its critical flames' light, as handed to the layer at ${quality}: never in one frame, as strong as it is drawn, gone with it`, async () => {
      await at(quality);
      standInImageData();
      const w = world('night');
      const b = w.behemoth;
      const lit = spawnEnemy(w, 'lightTank', b.x + 60, b.y - 30);
      const burning = spawnEnemy(w, 'lightTank', b.x + 70, b.y + 20);
      burning.burn = { dps: 0, left: 99, spec: WEAPONS.heavyCannon.projectile as never };
      const critical = spawnEnemy(w, 'heavyTank', b.x + 80, b.y);
      critical.hp = critical.def.hp * 0.1;
      const units = [lit, burning, critical];
      const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, { textures: { exists: () => false } } as unknown as Phaser.Scene, LAYOUT, w);
      light.time = 'night';
      const keys = { head: `head:${lit.id}:1`, fire: `fire:u${burning.id}`, flame: `fire:vehicle:${critical.id}` };
      const rows = { head: [] as number[], fire: [] as number[], flame: [] as number[], shares: [] as number[] };
      still(() => {
        for (let i = 0; i < 85; i++) {
          for (const e of units) e.hidden = i < 5 || i >= 45;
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
