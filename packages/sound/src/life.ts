// A live audio context's life: when it should be running at all.

/**
 * Stops the sound while the page is hidden and starts it again when it's seen. A running context costs
 * what its graph costs whether or not anyone is listening, and a hidden page's game has stopped (the
 * browser gives it no frames): without this the last moment's wind blows on in a background tab.
 * It only starts again what it stopped itself. Returns a function that stops the watching.
 * (Phaser does this for its own context: use this where a game makes its own.)
 */
export function quietWhenHidden(ctx: AudioContext, doc: Document = document): () => void {
  let stopped = false;
  const check = () => {
    if (ctx.state === 'closed') return;
    if (doc.hidden) {
      if (ctx.state !== 'running') return;
      stopped = true;
      void ctx.suspend();
    } else if (stopped) {
      stopped = false;
      void ctx.resume();
    }
  };
  doc.addEventListener('visibilitychange', check);
  check();
  return () => doc.removeEventListener('visibilitychange', check);
}
