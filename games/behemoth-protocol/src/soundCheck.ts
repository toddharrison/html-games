import { pauseCost } from '@html-games/sound';
import { AT_FULL, busiestPiece, IN_STAND, timed } from './audio/soundBench';
import { probe } from './audio/probe';
import { chooseTier, DEFAULT_LATENCY, makeAudioContext, soundFacts } from './audio/context';
import { conclusion, CONCLUSION_WORDS, probeLine, resultText, timingLine, type Timing } from './audio/soundCheck';
import { VERSION } from './version';

// The sound check's page (soundcheck.html; FEATURES §1 "Sound check"): times this machine playing the
// music at its busiest, offline and silent, and shows numbers to send back, with what the game's own quick
// check at start would choose on this machine (audio/probe.ts) and its conclusion judged by that sound. Apart from
// the game: no Phaser, no battle. `?run` starts it without the button (for a script).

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

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', into: HTMLElement = document.body): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.textContent = text;
  into.append(node);
  return node;
};

const main = el('main');
el('h1', 'Behemoth Protocol: sound check', main);
el('p', "This page measures how hard this computer has to work to play the game's music at its busiest. It makes no sound.", main);
el('p', 'It takes about a minute, longer on a slow machine. For a fair reading, close other apps and browser tabs first, and leave this tab in front while it runs.', main);
const go = el('button', 'Run the check', main);
const lines = el('ol', '', main);
const outcome = el('p', '', main);
outcome.className = 'verdict';

async function run(): Promise<void> {
  go.disabled = true;
  go.textContent = 'Running…';
  lines.replaceChildren();
  outcome.textContent = '';
  document.querySelector('.send')?.remove();
  // First, as the game runs it: at the start, before anything else has warmed the machine up.
  const reading = await probe();
  const pauseMs = await pauseCost();
  const timings: Timing[] = [];
  for (const scene of SCENES) {
    const line = el('li', `${scene.what}: timing…`, lines);
    const r = await timed(scene.what, busiestPiece(scene.inputs), scene.inputs, { pauseMs, rate: scene.rate });
    const timing: Timing = { what: scene.what, share: r.dsp, peak: r.peak ?? r.dsp, ...(scene.rate ? { rate: scene.rate } : {}) };
    timings.push(timing);
    line.textContent = timingLine(timing);
  }
  // What the game would choose here: the line the probe's threshold is set from, beside the first.
  el('li', probeLine(reading), lines);
  // The rates the game would open its sound at here, from a context made as the game makes it, closed at once: it
  // never plays, and is made after the timings so they are as they always were.
  const ctx = makeAudioContext(DEFAULT_LATENCY, await chooseTier('auto', async () => reading));
  const made = ctx && soundFacts(ctx);
  void ctx?.close();
  const said = conclusion(timings, reading)!;
  outcome.textContent = CONCLUSION_WORDS[said.tier][said.verdict];
  outcome.dataset.verdict = said.verdict;
  const send = el('section', '', main);
  send.className = 'send';
  el('p', 'Please copy this and send it to whoever gave you the link:', send);
  const text = el('textarea', '', send);
  text.readOnly = true;
  text.rows = SCENES.length + 5;
  text.value = resultText(timings, { version: VERSION, threads: navigator.hardwareConcurrency, memory: (navigator as { deviceMemory?: number }).deviceMemory, agent: navigator.userAgent }, reading, made ?? undefined);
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
