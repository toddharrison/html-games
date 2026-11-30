// Banter (SPEC 12.6, 9.6): the crew talk on the deck, in speech bubbles and the log. A line is data
// (content/banter.ts): a situation, who may say it (a trait, a trade, a mood), and its text with slots.
// Lines are picked on the `banter` stream, and nothing in the sim reads what was said.

import { BANTER_LINES, type BanterLine, type Situation } from '../content/banter.ts';
import { BANTER } from '../content/crew.ts';
import { HOUR } from '../content/tuning.ts';
import { asleep, fatigueOf } from './body.ts';
import { crewOf, traitPercent } from './crew.ts';
import type { Plan } from './deck.ts';
import { addLog } from './log.ts';
import { nextInt } from './rng.ts';
import type { GameState, Person } from './state.ts';

/** A line said aloud: a bubble on the deck and a line in the log (SPEC 12.6). */
export function say(s: GameState, p: Person, key: string, slots: Record<string, string | number>): void {
  s.said.push({ who: p.id, key, slots, tick: s.tick });
  if (s.said.length > BANTER.said) s.said.splice(0, s.said.length - BANTER.said);
  addLog(s, 'log.said', { person: `#p${p.note}`, line: `@${key}`, ...slots });
}

function maySay(p: Person, l: BanterLine, slots: Record<string, string | number>): boolean {
  const c = p.crew!;
  const w = l.who ?? {};
  if (w.trait && !c.traits.includes(w.trait)) return false;
  if (w.trade && c.trade !== w.trade) return false;
  if (w.moodBelow !== undefined && c.mood >= w.moodBelow) return false;
  if (w.moodAbove !== undefined && c.mood <= w.moodAbove) return false;
  if (w.tired && fatigueOf(p) < 70) return false;
  if (l.good && slots.good !== `@good.${l.good}`) return false;
  return true;
}

/**
 * Someone says something about `situation`, if anyone awake has a line for it. The speaker is drawn by how
 * talkative they are; `who` asks a particular person. Rolls only the banter stream.
 */
export function banter(s: GameState, plan: Plan, situation: Situation, slots: Record<string, string | number> = {}, who = -1): void {
  const lines = BANTER_LINES.filter((l) => l.when === situation);
  const people = crewOf(s).filter((p) => (who < 0 || p.id === who) && !asleep(plan, p) && lines.some((l) => maySay(p, l, slots)));
  if (!people.length) return;
  const r = s.rng.banter;
  const weights = people.map((p) => Math.max(1, traitPercent(p.crew!.traits, 'talk')));
  let roll = nextInt(r, weights.reduce((a, b) => a + b, 0));
  const p = people[Math.max(0, weights.findIndex((w) => (roll -= w) < 0))]!;
  // The line most their own: a trait's or a trade's before anyone's.
  const theirs = lines.filter((l) => maySay(p, l, slots));
  const own = theirs.filter((l) => l.who && (l.who.trait || l.who.trade || l.who.tired || l.who.moodBelow !== undefined || l.who.moodAbove !== undefined));
  const pool = own.length && nextInt(r, 3) > 0 ? own : theirs;
  const l = pool[nextInt(r, pool.length)]!;
  say(s, p, `banter.${l.id}`, slots);
}

/** Every few hours of lapse under way, a quiet line, maybe (SPEC 12.6). */
export function banterStep(s: GameState, plan: Plan, dt: number): void {
  if (!s.flight || s.flight.stage !== 'way' || s.clock.pace !== 'lapse' || !crewOf(s).length) return;
  const every = BANTER.everyHours * HOUR;
  if (Math.floor((s.time + dt) / every) === Math.floor(s.time / every)) return;
  if (nextInt(s.rng.banter, 100) >= BANTER.quiet) return;
  const tired = crewOf(s).some((p) => fatigueOf(p) >= 70 && !asleep(plan, p));
  banter(s, plan, tired && nextInt(s.rng.banter, 2) === 0 ? 'tired' : 'quiet');
}
