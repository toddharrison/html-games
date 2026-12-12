// Harm (SPEC 7.7, 16.1): every body's, 0 to 100, and the state it puts the body in. `hurt` and `heal` are the only
// way anything changes a body's harm, and whatever follows from harm is worked out in them, so no source of harm
// has to know it:
// - Hurt: it wakes a sleeper (SPEC 7.6), and the scientist's station work is broken off (`scientist.at` cleared).
// - Down (90+): it lies where it is (`motion: 'down'`); the driven body's keys and walk are dropped. It rises at 89
//   once 2 game hours pass with no harm (`tickHarm`); a body that was in a fight gets up broken, and runs.
// - Dead (100): it lies where it died and never moves or mends again. The notebook gets a line for every death. The
//   scientist is killed, and the run ends (`GameState.ending`), when body 0 dies, or the body holding the
//   scientist's mind does (either of a swapped pair).
// Mending (`tickHarm`): the scientist's own body 3 a game hour asleep in bed, 1 awake; every other body 5 a game day.
// None while down. What a state does to walking and stations is sim/walk.ts's and sim/scientist.ts's.

import { FIGHTS } from '../content/fights.ts';
import { HARM, MENDING } from '../content/harm.ts';
import type { Body } from './body.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './clock.ts';
import { who, writeLine } from './hook/notebook.ts';
import type { Phrase } from './hook/types.ts';
import type { GameState } from './state.ts';

export type HarmState = 'well' | 'hurt' | 'badly' | 'down' | 'dead';

/** What did the harm: a fall, a blow in a fight, heat or cold past the body's range, or a device. */
export type HarmCause = 'fall' | 'blow' | 'heat' | 'cold' | 'wither' | 'spark' | 'scald';

export function harmState(b: Body): HarmState {
  if (b.harm >= HARM.dead) return 'dead';
  if (b.harm >= HARM.down) return 'down';
  if (b.harm >= HARM.badly) return 'badly';
  if (b.harm >= HARM.hurt) return 'hurt';
  return 'well';
}

/** Down or dead: it lies where it is and does nothing. */
export function lying(b: Body): boolean {
  return b.harm >= HARM.down;
}

/** How a body is named in a line: the applicant by name, any other as the notebook names it. */
export function named(s: GameState, b: Body): Phrase {
  return b.id === 0 ? { key: 'body.who.applicant', slots: { name: s.applicant } } : who(b);
}

/** Add `n` (0 or more) to a body's harm, held to 100, and what follows (see the header). The dead take no more. */
export function hurt(s: GameState, b: Body, n: number, cause: HarmCause): void {
  if (n <= 0 || harmState(b) === 'dead') return;
  const wasDown = lying(b);
  b.harm = Math.min(HARM.dead, b.harm + n);
  b.hurtAt = s.tick;
  const sc = s.scientist;
  if (b.asleep) {
    b.asleep = false;
    b.motion = 'still';
    if (b.id === sc.body) s.clock.asleep = false;
  }
  if (b.id === sc.body) sc.at = null;
  if (!lying(b)) return;
  b.motion = 'down';
  b.fight.broken = false;
  if (b.id === sc.body) {
    sc.drive = null;
    sc.walk = null;
  }
  if (harmState(b) === 'dead') died(s, b, cause);
  else if (!wasDown && (b.id === 0 || b.id === sc.body)) writeLine(s, null, [{ key: 'body.down', slots: { who: named(s, b) } }]);
}

/** A body has died of `cause`: its line, and the run's end if it was the scientist's (see the header). */
function died(s: GameState, b: Body, cause: HarmCause): void {
  const slots: Record<string, Phrase> = { who: named(s, b) };
  const by = b.fight.struckBy === null ? null : s.bodies[b.fight.struckBy]!;
  if (cause === 'blow' && by) slots.by = named(s, by);
  const phrases: Phrase[] = [{ key: `body.dead.${cause}`, slots }];
  // The scientist's own body, or the one holding their mind.
  const killed = b.id === 0 || b.mind === 0;
  if (killed && b.id !== 0) phrases.push({ key: 'body.dead.mind', slots: { name: s.applicant } });
  if (b.id === 0 && b.mind !== 0) phrases.push({ key: 'body.dead.away', slots: { name: s.applicant } });
  writeLine(s, null, phrases);
  if (!killed || s.ending) return;
  s.ending = { kind: 'killed', tick: s.tick };
  s.scientist.drive = null;
  s.scientist.walk = null;
  s.scientist.at = null;
}

/** Take `n` (0 or more) off a body's harm, held to 0. A body down that mends out of it gets up; the dead stay dead. */
export function heal(s: GameState, b: Body, n: number): void {
  if (n <= 0 || harmState(b) === 'dead') return;
  const wasDown = lying(b);
  b.harm = Math.max(0, b.harm - n);
  if (wasDown && !lying(b)) {
    b.motion = 'still';
    // Left alone after a fight, it gets up with its harm and runs (SPEC 16.1).
    if (b.id !== s.scientist.body && b.fight.struckBy !== null) b.fight.broken = true;
  }
  if (b.fight.broken && b.harm < FIGHTS.breakAt * b.nerve) b.fight.broken = false;
}

/** A tick of mending and rising (see the header), on the game clock's hours and fifths of a day. */
export function tickHarm(s: GameState): void {
  const hour = s.tick % TICKS_PER_HOUR === 0;
  const fifth = s.tick % (TICKS_PER_DAY / MENDING.otherPerDay) === 0;
  for (const b of s.bodies) {
    if (b.harm === 0 || harmState(b) === 'dead') continue;
    if (lying(b)) {
      // Counting this tick: a body harmed at tick t is up as the clock reaches t + 600.
      if (s.tick + 1 - (b.hurtAt ?? 0) >= MENDING.downTicks) heal(s, b, b.harm - MENDING.riseAt);
    } else if (b.id === 0) {
      if (hour) heal(s, b, b.asleep ? MENDING.scientistAsleep : MENDING.scientistAwake);
    } else if (fifth) {
      heal(s, b, 1);
    }
  }
}
