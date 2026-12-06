// Talks (SPEC 12.3, 10.3): the captain and a crew member sit down at the mess table. A talk tells the
// captain something hidden about them and raises their loyalty. Asked for on the deck, both walk there and sit
// (a bar over them fills as they talk); then the talk slip comes (an event, SPEC 14.1) saying what was said, with
// what else she might bring up before they get up: waiting for their wages, other terms, a raise. Planned in the watch bill, it is had quietly in lapse and logged.

import { crewRumour } from './rumours.ts';
import { tellStory } from './stories.ts';
import { chance } from './rng.ts';
import { TALK_STORY } from '../content/living.ts';
import { MOOD, TALK } from '../content/crew.ts';
import { DAY } from '../content/tuning.ts';
import { asleep } from './body.ts';
import { personById } from './crew.ts';
import { fixture, type Plan } from './deck.ts';
import { eventById, fire } from './events.ts';
import { addLog } from './log.ts';
import { CAPTAIN } from './newGame.ts';
import { blockTask } from './planner.ts';
import type { GameState, Person } from './state.ts';
import { giveTask } from './tasks.ts';
import { stepLength } from './clock.ts';

/** The next thing the captain doesn't know about them, in the order it comes out: a second trait, their lines, their want, their past. */
export function nextHidden(p: Person): string | null {
  const c = p.crew!;
  if (c.traits.length > 1 && !c.known.includes('trait2')) return 'trait2';
  if (c.traits.length > 2 && !c.known.includes('trait3')) return 'trait3';
  if (c.lines.length && !c.known.includes('lines')) return 'lines';
  if (!c.known.includes('want')) return 'want';
  if (!c.known.includes('past')) return 'past';
  return null;
}

/**
 * Will they say more yet (SPEC 12.3)? People open up in their own time: not in their first days aboard, and after
 * each thing told they need a while before the next, longer each time, a third sooner once they are loyal.
 */
export function readyToTell(s: GameState, p: Person): boolean {
  const c = p.crew!;
  const need = (days: number) => (c.loyalty >= TALK.warm ? Math.ceil((days * 2) / 3) : days) * DAY;
  if (s.time - c.hired < need(TALK.aboardDays)) return false;
  const told = c.known.filter((k) => k !== 'trait1').length;
  const rest = TALK.restDays[Math.min(Math.max(0, told - 1), TALK.restDays.length - 1)]!;
  return c.opened < 0 || s.time - c.opened >= need(rest);
}

/** What a talk now would tell: the next hidden part, `'notYet'` when there is more but they aren't ready, or null (nothing left). */
export function telling(s: GameState, p: Person): string | null {
  const part = nextHidden(p);
  return part && !readyToTell(s, p) ? 'notYet' : part;
}

/** The text key telling a hidden part, and its slots. */
export function toldOf(_s: GameState, p: Person, part: string | null): { key: string; slots: Record<string, string | number> } {
  const c = p.crew!;
  if (part === 'notYet') return { key: 'talk.notYet', slots: {} };
  if (part === 'trait2' || part === 'trait3') return { key: `trait.${c.traits[part === 'trait2' ? 1 : 2]}.told`, slots: {} };
  if (part === 'lines') return { key: `line.${c.lines[0]!.id}.told`, slots: { polity: c.lines[0]!.polity >= 0 ? `#g${c.lines[0]!.polity}` : '' } };
  if (part === 'want') {
    const w = c.want;
    return { key: `want.${w.id}.told`, slots: { sum: w.sum, home: w.place >= 0 ? `#l${w.place}` : '', whom: w.person >= 0 ? `#p${w.person}` : '', skill: w.skill ? `@skill.${w.skill}` : '' } };
  }
  if (part === 'past') return { key: `past.${c.past.id}.told`, slots: { ...c.past.slots } };
  return { key: 'talk.nothingNew', slots: {} };
}

/** Learn the next hidden part, if they are ready to tell it. */
export function reveal(s: GameState, p: Person): void {
  const part = telling(s, p);
  if (!part || part === 'notYet') return;
  p.crew!.known.push(part);
  p.crew!.opened = s.time;
}

export function talkRefused(s: GameState, who: number): string | null {
  const p = personById(s, who);
  if (!p || p.role !== 'crew') return 'why.noHand';
  if (s.talking) return 'why.talking';
  // One a day with each, in port or out (the user, 2026-12-05): in port the calendar stands still, so that is one a stay unless time is passed.
  if (p.crew!.talked >= 0 && s.time - p.crew!.talked < TALK.everyDays * DAY) return 'why.talkedToday';
  if (s.alerts.length > 0) return 'why.lapseAlert';
  return null;
}

/** Sit down with someone: both walk to the mess table (SPEC 12.3). */
export function startTalk(s: GameState, plan: Plan, who: number): boolean {
  if (talkRefused(s, who)) return false;
  const me = personById(s, CAPTAIN)!;
  const them = personById(s, who)!;
  const a = blockTask(s, plan, me, { act: 'talk', hours: 1 });
  if (!a || !giveTask(plan, me, a)) return false;
  const b = blockTask(s, plan, them, { act: 'talk', hours: 1 });
  if (!b || !giveTask(plan, them, { ...b, ordered: true } as typeof b)) return false;
  them.dozing = false;
  s.talking = { who, since: -1, quiet: false };
  return true;
}

/** A talk planned in the watch bill: the other person is called to the table too (the captain's block sends the captain). */
export function planTalk(s: GameState, plan: Plan, who: number): void {
  const them = personById(s, who);
  if (!them || them.role !== 'crew' || them.task?.kind === 'repair') return;
  const b = blockTask(s, plan, them, { act: 'talk', hours: 1 });
  if (b && giveTask(plan, them, b)) s.talking = { who, since: -1, quiet: true };
}

function atTable(plan: Plan, p: Person): boolean {
  const t = p.task;
  if (t?.kind !== 'man' || !t.doing) return false;
  const k = fixture(plan, t.station)?.kind;
  return k === 'table' || k === 'counter';
}

/** The planned talk's hour is up: if they sat it out together, the captain learns something and they warm a little. */
export function quietTalk(s: GameState, plan: Plan, who: number): void {
  const t = s.talking;
  if (!t || t.who !== who || !t.quiet) return;
  s.talking = null;
  const p = personById(s, who);
  const me = personById(s, CAPTAIN)!;
  if (!p?.crew || t.since < 0 || asleep(plan, p) || !atTable(plan, me)) return;
  const told = toldOf(s, p, telling(s, p));
  reveal(s, p);
  p.crew.loyalty = Math.min(100, p.crew.loyalty + MOOD.talk);
  p.crew.talked = s.time;
  if (p.task?.kind === 'man') p.task = null;
  addLog(s, 'log.talkedQuietly', { person: `#p${p.note}`, told: `@${told.key}`, ...told.slots });
}

/** Each step: once both sit at the table, the clock on the talk runs; an asked-for talk brings the slip. */
export function talkStep(s: GameState, plan: Plan): void {
  const t = s.talking;
  if (!t) return;
  const p = personById(s, t.who);
  const me = personById(s, CAPTAIN)!;
  if (!p) {
    s.talking = null;
    return;
  }
  const both = atTable(plan, p) && atTable(plan, me);
  if (!both) {
    // Called away before it began, or one of them got up: it is off.
    const headed = (q: Person) => q.task?.kind === 'man' && ['table', 'counter'].includes(fixture(plan, q.task.station)?.kind ?? '');
    if (!t.quiet && !(headed(p) && headed(me))) s.talking = null;
    return;
  }
  // Time sat together, counted in steps' lengths: the calendar stands still in port, but a talk still takes a while.
  t.since = Math.max(0, t.since) + stepLength(s);
  if (t.quiet || t.since < TALK.ds) return;
  s.talking = null;
  // What they have heard (SPEC 14.2, 14.3): a hand with a past that knows a subject tells a rumour of it, else maybe a tale.
  const where = s.ship.docked ?? s.flight?.from ?? -1;
  if (where >= 0 && !crewRumour(s, p.note, p.crew!.past.id, where) && chance(s.rng.stories, TALK_STORY, 100)) tellStory(s, `#p${p.note}`, where);
  const e = eventById('talk');
  p.crew!.talked = s.time;
  p.task = null;
  // The slip says what was said (its words are fixed as it fires); then it is known: the listening was the sit.
  if (e) fire(s, e, { mate: p.id });
  reveal(s, p);
}
