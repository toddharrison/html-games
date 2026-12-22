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

/** What starts a page's sound: Phaser's unlock listens for these, so a follower started on them starts in the same event as its leader. */
const GESTURES = ['touchstart', 'touchend', 'mousedown', 'mouseup', 'keydown'] as const;

/** How long a follower may take to run once its leader does before it is said not to start (ms). */
const FOLLOW_GRACE = 2000;

export interface FollowOptions {
  /** Where the page's first click, touch, or key is heard (the document unless given). */
  doc?: EventTarget;
  /** Told once if the follower won't start: its start is refused, or it isn't running `grace` ms after the leader is. */
  onStuck?: () => void;
  /** Ms; `FOLLOW_GRACE` unless given. */
  grace?: number;
}

/**
 * Keeps a second live context doing what the first is doing, for a game whose sound stands on more than one (its music
 * on a thread of its own): running while the leader runs, suspended while it is suspended or interrupted (a hidden
 * tab, a lost focus, a phone call), closed when it closes. What starts and stops the leader (Phaser's unlock and its
 * pause on blur, `quietWhenHidden`) then starts and stops both. A follower that stops by itself while the leader runs
 * is started again.
 *
 * Until the follower has first run, it is also started inside the page's first click, touch, or key, as the leader
 * is: Safari lets a context start only inside one, Chrome and Firefox once the page has had one. Where the leader is
 * still stopped a grace after that, the follower is stopped again. Returns a function that stops the following; it
 * stops by itself once either is closed.
 */
export function follow(leader: AudioContext, follower: AudioContext, o: FollowOptions = {}): () => void {
  const doc = o.doc ?? document;
  const grace = o.grace ?? FOLLOW_GRACE;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let told = false;
  let hearing = false;
  const stuck = () => {
    if (told || follower.state === 'closed') return;
    told = true;
    o.onStuck?.();
  };
  const start = () => {
    follower.resume().catch(stuck);
    // A grace later, whatever still disagrees is put right, and a follower that won't start is told.
    timer ??= setTimeout(() => {
      timer = null;
      if (leader.state === 'running' && follower.state !== 'running') stuck();
      else if (leader.state !== 'running' && follower.state === 'running') void follower.suspend();
    }, grace);
  };
  const led = () => {
    if (leader.state === 'closed') {
      stop();
      void follower.close();
    } else if (leader.state === 'running') {
      if (follower.state !== 'running') start();
    } else if (follower.state === 'running') void follower.suspend();
  };
  const followed = () => {
    if (follower.state === 'closed') return stop();
    if (follower.state === 'running') deaf();
    else if (leader.state === 'running') start();
  };
  const gesture = () => {
    if (follower.state !== 'running' && leader.state !== 'closed') start();
  };
  const deaf = () => {
    if (!hearing) return;
    hearing = false;
    for (const type of GESTURES) doc.removeEventListener(type, gesture, true);
  };
  const stop = () => {
    leader.removeEventListener('statechange', led);
    follower.removeEventListener('statechange', followed);
    deaf();
    if (timer) clearTimeout(timer);
    timer = null;
  };
  leader.addEventListener('statechange', led);
  follower.addEventListener('statechange', followed);
  if (follower.state !== 'running') {
    hearing = true;
    for (const type of GESTURES) doc.addEventListener(type, gesture, true);
  }
  if (follower.state === 'closed') stop();
  else led();
  return stop;
}
