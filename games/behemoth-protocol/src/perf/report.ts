// The words and the arithmetic of the performance report (`?perf`; FEATURES §1 "The performance report"): a
// link anyone can open that plays one battle by itself at each light quality and says how this machine drew
// it. Pure: the page (src/perf/tour.ts) does the playing and the timing, and hands its readings here.

import type { SoundFacts, SoundHealth } from '../audio/context';
import type { Quality } from '../config';

/** Battle seconds measured at each quality, from the battle's start. */
export const SECONDS = 15;

/**
 * Kept up: a quality kept up with the screen when its frames a second came to at least this share of
 * the screen's refresh rate as measured (57 of 60, 114 of 120, 137 of 144). One missed frame in twenty
 * is under it; a frame rate held a step below the screen's is not.
 */
export const KEPT_UP = 0.95;
/** Ran a little under: below `KEPT_UP` but at least this share of the screen's rate (51 of 60); anything lower fell well short. */
export const A_LITTLE_UNDER = 0.85;

/** How a quality's frame rate stood against the screen's. */
export type Pace = 'kept' | 'under' | 'short';

export const pace = (fps: number, refreshHz: number): Pace => (fps >= KEPT_UP * refreshHz ? 'kept' : fps >= A_LITTLE_UNDER * refreshHz ? 'under' : 'short');

/** A late frame by the screen's own measure: a gap longer than this many of the screen's frames (25 ms at 60 Hz). */
export const LATE = 1.5;
/** The frame gaps counted as long whatever the screen, in ms: two 60 Hz frames' time, three. */
export const OVER = [33.4, 50] as const;

export interface GapStats {
  frames: number;
  mean: number;
  p95: number;
  p99: number;
  worst: number;
  /** How many gaps were late by the screen's measure (over `LATE` of its frames), then over each of `OVER`. */
  over: [number, number, number];
  fps: number;
}

/** The gap, ms, past which a frame is late by the screen's measure. */
export const lateGap = (refreshHz: number): number => (LATE * 1000) / refreshHz;

/** The nearest-rank percentile of `sorted` (ascending, not empty). */
const rank = (sorted: readonly number[], p: number): number => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;

/** The frame gaps' statistics (ms, the time from one frame's start to the next's): what a player sees, on a screen of `refreshHz`. */
export function gapStats(gaps: readonly number[], refreshHz: number): GapStats {
  const n = gaps.length;
  if (n === 0) return { frames: 0, mean: 0, p95: 0, p99: 0, worst: 0, over: [0, 0, 0], fps: 0 };
  const sorted = [...gaps].sort((a, b) => a - b);
  const sum = gaps.reduce((a, b) => a + b, 0);
  const count = (limit: number) => gaps.filter((g) => g > limit).length;
  return { frames: n, mean: sum / n, p95: rank(sorted, 0.95), p99: rank(sorted, 0.99), worst: sorted[n - 1]!, over: [count(lateGap(refreshHz)), count(OVER[0]), count(OVER[1])], fps: sum > 0 ? (n * 1000) / sum : 0 };
}

/**
 * One frame as the page timed it, ms: its start, the battle's second, and the main thread's time in the
 * game's step (`total`), the battle scene's update (`update`), and inside that the views (`views`), the
 * light's own work (`light`), and the events, sound, and HUD (`events`); the engine's drawing (`engine`);
 * and the shader links in it (`shaders`, part of the others).
 */
export interface FrameRow {
  start: number;
  at: number;
  total: number;
  update: number;
  views: number;
  light: number;
  events: number;
  engine: number;
  shaders: number;
}

/** The main thread's time by area, ms. They add up to the whole. */
export interface Areas {
  /** The sim's steps, with the scene's own small work round them (the camera, the posts' steps). */
  sim: number;
  light: number;
  views: number;
  engine: number;
  /** The rest: the events, sound, and HUD, and the engine's own update (input, the scene manager). */
  rest: number;
}

const AREAS = ['sim', 'light', 'views', 'engine', 'rest'] as const;

export function areasOf(r: FrameRow): Areas {
  return {
    sim: Math.max(0, r.update - r.views - r.light - r.events),
    light: r.light,
    views: r.views,
    engine: r.engine,
    rest: Math.max(0, r.total - r.update - r.engine + r.events),
  };
}

/** A long gap and the work of the frame before it, which made it late. */
export interface LongFrame {
  at: number;
  gap: number;
  main: number;
  areas: Areas;
  shaders: number;
}

export interface Measured {
  gaps: GapStats;
  /** The main thread's mean time a frame, ms, and by area. */
  main: number;
  areas: Areas;
  /** The main thread's time over the frame's: what share of each frame it was busy. */
  share: number;
  longest: LongFrame[];
  /** The time in its frames the browser spent making shaders (compiling and linking them), ms. */
  shaders: number;
}

/** A stretch of frames on a screen of `refreshHz`, each gap the next start less this one's (`end` closes the last). */
export function measure(rows: readonly FrameRow[], end: number, refreshHz: number, longest = 3): Measured {
  const gaps = rows.map((r, i) => (rows[i + 1]?.start ?? end) - r.start);
  const stats = gapStats(gaps, refreshHz);
  const n = rows.length || 1;
  const areas: Areas = { sim: 0, light: 0, views: 0, engine: 0, rest: 0 };
  let main = 0;
  let shaders = 0;
  for (const r of rows) {
    main += r.total;
    shaders += r.shaders;
    const a = areasOf(r);
    for (const k of AREAS) areas[k] += a[k];
  }
  for (const k of AREAS) areas[k] /= n;
  main /= n;
  const order = gaps.map((_, i) => i).sort((a, b) => gaps[b]! - gaps[a]!);
  return {
    gaps: stats,
    main,
    areas,
    share: stats.mean > 0 ? main / stats.mean : 0,
    longest: order.slice(0, longest).map((i) => ({ at: rows[i]!.at, gap: gaps[i]!, main: rows[i]!.total, areas: areasOf(rows[i]!), shaders: rows[i]!.shaders })),
    shaders,
  };
}

/**
 * The time a stretch lost to the browser making its shaders is said where it is over this share of the stretch's
 * time, or where without it the stretch's pace would have read otherwise. A first visit pays them; the browser
 * keeps them for the next (an M1 in Firefox, Dec 22: 696 ms in the full stretch the first time, 28 the second).
 */
export const LINKS_SAID = 0.02;

/** The shader links' time in a stretch, and its frames a second apart from that time: null where it is not worth saying. */
export function linkCost(m: Measured, refreshHz: number): { ms: number; fps: number } | null {
  const total = m.gaps.mean * m.gaps.frames;
  if (m.shaders <= 0 || m.shaders >= total) return null;
  const fps = (m.gaps.frames * 1000) / (total - m.shaders);
  return m.shaders > LINKS_SAID * total || pace(fps, refreshHz) !== pace(m.gaps.fps, refreshHz) ? { ms: m.shaders, fps } : null;
}

/** A page clock coarser than this, ms, is said: a single frame's figures are rounded to it (Firefox gives whole milliseconds). */
export const COARSE_CLOCK = 0.15;

/**
 * A card's name out of a renderer's ("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)": "NVIDIA GeForce RTX 3060").
 * Firefox gives a card's name with ", or similar" after it ("Apple M1, or similar"), which is left off.
 */
export function cardName(renderer: string): string {
  const said = renderer.trim().replace(/,\s*or similar$/i, '');
  const angle = /^ANGLE \((.*)\)$/.exec(said);
  const device = angle ? (angle[1]!.split(', ')[1] ?? angle[1]!) : said;
  return device
    .replace(/^ANGLE \w+ Renderer: /, '')
    .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s+Direct3D.*$/, '')
    .replace(/\/PCIe.*$/, '')
    .trim();
}

/**
 * One of the game's two graphics contexts: its renderer's name (null: the browser did not say), whether that
 * is a software renderer (the start's own check, `@html-games/light/machine`'s `isSoftware`, handed in by the page:
 * null without a name), and whether a context refusing a major performance caveat was granted (null: not asked).
 */
export interface GraphicsContext {
  renderer: string | null;
  software: boolean | null;
  caveatFree: boolean | null;
}

/** One quality's stretch: null `measured` when it could not be turned on. */
export interface PassReport {
  quality: Quality;
  measured: Measured | null;
  /** Battle seconds measured, and the wall's seconds they took. */
  seconds: number;
  wall: number;
  /** The light worked once and waited for, the battle held: the middle of `reps`, and a wait alone. */
  lightOnce: { ms: number; wait: number; reps: number } | null;
  /** Shader links in it. */
  links: { n: number; ms: number };
  /** The sound's state at its end (the audio context's: running, suspended). */
  sound: string;
  /** Whether the sound (both contexts, where there are two) played for the whole stretch, never, from part way through, or stopped in it. */
  heard: Heard;
  /** What each audio context said of its own work over the stretch, and the music's clock against the effects' (the battle's `health`); none without a battle's sound. */
  health?: SoundHealth;
  /** What went otherwise than planned (begun again, cut short). */
  notes: string[];
}

/** The sound over a stretch: playing throughout, never, only from part way (a click after it began), or stopped part way (a lost focus). */
export type Heard = 'throughout' | 'never' | 'late' | 'stopped';

export interface ShaderTally {
  links: number;
  ms: number;
  longest: number;
  /** Links before the first battle's first frame. */
  before: number;
}

export interface Facts {
  version: string;
  scene: string;
  agent: string;
  /** What the browser says of itself beyond its agent string (Chrome's client hints), where it says it. */
  hints: { browser?: string; platform?: string; platformVersion?: string; architecture?: string; bitness?: string } | null;
  threads?: number;
  memory?: number;
  screen: { w: number; h: number };
  window: { w: number; h: number };
  canvas: { w: number; h: number };
  dpr: number;
  /** The screen's refresh rate as measured, frames a second. */
  refresh: number;
  /** Phaser's context, or `canvas` where it fell back to its Canvas renderer. */
  game: GraphicsContext | 'canvas';
  /** The light's context; null where there is none (no WebGL2). */
  light: GraphicsContext | null;
  /** What the page would start at with no quality asked for, in a line (render/light/lightChoice.ts `startLine`): worked out as it started, not acted on; null where it was not. */
  start: string | null;
  /** The rate the light's picture is handed over at, asked for or chosen by itself, with its reading, in a line (render/light/rate.ts `rateLine`), as the tour ended; null without the light's pilot. */
  rate: string | null;
  /** What the game's sound was made for and what it is (audio/context.ts `soundFacts`); null where it has none made by the game. */
  sound: SoundFacts | null;
  passes: PassReport[];
  shaders: { game: ShaderTally; light: ShaderTally };
  /** The readings' own cost: clock reads a frame, and ms a read. */
  cost: { reads: number; perRead: number };
  /** The page's clock's smallest step, ms. */
  clock: number;
}

const QUALITY_NAMES: Record<Quality, string> = { full: 'full light', low: 'low light', off: 'the light off' };
const HEADS: Record<Quality, string> = { full: 'Full light', low: 'Low light', off: 'The light off' };

/** A pace in plain words, alone ("with full light it fell well short") and against the screen ("the game fell well short of the screen's 60"). */
const PACE_WORDS: Record<Pace, string> = { kept: 'kept up', under: 'ran a little under', short: 'fell well short' };
const AGAINST: Record<Pace, string> = { kept: 'kept up with', under: 'ran a little under', short: 'fell well short of' };

const and = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const fps = (p: PassReport) => Math.round(p.measured!.gaps.fps);

/** The report's first line: what is drawing the picture, and which quality kept up with the screen, in plain words. */
export function verdict(f: Pick<Facts, 'game' | 'light' | 'passes' | 'refresh'>): string {
  const who: string[] = [];
  if (f.game === 'canvas') who.push('This browser is not letting the game use the graphics card: it is drawing the picture the slow way, without WebGL.');
  else {
    const name = f.game.renderer;
    if (f.game.software) who.push('This browser is drawing the picture in software, on the processor, and not on the graphics card.');
    else if (f.light?.software) who.push(`${name ? `The graphics card (${cardName(name)})` : 'The graphics card'} is drawing the picture, but the light is being worked in software, on the processor.`);
    else if (!name) who.push('This browser does not say what is drawing the picture.');
    else who.push(`The graphics card (${cardName(name)}) is drawing the picture.`);
    if (!f.light) who.push('This browser has no WebGL2, so the light could not be turned on.');
  }
  const done = f.passes.filter((p) => p.measured);
  const rate = Math.round(f.refresh);
  const of = (p: PassReport) => pace(p.measured!.gaps.fps, f.refresh);
  const groups = (['kept', 'under', 'short'] as const).map((k) => done.filter((p) => of(p) === k)).filter((g) => g.length > 0);
  if (done.length === 0) who.push('Nothing could be measured.');
  else if (done.length > 1 && groups.length === 1)
    who.push(`The game ${AGAINST[of(done[0]!)]} the screen's ${rate} frames a second at every light quality: ${and(done.map((p) => `${QUALITY_NAMES[p.quality]} ${fps(p)}`))}.`);
  else {
    // The best first: with it, the game against the screen's rate; then each worse group, what it did.
    const said = groups.map((g, i) => {
      const names = and(g.map((p) => QUALITY_NAMES[p.quality]));
      const numbers = `(${and(g.map((p) => String(fps(p))))})`;
      return i === 0 ? `With ${names} the game ${AGAINST[of(g[0]!)]} the screen's ${rate} frames a second ${numbers}` : `with ${names} it ${PACE_WORDS[of(g[0]!)]} ${numbers}`;
    });
    who.push(`${said.join('; ')}.`);
  }
  for (const p of done) {
    const c = linkCost(p.measured!, f.refresh);
    if (!c) continue;
    const before = of(p);
    const after = pace(c.fps, f.refresh);
    who.push(`${HEADS[p.quality]} lost ${duration(c.ms)} of its run to the browser making its shaders, usually a first visit's cost, as the browser keeps them for the next visit; apart from that time it ${after === before ? 'still ' : ''}${PACE_WORDS[after]} (${Math.round(c.fps)}).`);
  }
  return who.join(' ');
}

/** A span of ms in words: "28 ms" under a second, "0.7 s" from one. */
const duration = (x: number) => (x < 1000 ? `${Math.round(x)} ms` : `${(x / 1000).toFixed(1)} s`);

const ms = (x: number, digits = 1) => x.toFixed(digits);
const size = (s: { w: number; h: number }) => `${s.w}x${s.h}`;

function contextLine(label: string, c: GraphicsContext | 'canvas' | null): string {
  if (c === 'canvas') return `${label}: Phaser's Canvas renderer (no WebGL)`;
  if (!c) return `${label}: none (this browser has no WebGL2)`;
  const soft = c.software;
  const kind = soft === null ? 'which kind is not said' : soft ? 'software' : 'a graphics card';
  const caveat = c.caveatFree === null ? 'not asked' : c.caveatFree ? 'granted' : 'refused';
  return `${label}: ${c.renderer ?? 'not said by the browser'}; ${kind}; a context refusing a major performance caveat: ${caveat}`;
}

const SOUND: Record<string, string> = { running: 'playing', suspended: 'not playing (the browser waits for a click on the page first)', none: 'none (no sound in this browser)' };
/** A stretch's sound in a word: its state where it held for the whole stretch; else what came of it. */
const HEARD: Record<Exclude<Heard, 'throughout' | 'never'>, string> = {
  late: 'not playing until part way through (the page was clicked after it began)',
  stopped: 'stopped part way through (as when the window loses focus)',
};
const sound = (p: PassReport) => (p.heard === 'late' || p.heard === 'stopped' ? HEARD[p.heard] : (SOUND[p.sound] ?? p.sound));

function soundLine(passes: readonly PassReport[]): string {
  const said = passes.filter((p) => p.measured).map(sound);
  if (said.length === 0) return 'Sound: -';
  if (said.every((s) => s === said[0])) return `Sound: ${said[0]}`;
  return `Sound: ${passes.filter((p) => p.measured).map((p) => `${QUALITY_NAMES[p.quality]} ${sound(p)}`).join(', ')}`;
}

/** A stretch's sound line where the sound did not play for the whole of it: why its figures would mean nothing. */
const UNHEARD: Record<Exclude<Heard, 'throughout'>, string> = {
  never: '  Sound: not measured in this run (the page was not clicked before it began, so the browser played no sound)',
  late: '  Sound: not measured in this run (the page was clicked only after it began, so the sound played for part of it)',
  stopped: '  Sound: not measured in this run (the sound stopped part way through it, as when the window loses focus)',
};

const kHz = (hz: number) => `${+(hz / 1000).toFixed(1)} kHz`;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const latency = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? '-' : `${Math.round(x * 1000)} ms`);

/** The sound the game picked and why, then its rates and its buffer: two lines after the sound's state. */
export function soundLines(s: SoundFacts): string[] {
  const c = s.choice;
  const name = c.tier === 'light' ? 'the lighter sound (32 kHz, every struck voice baked)' : 'full quality';
  const why =
    c.by === 'asked'
      ? `asked for in the address (?rate=${c.tier === 'light' ? '32000' : 'device'})`
      : c.reading === undefined
        ? "the game's quick check at start failed"
        : `the game's quick check at start read ${pct(c.reading)}, ${c.reading >= s.limit ? 'at or over' : 'under'} its limit of ${pct(s.limit)} for the lighter sound`;
  const refused = s.asked !== undefined && s.rate !== s.asked ? ` (the browser refused ${kHz(s.asked)})` : '';
  return [
    `  The sound's choice: ${name}; ${why}`,
    `  The sound's rate: the device's own ${kHz(s.device)}; ${s.asked === undefined ? 'none asked' : `${kHz(s.asked)} asked${c.tier === 'full' ? ' (the most the game works its sound at)' : ''}`}; ${kHz(s.rate)} given${refused}; the buffer: base ${latency(s.base)}, output ${latency(s.output)}`,
    ...(s.music ? [contextsLine(s.music)] : []),
  ];
}

const SHARED_WHY = { asked: 'asked for in the address (?contexts=one)', unmade: 'this browser would not make a second', silent: 'a second would not start with the first' } as const;

/** Where the music is made: on a context of its own, its rate and buffer; or on the effects', and why. */
function contextsLine(m: NonNullable<SoundFacts['music']>): string {
  if ('shared' in m) return `  The sound's contexts: one, the music and the effects together; ${SHARED_WHY[m.shared]}`;
  const refused = m.asked !== undefined && m.rate !== m.asked ? ` (the browser refused ${kHz(m.asked)})` : '';
  return `  The sound's contexts: two, the music on its own, apart from the effects: ${kHz(m.rate)}${refused}, base ${latency(m.base)}, output ${latency(m.output)}`;
}

type Health = SoundHealth['effects'];

/** What one context said of its own work, after whose it is ("the effects'", "its"). */
function healthPart(who: string, h: Health): string {
  const said = h.dropouts
    ? `${who} output ran dry ${h.dropouts.events} ${h.dropouts.events === 1 ? 'time' : 'times'} (${ms(h.dropouts.seconds * 1000, 0)} ms in all)`
    : h.clock.wall < 0.05
      ? `${who} clock was not read (it started or stopped as the battle began)`
      : `${who} clock fell ${ms(h.clock.short * 1000, 0)} ms short of the wall's ${ms(h.clock.wall)} s`;
  return h.load ? `${said}, its load ${pct(h.load.mean)} on average and ${pct(h.load.peak)} at its busiest` : said;
}

/** A stretch's sound by its own word: each context's dropouts (or its clock against the wall) and load, and the music's clock against the effects'. */
export function healthLine(h: SoundHealth): string {
  if (!h.music) return `  Sound, the music and the effects on one context: ${healthPart('its', h.effects)}`;
  const g = h.gap;
  const at = (x: number) => `${ms(Math.abs(x) * 1000)} ms ${x >= 0 ? 'after' : 'before'}`;
  const gap = g ? `; a sound on the music's context heard ${at(g.last)} one on the effects' at the end (from ${ms(g.min * 1000)} to ${ms(g.max * 1000)} ms over the stretch)` : '';
  return `  Sound, on two contexts: ${healthPart("the effects'", h.effects)}; ${healthPart("the music's", h.music)}${gap}`;
}

function longLine(l: LongFrame): string {
  const top = [...AREAS].sort((a, b) => l.areas[b] - l.areas[a])[0]!;
  const links = l.shaders > 0 ? `; shader links ${ms(l.shaders)}` : '';
  const work = l.main < l.gap / 2 ? `the page's own work ${ms(l.main)} ms, the rest waiting on the browser or the graphics` : `the page's own work ${ms(l.main)} ms, most of it ${top} ${ms(l.areas[top])}`;
  return `${ms(l.gap)} ms at ${ms(l.at)} s (${work}${links})`;
}

function passLines(p: PassReport, refresh: number): string[] {
  const head = HEADS[p.quality];
  const m = p.measured;
  if (!m) return [`${head}: could not be turned on${p.notes.length ? ` (${p.notes.join('; ')})` : ''}`];
  const g = m.gaps;
  const a = m.areas;
  const c = linkCost(m, refresh);
  const links = c
    ? `; ${duration(c.ms)} of it went to the browser making its shaders (usually a first visit's cost: the browser keeps them for the next visit), and apart from that time ${ms(c.fps)} frames a second: ${PACE_WORDS[pace(c.fps, refresh)]}`
    : '';
  return [
    `${head}: ${ms(p.seconds)} s of battle in ${ms(p.wall)} s, ${g.frames} frames, ${ms(g.fps)} frames a second: ${PACE_WORDS[pace(g.fps, refresh)]}${p.notes.length ? ` (${p.notes.join('; ')})` : ''}${links}`,
    `  Frame gaps, ms: mean ${ms(g.mean)}, 95th ${ms(g.p95)}, 99th ${ms(g.p99)}, worst ${ms(g.worst)}; late by the screen's measure (a gap over one and a half of its frames, ${ms(lateGap(refresh))}): ${g.over[0]}, over ${OVER[0]}: ${g.over[1]}, over ${OVER[1]}: ${g.over[2]}`,
    `  Main thread, ms a frame: ${ms(m.main, 2)} (${Math.round(m.share * 100)}% of a frame): sim ${ms(a.sim, 2)}, light ${ms(a.light, 2)}, views ${ms(a.views, 2)}, engine ${ms(a.engine, 2)}, rest ${ms(a.rest, 2)}`,
    `  Longest frames: ${m.longest.map(longLine).join('; ') || '-'}`,
    ...(p.lightOnce ? [`  The light worked once and waited for: ${ms(p.lightOnce.ms, 2)} ms (a wait alone ${ms(p.lightOnce.wait, 2)} ms; the middle of ${p.lightOnce.reps})`] : []),
    ...(p.links.n > 0 ? [`  Shader links in it: ${p.links.n}, ${ms(p.links.ms)} ms`] : []),
    ...(p.health ? [p.heard === 'throughout' ? healthLine(p.health) : UNHEARD[p.heard]] : []),
  ];
}

function systemLine(f: Facts): string {
  const h = f.hints;
  const os = h?.platform ? [`${h.platform}${h.platformVersion ? ` ${h.platformVersion}` : ''}${h.architecture ? `, ${h.architecture}${h.bitness ? ` ${h.bitness}-bit` : ''}` : ''}`] : [];
  return `System: ${[...os, `${f.threads ?? '?'} logical processors`, ...(f.memory ? [`${f.memory} GB or more of memory`] : [])].join('; ')}`;
}

function shaderPart(t: ShaderTally): string {
  return t.links === 0 ? 'none' : `${t.links}, ${ms(t.ms)} ms in all, the longest call ${ms(t.longest)} ms${t.before ? `, ${t.before} of them before the battle` : ''}`;
}

/** The whole report as plain text: the verdict first, then the detail, compact enough to paste into a chat. */
export function reportText(f: Facts): string {
  const done = f.passes.filter((p) => p.measured);
  const main = done.length ? done.reduce((s, p) => s + p.measured!.main, 0) / done.length : 0;
  const cost = f.cost.reads * f.cost.perRead;
  return [
    verdict(f),
    `Behemoth Protocol performance report, ${f.version}`,
    `Scene: ?${f.scene}; the first ${SECONDS} s of the battle at each quality, begun again for each`,
    `Browser: ${f.hints?.browser ? `${f.hints.browser}; ` : ''}${f.agent}`,
    systemLine(f),
    `Screen: ${size(f.screen)} at pixel ratio ${f.dpr}, refreshing ${ms(f.refresh)} times a second (measured); the window ${size(f.window)}; the game's canvas ${size(f.canvas)}`,
    contextLine("The game's graphics (WebGL1)", f.game),
    contextLine("The light's graphics (WebGL2)", f.light),
    ...(f.start ? [f.start] : []),
    ...(f.rate ? [f.rate] : []),
    soundLine(f.passes),
    ...(f.sound ? soundLines(f.sound) : []),
    ...f.passes.flatMap((p) => passLines(p, f.refresh)),
    `Shader links: the game's ${shaderPart(f.shaders.game)}; the light's ${shaderPart(f.shaders.light)}`,
    `Measuring: ${Math.round(f.cost.reads)} clock reads a frame, about ${ms(cost, 4)} ms a frame${main > 0 ? ` (${ms((cost / main) * 100)}% of the main thread's time)` : ''}`,
    ...(f.clock > COARSE_CLOCK
      ? [`Clock: this browser gives the page its time only to ${ms(f.clock, f.clock < 1 ? 2 : 1)} ms, coarser than a tenth of a millisecond, so each single figure (a frame's gap, the worst and the longest frames, the light worked once, a shader call) is rounded to it; the means over a run hold.`]
      : []),
  ].join('\n');
}
