// Edge-triggered keys: a press is reported once, not again on the keyboard's auto-repeat; a release when the key
// comes up, and for every key still down when the window loses focus or Command is pressed or let go. Keys typed
// into a form field, and keys pressed with Ctrl or Meta (the browser's and the system's shortcuts), are left
// alone. So a game sends a command on the press and another on the release, and nothing while a key stays held
// (a replay's record stays small).
// Snowline's `platform/input.ts` rules, without its bindings or its commands: those are the game's.

/** Where keys are listened for: the window in a page, a stand-in in a test. */
export type KeyTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export interface KeyHandlers {
  /** A key went down (once per press). `e` is there for `preventDefault`. */
  down(code: string, e: KeyboardEvent): void;
  /** A key that was reported down came up, or the window lost focus with it down. */
  up(code: string): void;
}

export interface Keys {
  /** Is this key (a `KeyboardEvent.code`) down? */
  held(code: string): boolean;
  /** Report every held key as released (a paper opened over the game, say). */
  release(): void;
  /** Stop listening; held keys are released first. */
  dispose(): void;
}

/** Is this event target a place the player types (an input, a text area, a select, editable text)? */
export function inField(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const t = target as { tagName?: unknown; isContentEditable?: unknown };
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable === true;
}

export function trackKeys(target: KeyTarget, on: KeyHandlers): Keys {
  const down = new Set<string>();
  // macOS sends no keyup for a key let go while Command is held, so a held key would stay down for good. When
  // Command goes down or comes up, every held key is reported released. One still physically held stays
  // released (its auto-repeat is not a press) until it is let go and pressed again: stopping is the safe side.
  const isMeta = (e: KeyboardEvent) => e.key === 'Meta' || e.code === 'MetaLeft' || e.code === 'MetaRight';
  const onDown = (ev: Event) => {
    const e = ev as KeyboardEvent;
    if (isMeta(e)) return release();
    if (e.ctrlKey || e.metaKey || inField(e.target)) return;
    if (e.repeat || down.has(e.code)) return;
    down.add(e.code);
    on.down(e.code, e);
  };
  // A key let go is reported whatever else is held with it, so nothing stays down.
  const onUp = (ev: Event) => {
    const e = ev as KeyboardEvent;
    if (isMeta(e)) return release();
    if (!down.delete(e.code)) return;
    on.up(e.code);
  };
  function release(): void {
    const codes = [...down];
    down.clear();
    for (const c of codes) on.up(c);
  }
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', release);
  return {
    held: (code) => down.has(code),
    release,
    dispose() {
      release();
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', release);
    },
  };
}
