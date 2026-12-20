// The turn clock, for a turn-based game that can also run: the same sim of whole turns, played two ways and switched
// at any moment (Half a Share's SPEC 5.2, its first user).
//   Turns: the world moves only while the player has something to do. A command waiting runs a turn at once; an
//   order that goes on (a walk across the map) plays out at the running pace; then the world holds. The last turn is
//   drawn to its end at the pace, not cut short, and a command given meanwhile follows on from it without a seam.
//   Running: turns pass at the pace whether the player acts or not, a turn with nothing given being a wait.
// A turn can ask to drop to turns (something new happened), which the clock does if the game allows it. Paused, no
// turn runs in either. The renderer draws every frame either way, so a flame flickers while the world waits.

import { frameSteps, MAX_FRAME_MS } from './loop.ts';

export type ClockMode = 'turns' | 'running';

export interface TurnClock {
  mode: ClockMode;
  /** Turns a second at 1×, in running time and for an order playing out in turns. */
  pace: number;
  /** The speed multiplier (1 or 2 in Half a Share). */
  speed: number;
  paused: boolean;
  /** Whether a turn asking to drop to turns is obeyed. */
  autoDrop: boolean;
  /** The fraction of a turn carried between frames. Starts at 1, so the first turn given runs at once. */
  carry: number;
  /** How many times the pace turns pass at now, in turns: above 1 while commands pile up, eased either way. */
  haste: number;
}

export function makeTurnClock(pace: number, mode: ClockMode = 'turns'): TurnClock {
  return { mode, pace, speed: 1, paused: false, autoDrop: true, carry: 1, haste: 1 };
}

/** In turns, the most times the pace turns pass at when commands pile up, and how long a change of speed takes (ms). */
export const HASTE = { most: 2, ease: 150 };

/**
 * The haste after a frame with `waiting` commands given and not yet begun. One waiting is a walk going on, at the
 * pace; only more than that hurries, and the speed changes gently, so nothing lurches. Pure, for tests.
 */
export function hasteAfter(c: TurnClock, elapsedMs: number, waiting: number): number {
  if (c.mode === 'running' || (c.carry >= 1 && waiting <= 1)) return 1;
  const to = waiting > 1 ? HASTE.most : 1;
  return c.haste + (to - c.haste) * (1 - Math.exp(-elapsedMs / HASTE.ease));
}

/**
 * How many turns this frame holds, and the carry after it. `busy` is whether the player has a command waiting or an
 * order going on. Pure, for tests.
 * In turns, an idle clock draws its last turn to the end and then holds a full turn ready, so the next command runs
 * at once.
 */
export function turnsDue(c: TurnClock, elapsedMs: number, busy: boolean): { turns: number; carry: number } {
  if (c.paused) return { turns: 0, carry: c.carry };
  const pace = c.pace * c.speed * c.haste;
  if (c.mode === 'turns' && !busy) return { turns: 0, carry: Math.min(1, c.carry + (elapsedMs / 1000) * pace) };
  if (c.mode === 'turns' && c.carry >= 1) {
    // The command runs now; the rest of the frame's time carries on at the pace.
    const rest = frameSteps(0, elapsedMs, pace);
    return { turns: 1, carry: rest.carry };
  }
  const plan = frameSteps(c.carry, Math.min(elapsedMs, MAX_FRAME_MS), pace);
  return { turns: plan.steps, carry: plan.carry };
}

/** Switch between turns and running. Switching keeps the carry, so nothing jumps. */
export function switchMode(c: TurnClock): void {
  c.mode = c.mode === 'turns' ? 'running' : 'turns';
}

export interface TurnHooks {
  clock: TurnClock;
  /** Is a command waiting, or an order going on? */
  busy(): boolean;
  /** How many commands are given and not yet begun (an order or a held key is none). More than one hurries the turns. */
  waiting?(): number;
  /** At the boundary before the frame's turns: apply what the player queued. Called while paused too. */
  before?(): void;
  /**
   * Run one turn (the waiting command, the order's next step, or a wait). Return 'drop' to drop to turns, or 'none'
   * if no turn passed after all (in turns, a command refused): the picture stays on the last one.
   */
  turn(): 'drop' | 'none' | void;
  /** Draw. `alpha` is how far into the next turn (0 to 1); `now` is the frame's time in ms. */
  draw(alpha: number, now: number): void;
}

/** One frame's work, without the animation frame: for tests and for a page that runs its own loop. */
export function runFrame(h: TurnHooks, elapsedMs: number): number {
  h.before?.();
  h.clock.haste = hasteAfter(h.clock, elapsedMs, h.waiting?.() ?? 0);
  const due = turnsDue(h.clock, elapsedMs, h.busy());
  h.clock.carry = due.carry;
  let ran = 0;
  for (let i = 0; i < due.turns; i++) {
    // In turns, an order may finish mid-frame: stop when there is nothing left to do, its last turn drawn whole.
    if (h.clock.mode === 'turns' && i > 0 && !h.busy()) {
      h.clock.carry = 1;
      break;
    }
    const said = h.turn();
    if (said === 'none') {
      if (h.clock.mode === 'turns') h.clock.carry = 1;
      break;
    }
    ran++;
    if (said === 'drop' && h.clock.autoDrop && h.clock.mode === 'running') {
      h.clock.mode = 'turns';
      h.clock.carry = 0;
      break;
    }
  }
  return ran;
}

/** Start the clock on `requestAnimationFrame`; returns a function that stops it. */
export function startTurnLoop(h: TurnHooks): () => void {
  let last = performance.now();
  let handle = 0;
  const frame = (now: number) => {
    const elapsed = now - last;
    last = now;
    runFrame(h, elapsed);
    h.draw(Math.min(h.clock.carry, 1), now);
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(handle);
}
