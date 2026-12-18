// The page's keys and their buttons (SPEC 12.6, 12.7): one way in for each. `keyAct` is what a key does now (the same
// for its button, which presses it and lets it go); `keysShown` is which buttons show, each saying its key and set
// beside what it acts on, shown only while the sim would take it (as the old keys line listed them). Both are plain
// functions of the state and the clock, for tests; ui/screen.ts lays the buttons out and the page (platform/app.ts)
// does what `keyAct` says.
//   Beside the hands: the flame keys, each by the hand (or the hook) its command acts on; X with the right hand.
//   Beside the figure: J, I, the way up (on a tile of the mouth), the wait, and Escape (while an order is under way).
//   With the party: F. With the clock: Tab, 1 and 2 (dim in turns), and Space's hold and go on while running.
// The eight step keys have no buttons: a click on the view walks, and down but awake a click beside them crawls.

import { say } from '../content/text/index.ts';
import { ITEMS } from '../content/items.ts';
import { freeHand } from '../sim/body.ts';
import { canStir, type Command, refusal } from '../sim/commands.ts';
import { hirelingBody } from '../sim/hireling.ts';
import type { GameState } from '../sim/state.ts';
import { commandFor, createWayUp, FIGHT_KEYS, FLAME_KEYS, type FlameKey, labelOf, wayOut } from './hands.ts';
import type { Told } from './messages.ts';
import { PARTY_KEYS } from './party.ts';

/** The step keys: arrows or WASD, and Q, E, Z, C the diagonals. */
export const DIRS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  KeyQ: [-1, -1], KeyE: [1, -1], KeyZ: [-1, 1], KeyC: [1, 1],
};

/** The clock as the keys read it: turns or running, held (Space, running), and running's pace (1 and 2). */
export interface ClockNow {
  mode: 'turns' | 'running';
  held: boolean;
  pace: 1 | 2;
}

/**
 * What a key does now:
 * - `give`: a command that waits its turn, in place of whatever waited (`held`: kept on while the key is held down);
 * - `step`: a step, queued behind the steps already waiting;
 * - `now`: given at once, with nothing left waiting (Escape's stop);
 * - `tell`: nothing for it to act on, or the first push out at the mouth: a line for the log, and nothing changes;
 * - `clock`: switch turns and running, or hold the clock running and let it go on;
 * - `pace`: running's pace, 1× or 2×.
 */
export type KeyAct =
  | { give: Command; held?: true }
  | { step: Command }
  | { now: Command }
  | { tell: Told }
  | { clock: 'switch' | 'hold' }
  | { pace: 1 | 2 };

/**
 * What a key does now, pressed fresh (a key down: a key held on gives no more). Anything but a step forgets the first
 * push out at the mouth; a step that is the way out there is told first and goes up the second time (`wayUp`). Null:
 * the key does nothing.
 */
export function keyAct(s: GameState, code: string, clock: ClockNow, wayUp: ReturnType<typeof createWayUp>): KeyAct | null {
  const dir = DIRS[code];
  if (!dir) wayUp.forget();
  if (code === 'Tab') return { clock: 'switch' };
  if (code === 'Space') return clock.mode === 'turns' && !clock.held ? { give: { c: 'wait' }, held: true } : { clock: 'hold' };
  if (code === 'Period') return { give: { c: 'wait' }, held: true };
  if (code === 'Escape') return { now: { c: 'stop' } };
  if (code === 'Digit1' || code === 'Digit2') return { pace: code === 'Digit1' ? 1 : 2 };
  if (code === 'KeyX') return { give: { c: 'swap' } };
  if (code in FIGHT_KEYS) return { give: FIGHT_KEYS[code as keyof typeof FIGHT_KEYS] };
  if (code in PARTY_KEYS) return { give: PARTY_KEYS[code as keyof typeof PARTY_KEYS] };
  if ((FLAME_KEYS as readonly string[]).includes(code)) {
    const cmd = commandFor(s, code as FlameKey);
    return typeof cmd === 'string' ? { tell: cmd } : { give: cmd };
  }
  if (!dir) return null;
  // On a tile of the mouth, the way out: told first, then up. Held on from there, it is a step off the level, refused.
  const out = wayUp.press(s, dir[0], dir[1]);
  if (out && 'tell' in out) return { tell: out.tell };
  if (out) return { give: out.send };
  return { step: { c: 'step', dx: dir[0], dy: dir[1] } };
}

/** Where a button sits: by a hand, the hook, the figure, the party, or the clock. */
export type Spot = 'left' | 'right' | 'hook' | 'figure' | 'party' | 'clock';

/** A button: its key, its label (starting with the key), where it sits; `dim`, it does nothing now (1 and 2 in turns); `on`, the pace chosen. */
export interface Shown {
  code: string;
  label: string;
  at: Spot;
  dim?: boolean;
  on?: boolean;
}

/**
 * The hand a flame command acts on, or the hook; one with nothing in hand to act on (L, a take, putting out one on the
 * floor) by the hand the sim would fill (`freeHand`), else the right.
 */
function spotOf(s: GameState, cmd: Command): Spot {
  const b = hirelingBody(s);
  const hand = (h: 0 | 1 | null): Spot => (h === 0 ? 'left' : 'right');
  if (cmd.c === 'drop') return hand(cmd.hand);
  if (cmd.c === 'unhang') return 'hook';
  if (!('item' in cmd)) return hand(freeHand(s, b, 0));
  const it = s.items[cmd.item]!;
  if (it.at.on === 'hook') return 'hook';
  if (it.at.on === 'hand') return hand(it.at.hand);
  return hand(freeHand(s, b, ITEMS[it.kind].weight));
}

/** The way out from where the hireling stands, as the arrow key that takes it, if they are on a tile of the mouth. */
const OUT_KEYS = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] } as const;

/**
 * The buttons that show now, in order, each for a key the sim (or the clock) would take now; nothing once the
 * expedition has ended.
 */
export function keysShown(s: GameState, clock: ClockNow): Shown[] {
  if (s.end) return [];
  const out: Shown[] = [];
  const taken = (cmd: Command) => refusal(s, cmd) === null;
  // By the hands and the hook: each flame key, beside what it acts on; then X.
  for (const key of FLAME_KEYS) {
    const cmd = commandFor(s, key);
    if (typeof cmd !== 'string' && taken(cmd)) out.push({ code: key, label: say(labelOf(cmd)), at: spotOf(s, cmd) });
  }
  if (taken({ c: 'swap' })) out.push({ code: 'KeyX', label: say('hands.do.swap'), at: 'right' });
  // By the figure: the fight's keys, the way up, the wait, and Escape.
  for (const [code, cmd] of Object.entries(FIGHT_KEYS)) if (taken(cmd)) out.push({ code, label: say(`hands.do.${cmd.c}`), at: 'figure' });
  if (taken({ c: 'leave' })) {
    const way = Object.entries(OUT_KEYS).find(([, [dx, dy]]) => wayOut(s, dx, dy));
    if (way) out.push({ code: way[0], label: say(canStir(s) ? 'hands.do.out.crawl' : 'hands.do.out'), at: 'figure' });
  }
  const turns = clock.mode === 'turns' && !clock.held;
  if (taken({ c: 'wait' }) || canStir(s)) out.push({ code: 'Period', label: say(turns ? 'hands.do.wait.turns' : 'hands.do.wait'), at: 'figure' });
  if (taken({ c: 'stop' })) out.push({ code: 'Escape', label: say('screen.key.stop'), at: 'figure' });
  // With the party.
  for (const [code, cmd] of Object.entries(PARTY_KEYS)) if (taken(cmd)) out.push({ code, label: say('party.answer.followParty'), at: 'party' });
  // With the clock.
  out.push({ code: 'Tab', label: say(clock.mode === 'turns' ? 'screen.key.running' : 'screen.key.turns'), at: 'clock' });
  for (const pace of [1, 2] as const) out.push({ code: `Digit${pace}`, label: say(`screen.key.pace.${pace}`), at: 'clock', dim: clock.mode === 'turns', on: clock.pace === pace });
  if (!turns) out.push({ code: 'Space', label: say(clock.held ? 'hands.do.go' : 'hands.do.hold'), at: 'clock' });
  return out;
}
