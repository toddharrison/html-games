import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseRate, type Corner, createRateClock, type Rate, type RateClock, type RateStep } from '../src/machine/rate.ts';
import { chooseStart, type Found, isSoftware, type StartRules, timeLight } from '../src/machine/start.ts';

// Real renderer names, as browsers give them.
const MAC = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)';
const WINDOWS = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)';
const BASIC = 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const LLVMPIPE = 'llvmpipe (LLVM 15.0.7, 256 bits)';
const MESA = 'ANGLE (Mesa, llvmpipe (LLVM 15.0.7 256 bits), OpenGL 4.5)';

describe("the software test, by the renderer's name", () => {
  it('knows a card', () => {
    expect(isSoftware(MAC)).toBe(false);
    expect(isSoftware(WINDOWS)).toBe(false);
  });

  it("knows SwiftShader, the Basic Render Driver, llvmpipe, and Mesa's llvmpipe as software", () => {
    for (const name of [SWIFTSHADER, BASIC, LLVMPIPE, MESA]) expect(isSoftware(name), name).toBe(true);
  });

  it('says nothing of no name', () => {
    expect(isSoftware(null)).toBeNull();
    expect(isSoftware('')).toBeNull();
  });
});

// A game's start, as one hands it: its qualities' names, a limit, and the two causes it might pretend.
type Quality = 'full' | 'low' | 'off';
const LIMIT = 16.7;
const rules = (more: Partial<StartRules<Quality>> = {}): StartRules<Quality> => ({ on: 'full', off: 'off', limit: LIMIT, ...more });
const CAUSES = ['software', 'slow', 'nowebgl2'] as const;
const card = (name = MAC): Found => ({ webgl2: true, renderers: [name, name] });
/** A probe that must not run: the test fails on a call. */
const never = () => vi.fn((): number => expect.fail('the probe ran'));
const reads = (ms: number) => vi.fn(() => ms);

describe('choosing the light at the start', () => {
  it('takes what is asked for, on any machine, looking at nothing and running no probe', () => {
    for (const q of ['full', 'low', 'off'] as const) {
      for (const pretend of [null, ...CAUSES]) {
        const probe = never();
        const found = vi.fn(() => card(SWIFTSHADER));
        expect(chooseStart<Quality>(q, found, probe, rules({ pretend }))).toEqual({ quality: q, by: 'asked', probe: null });
        expect(found).not.toHaveBeenCalled();
        expect(probe).not.toHaveBeenCalled();
      }
    }
  });

  it('starts a software renderer at off without the probe, named in either context', () => {
    for (const soft of [SWIFTSHADER, BASIC, LLVMPIPE]) {
      for (const f of [card(soft), { webgl2: true, renderers: [soft, MAC] }, { webgl2: true, renderers: [MAC, soft] }]) {
        const probe = never();
        expect(chooseStart<Quality>(null, () => f, probe, rules())).toEqual({ quality: 'off', by: 'software', probe: null });
        expect(probe).not.toHaveBeenCalled();
      }
    }
  });

  it('puts a card to the probe, once, and starts it on under the limit; a browser that names neither, the probe decides', () => {
    for (const name of [MAC, WINDOWS]) {
      const probe = reads(2.5);
      expect(chooseStart<Quality>(null, () => card(name), probe, rules())).toEqual({ quality: 'full', by: 'passed', probe: 2.5 });
      expect(probe).toHaveBeenCalledOnce();
    }
    expect(chooseStart<Quality>(null, () => ({ webgl2: true, renderers: [null, null] }), reads(30), rules())).toEqual({ quality: 'off', by: 'slow', probe: 30 });
  });

  it('holds the probe to the limit handed in: at or under it on, just over it off', () => {
    expect(chooseStart<Quality>(null, () => card(), reads(16.69), rules())).toMatchObject({ quality: 'full', by: 'passed' });
    expect(chooseStart<Quality>(null, () => card(), reads(16.7), rules())).toMatchObject({ quality: 'full', by: 'passed' });
    expect(chooseStart<Quality>(null, () => card(), reads(16.71), rules())).toEqual({ quality: 'off', by: 'slow', probe: 16.71 });
    expect(chooseStart<Quality>(null, () => card(), reads(2.5), rules({ limit: 2 }))).toMatchObject({ quality: 'off', by: 'slow' });
  });

  it('leaves the light on where the probe throws', () => {
    const fails = vi.fn((): number => {
      throw new Error('context lost');
    });
    expect(chooseStart<Quality>(null, () => card(), fails, rules())).toEqual({ quality: 'full', by: 'passed', probe: null });
  });

  it('starts at off without WebGL2, with no probe to run, even always', () => {
    const probe = never();
    expect(chooseStart<Quality>(null, () => ({ webgl2: false, renderers: [MAC, null] }), probe, rules({ always: true }))).toEqual({ quality: 'off', by: 'nowebgl2', probe: null });
    expect(probe).not.toHaveBeenCalled();
  });

  it('lets a pretended cause stand in for what was found, each at off, the probe not run; it wins over what was found', () => {
    for (const cause of CAUSES) {
      const probe = never();
      expect(chooseStart<Quality>(null, () => card(), probe, rules({ pretend: cause }))).toEqual({ quality: 'off', by: cause, probe: null, pretend: true });
      expect(probe).not.toHaveBeenCalled();
    }
    expect(chooseStart<Quality>(null, () => card(SWIFTSHADER), never(), rules({ pretend: 'slow' }))).toMatchObject({ by: 'slow', pretend: true });
  });

  it('always runs the probe whatever decided (a report that acts on nothing)', () => {
    expect(chooseStart<Quality>(null, () => card(SWIFTSHADER), reads(48), rules({ always: true }))).toEqual({ quality: 'off', by: 'software', probe: 48 });
    expect(chooseStart<Quality>(null, () => card(), reads(2.4), rules({ pretend: 'nowebgl2', always: true }))).toEqual({ quality: 'off', by: 'nowebgl2', probe: 2.4, pretend: true });
    expect(chooseStart<Quality>(null, () => card(), reads(2.4), rules({ always: true }))).toEqual({ quality: 'full', by: 'passed', probe: 2.4 });
  });

  it("gives the game's own qualities back", () => {
    const named = { on: 'lit', off: 'dark', limit: 5 } as const;
    expect(chooseStart<'lit' | 'dark'>(null, () => card(), reads(1), named).quality).toBe('lit');
    expect(chooseStart<'lit' | 'dark'>(null, () => card(), reads(9), named).quality).toBe('dark');
  });
});

describe('the probe', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A stand-in context and clock: each draw takes the next of `takes` ms; what happened is said in order. */
  function stand(takes: number[]) {
    const said: string[] = [];
    let now = 0;
    let k = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const gl = {
      RGBA: 1,
      UNSIGNED_BYTE: 2,
      readPixels: (x: number, y: number, w: number, h: number, _f: number, _t: number, into: Uint8Array) => said.push(`read ${x},${y} ${w}x${h} into ${into.length}`),
    } as unknown as WebGL2RenderingContext;
    const draw = () => {
      said.push('draw');
      now += takes[k++]!;
    };
    return { gl, draw, said };
  }

  it('draws once untimed, then the tries timed, a pixel read back after each draw; the middle counts', () => {
    const { gl, draw, said } = stand([700, 5, 3, 4]);
    expect(timeLight(gl, draw, 3)).toBe(4);
    expect(said).toEqual(Array(4).fill(['draw', 'read 0,0 1x1 into 4']).flat());
  });

  it('takes the middle of any number of tries, the slow first draw never in it', () => {
    const five = stand([702, 9, 1, 2, 8, 3]);
    expect(timeLight(five.gl, five.draw, 5)).toBe(3);
    const one = stand([50, 2]);
    expect(timeLight(one.gl, one.draw, 1)).toBe(2);
  });
});

// ── The rate ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A seeded run of numbers in [0, 1). */
const dice = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

/**
 * A hand-over of `ms` timed `n` times by a clock that gives whole milliseconds, as an ordinary Firefox's does: each
 * reading the clock floored, the call starting at a random point of its millisecond.
 */
const wholeClock = (ms: number, n: number, seed = 1): number[] => {
  const r = dice(seed);
  return Array.from({ length: n }, () => {
    const t = r() * 1000;
    return Math.floor(t + ms) - Math.floor(t);
  });
};

describe('choosing the rate', () => {
  // A game's limit and how many hand-overs it times.
  const L = 1;
  const N = 30;

  it('is late over the limit and every at or under it, by the middle of the times', () => {
    expect(chooseRate(Array(N).fill(0.01), L)).toEqual({ rate: 'every', ms: 0.01 });
    expect(chooseRate(Array(N).fill(2.8), L)).toEqual({ rate: 'late', ms: 2.8 });
    expect(chooseRate(Array(N).fill(1), L).rate).toBe('every');
    expect(chooseRate(Array(N).fill(1.01), L).rate).toBe('late');
  });

  it('a frame or a few the browser held up do not count: a collection, a texture made', () => {
    const fast = [...Array(N - 6).fill(0.02), 40, 16, 9, 5, 3, 2];
    expect(chooseRate(fast, L)).toMatchObject({ rate: 'every', ms: 0.02 });
    const slow = [...Array(N - 6).fill(2.8), 0.1, 0.1, 0.1, 0.1, 0.1, 0.1];
    expect(chooseRate(slow, L).rate).toBe('late');
  });

  it("reads true from a clock that gives whole milliseconds: 0.01 ms is never slow, 2.8 never fast (Chromium's and Firefox's on an M5 Pro, an M1's 4.5)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const chrome = wholeClock(0.01, N, seed);
      expect(chrome.every((x) => x === 0 || x === 1)).toBe(true);
      expect(chooseRate(chrome, L), `0.01 ms, seed ${seed}`).toEqual({ rate: 'every', ms: 0 });
      const night = wholeClock(0.08, N, seed);
      expect(chooseRate(night, L).rate, `0.08 ms, seed ${seed}`).toBe('every');
      const firefox = wholeClock(2.8, N, seed);
      expect(firefox.every((x) => x === 2 || x === 3)).toBe(true);
      expect(chooseRate(firefox, L).rate, `2.8 ms, seed ${seed}`).toBe('late');
      expect(chooseRate(wholeClock(4.5, N, seed), L).rate, `4.5 ms, seed ${seed}`).toBe('late');
    }
    // All zeros, or all whole numbers; none at all.
    expect(chooseRate(Array(N).fill(0), L)).toEqual({ rate: 'every', ms: 0 });
    expect(chooseRate([...Array(20).fill(3), ...Array(10).fill(2)], L)).toEqual({ rate: 'late', ms: 3 });
    expect(chooseRate([], L)).toEqual({ rate: 'every', ms: 0 });
  });

  it('pretended, decides by the pretence and keeps the reading', () => {
    expect(chooseRate(Array(N).fill(0.01), L, 'slow')).toEqual({ rate: 'late', ms: 0.01, pretend: 'slow' });
    expect(chooseRate(Array(N).fill(2.8), L, 'fast')).toEqual({ rate: 'every', ms: 2.8, pretend: 'fast' });
  });
});

const DT = 1 / 120;
const at = (i: number): Corner => ({ x: 10, y: -i });

/** `n` frames at `rate` (or each frame's own), the corner moving a pixel a frame. */
function run(clock: RateClock, n: number, rate: (i: number) => Rate, dt = (_: number) => DT, look = (_: number) => 'soft'): RateStep[] {
  return Array.from({ length: n }, (_, i) => clock.step(rate(i), look(i), at(i), dt(i)));
}

describe('which frames draw the light and which show it', () => {
  it('every: each frame drawn and shown in that same frame, at its own corner, for its own seconds', () => {
    const steps = run(createRateClock(), 10, () => 'every');
    for (const s of steps) expect(s).toEqual({ before: null, work: true, show: true, dt: DT });
  });

  it("late: each frame drawn; from the second on, the frame before's picture shown first, at the corner it was drawn for, and nothing shown after", () => {
    const steps = run(createRateClock(), 10, () => 'late');
    expect(steps[0]).toEqual({ before: null, work: true, show: true, dt: DT });
    steps.slice(1).forEach((s, k) => expect(s).toEqual({ before: at(k), work: true, show: false, dt: DT }));
  });

  it('half: the first drawn and shown, then every other frame, never two running undrawn', () => {
    const steps = run(createRateClock(), 11, () => 'half');
    expect(steps.map((s) => s.work)).toEqual([true, false, true, false, true, false, true, false, true, false, true]);
    for (const s of steps) {
      expect(s.before).toBeNull();
      expect(s.show).toBe(s.work);
    }
  });

  it('half by uneven frames (a long frame, a pause at 0 s, a single step): still every other frame', () => {
    const dts = [DT, 0.25, 0, 0, 1 / 60, 0, DT, 0.05, 0];
    const steps = run(createRateClock(), dts.length, () => 'half', (i) => dts[i]!);
    expect(steps.map((s) => s.work)).toEqual([true, false, true, false, true, false, true, false, true]);
  });

  it('a frame with nothing earlier to show is drawn and shown at once: the first, the first after a change of rate, of look, or after forgetting', () => {
    for (const rate of ['late', 'half'] as const) {
      const other = rate === 'late' ? 'half' : 'late';
      for (const before of ['every', other] as const) {
        const steps = run(createRateClock(), 6, (i) => (i < 3 ? before : rate));
        expect(steps[3], `${before} to ${rate}`).toEqual({ before: null, work: true, show: true, dt: steps[3]!.dt });
      }
      const looked = run(createRateClock(), 6, () => rate, undefined, (i) => (i < 3 ? 'soft' : 'smooth'));
      expect(looked[3]).toMatchObject({ before: null, work: true, show: true });
      const clock = createRateClock();
      run(clock, 3, () => rate);
      clock.forget();
      expect(clock.step(rate, 'soft', at(9), DT)).toEqual({ before: null, work: true, show: true, dt: DT });
    }
  });

  it("late after a change: the frame after the fresh one shows that one's picture at its corner", () => {
    const steps = run(createRateClock(), 5, (i) => (i < 2 ? 'every' : 'late'));
    expect(steps[2]).toMatchObject({ before: null, show: true });
    expect(steps[3]).toMatchObject({ before: at(2), show: false });
    expect(steps[4]).toMatchObject({ before: at(3), show: false });
  });

  it('the seconds of frames not drawn reach the next drawn frame whole, and none are lost by a change of rate or count twice', () => {
    const dts = [DT, 0.031, 0.007, 0.25, 0, 0.002, DT, 0.04, 0.013];
    const steps = run(createRateClock(), dts.length, () => 'half', (i) => dts[i]!);
    expect(steps.filter((s) => !s.work).every((s) => s.dt === 0)).toBe(true);
    expect(steps[2]!.dt).toBeCloseTo(0.031 + 0.007, 12);
    expect(steps[4]!.dt).toBeCloseTo(0.25 + 0, 12);
    const handed = steps.reduce((sum, s) => sum + s.dt, 0);
    expect(handed).toBeCloseTo(dts.reduce((a, b) => a + b, 0), 12);
    // A frame owed from half goes to the first at every.
    const fresh = createRateClock();
    expect(fresh.step('half', 'soft', at(20), 0.5).work).toBe(true);
    expect(fresh.step('half', 'soft', at(21), 0.125).work).toBe(false);
    expect(fresh.step('every', 'soft', at(22), 0.0625).dt).toBe(0.125 + 0.0625);
  });

  it('forgetting drops what was owed: the next frame hands its own seconds only', () => {
    const clock = createRateClock();
    clock.step('half', 'soft', at(0), DT);
    clock.step('half', 'soft', at(1), 0.25);
    clock.forget();
    expect(clock.step('half', 'soft', at(2), DT)).toEqual({ before: null, work: true, show: true, dt: DT });
  });

  it("every hands the frame's own seconds exactly, as they are", () => {
    const odd = [1 / 60, 1 / 120, 0.1 + 0.2, 0, 1e-7];
    run(createRateClock(), odd.length, () => 'every', (i) => odd[i]!).forEach((s, i) => expect(s.dt).toBe(odd[i]));
  });
});
