import { everyStep, follow, pauseCost, ranFrom, stopwatch, watchContext, type ContextWatch } from '@html-games/sound';
import { AT_FULL, busiestPiece, IN_STAND, time, timed, twoThreads } from './audio/soundBench';
import { probe } from './audio/probe';
import { chooseTier, LIGHT_RATE, makeAudioContexts, soundFacts, type TierChoice } from './audio/context';
import { ROUNDS, SMALL, smallTiming, type SmallFigures, type SmallId } from './audio/smallTimings';
import { contextsOf, MISSED, onTierWhat, probeLine, probeMissedLine, resultText, timingLine, verdictOf, type Check, type Live, type Scene, type Timing } from './audio/soundCheck';
import { DEFAULT_LATENCY } from './content/sound';
import { VERSION } from './version';

// The sound check's page (soundcheck.html; FEATURES §1 "Sound check"): times this machine playing the game's sound at
// its busiest, offline and silent, and shows numbers to send back: the verdict first, judged a thread at a time by the
// sound the game's own quick check at start would choose here (audio/probe.ts), then the first edition's three scenes,
// the music and the effects as the game will play them here, the pause, the small timings (audio/smallTimings.ts), and
// what a silent live context says. Apart from the game: no Phaser, no battle. `?run` starts it without the button (for a
// script). Every step has a time limit and is said as it runs; one this browser can't do, or that fails or is too
// late, is said in the result as not measured and why, and the run goes on.

/**
 * The bench's own scenes, whole (`npm run bench:sound -- --where`, its "as played" and "at 32 kHz" rows), so
 * a visitor's numbers read straight against the bench's on the machine the music is made on. One run each:
 * the busiest moment is the noisier figure.
 */
const SCENES: { what: string; inputs: typeof AT_FULL; rate?: number }[] = [
  { what: 'The last stand', inputs: IN_STAND },
  { what: 'The hottest ordinary fight', inputs: AT_FULL },
  { what: 'The last stand at 32 kHz', inputs: IN_STAND, rate: 32000 },
];

/** Each step's limit (s): generous, several times what the slowest machine measured takes, so only a stuck one is cut off. */
const LIMIT = { quick: 20, pauseTry: 3, scene: 120, small: 20, start: 2 };
/** The least the live contexts are watched for (s): the tier's timings usually take longer. */
const WATCH_LEAST = 3;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', into: HTMLElement = document.body): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.textContent = text;
  into.append(node);
  return node;
};

const main = el('main');
el('h1', 'Behemoth Protocol: sound check', main);
const outcome = el('p', '', main);
outcome.className = 'verdict';
el('p', "This page measures how hard this computer has to work to play the game's music and sound effects at their busiest. It makes no sound.", main);
el('p', 'It takes about half a minute, longer on a slow machine. For a fair reading, close other apps and browser tabs first, and leave this tab in front while it runs.', main);
const go = el('button', 'Run the check', main);
const status = el('p', '', main);
status.className = 'status';
const lines = el('ol', '', main);

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `work`, or why it was not had: it threw, or it had not come back `seconds` after it began (it is left, and the run goes on). */
async function within<T extends object | number | boolean>(seconds: number, work: () => Promise<T>): Promise<T | string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((ok) => (timer = setTimeout(() => ok(MISSED.late(seconds)), seconds * 1000)));
  try {
    return await Promise.race([Promise.resolve().then(work).catch((e: unknown) => MISSED.failed(reason(e))), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether this browser can pause an offline render and go on (the bench's scenes pause at every frame); why not, if not. */
async function pauseTry(): Promise<true | string> {
  if (typeof OfflineAudioContext === 'undefined') return MISSED.failed('no offline audio');
  const ctx = new OfflineAudioContext(1, 1024, 44100);
  if (typeof ctx.suspend !== 'function') return MISSED.noPause;
  let paused = false;
  const done = await within(LIMIT.pauseTry, async () => {
    void ctx.suspend(256 / 44100).then(() => {
      paused = true;
      return ctx.resume();
    });
    await ctx.startRendering();
    return true as const;
  });
  // A pause that never comes back, or a render that ran through it without stopping: either way the scenes' steps would not run.
  return done === true && paused ? true : typeof done === 'string' && done.startsWith('it failed') ? MISSED.noPause : MISSED.noReturn;
}

/** Every pause of two empty renders timed (ms), as `pauseCost` stages them: 2 s at a pause every 512 samples. The first stretch, the start's, is left out. */
async function hops(): Promise<number[]> {
  const rate = 44100;
  const out: number[] = [];
  for (let k = 0; k < 2; k++) {
    const ctx = new OfflineAudioContext(1, rate * 2, rate);
    const watch = stopwatch();
    watch.chunks = [];
    everyStep(ctx, 512 / rate, () => undefined, { watch });
    ranFrom(watch, 0);
    await ctx.startRendering();
    out.push(...watch.chunks.slice(1).map((c) => c.ms));
  }
  return out;
}

/** The page's silent live contexts while they run: made as the game makes them, the second following the first as in a battle. */
interface Opened {
  effects: AudioContext;
  music: AudioContext | null;
  second: Live['second'];
  watches: { effects: ContextWatch; music?: ContextWatch } | null;
  stop: () => void;
  began: number;
}

/**
 * Makes the game's two contexts for `choice` (`makeAudioContexts`), starts the first, and lets `follow` start the
 * second as a battle does (and say if it won't). They play nothing: nothing is connected to them but the music's own
 * gain. A browser that wants a click to start one has had the page's button (or none, with `?run`).
 */
async function openLive(choice: TierChoice): Promise<Opened | null> {
  const made = makeAudioContexts(DEFAULT_LATENCY, choice, 'two');
  if (!made) return null;
  const { effects } = made;
  const music = made.music?.ctx ?? null;
  let stuck = false;
  const stop = music ? follow(effects, music, { onStuck: () => (stuck = true) }) : () => undefined;
  await within(LIMIT.start, () => effects.resume().then(() => true));
  // The game's own grace for the second (`follow`), and a little more.
  for (let t = 0; music && effects.state === 'running' && music.state !== 'running' && !stuck && t < 2500; t += 50) await sleep(50);
  const second = !music ? 'unmade' : effects.state !== 'running' ? 'untried' : music.state === 'running' ? 'running' : 'silent';
  const watches = effects.state === 'running' ? { effects: watchContext(effects), ...(second === 'running' ? { music: watchContext(music!) } : {}) } : null;
  // A watch reads its clock only when asked, and a context just started has no output timestamp yet: a first read
  // once it has played a little starts the stretch the last read is measured over.
  if (watches) {
    await sleep(300);
    watches.effects.read();
    watches.music?.read();
  }
  return { effects, music, second, watches, stop, began: performance.now() };
}

/** What the live contexts said, then both closed. */
async function closeLive(o: Opened, choice: TierChoice): Promise<Live> {
  const wait = WATCH_LEAST * 1000 - (performance.now() - o.began);
  if (o.watches && wait > 0) await sleep(wait);
  const health = o.watches && { effects: o.watches.effects.read(), ...(o.watches.music ? { music: o.watches.music.read() } : {}) };
  o.watches?.effects.stop();
  o.watches?.music?.stop();
  const facts = soundFacts(o.effects)!;
  const offered = { playbackStats: 'playbackStats' in o.effects, renderCapacity: 'renderCapacity' in o.effects };
  o.stop();
  await within(LIMIT.start, () => Promise.all([o.effects.close(), o.music?.close()]).then(() => true));
  const own = facts.music && 'rate' in facts.music ? facts.music : undefined;
  return {
    device: facts.device,
    tier: choice.tier,
    effects: { rate: facts.rate, base: facts.base, output: facts.output },
    second: o.second,
    ...(own ? { music: { rate: own.rate, base: own.base, output: own.output } } : {}),
    offered,
    ...(health ? { health } : {}),
  };
}

async function run(): Promise<void> {
  go.disabled = true;
  go.textContent = 'Running…';
  lines.replaceChildren();
  outcome.textContent = '';
  delete outcome.dataset.verdict;
  document.querySelector('.send')?.remove();
  const began = performance.now();
  let now = '';
  const say = () => (status.textContent = `Now: ${now} (${Math.round((performance.now() - began) / 1000)} s in). This can take a while on a slow machine.`);
  const ticker = setInterval(say, 1000);
  const step = (what: string) => {
    now = what;
    say();
  };
  const check: Check = { scenes: [] };
  const show = (text: string) => el('li', text, lines);
  // The live contexts, once open, are closed however the run ends.
  let opened: Opened | null = null;
  try {
    // First, as the game runs it: at the start, before anything else has warmed the machine up.
    step("the game's quick check");
    const reading = await within(LIMIT.quick, probe);
    check.probe = reading;
    step('trying a pause in a render');
    const canPause = await pauseTry();
    let cant = canPause === true ? undefined : canPause;
    let pauseMs = 0;
    if (!cant) {
      step("timing a render's pause");
      const cost = await within(LIMIT.scene, pauseCost);
      if (typeof cost === 'number') pauseMs = cost;
      // Without it every busiest figure would keep its pauses' time: none is timed.
      else cant = MISSED.after;
    }
    /** A bench result as a scene's line, or why it was not had. */
    const scene = async (what: string, work: () => Promise<{ dsp: number; peak?: number }>, rate?: number): Promise<Scene> => {
      if (cant) return { what, missed: cant };
      step(`timing ${what.charAt(0).toLowerCase()}${what.slice(1)}`);
      const r = await within(LIMIT.scene, work);
      // One that never came back stays paused: the next would most likely do the same, so none is tried after it.
      if (typeof r === 'string' && r === MISSED.late(LIMIT.scene)) cant = MISSED.after;
      return typeof r === 'string' ? { what, missed: r } : ({ what, share: r.dsp, peak: r.peak ?? r.dsp, ...(rate ? { rate } : {}) } satisfies Timing);
    };
    for (const s of SCENES) {
      const timing = await scene(s.what, () => timed(s.what, busiestPiece(s.inputs), s.inputs, { pauseMs, rate: s.rate }), s.rate);
      check.scenes.push(timing);
      show(timingLine(timing));
    }
    // What the game would choose here: the line the probe's threshold is set from, beside the first.
    show(typeof reading === 'number' ? probeLine(reading) : probeMissedLine(reading));
    if (cant) check.hops = cant;
    else {
      step('timing the pauses one by one');
      const h = await within(LIMIT.scene, hops);
      check.hops = typeof h === 'string' ? h : { pauseMs, hops: h };
    }
    // The live contexts, made as the game would make them by its quick check, run silent while the sound as the game
    // plays it here is timed: so whether a second can be had is known before, and their clocks are read over a stretch.
    const choice = await chooseTier('auto', async () => (typeof reading === 'number' ? reading : Promise.reject(new Error(reading))));
    step('opening a silent live sound');
    opened = await openLive(choice).catch(() => null);
    const contexts = contextsOf(opened);
    const words = onTierWhat(choice.tier);
    const rate = choice.tier === 'light' ? LIGHT_RATE : 44100;
    const rows = twoThreads().filter((s) => s.inputs === IN_STAND && s.tier?.rate === rate);
    const row = (machine: boolean, music: boolean) => rows.find((s) => s.machine === machine && s.music === music)!;
    const music = await scene(words.music, () => time(row(false, true), 1, pauseMs));
    show(timingLine(music));
    const effects = await scene(words.effects, () => time(row(true, false), 1, pauseMs));
    show(timingLine(effects));
    check.onTier = { tier: choice.tier, music, effects };
    if (contexts === 'one') {
      check.onTier.both = await scene(words.both, () => time(row(true, true), 1, pauseMs));
      show(timingLine(check.onTier.both));
    }
    if (opened) {
      step('reading the live sound');
      check.live = await closeLive(opened, choice);
    } else check.live = null;
    const figures: SmallFigures = {};
    const missed: Partial<Record<SmallId, string>> = {};
    for (let round = 0; round < ROUNDS; round++)
      for (const id of SMALL) {
        step(`small timings (${round * SMALL.length + SMALL.indexOf(id) + 1} of ${ROUNDS * SMALL.length})`);
        const f = await within(LIMIT.small, () => smallTiming(id));
        if (typeof f === 'number') figures[id] = Math.min(f, figures[id] ?? Infinity);
        else if (figures[id] === undefined) missed[id] = f;
      }
    for (const id of SMALL) if (figures[id] !== undefined) delete missed[id];
    check.small = { figures, missed };
  } catch (e) {
    // Nothing should throw outside a step's own limit: if something does, the result says so, with what it had.
    check.stopped = reason(e);
    if (opened && check.live === undefined) void Promise.all([opened.effects.close(), opened.music?.close()]).catch(() => undefined);
  }
  clearInterval(ticker);
  check.seconds = Math.round((performance.now() - began) / 1000);
  status.textContent = `Done in ${check.seconds} s.`;
  const said = verdictOf(check);
  outcome.textContent = said.text;
  outcome.dataset.verdict = said.verdict;
  const send = el('section', '', main);
  send.className = 'send';
  el('p', 'Please copy this and send it to whoever gave you the link:', send);
  const text = el('textarea', '', send);
  text.readOnly = true;
  text.value = resultText(check, { version: VERSION, threads: navigator.hardwareConcurrency, memory: (navigator as { deviceMemory?: number }).deviceMemory, agent: navigator.userAgent });
  const all = text.value.split('\n');
  text.rows = all.length + 4;
  // The page's list: every line of the result but the title and the verdict, which is at the top.
  lines.replaceChildren();
  for (const line of all.slice(2)) show(line);
  const copy = el('button', 'Copy the result', send);
  copy.onclick = () => {
    text.select();
    navigator.clipboard?.writeText(text.value).then(
      () => (copy.textContent = 'Copied'),
      () => (copy.textContent = 'Selected: copy it with your keyboard'),
    );
  };
  go.disabled = false;
  go.textContent = 'Run it again';
}

go.onclick = () => void run();
if (new URLSearchParams(location.search).has('run')) void run();
