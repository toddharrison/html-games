// Mood, loyalty, and bonds (SPEC 12.3), a step each day. Mood is drawn quickly toward what its causes add up
// to: pay, meals, sleep, shore leave, crowding, friends and friction, their temperament, their want in sight.
// Loyalty moves slowly: time aboard, wages paid (payday, sim/wages.ts), talks, the want. Bonds grow from
// watches stood together and temperaments that fit or clash. The loyal/not table decides who leaves at the
// next port: a bad mood without loyalty, wages long unpaid, or a want come true.

import { BOND, MOOD, WANTS } from '../content/crew.ts';
import { DAY } from '../content/tuning.ts';
import { fatigueOf } from './body.ts';
import { asleep } from './body.ts';
import { bondOf, crewOf, temperFit, traitPoints, wantMet } from './crew.ts';
import { shipClass } from './course.ts';
import { addLog } from './log.ts';
import { getPlan } from './plans.ts';
import { HUNGER } from '../content/upkeep.ts';
import { staleAir } from './upkeep.ts';
import type { GameState, Person } from './state.ts';

/** Where a person's mood is being drawn to today, and why (the parts, for the articles' words). */
function moodTarget(s: GameState, p: Person): number {
  const c = p.crew!;
  const plan = getPlan(s.ship.plan);
  let t = MOOD.base + traitPoints(c.traits, 'mood');
  if (s.ship.docked !== null) t += MOOD.shore + traitPoints(c.traits, 'shore');
  else if (s.stove >= 0 && s.time - s.stove <= DAY) t += MOOD.hotMeal + traitPoints(c.traits, 'meals');
  else t += MOOD.coldMeal;
  if (fatigueOf(p) >= 70) t += MOOD.tired;
  if (c.owed > 0 && c.missed > 0) t += MOOD.owed - traitPoints(c.traits, 'unpaid');
  if (s.people.length + s.contracts.filter((j) => j.kind === 'fare').length >= shipClass(s).berths) t += MOOD.crowded - traitPoints(c.traits, 'crowd');
  let friends = 0;
  let foes = 0;
  for (const q of crewOf(s)) {
    if (q.id === p.id) continue;
    const b = bondOf(s, p.id, q.id);
    if (b >= BOND.friend) friends++;
    if (b <= BOND.friction) foes++;
  }
  t += MOOD.friend * Math.min(2, friends) + MOOD.friction * Math.min(2, foes);
  const w = WANTS[c.want.id];
  if ((w.content === 'atPlace' && s.ship.docked === c.want.place) || (w.content === 'saved' && c.saved * 4 >= c.want.sum * 3)) t += MOOD.want;
  void plan;
  return Math.max(0, Math.min(100, t));
}

/** The day's step for everyone aboard. */
export function crewDay(s: GameState): void {
  const crew = crewOf(s);
  if (!crew.length) return;
  const plan = getPlan(s.ship.plan);
  // Who has decided to go (SPEC 12.3's table), on how they have felt until today: they leave at the next port, saying why.
  for (const p of crew) {
    const c = p.crew!;
    if (c.leaving) continue;
    const why = wantMet(s, p) && c.loyalty < 80 ? 'quit.content'
      : c.mood <= MOOD.quit && c.loyalty < MOOD.loyal ? 'quit.mood'
        : c.missed >= 2 && c.loyalty < MOOD.loyal ? 'quit.unpaid' : '';
    if (!why) continue;
    c.leaving = why;
    addLog(s, 'log.willQuit', { person: `#p${p.note}`, why: `@${why}` });
  }
  for (const p of crew) {
    const c = p.crew!;
    const gap = moodTarget(s, p) - c.mood;
    const move = gap === 0 ? 0 : Math.sign(gap) * Math.max(1, Math.floor((Math.abs(gap) * MOOD.pull) / 100));
    c.mood = Math.max(0, Math.min(100, c.mood + move));
    // Out of rations the mood falls fast; stale air wears on them (SPEC 8.7, 8.3).
    if (s.hungry >= 0) c.mood = Math.max(0, c.mood - HUNGER.mood);
    if (s.flight && staleAir(s)) c.mood = Math.max(0, c.mood - HUNGER.stale);
    const days = Math.floor((s.time - c.hired) / DAY);
    if (days > 0 && days % 30 === 0) c.loyalty = Math.max(0, Math.min(100, c.loyalty + MOOD.monthAboard + traitPoints(c.traits, 'loyalty')));
    if (s.ship.docked !== null) c.ashore++;
    const sys = s.sector.places[s.ship.docked ?? -1]?.system;
    if (sys !== undefined && !c.seen.includes(sys)) c.seen.push(sys);
  }
  // Bonds: temperaments that fit or clash, and a watch stood together (both up at once, under way).
  for (const b of s.bonds) {
    const pa = crew.find((p) => p.id === b.a);
    const pb = crew.find((p) => p.id === b.b);
    if (!pa || !pb) continue;
    const fit = temperFit(pa.crew!.traits, pb.crew!.traits);
    let d = fit < 0 ? BOND.clash : fit > 0 ? BOND.shared : 0;
    if (s.flight && !asleep(plan, pa) && !asleep(plan, pb)) d += BOND.watch;
    b.n = Math.max(-100, Math.min(100, b.n + d));
  }
}

/** The mood and loyalty as words for the articles (SPEC 12.3): never numbers. */
export function moodWord(n: number): string {
  return n >= 75 ? 'cheerful' : n >= 55 ? 'content' : n >= 35 ? 'fedUp' : n >= 20 ? 'sour' : 'wretched';
}
export function loyaltyWord(n: number): string {
  return n >= 80 ? 'devoted' : n >= MOOD.loyal ? 'loyal' : n >= 40 ? 'onTrial' : n >= 20 ? 'doubtful' : 'disloyal';
}
