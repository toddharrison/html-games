// The frame loop (SPEC 4.3, 17.3): real time is turned into a whole number of fixed sim steps, so the frame
// rate never reaches the sim. Queued commands are applied at the boundary before the frame's steps, even
// when paused (orders can be given while paused). A step that pauses or changes the pace ends the frame's
// stepping, so the next step is taken at the new rate.

import { MAX_STEPS_PER_FRAME } from '../content/tuning.ts';
import { stepsPerSecond } from '../sim/clock.ts';
import type { GameState } from '../sim/state.ts';

/** How many steps a frame holds, and the fraction of a step carried to the next frame. Pure, for tests. */
export function frameSteps(carry: number, elapsedMs: number, perSecond: number, max = MAX_STEPS_PER_FRAME): { steps: number; carry: number } {
  const total = carry + (Math.min(elapsedMs, 250) / 1000) * perSecond;
  const steps = Math.min(Math.floor(total), max);
  // A frame that hits the cap drops the backlog rather than spiralling.
  return { steps, carry: steps === max ? Math.min(total - steps, 1) : total - steps };
}

export interface LoopHooks {
  state(): GameState;
  /** Apply the queued commands. */
  commands(): void;
  step(): void;
  /** Draw; `alpha` is how far the sim is into its next step, 0-1. */
  draw(alpha: number): void;
  /** Steps a second to run at instead of the clock's (the dev panel's extra speeds), or null. */
  rate?(): number | null;
}

/** Start the loop; returns a function that stops it. */
export function startLoop(h: LoopHooks): () => void {
  let carry = 0;
  let last = performance.now();
  let handle = 0;
  const frame = (now: number) => {
    const elapsed = now - last;
    last = now;
    h.commands();
    const s = h.state();
    if (s.clock.paused) {
      carry = 0;
    } else {
      // A dev speed may need more steps a frame than the cap allows (it still drops a backlog).
      const boost = h.rate?.() ?? null;
      const plan = boost ? frameSteps(carry, elapsed, boost, Math.max(MAX_STEPS_PER_FRAME, Math.ceil(boost / 15))) : frameSteps(carry, elapsed, stepsPerSecond(s.clock));
      carry = plan.carry;
      for (let i = 0; i < plan.steps; i++) {
        const pace = s.clock.pace;
        h.step();
        const now = h.state();
        if (now.clock.paused || now.clock.pace !== pace) {
          carry = 0;
          break;
        }
      }
    }
    h.draw(h.state().clock.paused ? 0 : Math.min(carry, 1));
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(handle);
}
