// The page (M0's screen, SPEC 12.7): a run, the turn clock, and the view of the hireling by the flame they hold
// (render/view.ts), with the strips over it (ui/screen.ts). Where WebGL2 is missing the page says so and draws nothing
// else: there is no 2D fallback (SPEC 13.7). The turn clock plays the same turns two ways (SPEC 5.2): Tab switches
// turns and running, 1 and 2 set running's pace; Space waits a turn in turns and holds the clock running. Keys and
// clicks are commands, applied when the hireling can act: arrows or WASD step (Q, E, Z, C the diagonals), a held
// direction walks on, `.` waits either way (held, either keeps waiting until something happens), Escape stops an
// order (or, with settings open, only shuts them), X changes hands, a click walks there; the flame keys (SPEC 12.6:
// L, R, V, H, T, G, O, and P to fill, K for the hook), F follows the party, J strikes, I binds. What each key does is
// ui/keys.ts `keyAct`, and every key but the steps has a button beside what it acts on, shown while the sim would take
// it, which presses it and lets it go. What happens is told in the log (ui/messages.ts); what the party says shows over
// them too. No key answers an order: the player acts it out (SPEC 7.4). Down but awake, a direction (or a click beside
// them) crawls and `.` lets a turn pass. Going up is walking out: on either tile of the mouth a fresh press of the way
// out (or its button) first only tells, and a second goes up (ui/hands.ts `createWayUp`); a held key, a click, a
// follow, or a wait never does, and anything else pressed forgets the first push.
// Running drops to turns when the hireling is hurt, one of them gives an order, or a creature is first seen (each a
// setting: ui/settings.ts), and always when a flame goes out or anyone falls. When the expedition ends, play stops and
// the ending screen (ui/ending.ts) says what happened, with its two ways on.

import { makeStore, makeTurnClock, startTurnLoop, switchMode, trackKeys } from '@html-games/core/platform';
import { say } from '../content/text/index.ts';
import { TIME } from '../content/time.ts';
import { createView } from '../render/view.ts';
import { applyCommand, canAct, canStir, type Command, hirelingBusy, refusal } from '../sim/commands.ts';
import { walkable } from '../sim/deep/level.ts';
import { newGame } from '../sim/newGame.ts';
import type { Event, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { showEnding } from '../ui/ending.ts';
import { createWayUp } from '../ui/hands.ts';
import { type ClockNow, DIRS, keyAct } from '../ui/keys.ts';
import { createLog, type Drop, endsAWait, toldOf } from '../ui/messages.ts';
import { createSpeech } from '../ui/party.ts';
import { createPictures } from '../ui/pictures.ts';
import { createScreen } from '../ui/screen.ts';
import { createSettings, dropsFor, lessMotion, readSettings } from '../ui/settings.ts';

/** Steps tapped ahead of the one being walked that are remembered: more would walk on after the player thinks better. */
const AHEAD = 3;

/** The time the strips are drawn at while a script holds the page (`still`): the view's own held time (render/view.ts). */
const HELD_AT = 4000;

export function startApp(root: HTMLElement, seed: string): void {
  const notice = root.querySelector<HTMLElement>('.notice')!;
  notice.textContent = say('core.noticeShort');
  notice.title = say('core.notice');

  const s: GameState = newGame({ seed });
  const canvas = root.querySelector<HTMLCanvasElement>('canvas.view')!;
  const view = createView(canvas, s);
  if (!view) {
    canvas.hidden = true;
    const refusal = root.querySelector<HTMLElement>('.refusal')!;
    refusal.textContent = say('core.noLight');
    refusal.hidden = false;
    return;
  }
  // Settings, kept for the next visit; `?overhead=` still sets the overhead's (ui/settings.ts).
  const store = makeStore('half-a-share');
  const settings = readSettings(store, new URLSearchParams(location.search).get('overhead'));
  const system = window.matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => lessMotion(settings, system.matches);
  const apply = () => view.look(settings.overhead, calm());
  system.addEventListener('change', apply);
  const box = createSettings(root, store, settings, apply);
  const log = createLog(root.querySelector<HTMLElement>('.log')!);
  /** The two pushes at the mouth: whether the first push out has been told. */
  const wayUp = createWayUp();
  const speech = createSpeech(root, canvas);
  // What paints the bearer and the faces, the faces by the light the view last drew with.
  const pictures = createPictures(s, view);
  let ended = false;
  /** A script holds the page still for a picture (`still`): not the clock's pause, which Space gives a player too. */
  let held = false;
  /** Time on the page for how long a line stays, in ms: a script's turns (`advance`) pass at the running pace. */
  let skipped = 0;
  const pageNow = () => performance.now() + skipped;
  const clock = makeTurnClock(TIME.running, 'turns');
  /** Running's pace, 1× or 2× (keys 1 and 2): the clock goes at it only while running. */
  let pace: 1 | 2 = 1;
  /** The clock as the keys and buttons read it. */
  const clockNow = (): ClockNow => ({ mode: clock.mode, held: clock.paused, pace });
  let shownClock = JSON.stringify(clockNow());
  /** Commands given and not yet begun, in order. A step waits behind the others; anything else takes their place. */
  let waiting: Command[] = [];
  const heldDirs: string[] = [];
  /** The wait key held down (Space in turns, or `.`): it keeps waiting, a turn at a time, until let go or stopped. */
  let heldWait: string | null = null;

  /** A key pressed fresh, or its button: what it does (ui/keys.ts). Escape with settings open only shuts them. */
  const keyDown = (code: string) => {
    if (code === 'Escape' && box.open()) return box.shut();
    const act = keyAct(s, code, clockNow(), wayUp);
    if (!act) return;
    if ('clock' in act) {
      if (act.clock === 'switch') switchMode(clock);
      else clock.paused = !clock.paused;
    } else if ('pace' in act) pace = act.pace;
    else if ('tell' in act) log.tell(act.tell);
    else if ('now' in act) {
      waiting = [];
      send(act.now);
    } else if ('step' in act) {
      if (waiting.length < AHEAD) waiting.push(act.step);
    } else {
      waiting = [act.give];
      if (act.held) heldWait = code;
    }
    showScreen();
  };
  const keyUp = (code: string) => {
    if (code === heldWait) heldWait = null;
    const i = heldDirs.indexOf(code);
    if (i >= 0) heldDirs.splice(i, 1);
  };
  const screen = createScreen(root, canvas, s, pictures, (code) => {
    // A button is its key pressed and let go: it never stays held.
    keyDown(code);
    keyUp(code);
  }, () => box.toggle());
  const showScreen = () => {
    shownClock = JSON.stringify(clockNow());
    screen.show(s, clockNow());
  };
  const fit = () => {
    view.fit();
    view.keepAt(screen.fit());
    showScreen();
  };
  window.addEventListener('resize', fit);
  apply();
  fit();
  /** The state changed: the light, the strips, the pictures. */
  const changed = () => {
    view.turned();
    pictures.changed();
    showScreen();
    if (s.end && !ended) {
      ended = true;
      waiting = [];
      box.shut();
      showEnding(root, s, (seed) => location.assign(`?seed=${encodeURIComponent(seed)}`));
    }
  };
  /** Tell what these events tell the player; why running should drop to turns for them, if it should. */
  const tell = (events: readonly Event[]): Drop[] => {
    speech.heard(s, events, pageNow());
    view.told(events, performance.now());
    const told = toldOf(s, events, view.seenAt);
    for (const line of told.lines) log.tell(line);
    return told.drop;
  };
  const record: Recorded[] = [];

  /** The step a held direction asks for, or null. */
  const heldStep = (): Command | null => {
    const code = heldDirs[heldDirs.length - 1];
    return code ? { c: 'step', dx: DIRS[code]![0], dy: DIRS[code]![1] } : null;
  };

  /** Apply a command now if the hireling can take it; recorded if taken. */
  const send = (cmd: Command): boolean => {
    const before = s.events.length;
    if (!applyCommand(s, cmd)) return false;
    if (cmd.c !== 'wait') record.push({ at: s.turn, cmd });
    changed();
    tell(s.events.slice(before));
    return true;
  };

  trackKeys(window, {
    down(code, e) {
      if (code === 'Tab' || code === 'Space' || DIRS[code]) e.preventDefault();
      if (DIRS[code] && !heldDirs.includes(code)) heldDirs.push(code);
      keyDown(code);
    },
    up: keyUp,
  });
  canvas.addEventListener('click', (e) => {
    wayUp.forget();
    const r = canvas.getBoundingClientRect();
    const to = view.tileAt(e.clientX - r.left, e.clientY - r.top);
    // Down but awake, a click beside them is a crawl there; any further, nothing.
    if (canStir(s)) {
      const me = s.bodies[s.hireling.body]!;
      const dx = to.x - me.x;
      const dy = to.y - me.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) === 1) waiting = [{ c: 'crawl', dx, dy }];
      return;
    }
    // A click on rock they can see is no order; one into the dark is theirs to try.
    if (view.seenAt(to.x, to.y) && !walkable(s.level, to.y * s.level.w + to.x)) return;
    waiting = [{ c: 'goto', ...to }];
  });

  const draw = (alpha: number, now: number) => {
    // The clock changed (Tab, Space, 1, 2, or running dropped to turns): its buttons and the figure's wait follow it.
    if (JSON.stringify(clockNow()) !== shownClock) showScreen();
    // Held for a script's picture, a frame is the same however long it is held: the last turn drawn whole, the strips at
    // one time, and a spoken line shown by its turns alone, as a player sees it once they have paused past its seconds.
    view.draw(held ? 1 : alpha, now);
    screen.draw(s, clockNow(), held ? HELD_AT : now, calm());
    speech.show(s, view.placeOf, held ? Infinity : pageNow(), screen.boxes());
  };

  startTurnLoop({
    clock,
    busy: () => waiting.length > 0 || heldDirs.length > 0 || heldWait !== null || hirelingBusy(s),
    waiting: () => waiting.length,
    before() {
      // Running's pace is running's: an order playing out in turns goes at the turns' own.
      clock.speed = clock.mode === 'running' ? pace : 1;
    },
    turn() {
      // Ended: nothing more is taken, and no turn passes.
      if (s.end) return 'none';
      // A direction still held when the last step is done walks on; asked any sooner, a tap would walk twice. A wait
      // key held the same.
      const asked = waiting[0] ?? heldStep() ?? (heldWait ? { c: 'wait' } : null);
      const down = canStir(s);
      if (asked && (canAct(s) || down)) {
        waiting.shift();
        // Down but awake, a step is a crawl; a wait only lets the turn pass (the sim takes no wait from someone lying down).
        const cmd: Command = down && asked.c === 'step' ? { c: 'crawl', dx: asked.dx, dy: asked.dy } : asked;
        // Refused, it costs nothing: in turns, the world doesn't move on. An order says why (a step into rock shows it).
        if (!(down && cmd.c === 'wait') && !send(cmd)) {
          const why = cmd.c === 'step' || cmd.c === 'crawl' ? null : refusal(s, cmd);
          if (why) log.tell(why);
          if (clock.mode === 'turns' && !hirelingBusy(s)) return 'none';
        }
        if (s.end) return 'drop';
      }
      const standing = s.party.order;
      step(s);
      changed();
      const causes: (Drop | 'hurt')[] = tell(s.events);
      if (s.events.some((e) => e.kind === 'hurt' && e.body === s.hireling.body)) causes.push('hurt');
      // A held wait stops by itself where a walk would, and when an order is given or settled (one done promptly says
      // nothing): it is pressed again to go on waiting. Whatever the settings, as a walk does.
      if (causes.length || s.party.order !== standing || s.events.some((e) => endsAWait(s, e))) heldWait = null;
      if (causes.length) {
        // What was asked before the blow (or the dark) isn't walked into after it, whether or not running drops for it.
        waiting = [];
        if (dropsFor(settings, causes)) return 'drop';
      }
    },
    draw,
  });

  // For scripts (the tour, screenshots): commands and turns, as the player gives them.
  window.halfShare = {
    state: () => s,
    send,
    advance(n: number, untilFree = false) {
      for (let i = 0; i < n && !s.end && !(untilFree && !hirelingBusy(s)); i++) {
        step(s);
        skipped += 1000 / TIME.running;
        view.turned();
        tell(s.events);
      }
      changed();
      draw(1, 0);
    },
    still(on: boolean) {
      held = on;
      view.hold(on);
      clock.paused = on;
      changed();
      draw(1, 0);
    },
    seenAt: (x: number, y: number) => view.seenAt(x, y),
    placeOf: (body: number) => view.placeOf(body),
    pointAt(x: number, y: number) {
      const p = view.pointOf(x, y);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    },
    drawn: () => view.drawn(),
    check: () => view.check(),
  };
}

declare global {
  interface Window {
    halfShare?: {
      state(): GameState;
      send(cmd: Command): boolean;
      /** Play turns; `untilFree`, stop early once the hireling has nothing under way. */
      advance(turns: number, untilFree?: boolean): void;
      still(on: boolean): void;
      seenAt(x: number, y: number): boolean;
      /** Over a body's head as last drawn (page pixels from the canvas's corner), or null if it wasn't drawn. */
      placeOf(body: number): { x: number; y: number } | null;
      /** The middle of a tile as last drawn, in the window's pixels (for a script's clicks). */
      pointAt(x: number, y: number): { x: number; y: number };
      drawn(): { x: number; y: number; viewX: number; viewY: number };
      check(): { checked: number; mismatches: [number, number][] };
    };
  }
}
