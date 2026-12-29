import { describe, expect, it } from 'vitest';
import { A_LITTLE_UNDER, cardName, COARSE_CLOCK, gapStats, healthLine, KEPT_UP, lateGap, linkCost, LINKS_SAID, measure, pace, reportText, soundLines, verdict, type Facts, type FrameRow, type GapStats, type PassReport } from '../../src/perf/report';
import type { SoundFacts } from '../../src/audio/context';
import { startLine } from '../../src/render/light/lightChoice';
import { rateLine } from '../../src/render/light/rate';
import sceneSource from '../../src/scenes/TopDownBattleScene.ts?raw';
import audioSource from '../../src/audio/battleAudio.ts?raw';

const MAC = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)';
const WINDOWS = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)';

describe('the frame gaps', () => {
  it('has nothing to say of no frames', () => {
    expect(gapStats([], 60)).toEqual({ frames: 0, mean: 0, p95: 0, p99: 0, worst: 0, over: [0, 0, 0], fps: 0 });
  });

  it('makes one frame every figure', () => {
    expect(gapStats([40], 60)).toEqual({ frames: 1, mean: 40, p95: 40, p99: 40, worst: 40, over: [1, 1, 0], fps: 25 });
  });

  it("gives the mean, the nearest-rank 95th and 99th, the worst, the late ones by the screen's measure and those over 33.4 and 50, and the frames a second", () => {
    // 100 gaps: 96 at 16, then 20, 34, 50, 51; late at 60 Hz is over 25.
    const gaps = [...Array<number>(96).fill(16), 20, 34, 50, 51];
    const s = gapStats(gaps, 60);
    const sum = 96 * 16 + 20 + 34 + 50 + 51;
    expect(s.frames).toBe(100);
    expect(s.mean).toBeCloseTo(sum / 100, 9);
    expect(s.p95).toBe(16);
    expect(s.p99).toBe(50);
    expect(s.worst).toBe(51);
    expect(s.over).toEqual([3, 3, 1]);
    expect(s.fps).toBeCloseTo((100 * 1000) / sum, 9);
  });

  it('does not depend on the order the gaps came in', () => {
    expect(gapStats([30, 10, 20], 60)).toEqual(gapStats([10, 20, 30], 60));
  });

  it("counts a frame late by the screen's own measure: a gap over one and a half of its frames", () => {
    expect(lateGap(60)).toBeCloseTo(25, 9);
    expect(lateGap(144)).toBeCloseTo(1500 / 144, 9);
    // A steady 60 Hz screen's jitter is never late at 60; the same gaps on a 144 Hz screen all are.
    const steady = [16.6, 16.8, 16.7, 17.2, 16.1, 24.9];
    expect(gapStats(steady, 60).over[0]).toBe(0);
    expect(gapStats(steady, 144).over[0]).toBe(6);
    expect(gapStats([25.1], 60).over[0]).toBe(1);
  });
});

describe('the main thread by area', () => {
  const row = (start: number, over: Partial<FrameRow> = {}): FrameRow => ({ start, at: start / 1000, total: 2, update: 1.2, views: 0.5, light: 0.4, events: 0.1, engine: 0.6, shaders: 0, ...over });

  it("splits each frame into the sim, the light, the views, the engine, and the rest, which add up to the frame's whole", () => {
    const m = measure([row(0), row(16)], 32, 60);
    expect(m.areas.sim).toBeCloseTo(0.2, 9);
    expect(m.areas.light).toBeCloseTo(0.4, 9);
    expect(m.areas.views).toBeCloseTo(0.5, 9);
    expect(m.areas.engine).toBeCloseTo(0.6, 9);
    expect(m.areas.rest).toBeCloseTo(0.3, 9);
    expect(m.areas.sim + m.areas.light + m.areas.views + m.areas.engine + m.areas.rest).toBeCloseTo(m.main, 9);
    expect(m.main).toBe(2);
    expect(m.share).toBeCloseTo(2 / 16, 9);
  });

  it('puts each long gap on the frame before it, whose work made it late, longest first', () => {
    const m = measure([row(0), row(16, { total: 30, views: 25, update: 26 }), row(50), row(66, { shaders: 3 })], 100, 60, 2);
    expect(m.gaps.frames).toBe(4);
    expect(m.longest.map((l) => [l.at, l.gap, l.main])).toEqual([
      [0.016, 34, 30],
      [0.066, 34, 2],
    ]);
    expect(m.longest[0]!.areas.views).toBe(25);
    expect(m.longest[1]!.shaders).toBe(3);
    expect(m.shaders).toBe(3);
  });
});

describe("a card's name", () => {
  it("names a card plainly out of its renderer's string", () => {
    expect(cardName(MAC)).toBe('Apple M5 Pro');
    expect(cardName(WINDOWS)).toBe('NVIDIA GeForce RTX 3060');
    expect(cardName('ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('AMD Radeon RX 6600');
    expect(cardName('NVIDIA GeForce GTX 980/PCIe/SSE2')).toBe('NVIDIA GeForce GTX 980');
  });

  it("leaves off Firefox's \", or similar\"", () => {
    expect(cardName('Apple M1, or similar')).toBe('Apple M1');
    expect(cardName('NVIDIA GeForce GTX 980, or similar')).toBe('NVIDIA GeForce GTX 980');
    expect(cardName('ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar')).toBe('NVIDIA GeForce GTX 980');
    // The M1 in Firefox 162 (Dec 22).
    expect(cardName('ANGLE (Apple, ANGLE Metal Renderer: Apple M1), or similar')).toBe('Apple M1');
  });
});

describe('kept up, a little under, or well short, against the screen as measured', () => {
  it("holds a quality to two shares of the screen's rate", () => {
    expect(KEPT_UP).toBe(0.95);
    expect(A_LITTLE_UNDER).toBe(0.85);
    expect(pace(59.2, 60)).toBe('kept');
    expect(pace(57, 60)).toBe('kept');
    expect(pace(56.9, 60)).toBe('under');
    expect(pace(51, 60)).toBe('under');
    expect(pace(50.9, 60)).toBe('short');
    expect(pace(115, 120)).toBe('kept');
    expect(pace(110, 120)).toBe('under');
    expect(pace(100, 120)).toBe('short');
    expect(pace(138, 144)).toBe('kept');
    expect(pace(125, 144)).toBe('under');
    expect(pace(120, 144)).toBe('short');
  });
});

const stats = (fps: number): GapStats => ({ frames: Math.round(fps * 15), mean: 1000 / fps, p95: 1000 / fps, p99: 1000 / fps, worst: 1000 / fps, over: [0, 0, 0], fps });
const pass = (quality: PassReport['quality'], fps: number | null): PassReport => ({
  quality,
  measured: fps === null ? null : { gaps: stats(fps), main: 2, areas: { sim: 0.2, light: 0.6, views: 0.5, engine: 0.4, rest: 0.3 }, share: 0.12, longest: [], shaders: 0 },
  seconds: 15,
  wall: 15.1,
  lightOnce: null,
  links: { n: 0, ms: 0 },
  sound: 'running',
  heard: 'throughout',
  notes: fps === null ? ['no WebGL2'] : [],
});
const card = { renderer: WINDOWS, software: false, caveatFree: true };
const soft = { renderer: SWIFTSHADER, software: true, caveatFree: true };
const three = (full: number, low: number, off: number) => [pass('full', full), pass('low', low), pass('off', off)];

describe('the verdict, the first line', () => {
  const SOFT = 'This browser is drawing the picture in software, on the processor, and not on the graphics card.';
  const CARD = 'The graphics card (NVIDIA GeForce RTX 3060) is drawing the picture.';

  it('a card, and every quality keeps up', () => {
    expect(verdict({ game: card, light: card, passes: three(60, 60, 60), refresh: 60 })).toBe(`${CARD} The game kept up with the screen's 60 frames a second at every light quality: full light 60, low light 60 and the light off 60.`);
  });

  it("Firefox's card, named without its \", or similar\"", () => {
    const firefox = { renderer: 'Apple M1, or similar', software: false, caveatFree: true };
    expect(verdict({ game: firefox, light: firefox, passes: three(60, 60, 60), refresh: 60 })).toMatch(/^The graphics card \(Apple M1\) is drawing the picture\. /);
  });

  it('a card, every quality a little under', () => {
    expect(verdict({ game: card, light: card, passes: three(53, 54, 55), refresh: 60 })).toBe(`${CARD} The game ran a little under the screen's 60 frames a second at every light quality: full light 53, low light 54 and the light off 55.`);
  });

  it('a card, and none comes near', () => {
    expect(verdict({ game: card, light: card, passes: three(41, 42, 45), refresh: 60 })).toBe(`${CARD} The game fell well short of the screen's 60 frames a second at every light quality: full light 41, low light 42 and the light off 45.`);
  });

  it('a card throttled: off keeps up, full and low a little under', () => {
    expect(verdict({ game: card, light: card, passes: three(52.6, 54.2, 56.95), refresh: 59.9 })).toBe(`${CARD} With the light off the game kept up with the screen's 60 frames a second (57); with full light and low light it ran a little under (53 and 54).`);
  });

  it('software, off a little under, full and low well short', () => {
    expect(verdict({ game: soft, light: soft, passes: three(18.2, 17.8, 56.5), refresh: 59.9 })).toBe(`${SOFT} With the light off the game ran a little under the screen's 60 frames a second (57); with full light and low light it fell well short (18 and 18).`);
  });

  it('software, with only off keeping up', () => {
    expect(verdict({ game: soft, light: soft, passes: three(19.2, 18.6, 59.2), refresh: 60 })).toBe(`${SOFT} With the light off the game kept up with the screen's 60 frames a second (59); with full light and low light it fell well short (19 and 19).`);
  });

  it('software, with none near', () => {
    expect(verdict({ game: soft, light: soft, passes: three(13, 13, 40), refresh: 60 })).toBe(`${SOFT} The game fell well short of the screen's 60 frames a second at every light quality: full light 13, low light 13 and the light off 40.`);
  });

  it('three different paces, best first', () => {
    expect(verdict({ game: card, light: card, passes: three(30, 55, 60), refresh: 60 })).toBe(`${CARD} With the light off the game kept up with the screen's 60 frames a second (60); with low light it ran a little under (55); with full light it fell well short (30).`);
  });

  it('on the lines: 95% of the screen keeps up, 85% is a little under, a hair below that well short', () => {
    expect(verdict({ game: card, light: card, passes: three(51, 50.9, 57), refresh: 60 })).toBe(`${CARD} With the light off the game kept up with the screen's 60 frames a second (57); with full light it ran a little under (51); with low light it fell well short (51).`);
  });

  it("Phaser's Canvas renderer", () => {
    expect(verdict({ game: 'canvas', light: null, passes: [pass('full', null), pass('low', null), pass('off', 30)], refresh: 60 })).toBe(
      "This browser is not letting the game use the graphics card: it is drawing the picture the slow way, without WebGL. With the light off the game fell well short of the screen's 60 frames a second (30).",
    );
  });

  it('no WebGL2, the page at off by itself', () => {
    expect(verdict({ game: card, light: null, passes: [pass('full', null), pass('low', null), pass('off', 60)], refresh: 60 })).toBe(
      `${CARD} This browser has no WebGL2, so the light could not be turned on. With the light off the game kept up with the screen's 60 frames a second (60).`,
    );
  });

  it('the light in software beside a card, and a browser that names no renderer', () => {
    expect(verdict({ game: card, light: soft, passes: three(60, 60, 60), refresh: 60 })).toMatch(/^The graphics card \(NVIDIA GeForce RTX 3060\) is drawing the picture, but the light is being worked in software, on the processor\. /);
    expect(verdict({ game: { renderer: null, software: null, caveatFree: null }, light: { renderer: null, software: null, caveatFree: null }, passes: three(60, 60, 60), refresh: 60 })).toMatch(/^This browser does not say what is drawing the picture\. /);
  });

  it('judges by the screen as measured: 100 frames a second keeps up at 60 but falls well short at 144', () => {
    expect(verdict({ game: card, light: card, passes: three(100, 100, 100), refresh: 60 })).toMatch(/kept up with the screen's 60 frames a second at every/);
    expect(verdict({ game: card, light: card, passes: three(100, 100, 140), refresh: 144 })).toMatch(/With the light off the game kept up with the screen's 144 frames a second \(140\); with full light and low light it fell well short \(100 and 100\)\.$/);
  });
});

// This Mac's, as `?perf` read them (Dec 21): the quick check 32.2%, a 48 kHz device.
const MAC_SOUND: SoundFacts = { choice: { by: 'probe', reading: 0.322, tier: 'full' }, limit: 0.45, device: 48000, rate: 48000, base: 0.021, output: 0.012 };

describe('the whole report', () => {
  const facts: Facts = {
    version: 'v0.29.0 abc1234',
    scene: 'seed=3&mode=assault',
    agent: 'A browser',
    hints: { browser: 'Google Chrome 143.0.1', platform: 'Windows', platformVersion: '15.0.0', architecture: 'x86', bitness: '64' },
    threads: 16,
    memory: 8,
    screen: { w: 1920, h: 1080 },
    window: { w: 1920, h: 1080 },
    canvas: { w: 1728, h: 972 },
    dpr: 1,
    refresh: 60,
    game: card,
    light: card,
    start: startLine({ quality: 'full', by: 'passed', probe: 2.41, took: 12.2 }),
    rate: null,
    sound: null,
    passes: three(60, 60, 60),
    shaders: { game: { links: 17, ms: 41, longest: 6.1, before: 5 }, light: { links: 1, ms: 12, longest: 12, before: 1 } },
    cost: { reads: 22, perRead: 0.0001 },
    clock: 0.005,
  };

  it('puts the verdict first, then the version, the scene, the machine, and what the page would start at', () => {
    const lines = reportText(facts).split('\n');
    expect(lines[0]).toBe(verdict(facts));
    expect(lines.slice(1, 10)).toEqual([
      'Behemoth Protocol performance report, v0.29.0 abc1234',
      'Scene: ?seed=3&mode=assault; the first 15 s of the battle at each quality, begun again for each',
      'Browser: Google Chrome 143.0.1; A browser',
      'System: Windows 15.0.0, x86 64-bit; 16 logical processors; 8 GB or more of memory',
      'Screen: 1920x1080 at pixel ratio 1, refreshing 60.0 times a second (measured); the window 1920x1080; the game\'s canvas 1728x972',
      `The game's graphics (WebGL1): ${WINDOWS}; a graphics card; a context refusing a major performance caveat: granted`,
      `The light's graphics (WebGL2): ${WINDOWS}; a graphics card; a context refusing a major performance caveat: granted`,
      facts.start,
      'Sound: playing',
    ]);
    expect(lines[8]).toBe('The light start, with no quality in the address: full light; the light alone worked once and waited for 2.41 ms, at or under the limit of 16.7 ms (the middle of 3); the check took 12 ms.');
  });

  it('come straight after the sound\'s state, and not at all without a sound made by the game', () => {
    const lines = reportText({ ...facts, sound: MAC_SOUND }).split('\n');
    const at = lines.indexOf('Sound: playing');
    expect(lines.slice(at + 1, at + 3)).toEqual(soundLines(MAC_SOUND));
    const two: SoundFacts = { ...MAC_SOUND, music: { rate: 48000, base: 0.021, output: 0.012 } };
    const both = reportText({ ...facts, sound: two }).split('\n');
    expect(both.slice(at + 1, at + 4)).toEqual(soundLines(two));
    expect(reportText(facts)).not.toContain("The sound's choice");
  });

  it('leaves the start\'s line out where no check was made', () => {
    expect(reportText({ ...facts, start: null })).not.toContain('The light start');
  });

  it("says the light's rate straight after the start's line, and nothing of it without the light's pilot", () => {
    const rate = rateLine({ by: 'chosen', rate: 'late', ms: 3 }, 1);
    const lines = reportText({ ...facts, rate }).split('\n');
    expect(lines[lines.indexOf(facts.start!) + 1]).toBe(rate);
    expect(rate).toBe("The light's hand-over, with no rate in the address: late (the picture handed over a frame after it is worked), chosen by itself; handing the light's picture to the game's took 3.00 ms, over the limit of 1 ms (the middle of 30 frames).");
    expect(reportText({ ...facts, start: null, rate }).split('\n')[8]).toBe(rate);
    expect(reportText(facts)).not.toContain("The light's hand-over");
  });

  it("says in a run's line where the rate was chosen part way through it", () => {
    const [full, ...rest] = three(120, 120, 120);
    const changed = { ...full!, notes: ['its light handed over at every for its first 40 frames, while the rate was chosen by itself, and at late after'] };
    expect(reportText({ ...facts, passes: [changed, ...rest] })).toContain('frames a second: kept up (its light handed over at every for its first 40 frames, while the rate was chosen by itself, and at late after)');
  });

  it('gives each quality its gaps, its main thread by area, and its longest frames; the shader links and its own cost last', () => {
    const text = reportText(facts);
    expect(text).toContain('Full light: 15.0 s of battle in 15.1 s, 900 frames, 60.0 frames a second: kept up');
    expect(text).toContain("  Frame gaps, ms: mean 16.7, 95th 16.7, 99th 16.7, worst 16.7; late by the screen's measure (a gap over one and a half of its frames, 25.0): 0, over 33.4: 0, over 50: 0");
    const slow = reportText({ ...facts, passes: three(18, 18, 56) });
    expect(slow).toContain('Full light: 15.0 s of battle in 15.1 s, 270 frames, 18.0 frames a second: fell well short');
    expect(slow).toContain('The light off: 15.0 s of battle in 15.1 s, 840 frames, 56.0 frames a second: ran a little under');
    expect(text).toContain('  Main thread, ms a frame: 2.00 (12% of a frame): sim 0.20, light 0.60, views 0.50, engine 0.40, rest 0.30');
    expect(text).toContain("Shader links: the game's 17, 41.0 ms in all, the longest call 6.1 ms, 5 of them before the battle; the light's 1, 12.0 ms in all, the longest call 12.0 ms, 1 of them before the battle");
    expect(text.split('\n').at(-1)).toBe("Measuring: 22 clock reads a frame, about 0.0022 ms a frame (0.1% of the main thread's time)");
  });

  it('says plainly what could not be turned on and what the browser did not tell', () => {
    const text = reportText({ ...facts, hints: null, memory: undefined, light: null, game: { renderer: null, software: null, caveatFree: null }, passes: [pass('full', null), pass('low', null), pass('off', 60)] });
    expect(text).toContain('System: 16 logical processors');
    expect(text).toContain("The game's graphics (WebGL1): not said by the browser; which kind is not said; a context refusing a major performance caveat: not asked");
    expect(text).toContain("The light's graphics (WebGL2): none (this browser has no WebGL2)");
    expect(text).toContain('Full light: could not be turned on (no WebGL2)');
  });
});

describe("the report's sound lines", () => {
  it('a probed full sound', () => {
    expect(soundLines(MAC_SOUND)).toEqual([
      "  The sound's choice: full quality; the game's quick check at start read 32.2%, under its limit of 45.0% for the lighter sound",
      "  The sound's rate: the device's own 48 kHz; none asked; 48 kHz given; the buffer: base 21 ms, output 12 ms",
    ]);
  });

  it('a probed lighter sound', () => {
    expect(soundLines({ ...MAC_SOUND, choice: { by: 'probe', reading: 0.652, tier: 'light' }, asked: 32000, rate: 32000, base: 0.032 })).toEqual([
      "  The sound's choice: the lighter sound (32 kHz, every struck voice baked); the game's quick check at start read 65.2%, at or over its limit of 45.0% for the lighter sound",
      "  The sound's rate: the device's own 48 kHz; 32 kHz asked; 32 kHz given; the buffer: base 32 ms, output 12 ms",
    ]);
  });

  it('a sound asked for in the address, and one refused', () => {
    expect(soundLines({ ...MAC_SOUND, choice: { by: 'asked', tier: 'light' }, device: 44100, asked: 32000, rate: 44100 })).toEqual([
      "  The sound's choice: the lighter sound (32 kHz, every struck voice baked); asked for in the address (?rate=32000)",
      "  The sound's rate: the device's own 44.1 kHz; 32 kHz asked; 44.1 kHz given (the browser refused 32 kHz); the buffer: base 21 ms, output 12 ms",
    ]);
    expect(soundLines({ ...MAC_SOUND, choice: { by: 'asked', tier: 'full' } })[0]).toBe("  The sound's choice: full quality; asked for in the address (?rate=device)");
  });

  it('a capped rate, and a probe that failed', () => {
    expect(soundLines({ ...MAC_SOUND, choice: { by: 'probe', tier: 'full' }, device: 192000, asked: 48000, output: undefined })).toEqual([
      "  The sound's choice: full quality; the game's quick check at start failed",
      "  The sound's rate: the device's own 192 kHz; 48 kHz asked (the most the game works its sound at); 48 kHz given; the buffer: base 21 ms, output -",
    ]);
  });
});

describe("the battle scene's parts the tour times", () => {
  // The tour (src/perf/tour.ts) reaches these by name, from outside the scene: renamed, its readings would be lost.
  it('are still there', () => {
    for (const name of ['private world', 'private light', 'private hud', 'private audio', 'private paused', 'private render(', 'private handleEvents(', 'devHooks()']) expect(sceneSource).toContain(name);
    // The battle's sound: where its music is made, to tell when both its contexts are playing.
    expect(audioSource).toContain('private place: { ctx: AudioContext;');
  });
});

describe("the report's lines on the two contexts", () => {
  const latencies = { base: 0.021, output: 0.012 };

  it('says where the music is made: two, with the music\'s rate and buffer; or one, and why', () => {
    expect(soundLines({ ...MAC_SOUND, music: { rate: 48000, ...latencies } })[2]).toBe("  The sound's contexts: two, the music on its own, apart from the effects: 48 kHz, base 21 ms, output 12 ms");
    expect(soundLines({ ...MAC_SOUND, choice: { by: 'probe', reading: 0.652, tier: 'light' }, asked: 32000, rate: 32000, music: { rate: 48000, asked: 32000, ...latencies } })[2]).toBe(
      "  The sound's contexts: two, the music on its own, apart from the effects: 48 kHz (the browser refused 32 kHz), base 21 ms, output 12 ms",
    );
    expect(soundLines({ ...MAC_SOUND, music: { shared: 'asked' } })[2]).toBe("  The sound's contexts: one, the music and the effects together; asked for in the address (?contexts=one)");
    expect(soundLines({ ...MAC_SOUND, music: { shared: 'unmade' } })[2]).toBe("  The sound's contexts: one, the music and the effects together; this browser would not make a second");
    expect(soundLines({ ...MAC_SOUND, music: { shared: 'silent' } })[2]).toBe("  The sound's contexts: one, the music and the effects together; a second would not start with the first");
    // The sound check's context, made alone: as before.
    expect(soundLines(MAC_SOUND)).toHaveLength(2);
  });

  const clock = { wall: 15, short: 0 };
  const gap = { first: 0.0003, last: 0.0004, min: 0.0002, max: 0.0006 };

  it("gives each stretch each context's dropouts as the browser counts them (Chrome's playbackStats), and the music's clock against the effects'", () => {
    expect(healthLine({ effects: { dropouts: { events: 0, seconds: 0 }, clock }, music: { dropouts: { events: 3, seconds: 0.0124 }, clock }, gap })).toBe(
      "  Sound, on two contexts: the effects' output ran dry 0 times (0 ms in all); the music's output ran dry 3 times (12 ms in all); a sound on the music's context heard 0.4 ms after one on the effects' at the end (from 0.2 to 0.6 ms over the stretch)",
    );
  });

  it('gives the clock against the wall where the browser counts nothing, and its load where it gives one', () => {
    expect(healthLine({ effects: { clock }, music: { clock: { wall: 15, short: 0.021 }, load: { mean: 0.124, peak: 0.61, late: 0 } }, gap: { ...gap, last: -0.0011 } })).toBe(
      "  Sound, on two contexts: the effects' clock fell 0 ms short of the wall's 15.0 s; the music's clock fell 21 ms short of the wall's 15.0 s, its load 12.4% on average and 61.0% at its busiest; a sound on the music's context heard 1.1 ms before one on the effects' at the end (from 0.2 to 0.6 ms over the stretch)",
    );
    expect(healthLine({ effects: { clock }, music: { clock } })).toBe("  Sound, on two contexts: the effects' clock fell 0 ms short of the wall's 15.0 s; the music's clock fell 0 ms short of the wall's 15.0 s");
  });

  it('for one context, its own word alone', () => {
    expect(healthLine({ effects: { dropouts: { events: 1, seconds: 0.005 }, clock }, music: null })).toBe('  Sound, the music and the effects on one context: its output ran dry 1 time (5 ms in all)');
    expect(healthLine({ effects: { clock }, music: null })).toBe("  Sound, the music and the effects on one context: its clock fell 0 ms short of the wall's 15.0 s");
  });

  it('comes last in its stretch, and not at all without a battle\'s sound', () => {
    const health = { effects: { clock }, music: { clock }, gap };
    const facts: Facts = { version: 'v', scene: 's', agent: 'a', hints: null, screen: { w: 1, h: 1 }, window: { w: 1, h: 1 }, canvas: { w: 1, h: 1 }, dpr: 1, refresh: 60, game: card, light: card, start: null, rate: null, sound: null, passes: [], shaders: { game: { links: 0, ms: 0, longest: 0, before: 0 }, light: { links: 0, ms: 0, longest: 0, before: 0 } }, cost: { reads: 0, perRead: 0 }, clock: 0.005 };
    const text = reportText({ ...facts, passes: [{ ...pass('full', 60), health }, pass('low', 60)] }).split('\n');
    const full = text.findIndex((l) => l.startsWith('Full light:'));
    const low = text.findIndex((l) => l.startsWith('Low light:'));
    expect(text[low - 1]).toBe(healthLine(health));
    expect(text.slice(full, low).filter((l) => l.startsWith('  Sound,'))).toHaveLength(1);
    expect(text.slice(low)).not.toContain(healthLine(health));
  });
});

// An M1 MacBook Pro in Firefox 162, the public 0.30.0, Dec 22 (behemoth-perf/reports/m1-firefox-0.30.0-perf.md): a first
// visit, the page not clicked, and a second the same day, clicked after the full stretch had begun.
const M1 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1), or similar';
const m1Card = { renderer: M1, software: false, caveatFree: true };
/** A stretch of `frames` frames at `fps` with `links` ms of shader links in its frames. */
const m1Pass = (quality: PassReport['quality'], frames: number, fps: number, links: number): PassReport => {
  const p = pass(quality, fps);
  return { ...p, measured: { ...p.measured!, gaps: { ...stats(fps), frames }, shaders: links } };
};

describe("the time a stretch lost to the browser making its shaders", () => {
  const LINE = 'The graphics card (Apple M1) is drawing the picture.';

  it("is said in the verdict where it changes the stretch's pace: the M1's first visit, whose full stretch paid 696 ms of them", () => {
    const passes = [m1Pass('full', 1645, 109.0, 696), m1Pass('low', 1720, 116.0, 0), m1Pass('off', 1756, 117.1, 255)];
    expect(verdict({ game: m1Card, light: m1Card, passes, refresh: 119.9 })).toBe(
      `${LINE} With low light and the light off the game kept up with the screen's 120 frames a second (116 and 117); with full light it ran a little under (109). Full light lost 696 ms of its run to the browser making its shaders, usually a first visit's cost, as the browser keeps them for the next visit; apart from that time it kept up (114).`,
    );
  });

  it("is not said where it is small and changes nothing: the M1's second visit, 28 ms", () => {
    const passes = [m1Pass('full', 1687, 112.8, 28), m1Pass('low', 1691, 113.93, 0), m1Pass('off', 1781, 118.8, 16)];
    expect(verdict({ game: m1Card, light: m1Card, passes, refresh: 119.9 })).toBe(
      `${LINE} With low light and the light off the game kept up with the screen's 120 frames a second (114 and 119); with full light it ran a little under (113).`,
    );
  });

  it(`is said where it is over ${LINKS_SAID * 100}% of the stretch, even with the pace the same`, () => {
    const p = m1Pass('full', 450, 30, 600);
    expect(linkCost(p.measured!, 60)).toEqual({ ms: 600, fps: expect.closeTo(450_000 / 14_400, 6) });
    expect(verdict({ game: card, light: card, passes: [p], refresh: 60 })).toMatch(/ Full light lost 600 ms of its run to the browser making its shaders, .*; apart from that time it still fell well short \(31\)\.$/);
    // Under the share, and the pace the same: nothing.
    expect(linkCost(m1Pass('full', 450, 30, 200).measured!, 60)).toBeNull();
    expect(linkCost(m1Pass('full', 450, 30, 0).measured!, 60)).toBeNull();
  });

  it("puts it on the stretch's head line too, and leaves the head line as it was where it is not said", () => {
    const facts: Facts = {
      version: 'v0.30.0 b89a552', scene: 's', agent: 'a', hints: null, screen: { w: 1728, h: 1117 }, window: { w: 921, h: 1011 }, canvas: { w: 1728, h: 972 }, dpr: 2, refresh: 119.9, game: m1Card, light: m1Card, start: null, rate: null, sound: null,
      passes: [{ ...m1Pass('full', 1645, 109.0, 696), wall: 15.1, links: { n: 9, ms: 696 } }, { ...m1Pass('low', 1720, 116.0, 0), wall: 14.8 }],
      shaders: { game: { links: 17, ms: 1348, longest: 90, before: 5 }, light: { links: 1, ms: 333, longest: 312, before: 1 } }, cost: { reads: 23, perRead: 0 }, clock: 1,
    };
    const text = reportText(facts).split('\n');
    expect(text).toContain(
      "Full light: 15.0 s of battle in 15.1 s, 1645 frames, 109.0 frames a second: ran a little under; 696 ms of it went to the browser making its shaders (usually a first visit's cost: the browser keeps them for the next visit), and apart from that time 114.3 frames a second: kept up",
    );
    expect(text).toContain('Low light: 15.0 s of battle in 14.8 s, 1720 frames, 116.0 frames a second: kept up');
    expect(text).toContain('  Shader links in it: 9, 696.0 ms');
  });
});

describe("a stretch's sound, by whether it played for the whole of it", () => {
  const clock = { wall: 15, short: 0 };
  const health = { effects: { clock }, music: { clock }, gap: { first: 0, last: 0, min: 0, max: 0.001 } };
  const facts: Facts = { version: 'v', scene: 's', agent: 'a', hints: null, screen: { w: 1, h: 1 }, window: { w: 1, h: 1 }, canvas: { w: 1, h: 1 }, dpr: 1, refresh: 60, game: card, light: card, start: null, rate: null, sound: null, passes: [], shaders: { game: { links: 0, ms: 0, longest: 0, before: 0 }, light: { links: 0, ms: 0, longest: 0, before: 0 } }, cost: { reads: 0, perRead: 0 }, clock: 0.005 };
  const run = (heard: PassReport['heard'], sound = 'running'): PassReport => ({ ...pass('full', 60), health, heard, sound });
  const lines = (...passes: PassReport[]) => reportText({ ...facts, passes }).split('\n');
  const soundOf = (text: string[]) => text.filter((l) => l.startsWith('Sound:') || l.startsWith('  Sound'));

  it('throughout: the figures, and the head line says playing', () => {
    expect(soundOf(lines(run('throughout')))).toEqual(['Sound: playing', healthLine(health)]);
  });

  it('never (nobody clicked): not measured, and never a clock short of the wall\'s 0.0 s', () => {
    const text = lines({ ...run('never', 'suspended'), health: { effects: { clock: { wall: 0, short: 0 } }, music: { clock: { wall: 0, short: 0 } } } });
    expect(soundOf(text)).toEqual(['Sound: not playing (the browser waits for a click on the page first)', '  Sound: not measured in this run (the page was not clicked before it began, so the browser played no sound)']);
    expect(text.join('\n')).not.toContain("the wall's 0.0 s");
  });

  it('clicked part way: that stretch not measured, the later ones measured, and the head line says which', () => {
    const text = lines(run('late'), { ...run('throughout'), quality: 'low' });
    expect(soundOf(text)).toEqual([
      'Sound: full light not playing until part way through (the page was clicked after it began), low light playing',
      '  Sound: not measured in this run (the page was clicked only after it began, so the sound played for part of it)',
      healthLine(health),
    ]);
  });

  it('stopped part way (a lost focus): not measured', () => {
    expect(soundOf(lines(run('stopped')))).toEqual(['Sound: stopped part way through (as when the window loses focus)', '  Sound: not measured in this run (the sound stopped part way through it, as when the window loses focus)']);
  });

  it("a context whose clock could not be read in a stretch the sound played throughout says so, not a wall's 0.0 s", () => {
    expect(healthLine({ effects: { clock: { wall: 0, short: 0 } }, music: { clock } })).toBe(
      "  Sound, on two contexts: the effects' clock was not read (it started or stopped as the battle began); the music's clock fell 0 ms short of the wall's 15.0 s",
    );
  });
});

describe('a coarse clock', () => {
  const facts: Facts = { version: 'v', scene: 's', agent: 'a', hints: null, screen: { w: 1, h: 1 }, window: { w: 1, h: 1 }, canvas: { w: 1, h: 1 }, dpr: 1, refresh: 60, game: card, light: card, start: null, rate: null, sound: null, passes: three(60, 60, 60), shaders: { game: { links: 0, ms: 0, longest: 0, before: 0 }, light: { links: 0, ms: 0, longest: 0, before: 0 } }, cost: { reads: 23, perRead: 0.0001 }, clock: 0.005 };

  it("is said in a line at the end where the page's clock is coarser than about a tenth of a millisecond (Firefox: a whole one)", () => {
    expect(COARSE_CLOCK).toBe(0.15);
    expect(reportText({ ...facts, clock: 1 }).split('\n').at(-1)).toBe(
      "Clock: this browser gives the page its time only to 1.0 ms, coarser than a tenth of a millisecond, so each single figure (a frame's gap, the worst and the longest frames, the light worked once, a shader call) is rounded to it; the means over a run hold.",
    );
  });

  it("is not said where the clock is fine (Chrome's 5 microseconds, or a tenth of a millisecond)", () => {
    for (const clock of [0.005, 0.1]) {
      const text = reportText({ ...facts, clock });
      expect(text).not.toContain('Clock:');
      expect(text.split('\n').at(-1)).toMatch(/^Measuring: /);
    }
  });
});
