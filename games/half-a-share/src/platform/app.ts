// The page (M0's shell, until item 12's screen): a run, the turn clock, and the view of the hireling by the flame they
// hold (render/view.ts). Where WebGL2 is missing the page says so and draws nothing else: there is no 2D
// fallback (SPEC 13.7). The turn clock plays the same turns two ways (SPEC 5.2): Tab switches turns and running;
// Space waits a turn in turns and holds the clock running. Keys and clicks are commands, applied when the hireling can
// act: arrows or WASD step (Q, E, Z, C the diagonals), a held direction walks on, `.` waits either way (both listed
// at the foot when a wait would be taken; held, either keeps waiting until something happens), Escape stops an order, X changes hands, a click walks there; the
// flame keys (SPEC 12.6: L, R, V, H, T, G, O, and P to fill, K for the hook) are in ui/hands.ts, with the readout at the
// foot. What happens to a flame, and why an order is refused, is told there too (ui/messages.ts). The party (ui/party.ts):
// F follows them (and its button at the foot); what they say shows over them and in the log. No key answers an
// order: the player acts it out (SPEC 7.4), and the sim judges what they do. The fight (ui/hands.ts): J strikes, I binds
// (and their buttons at the foot); down but awake, a direction (or a click beside them) crawls and `.` lets a turn pass.
// Going up is walking out (no key does it): on either tile of the mouth a fresh press of the way out first only
// tells, and a second goes up (ui/hands.ts `createWayUp`); a held key, a click, a follow, or a wait never does, and
// anything else pressed forgets the first push.
// Running drops to turns when the hireling is hurt, a flame goes out, one of them gives an order, a creature is first
// seen, or anyone falls (each cause a setting, later). When the expedition ends, play stops and the ending screen
// (ui/ending.ts) says what happened, with its two ways on.

import { makeTurnClock, startTurnLoop, switchMode, trackKeys } from '@html-games/core/platform';
import { say } from '../content/text/index.ts';
import { createView } from '../render/view.ts';
import { applyCommand, canAct, canStir, type Command, hirelingBusy, refusal } from '../sim/commands.ts';
import { walkable } from '../sim/deep/level.ts';
import { newGame } from '../sim/newGame.ts';
import type { Event, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { showEnding } from '../ui/ending.ts';
import { commandFor, createWayUp, FIGHT_KEYS, type FightKey, FLAME_KEYS, type FlameKey, showHands } from '../ui/hands.ts';
import { createLog, endsAWait, toldOf } from '../ui/messages.ts';
import { createSpeech, PARTY_KEYS, type PartyKey, showParty } from '../ui/party.ts';

/** Steps tapped ahead of the one being walked that are remembered: more would walk on after the player thinks better. */
const AHEAD = 3;

/** Turns a second while running, at 1× (SPEC 5.2, tuning). */
const PACE = 3;

const DIRS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  KeyQ: [-1, -1], KeyE: [1, -1], KeyZ: [-1, 1], KeyC: [1, 1],
};

export function startApp(root: HTMLElement, seed: string): void {
  const notice = root.querySelector<HTMLElement>('.notice')!;
  const clockText = root.querySelector<HTMLElement>('.clock')!;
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
  window.addEventListener('resize', () => view.fit());
  const handsText = root.querySelector<HTMLElement>('.hands')!;
  const partyText = root.querySelector<HTMLElement>('.party')!;
  const log = createLog(root.querySelector<HTMLElement>('.log')!);
  /** The two pushes at the mouth: whether the first push out has been told. */
  const wayUp = createWayUp();
  /** F or its button: it waits its turn as the flame keys do. */
  const press = (key: PartyKey) => {
    wayUp.forget();
    waiting = [PARTY_KEYS[key]];
  };
  const speech = createSpeech(root, canvas);
  /** A fight key or its button: it waits its turn as the flame keys do. */
  const pressFight = (key: FightKey) => {
    wayUp.forget();
    waiting = [FIGHT_KEYS[key]];
  };
  let ended = false;
  /** Time on the page for how long a line stays, in ms: a script's turns (`advance`) pass at the running pace. */
  let skipped = 0;
  const pageNow = () => performance.now() + skipped;
  const clock = makeTurnClock(PACE, 'turns');
  /** The clock as the foot's keys read it. */
  const clockNow = (): 'turns' | 'running' | 'held' => (clock.paused ? 'held' : clock.mode);
  let footClock = clockNow();
  /** The state changed: the light, and the readouts. */
  const changed = () => {
    view.turned();
    footClock = clockNow();
    showHands(handsText, s, pressFight, footClock);
    showParty(partyText, s, press);
    if (s.end && !ended) {
      ended = true;
      waiting = [];
      showEnding(root, s, (seed) => location.assign(`?seed=${encodeURIComponent(seed)}`));
    }
  };
  /** Tell what these events tell the player; true if running should drop to turns. */
  const tell = (events: readonly Event[]): boolean => {
    speech.heard(s, events, pageNow());
    view.told(events, performance.now());
    const told = toldOf(s, events, view.seenAt);
    for (const line of told.lines) log.tell(line);
    return told.drop;
  };
  const record: Recorded[] = [];
  showHands(handsText, s, pressFight, footClock);
  showParty(partyText, s, press);
  /** Commands given and not yet begun, in order. A step waits behind the others; anything else takes their place. */
  let waiting: Command[] = [];
  const heldDirs: string[] = [];
  /** The wait key held down (Space in turns, or `.`): it keeps waiting, a turn at a time, until let go or stopped. */
  let heldWait: string | null = null;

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
      if (!DIRS[code]) wayUp.forget();
      if (code === 'Tab') {
        e.preventDefault();
        switchMode(clock);
      } else if (code === 'Space') {
        e.preventDefault();
        if (clock.mode === 'turns' && !clock.paused) {
          waiting = [{ c: 'wait' }];
          heldWait = code;
        } else clock.paused = !clock.paused;
      } else if (code === 'Period') {
        waiting = [{ c: 'wait' }];
        heldWait = code;
      } else if (code === 'Escape') {
        waiting = [];
        send({ c: 'stop' });
      } else if (code === 'KeyX') {
        waiting = [{ c: 'swap' }];
      } else if (code in FIGHT_KEYS) {
        pressFight(code as FightKey);
      } else if (code in PARTY_KEYS) {
        press(code as PartyKey);
      } else if ((FLAME_KEYS as readonly string[]).includes(code)) {
        const cmd = commandFor(s, code as FlameKey);
        if (typeof cmd === 'string') log.tell(cmd);
        else waiting = [cmd];
      } else if (DIRS[code]) {
        e.preventDefault();
        if (!heldDirs.includes(code)) heldDirs.push(code);
        const [dx, dy] = DIRS[code]!;
        // On a tile of the mouth, the way out: told first, then up. Held on from here, it is a step off the level, refused.
        const out = wayUp.press(s, dx, dy);
        if (out && 'tell' in out) log.tell(out.tell);
        else if (out) waiting = [out.send];
        else if (waiting.length < AHEAD) waiting.push({ c: 'step', dx, dy });
      }
    },
    up(code) {
      if (code === heldWait) heldWait = null;
      const i = heldDirs.indexOf(code);
      if (i >= 0) heldDirs.splice(i, 1);
    },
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
    const key = clock.paused ? 'core.clock.paused' : clock.mode === 'turns' ? 'core.clock.turns' : clock.speed === 2 ? 'core.clock.running2' : 'core.clock.running';
    clockText.textContent = say(key, { n: s.turn });
    // The clock changed (Tab, Space, or running dropped to turns): the foot's wait keys follow it.
    if (clockNow() !== footClock) {
      footClock = clockNow();
      showHands(handsText, s, pressFight, footClock);
    }
    view.draw(alpha, now);
    speech.show(s, view.placeOf, pageNow());
  };

  startTurnLoop({
    clock,
    busy: () => waiting.length > 0 || heldDirs.length > 0 || heldWait !== null || hirelingBusy(s),
    waiting: () => waiting.length,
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
      const out = tell(s.events);
      // A held wait stops by itself where a walk would, and when an order is given or settled (one done promptly says
      // nothing): it is pressed again to go on waiting.
      if (out || s.party.order !== standing || s.events.some((e) => endsAWait(s, e))) heldWait = null;
      if (out || s.events.some((e) => e.kind === 'hurt' && e.body === s.hireling.body)) {
        // What was asked before the blow (or the dark) isn't walked into after it.
        waiting = [];
        return 'drop';
      }
    },
    draw(alpha, now) {
      draw(alpha, now);
    },
  });

  // For scripts (the tour, screenshots): commands and turns, as the player gives them.
  window.halfShare = {
    state: () => s,
    send,
    advance(n: number, untilFree = false) {
      for (let i = 0; i < n && !s.end && !(untilFree && !hirelingBusy(s)); i++) {
        step(s);
        skipped += 1000 / PACE;
        view.turned();
        tell(s.events);
      }
      changed();
      draw(1, 0);
    },
    still(on: boolean) {
      view.hold(on);
      clock.paused = on;
      changed();
      draw(1, 0);
    },
    seenAt: (x: number, y: number) => view.seenAt(x, y),
    placeOf: (body: number) => view.placeOf(body),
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
      drawn(): { x: number; y: number; viewX: number; viewY: number };
      check(): { checked: number; mismatches: [number, number][] };
    };
  }
}
