import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { battleLayout, pageSetup, RESOLUTION } from '../../src/config';
import { LIGHT_RATES } from '../../src/params';
import { LIGHT_DEPTH } from '../../src/render/light/order';
import { BattleLight, type LightPilot, type Thing } from '../../src/render/light/pilot';
import { chooseRate, LightClock, rateLine, SAMPLES, SKIP, type Corner, type RateStep } from '../../src/render/light/rate';
import { LIGHT } from '../../src/content/tuning';
import { handOverTime, lightRate, rateSource, setLightRate, startLight } from '../../src/render/lightSwitch';
import { TILE } from '../../src/render/tileFrames';
import { newRun } from '../../src/sim/run';
import { createWorld, type World } from '../../src/sim/world';

/**
 * The light's rate (render/light/rate.ts; FEATURES §12 "The light a frame late, or every other
 * frame"): which frames work the light and which show it, at every, late, and half; that a frame
 * with nothing earlier to show is worked and shown at once; that no second is lost; and the
 * battle's light doing it, with Phaser and the light's layer stood in for.
 */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const DT = 1 / 120;
const at = (i: number): Corner => ({ x: 10, y: -i });

/** `n` frames at `rate` (or each frame's own), the corner moving a pixel a frame. */
function run(clock: LightClock, n: number, rate: (i: number) => (typeof LIGHT_RATES)[number], dt = (_: number) => DT, look = (_: number) => 'soft' as const): RateStep[] {
  return Array.from({ length: n }, (_, i) => clock.step(rate(i), look(i), at(i), dt(i)));
}

describe('which frames work the light and which show it', () => {
  it('every: each frame worked and shown in that same frame, at its own corner, for its own seconds', () => {
    const steps = run(new LightClock(), 10, () => 'every');
    for (const s of steps) expect(s).toEqual({ before: null, work: true, show: true, dt: DT });
  });

  it("late: each frame worked; from the second on, the frame before's picture shown first, at the corner it was worked for, and nothing shown after", () => {
    const steps = run(new LightClock(), 10, () => 'late');
    expect(steps[0]).toEqual({ before: null, work: true, show: true, dt: DT });
    steps.slice(1).forEach((s, k) => expect(s).toEqual({ before: at(k), work: true, show: false, dt: DT }));
  });

  it('half: the first worked and shown, then every other frame, never two running unworked', () => {
    const steps = run(new LightClock(), 11, () => 'half');
    expect(steps.map((s) => s.work)).toEqual([true, false, true, false, true, false, true, false, true, false, true]);
    for (const s of steps) {
      expect(s.before).toBeNull();
      expect(s.show).toBe(s.work);
    }
  });

  it('half by uneven frames (a long frame, a pause at 0 s, a single step): still every other frame', () => {
    const dts = [DT, 0.25, 0, 0, 1 / 60, 0, DT, 0.05, 0];
    const steps = run(new LightClock(), dts.length, () => 'half', (i) => dts[i]!);
    expect(steps.map((s) => s.work)).toEqual([true, false, true, false, true, false, true, false, true]);
  });

  it("a frame with nothing earlier to show is worked and shown at once: the first, the first after a change of rate, of look, or the light off", () => {
    for (const rate of ['late', 'half'] as const) {
      // A change of rate: from every, and from the other.
      const other = rate === 'late' ? 'half' : 'late';
      for (const before of ['every', other] as const) {
        const steps = run(new LightClock(), 6, (i) => (i < 3 ? before : rate));
        expect(steps[3], `${before} to ${rate}`).toEqual({ before: null, work: true, show: true, dt: steps[3]!.dt });
      }
      // A new look (a canvas of a new size).
      const looked = run(new LightClock(), 6, () => rate, undefined, (i) => (i < 3 ? 'soft' : 'smooth') as 'soft');
      expect(looked[3]).toMatchObject({ before: null, work: true, show: true });
      // The light off and back.
      const clock = new LightClock();
      run(clock, 3, () => rate);
      clock.forget();
      expect(clock.step(rate, 'soft', at(9), DT)).toEqual({ before: null, work: true, show: true, dt: DT });
    }
  });

  it("late after a change: the frame after the fresh one shows that one's picture at its corner", () => {
    const steps = run(new LightClock(), 5, (i) => (i < 2 ? 'every' : 'late'));
    expect(steps[2]).toMatchObject({ before: null, show: true });
    expect(steps[3]).toMatchObject({ before: at(2), show: false });
    expect(steps[4]).toMatchObject({ before: at(3), show: false });
  });

  it("the seconds of frames not worked reach the next worked frame whole, and none are lost by a change of rate or count twice", () => {
    const dts = [DT, 0.031, 0.007, 0.25, 0, 0.002, DT, 0.04, 0.013];
    const clock = new LightClock();
    const steps = run(clock, dts.length, () => 'half', (i) => dts[i]!);
    expect(steps.filter((s) => !s.work).every((s) => s.dt === 0)).toBe(true);
    expect(steps[2]!.dt).toBeCloseTo(0.031 + 0.007, 12);
    expect(steps[4]!.dt).toBeCloseTo(0.25 + 0, 12);
    // Everything up to the last worked frame was handed, once.
    const handed = steps.reduce((sum, s) => sum + s.dt, 0);
    expect(handed).toBeCloseTo(dts.reduce((a, b) => a + b, 0), 12);
    // A frame owed from half goes to the first at every.
    const fresh = new LightClock();
    expect(fresh.step('half', 'soft', at(20), 0.5).work).toBe(true);
    expect(fresh.step('half', 'soft', at(21), 0.125).work).toBe(false);
    expect(fresh.step('every', 'soft', at(22), 0.0625).dt).toBe(0.125 + 0.0625);
  });

  it("every hands the frame's own seconds exactly, as they are", () => {
    const odd = [1 / 60, 1 / 120, 0.1 + 0.2, 0, 1e-7];
    run(new LightClock(), odd.length, () => 'every', (i) => odd[i]!).forEach((s, i) => expect(s.dt).toBe(odd[i]));
  });
});

// ── The battle's light at each rate, with Phaser and the layer stood in for ─────────────────────────────────────────

const LAYOUT = battleLayout(RESOLUTION, TILE);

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

/** A mark drawn by a view: under the light until the light puts it over. */
const mark = (depth = 3): Thing & { depth: number } => {
  const o = { type: 'Graphics', depth, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, setDepth: (d: number) => (o.depth = d) };
  return o;
};

/** A battle's light on a scene whose camera the test moves, and what it does in order: worked (the layer), handed over (the texture's update), laid (where the light picture is put). */
function stage(Light: typeof BattleLight = BattleLight, handing: () => void = () => {}) {
  standInImageData();
  const said: string[] = [];
  const image = () => {
    const o = {
      setOrigin: () => o,
      setDepth: () => o,
      setBlendMode: () => o,
      setTexture: () => o,
      setVisible: (on: boolean) => (on || said.push('hidden'), o),
      setDisplaySize: () => o,
      setPosition: (x: number, y: number) => (said.push(`laid ${x},${y}`), o),
    };
    return o;
  };
  const list: Thing[] = [mark()];
  const cam = { scrollX: 0, scrollY: 0 };
  const scene = {
    textures: { exists: () => false, remove: () => {}, create: (_: string, __: unknown, w: number, h: number) => ({ source: [{ width: w, height: h, flipY: false, glTexture: { update: () => (handing(), said.push('handed')) } }], add: () => {} }) },
    cameras: { main: cam },
    children: { list },
    add: { image },
    game: { renderer: { gl: { LINEAR: 1, NEAREST: 2, CLAMP_TO_EDGE: 3, RGBA: 4 } } },
  } as unknown as Phaser.Scene;
  const pilot = {
    look: 'soft',
    canvas: { width: 8, height: 8 },
    layer: { render: () => said.push('worked') },
    blendModes: () => ({ light: 0, added: 1 }),
    vary: () => said.push('ordered'),
  } as unknown as LightPilot;
  const world: World = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth });
  const light = new Light(pilot, scene, LAYOUT, world);
  /** One frame, the camera a game pixel further up; what it did, in order. */
  const frame = (dt = DT): string[] => {
    said.length = 0;
    light.update(dt, world);
    cam.scrollY--;
    return [...said];
  };
  /** The light picture's corner for the frame the camera is at now. */
  const corner = () => `${Math.floor(cam.scrollX + LAYOUT.fieldX) - 8},${Math.floor(cam.scrollY) - 8}`;
  return { light, pilot, world, list, frame, corner };
}

describe("the battle's light at each rate", () => {
  afterEach(() => {
    setLightRate(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A stage whose pilot is the page's (the quality reads it). */
  async function staged() {
    const s = stage();
    await startLight('full', async () => ({ makeLight: () => s.pilot }));
    return s;
  }

  it("is every while the rate is being chosen, and every frame then is as it always was: the order put right and the heights built, the light worked, its picture handed over and laid at that frame's corner", async () => {
    expect(lightRate()).toBe('every');
    expect(rateSource().by).toBe('timing');
    const s = await staged();
    for (let i = 0; i < 6; i++) {
      const c = s.corner();
      expect(s.frame()).toEqual(['ordered', 'worked', 'handed', `laid ${c}`, `laid ${c}`]);
    }
  });

  it("late: the first frame as every; then each hands over the frame before's picture first, laid at that frame's corner, then works its own", async () => {
    setLightRate('late');
    const s = await staged();
    let c = s.corner();
    expect(s.frame()).toEqual(['ordered', 'worked', 'handed', `laid ${c}`, `laid ${c}`]);
    for (let i = 0; i < 5; i++) {
      const was = c;
      c = s.corner();
      expect(c).not.toBe(was);
      expect(s.frame()).toEqual(['handed', `laid ${was}`, `laid ${was}`, 'ordered', 'worked']);
    }
  });

  it('half: every other frame as every; between, only the order put right, nothing worked, handed, or laid', async () => {
    setLightRate('half');
    const s = await staged();
    for (let i = 0; i < 8; i++) {
      const c = s.corner();
      expect(s.frame(), `frame ${i}`).toEqual(i % 2 ? ['ordered'] : ['ordered', 'worked', 'handed', `laid ${c}`, `laid ${c}`]);
    }
  });

  it('a mark made on a frame not worked is over the light in that frame', async () => {
    setLightRate('half');
    const s = await staged();
    s.frame();
    const late = mark();
    s.list.push(late);
    expect(s.frame()).toEqual(['ordered', 'ordered']);
    expect(late.depth).toBeGreaterThan(LIGHT_DEPTH);
  });

  it("half hands the light every second: a frame's not worked go to the next that is", async () => {
    setLightRate('half');
    const s = await staged();
    const worked = vi.spyOn(s.light, 'light');
    const dts = [0, 0.02, 0.005, 0.03, 0.25, DT, DT];
    for (const dt of dts) s.frame(dt);
    expect(worked.mock.calls.map((c) => c[3])).toEqual([0, 0.02 + 0.005, 0.03 + 0.25, DT + DT]);
  });

  it('the rate changed, the look changed, or the light back from off: that frame worked and shown at once', async () => {
    const s = await staged();
    const shown = (f: string[]) => f.join(' ').startsWith('ordered worked handed');
    s.frame();
    setLightRate('late');
    expect(shown(s.frame())).toBe(true);
    expect(shown(s.frame())).toBe(false);
    s.light.look = 'smooth';
    expect(shown(s.frame())).toBe(true);
    // Off: nothing of the light; back, at once.
    const layer = s.pilot.layer;
    s.pilot.layer = null;
    expect(s.frame()).toEqual(['hidden', 'hidden']);
    s.pilot.layer = layer;
    expect(shown(s.frame())).toBe(true);
    setLightRate('half');
    expect(shown(s.frame())).toBe(true);
    expect(s.frame()).toEqual(['ordered']);
    setLightRate('every');
    expect(shown(s.frame())).toBe(true);
  });

  it("times each hand-over for the console's readout", async () => {
    const s = await staged();
    s.frame();
    expect(handOverTime()).toBeGreaterThanOrEqual(0);
  });
});

// ── The rate chosen by itself ────────────────────────────────────────────────────────────────────────────────────

/** A seeded run of numbers in [0, 1). */
const dice = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

/**
 * A hand-over of `ms` timed `n` times by a clock that gives whole milliseconds, as an ordinary
 * Firefox's does: each reading the clock floored, the call starting at a random point of its millisecond.
 */
const wholeClock = (ms: number, n: number, seed = 1): number[] => {
  const r = dice(seed);
  return Array.from({ length: n }, () => {
    const t = r() * 1000;
    return Math.floor(t + ms) - Math.floor(t);
  });
};

describe('choosing the rate by itself', () => {
  const L = LIGHT.slowHandOver;

  it('is late over the limit and every at or under it, by the middle of the times', () => {
    expect(L).toBe(1);
    expect(chooseRate(Array(SAMPLES).fill(0.01), L)).toEqual({ rate: 'every', ms: 0.01 });
    expect(chooseRate(Array(SAMPLES).fill(2.8), L)).toEqual({ rate: 'late', ms: 2.8 });
    expect(chooseRate(Array(SAMPLES).fill(1), L).rate).toBe('every');
    expect(chooseRate(Array(SAMPLES).fill(1.01), L).rate).toBe('late');
  });

  it('a frame or a few the browser held up do not count: a collection, a texture made', () => {
    const fast = [...Array(SAMPLES - 6).fill(0.02), 40, 16, 9, 5, 3, 2];
    expect(chooseRate(fast, L)).toMatchObject({ rate: 'every', ms: 0.02 });
    const slow = [...Array(SAMPLES - 6).fill(2.8), 0.1, 0.1, 0.1, 0.1, 0.1, 0.1];
    expect(chooseRate(slow, L).rate).toBe('late');
  });

  it("reads true from a clock that gives whole milliseconds: 0.01 ms is never slow, 2.8 never fast (Chromium's and Firefox's on this Mac, the M1's 4.5)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const chrome = wholeClock(0.01, SAMPLES, seed);
      expect(chrome.every((x) => x === 0 || x === 1)).toBe(true);
      expect(chooseRate(chrome, L), `0.01 ms, seed ${seed}`).toEqual({ rate: 'every', ms: 0 });
      const night = wholeClock(0.08, SAMPLES, seed);
      expect(chooseRate(night, L).rate, `0.08 ms, seed ${seed}`).toBe('every');
      const firefox = wholeClock(2.8, SAMPLES, seed);
      expect(firefox.every((x) => x === 2 || x === 3)).toBe(true);
      expect(chooseRate(firefox, L).rate, `2.8 ms, seed ${seed}`).toBe('late');
      expect(chooseRate(wholeClock(4.5, SAMPLES, seed), L).rate, `4.5 ms, seed ${seed}`).toBe('late');
    }
    // All zeros, or all whole numbers.
    expect(chooseRate(Array(SAMPLES).fill(0), L)).toEqual({ rate: 'every', ms: 0 });
    expect(chooseRate([...Array(20).fill(3), ...Array(10).fill(2)], L)).toEqual({ rate: 'late', ms: 3 });
  });

  it('pretended (?lightratecheck=), decides by the pretence and keeps the reading', () => {
    expect(chooseRate(Array(SAMPLES).fill(0.01), L, 'slow')).toEqual({ rate: 'late', ms: 0.01, pretend: 'slow' });
    expect(chooseRate(Array(SAMPLES).fill(2.8), L, 'fast')).toEqual({ rate: 'every', ms: 2.8, pretend: 'fast' });
  });

  it('says where the rate comes from in a line', () => {
    expect(rateLine({ by: 'address', rate: 'every' }, 1)).toBe("The light's hand-over: every, asked for in the address (?lightrate=every); not timed.");
    expect(rateLine({ by: 'lever', rate: 'half' }, 1)).toBe("The light's hand-over: half, asked for in the dev console.");
    expect(rateLine({ by: 'timing', rate: 'every', timed: 12 }, 1)).toBe("The light's hand-over, with no rate in the address: every, not chosen yet (the hand-over timed over 12 of the 30 frames it takes, in a battle under the light).");
    expect(rateLine({ by: 'chosen', rate: 'every', ms: 0.01 }, 1)).toBe("The light's hand-over, with no rate in the address: every (the picture handed over in the frame it is worked), chosen by itself; handing the light's picture to the game's took 0.01 ms, at or under the limit of 1 ms (the middle of 30 frames).");
    expect(rateLine({ by: 'chosen', rate: 'late', ms: 0.01, pretend: 'slow' }, 1)).toMatch(/: late \(.*took 0\.01 ms, at or under the limit of 1 ms \(the middle of 30 frames\); pretended slow by \?lightratecheck=slow, whatever it read\.$/);
  });
});

describe("the battle's light choosing its rate", () => {
  /** A clock that gives whole milliseconds, moved on only by the hand-over (`ms` each), as the page's would read it in Firefox. */
  let clock = 0;
  let each = 0;

  /** The page's modules afresh (nothing chosen yet), with `search` as the address: the rate and the pretended check of its setup handed to the light's switch, as main.ts hands them (`openPage`). */
  async function page(search = '') {
    vi.resetModules();
    const sw = await import('../../src/render/lightSwitch');
    const { BattleLight: Light } = await import('../../src/render/light/pilot');
    const asked = pageSetup(new URLSearchParams(search)).values;
    sw.startLightRate(asked.lightrate, asked.lightratecheck);
    vi.spyOn(performance, 'now').mockImplementation(() => Math.floor(clock));
    /** A battle on this page, its hand-over taking `ms`. */
    const battle = async (ms: number) => {
      each = ms;
      const s = stage(Light, () => (clock += each));
      await sw.startLight('full', async () => ({ makeLight: () => s.pilot }));
      return s;
    };
    return { sw, battle };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  const SHOWN = ['ordered', 'worked', 'handed'];
  const atEvery = (f: string[]) => f.slice(0, 3).join() === SHOWN.join() && f.length === 5;
  const atLate = (f: string[]) => f[0] === 'handed' && f.slice(-2).join() === 'ordered,worked';

  it('a slow hand-over: every while it is timed (its first frames left out), then late, from a frame worked and shown at once: nothing hidden, never a frame without the light', async () => {
    const { sw, battle } = await page();
    const s = await battle(2.8);
    const frames = Array.from({ length: SKIP + SAMPLES + 4 }, () => s.frame());
    expect(frames.slice(0, SKIP + SAMPLES).every(atEvery)).toBe(true);
    expect(sw.rateSource()).toEqual({ by: 'chosen', rate: 'late', ms: 3 });
    // The frame after the choice: worked and shown in it, as every; then a frame late.
    expect(atEvery(frames[SKIP + SAMPLES]!)).toBe(true);
    expect(frames.slice(SKIP + SAMPLES + 1).every(atLate)).toBe(true);
    expect(frames.flat()).not.toContain('hidden');
  });

  it('a fast hand-over: every, chosen, and nothing changes', async () => {
    const { sw, battle } = await page();
    const s = await battle(0.01);
    const frames = Array.from({ length: SKIP + SAMPLES + 20 }, () => s.frame());
    expect(frames.every(atEvery)).toBe(true);
    expect(sw.rateSource()).toEqual({ by: 'chosen', rate: 'every', ms: 0 });
  });

  it("is chosen once a visit: the next battle starts at it, and nothing is timed again however its hand-over reads", async () => {
    const { sw, battle } = await page();
    const first = await battle(2.8);
    for (let i = 0; i < SKIP + SAMPLES; i++) first.frame();
    const next = await battle(0.01);
    expect(atEvery(next.frame())).toBe(true);
    for (let i = 0; i < 50; i++) expect(atLate(next.frame())).toBe(true);
    expect(sw.rateSource()).toEqual({ by: 'chosen', rate: 'late', ms: 3 });
  });

  it("a battle that ends before the timing is done: what was timed is kept, and the next times the rest after its own first frames", async () => {
    const { sw, battle } = await page();
    const first = await battle(2.8);
    for (let i = 0; i < SKIP + 12; i++) first.frame();
    expect(sw.rateSource()).toEqual({ by: 'timing', rate: 'every', timed: 12 });
    const next = await battle(2.8);
    for (let i = 0; i < SKIP; i++) next.frame();
    expect(sw.rateSource()).toEqual({ by: 'timing', rate: 'every', timed: 12 });
    for (let i = 0; i < SAMPLES - 12; i++) next.frame();
    expect(sw.lightRate()).toBe('late');
  });

  it('a battle at off times nothing; when the light first works it times after its first frames', async () => {
    const { sw, battle } = await page();
    const s = await battle(2.8);
    const layer = s.pilot.layer;
    s.pilot.layer = null;
    for (let i = 0; i < 60; i++) s.frame();
    expect(sw.rateSource()).toEqual({ by: 'timing', rate: 'every', timed: 0 });
    s.pilot.layer = layer;
    for (let i = 0; i < SKIP; i++) s.frame();
    expect(sw.rateSource()).toMatchObject({ timed: 0 });
    for (let i = 0; i < SAMPLES; i++) s.frame();
    expect(sw.lightRate()).toBe('late');
  });

  it('a rate asked for is obeyed with nothing timed, every included; by itself again from the lever, it is timed then', async () => {
    for (const rate of ['every', 'late', 'half'] as const) {
      const { sw, battle } = await page(`?lightrate=${rate}`);
      const s = await battle(2.8);
      for (let i = 0; i < SKIP + SAMPLES + 10; i++) s.frame();
      expect(sw.rateSource()).toEqual({ by: 'address', rate });
      expect(sw.lightRate()).toBe(rate);
    }
    const { sw, battle } = await page('?lightrate=every');
    const s = await battle(2.8);
    for (let i = 0; i < 60; i++) s.frame();
    sw.setLightRate(null);
    expect(sw.rateSource()).toEqual({ by: 'timing', rate: 'every', timed: 0 });
    for (let i = 0; i < SAMPLES; i++) s.frame();
    expect(sw.lightRate()).toBe('late');
    sw.setLightRate('every');
    expect(sw.rateSource()).toEqual({ by: 'lever', rate: 'every' });
    sw.setLightRate(null);
    expect(sw.rateSource()).toEqual({ by: 'chosen', rate: 'late', ms: 3 });
  });

  it('?lightratecheck=slow makes a fast hand-over choose late, as the frames are timed (and fast a slow one every)', async () => {
    const slow = await page('?lightratecheck=slow');
    const s = await slow.battle(0.01);
    for (let i = 0; i < SKIP + SAMPLES - 1; i++) s.frame();
    expect(slow.sw.lightRate()).toBe('every');
    s.frame();
    expect(slow.sw.rateSource()).toEqual({ by: 'chosen', rate: 'late', ms: 0, pretend: 'slow' });
    const fast = await page('?lightratecheck=fast');
    const f = await fast.battle(2.8);
    for (let i = 0; i < SKIP + SAMPLES; i++) f.frame();
    expect(fast.sw.rateSource()).toEqual({ by: 'chosen', rate: 'every', ms: 3, pretend: 'fast' });
  });
});
