// The fixed step (SPEC 4.3, 17.3): every system advances by the same step length, in a fixed order.
// `run` replays a seed and a command list, which is all a run is (SPEC 17.4).

import { cardsStep } from './cards.ts';
import { beastStep } from './beasts.ts';
import { DAY, DAYS_PER_MONTH, HOUR } from '../content/tuning.ts';
import { HARM } from '../content/upkeep.ts';
import { applyCommand } from './commands.ts';
import { clockStill, stepLength } from './clock.ts';
import { collectPost, payday } from './debt.ts';
import { creditPayday } from './credit.ts';
import { eventStep } from './events.ts';
import { planOf } from './plans.ts';
import { flightStep, shipStep } from './flight.ts';
import { firstJobStep } from './firstJob.ts';
import { fleetDay, fleetMonth } from './fleet.ts';
import { raidDay } from './raids.ts';
import { distressDay, distressHour } from './distress.ts';
import { warDay, warMonth } from './war.ts';
import { makeBoard } from './jobs.ts';
import { lawDay } from './law.ts';
import { addLog } from './log.ts';
import { marketDay } from './market.ts';
import { mailDay, mailMonth } from './mail.ts';
import { newGame } from './newGame.ts';
import { planStep } from './planner.ts';
import { monthStep } from './sector/month.ts';
import { yearStep } from './years.ts';
import { orbitDay } from './orbits.ts';
import { weatherDay } from './weather.ts';
import type { Setup } from './setup.ts';
import type { GameState, Recorded } from './state.ts';
import { tasksStep } from './tasks.ts';
import { walkStep } from './walk.ts';
import { standStep } from './standing.ts';
import { banter, banterStep } from './banter.ts';
import { bodyStep } from './body.ts';
import { makeHall } from './crew.ts';
import { fixture } from './deck.ts';
import { crewDay } from './mood.ts';
import { crewStep } from './orders.ts';
import { talkStep } from './talk.ts';
import { hazardStep } from './hazards.ts';
import { adriftStep } from './adrift.ts';
import { lookStep } from './upkeep.ts';
import { crewPayday } from './wages.ts';
import { inspectionStep } from './inspection.ts';
import { woundStep } from './wounds.ts';
import { contactStep } from './contacts.ts';
import { postcards, rumourDay } from './rumours.ts';
import { salvageStep } from './salvage.ts';

/**
 * Advance the run one step. The pace is read once, at the start: a change inside the step takes effect next
 * step. In port with nothing happening the calendar stands still (SPEC 4.3): people walk, the clock doesn't.
 */
export function step(s: GameState): void {
  s.tick++;
  if (s.ending && !s.ending.flyOn) return;
  const plan = planOf(s);
  const dt = stepLength(s);
  const still = clockStill(s);
  planStep(s, plan);
  crewStep(s, plan);
  standStep(s, plan);
  const free = walkStep(s, dt, plan);
  tasksStep(s, plan, free);
  lookStep(s, plan);
  talkStep(s, plan);
  firstJobStep(s, plan);
  inspectionStep(s, plan, dt);
  // Someone gravely hurt starts dying at once, in port too (SPEC 11.5); the hours run only as the clock does.
  woundStep(s, plan);
  if (s.ending && !s.ending.flyOn) return;
  if (still) return;
  bodyStep(s, plan, dt);
  // A cook at the stove: hot meals today (SPEC 9.3, 12.3).
  if (s.people.some((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'stove')) {
    if (s.stove < 0 || s.time - s.stove > 12 * HOUR) banter(s, plan, 'meal');
    s.stove = s.time;
  }
  banterStep(s, plan, dt);
  shipStep(s, dt);
  flightStep(s, dt);
  contactStep(s, plan, dt);
  // A call for help in her water, by the hour (SPEC 6.9.10).
  if (s.flight && Math.floor((s.time + dt) / HOUR) !== Math.floor(s.time / HOUR)) distressHour(s);
  hazardStep(s, plan, dt);
  adriftStep(s, dt);
  beastStep(s, dt);
  const aboard = s.people.length + s.contracts.filter((j) => j.kind === 'fare').length;
  if (s.ship.rations > 0) {
    s.ship.rations = Math.max(0, s.ship.rations - aboard * dt);
    if (s.ship.rations === 0) addLog(s, 'log.noRations');
  }
  // Out of rations under way, hunger (SPEC 8.7); ashore they eat in port.
  if (s.ship.rations === 0 && s.flight && s.hungry < 0) s.hungry = s.time;
  else if ((s.ship.rations > 0 || !s.flight) && s.hungry >= 0) s.hungry = -1;
  const was = s.time;
  s.time += dt;
  turnCalendar(s, was);
  eventStep(s);
  if (s.wait !== null && s.time >= s.wait) {
    s.wait = null;
    for (const p of s.people) if (p.dozing && p.fatigue < 60 * HOUR && p.hurt < HARM.wake) p.dozing = false;
    s.clock.pace = 'action';
    addLog(s, 'log.waited');
  }
  // Back from a wreck (SPEC 7.1, M5a): what she finds there.
  salvageStep(s);
  cardsStep(s);
}

/**
 * What the calendar does as time passes from `was` to now: each new day the markets, the board, and the law's
 * clock (SPEC 6.2, 7.1, 13.3); each 1st, payday, the month's history, and an autosave point (SPEC 4.7, 5.5, 7.3).
 * Also used when time is passed in one go (days in a cell, sim/law.ts).
 */
export function turnCalendar(s: GameState, was: number): void {
  if (Math.floor(s.time / DAY) !== Math.floor(was / DAY)) {
    // The sky goes round (SPEC 5.11.1): today's places, before anything reckons a distance.
    orbitDay(s);
    // And has its weather (SPEC 5.11.2).
    weatherDay(s);
    marketDay(s);
    // The hulls that carry it (SPEC 6.9).
    fleetDay(s);
    // And the bands that live off them (SPEC 6.9.7).
    raidDay(s);
    // And the hulls that come to trouble on their own (SPEC 6.9.10).
    distressDay(s);
    // And the wars that stop them (SPEC 6.9.8).
    warDay(s);
    mailDay(s);
    if (s.ship.docked !== null) {
      makeBoard(s);
      makeHall(s, false);
    }
    lawDay(s);
    crewDay(s);
    // What is going round the sector (SPEC 14.2, M5a).
    rumourDay(s);
  }
  if (Math.floor(s.time / (DAY * DAYS_PER_MONTH)) !== Math.floor(was / (DAY * DAYS_PER_MONTH))) {
    payday(s);
    creditPayday(s);
    crewPayday(s);
    mailMonth(s);
    fleetMonth(s);
    warMonth(s);
    if (s.people.some((p) => (p.crew?.missed ?? 0) > 0)) banter(s, planOf(s), 'unpaid');
    monthStep(s);
    // And the year's slower rules, a set in its month (SPEC 6.9.9).
    yearStep(s);
    // Former hands write (SPEC 14.2, 18.6, M5a).
    postcards(s);
    s.saveMarks++;
  }
  // In port, her letters that have reached this post office since, the 1st's among them (SPEC 7.6).
  if (s.ship.docked !== null && Math.floor(s.time / DAY) !== Math.floor(was / DAY)) collectPost(s);
}

/**
 * Apply each recorded command at its tick and step until `ticks`. The commands must be in tick order.
 * A command recorded at tick t is applied when `s.tick === t`, before step t+1.
 */
export function run(s: GameState, commands: readonly Recorded[], ticks: number): GameState {
  let next = 0;
  while (next < commands.length && commands[next]!.at < s.tick) next++;
  while (s.tick < ticks) {
    while (next < commands.length && commands[next]!.at === s.tick) applyCommand(s, commands[next++]!.cmd);
    step(s);
  }
  while (next < commands.length && commands[next]!.at === s.tick) applyCommand(s, commands[next++]!.cmd);
  return s;
}

/** A whole run from its seed. */
export function replay(setup: Setup | string, commands: readonly Recorded[], ticks: number): GameState {
  return run(newGame(setup), commands, ticks);
}
