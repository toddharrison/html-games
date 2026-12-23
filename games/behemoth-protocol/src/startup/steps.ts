/**
 * The start-up screen's pure parts (docs/features/01-project-and-deploy.md "The start-up screen"): the start's
 * steps in the order the page takes them, what each costs, the line the screen shows while each is
 * under way, the lines for a start that fails, and the bar's arithmetic. The page's part is
 * `screen.ts`; the screen itself is in `index.html`, there before any of the game's code.
 */

/** Where the start ends: the title, a practice link's battle, or a practice link's other screen (the map, a depot, an event, a summary, the terrain preview). */
export type FirstScreen = 'title' | 'battle' | 'screen';

export type StepId = 'code' | 'pictures' | 'check' | 'sound' | 'engine' | 'art' | 'lit' | 'warm' | FirstScreen;

/**
 * Each step: the line shown while it is under way, and its weight: the milliseconds it took on the
 * lead's Mac (M5) with the main thread slowed six times, where the bar is watched (the middle of five
 * plain loads of a build, Dec 22; the first screen's from the step before it to its first frame). To
 * measure them again: every step leaves a performance mark, `startup <step>` (`screen.ts`), and the
 * first frame `startup drawn`; a step's time is from the mark before it. The code's is this Mac's,
 * from a server on the same machine: a first visit over the network spends longer on it.
 */
export const STEPS: Record<StepId, { line: string; weight: number }> = {
  /** The page to the game's first line: its code fetched, read, and run. */
  code: { line: 'Loading the game', weight: 120 },
  /** The light's own code fetched, the lit pictures and their copies lit once made, and the light's drawing surface (render/lightSwitch.ts `startLight`). */
  pictures: { line: 'Preparing the pictures', weight: 620 },
  /** The light worked once and timed, to choose whether this machine can run it (`checkLight`). */
  check: { line: 'Checking how fast this computer draws the light', weight: 60 },
  /** The sound's quick check, to choose its quality (audio/probe.ts). */
  sound: { line: 'Checking the sound', weight: 150 },
  /** The game made and its drawing started, to the boot's first line. */
  engine: { line: 'Starting the game', weight: 50 },
  /** Every way the game draws made ready, so none is first made in play (startup/warm.ts). */
  warm: { line: 'Preparing the graphics', weight: 55 },
  /** The units, the Behemoth's parts, and each hull drawn (BootScene). */
  art: { line: 'Drawing the units and hulls', weight: 330 },
  /** The lit pictures put in their places, copies kept for the screens outside the battle, and the letters drawn (BootScene). */
  lit: { line: 'Lighting the pictures', weight: 135 },
  /** The title and the attract battle under it made, to their first frame. */
  title: { line: 'Setting out the title screen', weight: 1270 },
  /** A practice link's battle made, to its first frame. */
  battle: { line: 'Laying out the battlefield', weight: 770 },
  /** A practice link's map, depot, event, summary, or terrain preview made, to its first frame. */
  screen: { line: 'Opening the first screen', weight: 100 },
};

/** The steps every start takes, before the first screen. */
const BEFORE: readonly StepId[] = ['code', 'pictures', 'check', 'sound', 'engine', 'warm', 'art', 'lit'];

/** This visit's steps: the common ones, then its first screen. */
export function planOf(first: FirstScreen): readonly StepId[] {
  return [...BEFORE, first];
}

/** The lines for a start that fails. Shown by `index.html`'s own script, which has to say them before the game's code is there: a test holds the two the same. */
export const FAILURES = {
  /** The page's script, or a part of the game it fetches, did not arrive. */
  code: "The game didn't arrive. Check the connection and load the page again.",
  /** A browser too old for the game's code. */
  browser: "This browser can't run the game. A recent Chrome, Edge, Firefox, or Safari can.",
  /** An error while the start-up screen is up. */
  error: 'The game stopped while starting. Loading the page again may help.',
} as const;

/** A part of a step reported done counts for no more than this share of it: only the step's end fills it. */
const PART_MAX = 0.95;

/** Where the bar is: the step under way (its index in the plan; the plan's length once all are done), and how full the bar is, 0 to 1. */
export interface Bar {
  at: number;
  value: number;
}

export const START: Bar = { at: 0, value: 0 };

/**
 * The bar after `id` is reported: done (`part` 1), or that share of it done. The steps go in the
 * plan's order, so a step done means every one before it is passed (one that never came, as a
 * check a quality asked for skips, counts as passed). The bar never goes back: a step reported
 * twice, or after a later one, or a part less than one before, leaves it where it is; a step the
 * plan has not got (the title, on a practice link) is no step. Full only when the plan's last step,
 * the first screen drawn, is done.
 */
export function advance(plan: readonly StepId[], bar: Bar, id: StepId, part = 1): Bar {
  const i = plan.indexOf(id);
  if (i < 0) return bar;
  const total = plan.reduce((n, s) => n + STEPS[s].weight, 0);
  const before = plan.slice(0, i).reduce((n, s) => n + STEPS[s].weight, 0);
  const done = part >= 1;
  const value = done && i === plan.length - 1 ? 1 : (before + STEPS[id].weight * (done ? 1 : Math.max(0, Math.min(part, PART_MAX)))) / total;
  return { at: Math.max(bar.at, done ? i + 1 : i), value: Math.max(bar.value, value) };
}

/** The line for the step under way (the last step's, once all are done). */
export function lineOf(plan: readonly StepId[], bar: Bar): string {
  return STEPS[plan[Math.min(bar.at, plan.length - 1)]!].line;
}
