// The fixed-tick frame loop: real time becomes a whole number of fixed sim ticks with the fraction carried, so
// the frame rate never reaches the sim. A frame runs at most a cap of ticks and drops the backlog beyond it (a
// hidden tab doesn't come back as a burst). The renderer draws between the last two ticks by the carried
// fraction. Deadhead's `platform/loop.ts`, with the rate the game's to give each frame.

/** Real milliseconds a frame may count, at most: a longer gap (a stall, a hidden tab) counts as this. */
export const MAX_FRAME_MS = 250;

/** The most ticks one frame runs at `perSecond`: four frames' worth at 60 frames a second, never under 5. */
export function stepCap(perSecond: number): number {
  return Math.max(5, Math.ceil(perSecond / 15));
}

/** How many ticks a frame holds, and the fraction of a tick carried to the next frame. Pure, for tests. */
export function frameSteps(carry: number, elapsedMs: number, perSecond: number, max = stepCap(perSecond)): { steps: number; carry: number } {
  // Paused (a rate of 0): no tick runs whatever is carried, and the fraction is held for the picture.
  if (perSecond <= 0) return { steps: 0, carry };
  const total = carry + (Math.min(elapsedMs, MAX_FRAME_MS) / 1000) * perSecond;
  const steps = Math.min(Math.floor(total), max);
  // Only the fraction of a tick is carried, never a whole one: a frame that hits the cap drops the backlog rather
  // than spiralling, and what is carried can't become a tick on a later frame by itself.
  return { steps, carry: total - Math.floor(total) };
}

export interface LoopHooks {
  /** Ticks a real second this frame: the game's speed, 0 while paused. */
  perSecond(): number;
  /** At the boundary before the frame's ticks: apply what the player queued. Called while paused too. */
  before?(): void;
  /** One tick. Return true to end this frame's ticks there (the rate changed, or the game paused). */
  step(): boolean | void;
  /** Draw. `alpha` is how far the sim is into its next tick (0 to 1); `now` is the frame's time in ms. */
  draw(alpha: number, now: number): void;
}

/**
 * Start the loop on `requestAnimationFrame`; returns a function that stops it. While paused (a rate of 0) the
 * carried fraction is held, so the picture stays where it was rather than jolting back to the last tick.
 */
export function startLoop(h: LoopHooks): () => void {
  let carry = 0;
  let last = performance.now();
  let handle = 0;
  const frame = (now: number) => {
    const elapsed = now - last;
    last = now;
    h.before?.();
    const plan = frameSteps(carry, elapsed, h.perSecond());
    carry = plan.carry;
    for (let i = 0; i < plan.steps; i++) {
      if (h.step() === true) {
        carry = 0;
        break;
      }
    }
    h.draw(Math.min(carry, 1), now);
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(handle);
}
