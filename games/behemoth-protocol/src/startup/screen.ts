import type { FirstScreen } from '../config';
import { advance, lineOf, planOf, START, type Bar, type StepId } from './steps';

/**
 * The start-up screen's page part (docs/features/01-project-and-deploy.md "The start-up screen"): the screen is
 * `index.html`'s `#startup`, there from the first paint; the start reports its steps here
 * (`step`), the bar and the line follow, and the first screen drawn (`drawn`) fills the bar and
 * fades the screen off over the game. Where the page has no such screen, nothing happens.
 */

const root = typeof document === 'undefined' ? null : document.getElementById('startup');
const fill = root?.querySelector<HTMLElement>('#startup-fill') ?? null;
const line = root?.querySelector<HTMLElement>('#startup-line') ?? null;

/**
 * The bar painted a few times a second however long the start's code runs: past `SLICE` ms since a
 * frame began, a step reported lets the browser have one if it is due (a task's gap, next to nothing);
 * past twice that, it waits for one (up to a frame's time, idle).
 */
const SLICE = 100;
/** How long the screen takes to fade off the first screen, in ms (index.html's transition). */
const FADE = 200;

let plan = planOf('title');
let bar: Bar = START;
let slowBy = 1;
/** When the last step was reported (0: none yet), and when a frame was last begun. */
let last = 0;
let framed = 0;

if (root) {
  // A frame's start, noted, for as long as the screen is up: a step makes way for one only where none has come for `SLICE`.
  const tick = () => {
    framed = performance.now();
    if (root.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Called once, as the game's code starts: where this start ends, and `?slowstart`'s factor (1: as fast as it goes). */
export function startUp(first: FirstScreen, slow: number): void {
  plan = planOf(first);
  slowBy = slow;
}

/**
 * Step `id` done, or `part` of it (0 to 1): the bar and the line follow, and a performance mark
 * `startup <id>` (with the part) is left for measuring. Lets a frame paint it in where none has come
 * for `SLICE` ms; under `?slowstart`, first waits the step's time again over (each step after the
 * code takes `slowBy` times as long; the code's own is not slowed).
 */
export async function step(id: StepId, part = 1): Promise<void> {
  if (!root?.isConnected || root.classList.contains('failed')) return;
  const t = performance.now();
  performance.mark(part < 1 ? `startup ${id} ${part.toFixed(2)}` : `startup ${id}`);
  show(advance(plan, bar, id, part));
  if (last && slowBy > 1) await new Promise((ok) => setTimeout(ok, (t - last) * (slowBy - 1)));
  const since = performance.now() - framed;
  if (since > 2 * SLICE) await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  else if (since > SLICE) await new Promise((ok) => setTimeout(ok, 0));
  last = performance.now();
}

/** The first screen's first frame is drawn (called in that frame, after Phaser's drawing): the bar full, and the screen fades off it. */
export function drawn(): void {
  if (!root?.isConnected) return;
  performance.mark('startup drawn');
  show(advance(plan, bar, plan[plan.length - 1]!));
  root.classList.add('gone');
  setTimeout(() => root.remove(), FADE + 50);
}

function show(next: Bar): void {
  bar = next;
  if (fill) fill.style.transform = `scaleX(${bar.value})`;
  const text = lineOf(plan, bar);
  if (line && line.textContent !== text) line.textContent = text;
}
