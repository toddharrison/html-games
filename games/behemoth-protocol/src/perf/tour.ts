import type Phaser from 'phaser';
import type { LightRate, Quality } from '../config';
import type { BattleDev } from '../scenes/TopDownBattleScene';
import type { BattleAudio } from '../audio/battleAudio';
import type { soundFacts } from '../audio/context';
import type { Hud } from '../render/hud';
import type { BattleLight } from '../render/light/pilot';
import type { isSoftware } from '../render/lightChoice';
import type { rendererOf } from '../render/lightProbe';
import type { lightPilot, lightQuality, setLightQuality } from '../render/lightSwitch';
import type { World } from '../sim/world';
import { measure, reportText, SECONDS, type FrameRow, type GraphicsContext, type Heard, type PassReport, type ShaderTally } from './report';

// The performance report's page (`?perf`; FEATURES §1 "The performance report"): the game's own page, playing its
// battle by itself at full, low, and off, the battle begun again for each, timing every frame from outside the game's
// code, and ending on the report (src/perf/report.ts) to copy. Fetched only with the param (main.ts), so an ordinary
// visit has none of it: no wrapper, timer, or listener. What it needs of the game's own modules main.ts hands it
// (`App`): imported here, they would be split out of the game's chunk into chunks of their own on every visit.

/**
 * What the tour needs of the game's page: the scene it plays (`perfScene`), the version stamp, the light's switch,
 * what the start's light check chose, in its line (render/lightChoice.ts `startLine`), and
 * the check's own reading of a context's renderer and whether it is software (render/lightProbe.ts), so the report
 * reads them as the start does; and what the sound was made for and what it is (audio/context.ts `soundFacts`).
 */
export interface App {
  scene: string;
  version: string;
  pilot: typeof lightPilot;
  quality: typeof lightQuality;
  setQuality: typeof setLightQuality;
  start: string;
  rendererOf: typeof rendererOf;
  isSoftware: typeof isSoftware;
  soundFacts: typeof soundFacts;
}

/** Wall seconds a stretch may take before it is cut (a machine too slow to run the battle at its own pace). */
const WALL_CAP = 45;
/** Times a stretch is begun again when the tab was hidden during it. */
const RETRIES = 2;
/** The light worked once and waited for: up to this many times, or this long in all. */
const ONCE = { reps: 20, ms: 600 };
/**
 * Where the sound may not play yet when the battle is ready, the page asks for a click or a key and holds the battle
 * this long, s, before it begins anyway (a script, or nobody there); after an answer, it waits this long, s, for the
 * sound to start before it begins without it.
 */
const ASK = { wait: 20, answered: 2 };

const now = () => performance.now();

/**
 * The battle scene's parts the tour reads and times, from outside it: its world, light, HUD, sound, and pause,
 * its views (`render`) and its events (`handleEvents`), private to it (`tests/perf/report.test.ts` checks they
 * are still there); the dev console's handle to begin it again.
 */
interface Battle {
  sys: Phaser.Scenes.Systems;
  textures: Phaser.Textures.TextureManager;
  world?: World;
  light: BattleLight | null;
  hud: Hud | null;
  audio: BattleAudio | null;
  paused: boolean;
  update(time: number, delta: number): void;
  render(dt: number): void;
  handleEvents(): void;
  devHooks(): BattleDev | null;
}

// What a frame's timed parts add up to, ms: the scene's update, inside it the views, the light, and the events,
// sound, and HUD; the engine's drawing; the shader links.
const UPDATE = 0;
const VIEWS = 1;
const LIGHT = 2;
const EVENTS = 3;
const ENGINE = 4;
const SHADERS = 5;
const acc = new Float64Array(6);
/** Clock reads by the wrappers this frame: the readings' own cost. */
let reads = 0;
const mine = new WeakSet<object>();

/** Puts a timer round the method `obj[name]` adding into `slot`, once (a wrapper already there is left). */
function wrap<T extends object>(obj: T | null | undefined, name: keyof T & string, slot: number): void {
  const o = obj as Record<string, unknown> | null | undefined;
  const f = o?.[name];
  if (typeof f !== 'function' || mine.has(f)) return;
  const timed = function (this: unknown) {
    const t = now();
    try {
      return (f as (...a: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]);
    } finally {
      acc[slot]! += now() - t;
      reads += 2;
    }
  };
  mine.add(timed);
  o![name] = timed;
}

// ── Shader links, from before the game is made ───────────────────────────────────────────────────────────────

const tally = (): ShaderTally => ({ links: 0, ms: 0, longest: 0, before: 0 });
const shaders = { game: tally(), light: tally() };

/**
 * Times every shader compiled and linked on the page, in Phaser's context (WebGL1) and the light's (WebGL2): the
 * calls that compile and link, and the status reads that wait for them. Called before the light and the game are
 * made, so their first ones are in it.
 */
export function watchShaders(): void {
  const kinds: [string, ShaderTally][] = [
    ['WebGLRenderingContext', shaders.game],
    ['WebGL2RenderingContext', shaders.light],
  ];
  for (const [kind, t] of kinds) {
    const proto = (window as unknown as Record<string, { prototype: Record<string, unknown> } | undefined>)[kind]?.prototype;
    if (!proto) continue;
    for (const name of ['compileShader', 'linkProgram', 'getShaderParameter', 'getProgramParameter']) {
      const f = proto[name] as (...a: unknown[]) => unknown;
      proto[name] = function (this: unknown) {
        const t0 = now();
        try {
          return f.apply(this, arguments as unknown as unknown[]);
        } finally {
          const ms = now() - t0;
          if (name === 'linkProgram') t.links++;
          t.ms += ms;
          t.longest = Math.max(t.longest, ms);
          acc[SHADERS]! += ms;
        }
      };
    }
  }
}

// ── The tour ─────────────────────────────────────────────────────────────────────────────────────────────────

const ORDER: readonly Quality[] = ['full', 'low', 'off'];
const NAMES: Record<Quality, string> = { full: 'full light', low: 'low light', off: 'the light off' };

/** The frames of the stretch under way, kept in one buffer reused for each (nothing is made a frame). */
const CAP = 20000;
const COLS = 9;
const rows = new Float64Array(CAP * COLS);

interface Stretch {
  quality: Quality;
  world: World | null;
  /** The battle it was begun again from, never its own (the first battle, held at its start by the ask, is young enough to pass for one begun again). */
  from: World | null;
  n: number;
  wall0: number;
  links0: number;
  linksMs0: number;
  tries: number;
  notes: string[];
  /** The sound's state over the stretch, sampled each frame from its beginning: playing at the first sample, at the last, the changes, the samples playing, and all. */
  heard: { first: boolean; last: boolean; flips: number; on: number; n: number } | null;
  /** The light's rate at the stretch's first frame, and where it changed (chosen by itself part way): the frames before, and the rate after. */
  rate: { first: LightRate; changed: { at: number; to: LightRate } | null } | null;
}

/** What the samples of a stretch's sound say of it. */
function heardOf(h: Stretch['heard']): Heard {
  if (!h || h.on === 0) return 'never';
  if (h.on === h.n) return 'throughout';
  return !h.first && h.flips === 1 ? 'late' : 'stopped';
}

/** Plays the tour on `game` (made just now), and ends on the report. */
export function tour(game: Phaser.Game, app: App): void {
  const line = progress();
  const passes: PassReport[] = [];
  /** Each stretch's frames, measured at the end, once the screen's refresh rate is known (a late frame is by its measure). */
  const taken = new Map<PassReport, { list: FrameRow[]; end: number }>();
  let at = 0;
  let stretch: Stretch | null = null;
  let hooked: World | null = null;
  let hidden = false;
  let pauses = 0;
  let started = false;
  let finished = false;
  /** Clock reads and frames over the stretches measured. */
  let readsIn = 0;
  let framesIn = 0;
  let shown = '';
  let saidLeft = -1;
  /** The ask for a click or a key: not yet made, up (when it gives up, and when it was answered), or done with. */
  let ask: { until: number; answered: number | null; box: HTMLElement } | 'done' | null = null;
  document.addEventListener('visibilitychange', () => (hidden ||= document.hidden));
  const effects = (game.sound as { context?: AudioContext }).context;

  /** Whether the battle's sound is playing: the effects' context and, where it has one of its own, the music's. */
  const playing = (s: Battle): boolean => {
    const music = (s.audio as unknown as { place?: { ctx: AudioContext } } | null)?.place?.ctx;
    return effects?.state === 'running' && (!music || music.state === 'running');
  };
  const answer = () => {
    if (ask && ask !== 'done') ask.answered ??= now();
  };

  const say = (text: string) => {
    if (text !== shown) line.textContent = shown = text;
  };

  /** The battle scene's per-battle parts, timed afresh for each battle; its own methods once. */
  const hook = (s: Battle) => {
    wrap(s, 'update', UPDATE);
    // Phaser calls the scene's update through a reference it takes as the scene starts: the first battle's is wrapped here, the later ones take the wrapper above.
    wrap(s.sys as { sceneUpdate?: () => void }, 'sceneUpdate', UPDATE);
    wrap(s, 'render', VIEWS);
    wrap(s, 'handleEvents', EVENTS);
    wrap(s.light, 'update', LIGHT);
    wrap(s.hud, 'update', EVENTS);
    wrap(s.audio, 'handle', EVENTS);
    wrap(s.audio, 'update', EVENTS);
    hooked = s.world ?? null;
  };

  const begin = (quality: Quality, s: Battle, tries = 0, notes: string[] = []) => {
    stretch = { quality, world: null, from: s.world ?? null, n: 0, wall0: 0, links0: shaders.game.links + shaders.light.links, linksMs0: shaders.game.ms + shaders.light.ms, tries, notes, heard: null, rate: null };
    s.devHooks()?.restart();
  };

  /**
   * The battle ready and the sound not allowed yet: asks for a click or a key over the battle, held (the game's step
   * is not run while the ask is up). Answered and the sound playing, the first stretch is begun with the battle begun
   * again, so its sound is watched from its start; unanswered, it begins anyway on the battle as it is, as before.
   */
  const asking = (s: Battle, t: number): void => {
    if (ask === 'done') return;
    if (!ask) {
      if (!effects || playing(s)) {
        ask = 'done';
        return;
      }
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);max-width:32rem;padding:1rem 1.25rem;background:rgba(13,15,12,0.92);border:1px solid #e8b24a;border-radius:4px;color:#e8b24a;font:18px/1.45 system-ui,sans-serif;text-align:center;pointer-events:none;z-index:11';
      document.body.append(box);
      ask = { until: t + ASK.wait * 1000, answered: null, box };
      for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, answer, { capture: true, passive: true });
    }
    const a = ask;
    const sounding = playing(s);
    const given = a.answered !== null && t - a.answered > ASK.answered * 1000;
    if (!sounding && !given && t < a.until) {
      const left = Math.ceil((a.until - t) / 1000);
      a.box.textContent = a.answered === null ? `Click anywhere, or press a key, to begin. It lets the sound be measured too. (It begins by itself in ${left} s.)` : 'Starting…';
      say('Measuring this computer: waiting for a click or a key.');
      return;
    }
    for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, answer, { capture: true });
    a.box.remove();
    ask = 'done';
    if (sounding || a.answered !== null) {
      // The battle begun again: its sound watched from its start. The answering key is not handed on to it (M would mute).
      const kb = game.input.keyboard as unknown as { queue?: unknown[] } | null;
      if (kb?.queue) kb.queue.length = 0;
      begin(ORDER[at]!, s);
    }
  };

  /** The light worked once over the frame it was last handed, and waited for each time by one pixel read back; the middle, and a wait alone. */
  const lightOnce = (s: Battle): PassReport['lightOnce'] => {
    const pilot = app.pilot();
    const f = s.light?.last;
    const layer = pilot?.layer;
    const gl = layer ? pilot.canvas.getContext('webgl2') : null;
    if (!f || !layer || !gl) return null;
    const px = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const middle = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]!;
    layer.render(f);
    wait();
    const alone: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = now();
      wait();
      alone.push(now() - t);
    }
    const times: number[] = [];
    const t0 = now();
    while (times.length < ONCE.reps && (times.length < 3 || now() - t0 < ONCE.ms)) {
      const t = now();
      layer.render(f);
      wait();
      times.push(now() - t);
    }
    return { ms: middle(times), wait: middle(alone), reps: times.length };
  };

  const end = (s: Battle, t: number) => {
    const st = stretch!;
    const list: FrameRow[] = [];
    for (let i = 0; i < st.n; i++) {
      const o = i * COLS;
      list.push({ start: rows[o]!, at: rows[o + 1]!, total: rows[o + 2]!, update: rows[o + 3]!, views: rows[o + 4]!, light: rows[o + 5]!, events: rows[o + 6]!, engine: rows[o + 7]!, shaders: rows[o + 8]! });
    }
    if (pauses) st.notes.push(`paused ${pauses} ${pauses === 1 ? 'time' : 'times'} (the window lost focus, or a key) and set going again`);
    const r = st.rate;
    if (r?.changed && st.quality !== 'off') st.notes.push(`its light handed over at ${r.first} for its first ${r.changed.at} frames, while the rate was chosen by itself, and at ${r.changed.to} after`);
    pauses = 0;
    const report: PassReport = {
      quality: st.quality,
      measured: null,
      seconds: st.world!.time,
      wall: (t - st.wall0) / 1000,
      lightOnce: st.quality === 'off' ? null : lightOnce(s),
      links: { n: shaders.game.links + shaders.light.links - st.links0, ms: shaders.game.ms + shaders.light.ms - st.linksMs0 },
      sound: effects?.state ?? 'none',
      heard: heardOf(st.heard),
      ...(s.audio ? { health: s.audio.health() } : {}),
      notes: st.notes,
    };
    passes.push(report);
    taken.set(report, { list, end: t });
    stretch = null;
    // The next quality the page can be put at; those it can't (no WebGL2) are said so.
    while (++at < ORDER.length) {
      const q = ORDER[at]!;
      if (app.setQuality(q, s.textures) === q) return begin(q, s);
      passes.push(unmeasured(q));
    }
    finished = true;
    void finish(game, app, passes, taken, line, framesIn > 0 ? readsIn / framesIn : 0);
  };

  /** Once a frame, before the game's step: follows the battle, keeps the stretch, and says how long is left. */
  const before = (t: number) => {
    const s = game.scene.getScene('battle') as unknown as Battle | null;
    if (!s || !s.sys.isActive() || !s.world) return say('Measuring this computer: getting the battle ready…');
    if (s.world !== hooked) hook(s);
    if (!started) {
      // The page's first battle: the first quality is the one it is at (off by itself without WebGL2).
      started = true;
      shaders.game.before = shaders.game.links;
      shaders.light.before = shaders.light.links;
      at = ORDER.indexOf(app.quality());
      for (const q of ORDER.slice(0, at)) passes.push(unmeasured(q));
      stretch = { quality: ORDER[at]!, world: s.world, from: null, n: 0, wall0: t, links0: shaders.game.links + shaders.light.links, linksMs0: shaders.game.ms + shaders.light.ms, tries: 0, notes: [], heard: null, rate: null };
      hidden = false;
    }
    asking(s, t);
    const st = stretch;
    if (!st) return;
    if (ask !== 'done') {
      // Held: the stretch starts when the ask is done.
      st.wall0 = t;
      return;
    }
    const on = playing(s);
    if (!st.heard) st.heard = { first: on, last: on, flips: 0, on: 0, n: 0 };
    const h = st.heard;
    if (on !== h.last) h.flips++;
    h.last = on;
    h.on += on ? 1 : 0;
    h.n++;
    if (!st.world) {
      // The battle begun again: the stretch starts at its first frame.
      if (s.world.time > 0.5 || s.world === st.from) return;
      st.world = s.world;
      st.wall0 = t;
      hidden = false;
    }
    if (s.world !== st.world) {
      // Begun again by a key (R): this stretch from its start.
      st.world = s.world;
      st.n = 0;
      st.wall0 = t;
      st.notes.push('begun again by a key');
    }
    if (hidden && st.tries < RETRIES) {
      hidden = false;
      return begin(st.quality, s, st.tries + 1, [...st.notes, 'begun again: the tab was hidden']);
    }
    if (hidden) st.notes.push('the tab was hidden during it');
    hidden = false;
    const w = s.world;
    const cut = (t - st.wall0) / 1000 > WALL_CAP;
    if (w.time >= SECONDS || cut || w.extractedAt !== null || st.n >= CAP) {
      if (cut) st.notes.push(`cut at ${WALL_CAP} s of waiting`);
      if (w.extractedAt !== null) st.notes.push(`the battle was won at ${w.extractedAt.toFixed(1)} s`);
      return end(s, t);
    }
    if (s.paused) {
      s.paused = false;
      pauses++;
    }
    const left = Math.ceil(SECONDS - w.time + SECONDS * (ORDER.length - 1 - at));
    if (left !== saidLeft) {
      saidLeft = left;
      say(`Measuring this computer: ${NAMES[st.quality]} (${at + 1} of ${ORDER.length}), about ${left} s left. Leave this tab in front and wait; nothing is sent anywhere.`);
    }
    // The light's rate as the frame begins: chosen by itself part way through a stretch, the stretch says so.
    const rate = app.pilot()?.rate();
    if (rate) {
      if (!st.rate) st.rate = { first: rate, changed: null };
      else if (!st.rate.changed && rate !== st.rate.first) st.rate.changed = { at: st.n, to: rate };
    }
    const o = st.n * COLS;
    rows[o] = t;
    rows[o + 1] = w.time;
    st.n++;
  };

  /** After the game's step: the frame's times into its row (its own three clock reads with the wrappers'). */
  const after = (total: number) => {
    const st = stretch;
    if (st?.world && st.n > 0) {
      const o = (st.n - 1) * COLS;
      rows[o + 2] = total;
      for (let k = 0; k < 6; k++) rows[o + 3 + k] = acc[k]!;
      readsIn += reads + 3;
      framesIn++;
    }
    reads = 0;
  };

  const step = (inner: (time: number, delta: number) => void) =>
    function (this: unknown, time: number, delta: number) {
      if (finished) return;
      before(now());
      // The ask is up: the battle is held where it is.
      if (ask && ask !== 'done') return;
      acc.fill(0);
      reads = 0;
      const t = now();
      inner.call(this, time, delta);
      after(now() - t);
    };
  // The game's step, timed whole, and the engine's drawing: on the loop if it has started, else on the game before its loop takes it.
  const g = game as unknown as { isRunning: boolean; step: (time: number, delta: number) => void; loop: { callback: (time: number, delta: number) => void } };
  const engine = () => {
    for (const name of ['preRender', 'render', 'postRender'] as const) wrap(game.renderer, name, ENGINE);
  };
  if (g.isRunning) {
    engine();
    g.loop.callback = step(g.loop.callback);
  } else
    game.events.once('ready', () => {
      engine();
      g.step = step(g.step);
    });
  say('Measuring this computer: getting the battle ready…');
}

const unmeasured = (quality: Quality): PassReport => ({ quality, measured: null, seconds: 0, wall: 0, lightOnce: null, links: { n: 0, ms: 0 }, sound: '', heard: 'never', notes: ['no WebGL2'] });

/** The one line on top while the tour runs (the page's own HTML: the game's picture is not touched). */
function progress(): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;top:0;left:0;right:0;padding:4px 8px;background:rgba(13,15,12,0.85);color:#e8b24a;font:14px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none;z-index:10';
  document.body.append(el);
  return el;
}

// ── The end: the facts the tour did not time, and the panel ──────────────────────────────────────────────────

/** The screen's refresh rate: the middle gap between frames with nothing else drawing, over a second. */
function refreshRate(): Promise<number> {
  return new Promise((ok) => {
    const gaps: number[] = [];
    let last = -1;
    const t0 = now();
    const tick = (t: number) => {
      if (last >= 0) gaps.push(t - last);
      last = t;
      if (now() - t0 < 1000 || gaps.length < 30) requestAnimationFrame(tick);
      else {
        gaps.sort((a, b) => a - b);
        const mid = gaps[gaps.length >> 1]!;
        ok(mid > 0 ? 1000 / mid : 60);
      }
    };
    requestAnimationFrame(tick);
  });
}

/** Whether a context of `kind` that refuses a major performance caveat is granted, on a canvas of its own, given up at once. */
function caveatFree(kind: 'webgl' | 'webgl2'): boolean {
  const gl = document.createElement('canvas').getContext(kind, { failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** The page clock's smallest step, ms: the least of a few waits for it to move. */
function clockStep(): number {
  let least = Infinity;
  for (let i = 0; i < 5; i++) {
    const t = now();
    let next = now();
    for (let n = 0; next === t && n < 1e7; n++) next = now();
    if (next > t) least = Math.min(least, next - t);
  }
  return Number.isFinite(least) ? least : 0;
}

/** What a clock read costs, ms. */
function clockCost(): number {
  const n = 100000;
  const t = now();
  for (let i = 0; i < n; i++) now();
  return (now() - t) / n;
}

async function finish(game: Phaser.Game, app: App, passes: PassReport[], taken: Map<PassReport, { list: FrameRow[]; end: number }>, line: HTMLElement, reads: number): Promise<void> {
  game.loop.sleep();
  const audio = (game.sound as { context?: AudioContext }).context;
  // Read before it is suspended: its output latency is the running device's. The music's own context follows it (main.ts).
  const sound = audio ? app.soundFacts(audio) : null;
  void audio?.suspend();
  game.canvas.style.display = 'none';
  line.remove();
  const refresh = await refreshRate();
  for (const [p, { list, end }] of taken) p.measured = measure(list, end, refresh);
  const gl = (game.renderer as { gl?: WebGLRenderingContext }).gl;
  const pilot = app.pilot();
  const own = pilot?.layer ? pilot.canvas.getContext('webgl2') : null;
  const hints = await (navigator as { userAgentData?: { getHighEntropyValues(k: string[]): Promise<Record<string, unknown>> } }).userAgentData
    ?.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'fullVersionList'])
    .catch(() => null);
  const brand = (hints?.fullVersionList as { brand: string; version: string }[] | undefined)?.find((b) => !/not.a.brand|chromium/i.test(b.brand));
  const context = (c: WebGLRenderingContext | WebGL2RenderingContext, kind: 'webgl' | 'webgl2'): GraphicsContext => {
    const renderer = app.rendererOf(c);
    return { renderer, software: app.isSoftware(renderer), caveatFree: caveatFree(kind) };
  };
  const drawing: GraphicsContext | 'canvas' = gl ? context(gl, 'webgl') : 'canvas';
  const light: GraphicsContext | null = own ? context(own, 'webgl2') : null;
  const text = reportText({
    version: app.version,
    scene: app.scene,
    agent: navigator.userAgent,
    hints: hints
      ? {
          ...(brand ? { browser: `${brand.brand} ${brand.version}` } : {}),
          ...(typeof hints.platform === 'string' ? { platform: hints.platform } : {}),
          ...(typeof hints.platformVersion === 'string' ? { platformVersion: hints.platformVersion } : {}),
          ...(typeof hints.architecture === 'string' && hints.architecture ? { architecture: hints.architecture } : {}),
          ...(typeof hints.bitness === 'string' && hints.bitness ? { bitness: hints.bitness } : {}),
        }
      : null,
    threads: navigator.hardwareConcurrency,
    memory: (navigator as { deviceMemory?: number }).deviceMemory,
    screen: { w: screen.width, h: screen.height },
    window: { w: innerWidth, h: innerHeight },
    canvas: { w: game.canvas.width, h: game.canvas.height },
    dpr: devicePixelRatio,
    refresh,
    game: drawing,
    light,
    start: app.start,
    rate: pilot?.rateLine() ?? null,
    sound,
    passes,
    shaders,
    cost: { reads, perRead: clockCost() },
    clock: clockStep(),
  });
  panel(text);
}

/** The report on the page, as text to select by hand or copy with the button; the game is gone from under it. */
function panel(text: string): void {
  const main = document.createElement('main');
  main.dataset.perf = 'done';
  main.style.cssText = 'position:fixed;inset:0;overflow:auto;padding:2rem 1.25rem;box-sizing:border-box;background:#12150f;color:#d8d6c8;font:16px/1.5 system-ui,sans-serif';
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, words = '', css = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.textContent = words;
    node.style.cssText = css;
    main.append(node);
    return node;
  };
  const wide = 'max-width:60rem;margin:0 auto 0.75rem';
  el('h1', 'Behemoth Protocol: performance report', `${wide};font-size:1.4rem;font-weight:600;color:#e8b24a`);
  el('p', text.split('\n')[0]!, `${wide};font-weight:600`);
  el('p', 'Nothing has been sent anywhere: the report stays on this computer until you copy it and send it yourself. Please copy it and send it to whoever gave you the link.', wide);
  const area = el('textarea', '', `display:block;width:100%;max-width:60rem;margin:0 auto 0.75rem;box-sizing:border-box;padding:0.6rem;border:1px solid #3a3f31;border-radius:4px;background:#1b1f17;color:inherit;font:13px/1.45 ui-monospace,monospace;resize:vertical`);
  area.readOnly = true;
  area.value = text;
  area.rows = text.split('\n').length + 10;
  const row = el('p', '', wide);
  const copy = document.createElement('button');
  copy.textContent = 'Copy the report';
  copy.style.cssText = 'font:inherit;padding:0.45rem 1rem;border:1px solid #e8b24a;border-radius:4px;background:#e8b24a;color:#12150f;cursor:pointer';
  row.append(copy);
  copy.onclick = () => {
    area.select();
    navigator.clipboard?.writeText(text).then(
      () => (copy.textContent = 'Copied'),
      () => (copy.textContent = 'Selected: copy it with your keyboard'),
    ) ?? (copy.textContent = 'Selected: copy it with your keyboard');
  };
  el('p', 'To run it again, reload the page.', `${wide};color:#9a9a8a`);
  document.body.append(main);
  document.title = 'Behemoth Protocol: performance report';
}
