// The test chamber and its console (SPEC 11.1–11.3, 11.8): mounting the device, loading a subject, the dose, the
// trial, keeping the subject in to watch, releasing it, and the test gone wrong. Console work (5 minutes to mount
// or load, 20 for a trial) runs only on ticks the scientist is at the console. The device fires at the end of the
// trial's 20 minutes and the instruments (the eye and the scale) read; the line is written then.
//
// Watching: what happens in the chamber after a trial (a delayed landing, an echo, an effect wearing off or
// staying) is seen only while the scientist is at the console and the subject is still in. A subject goes back by
// itself 4 hours after its last trial. "Seen again" (a subject's change noticed when loaded later) is not built.
//
// The test gone wrong is sim/hook/breakout.ts; a device's use and what is seen of it, sim/hook/trial.ts.
//
// A body in the scientist's hand is loaded at the console as one from the rack or the pen is (SPEC 7.4): it leaves
// the hand when it is in. A dead subject is not tried: `trial` is refused while the subject in is dead, and a dead
// body isn't loaded; it can be released.
//
// Release (SPEC 8.8): back to the rack only if it still shares a cell, else to the pen if the pen can take it
// (sim/hook/kept.ts `releaseTo`). One that fits nowhere can't be released: it stays in the chamber (the four-hour
// return writes that it couldn't be returned) until it is changed, or the scientist opens the chamber's door and
// lets it out loose (`letOut`, only for such a subject): it stands past the door, loose, and it is an incident.

import { HOOK } from '../../content/hook.ts';
import { boxOf, type Body } from '../body.ts';
import type { Command } from '../commands.ts';
import { harmState } from '../harm.ts';
import { deviceInHand } from '../scientist.ts';
import type { GameState } from '../state.ts';
import { deviceOf } from './bench.ts';
import { fits, resized } from './breakout.ts';
import { letOutTo, releaseTo } from './kept.ts';
import { canAct, setDown } from './held.ts';
import { who, writeLine } from './notebook.ts';
import { chamberRoom, stationAt, worksThisTick } from './stations.ts';
import { bodyOf, firingEnds, tickTrials, useDevice } from './trial.ts';

/** May this body be loaded: from the rack or the pen, or in the scientist's hand; alive, and fitting the chamber? */
function loadable(s: GameState, b: Body): boolean {
  const inHand = b.place === 'carried' && s.scientist.hand?.kind === 'body' && s.scientist.hand.id === b.id;
  if (b.place !== 'rack' && b.place !== 'pen' && !(inHand && canAct(s))) return false;
  return harmState(b) !== 'dead' && fits(s, b);
}

/** Where a body loaded from the hand goes back to: the rack if it shares a cell (a rat), else the pen. */
function homeFor(s: GameState, b: Body): { place: Body['place']; x: number; y: number } {
  const rack = s.fixtures.find((f) => f.kind === 'ratRack');
  if (rack && boxOf(b.species, b.mass).shares) return { place: 'rack', x: rack.x * 1000 + 500, y: (rack.y + rack.h) * 1000 };
  const pen = s.rooms.find((r) => r.kind === 'pen') ?? chamberRoom(s)!;
  return { place: 'pen', x: pen.x * 1000 + (pen.w >> 1) * 1000 + 500, y: (pen.y + pen.h) * 1000 };
}

// --- Commands --------------------------------------------------------------------------------------------------

/** Apply a console command. True if it applied; a refused one changes nothing. */
export function applyConsole(s: GameState, cmd: Command): boolean {
  const c = s.hook.chamber;
  if (!stationAt(s, 'console')) return false;
  switch (cmd.c) {
    case 'mount': {
      const d = deviceOf(s, deviceInHand(s.scientist));
      if (c.job || c.device !== null || !d) return false;
      d.where = 'mount';
      // An emitter goes into the mount switched off: there it pulses by the trial.
      d.on = false;
      s.scientist.hand = null;
      c.device = d.n;
      c.job = { job: 'mount', body: null, start: s.tick, done: 0, need: HOOK.mountTicks };
      return true;
    }
    case 'unmount': {
      const d = deviceOf(s, c.device);
      if (c.job || !d || s.scientist.hand !== null) return false;
      d.where = 'hand';
      s.scientist.hand = { kind: 'device', n: d.n };
      c.device = null;
      return true;
    }
    case 'load': {
      const b = bodyOf(s, cmd.body);
      if (c.job || c.subject !== null || !b || !loadable(s, b)) return false;
      c.job = { job: 'load', body: b.id, start: s.tick, done: 0, need: HOOK.loadTicks };
      return true;
    }
    case 'dose':
      if (c.job?.job === 'trial' || (cmd.n !== 1 && cmd.n !== 2 && cmd.n !== 3) || cmd.n === c.dose) return false;
      c.dose = cmd.n;
      return true;
    case 'trial': {
      const d = deviceOf(s, c.device);
      const subject = bodyOf(s, c.subject);
      if (c.job || !d || !subject || harmState(subject) === 'dead' || !firingEnds(s, d, c.dose, 'chamber').length) return false;
      c.job = { job: 'trial', body: null, start: s.tick, done: 0, need: HOOK.trialTicks };
      return true;
    }
    case 'release': {
      if (c.job || c.subject === null || !releaseTo(s)) return false;
      release(s, false);
      return true;
    }
    case 'letOut': {
      const b = bodyOf(s, c.subject);
      const out = letOutTo(s);
      if (c.job || !b || releaseTo(s) || !out) return false;
      setDown(b, 'loose', out.x, out.y);
      b.facing = out.facing;
      writeLine(s, c.trial, [{ key: 'hook.line.letOut', slots: { who: who(b) } }]);
      emptyChamber(s);
      s.clock.speed = 1;
      s.clock.alarmAt = s.tick;
      s.incidentAt = s.tick;
      return true;
    }
    default:
      return false;
  }
}

/** The subject goes back: to its rack, or to the pen (`releaseTo`); one that fits nowhere stays, with a line. */
function release(s: GameState, timedOut: boolean): void {
  const c = s.hook.chamber;
  const b = bodyOf(s, c.subject)!;
  const home = releaseTo(s);
  if (!home) {
    writeLine(s, c.trial, [{ key: 'hook.line.fitsNowhere', slots: { who: who(b) } }]);
    c.keptUntil = null;
    return;
  }
  b.place = home.place;
  b.x = home.x;
  b.y = home.y;
  b.motion = 'still';
  if (timedOut) writeLine(s, c.trial, [{ key: home.place === 'rack' ? 'hook.line.returned.rack' : 'hook.line.returned.pen', slots: { who: who(b) } }]);
  emptyChamber(s);
}

function emptyChamber(s: GameState): void {
  const c = s.hook.chamber;
  c.subject = null;
  c.home = null;
  c.trial = null;
  c.keptUntil = null;
}

// --- The tick ---------------------------------------------------------------------------------------------------

export function tickChamber(s: GameState): void {
  const c = s.hook.chamber;
  const job = c.job;
  if (job && stationAt(s, 'console') && worksThisTick(s) && ++job.done >= job.need) {
    c.job = null;
    if (job.job === 'load') loadIn(s, job.body!);
    else if (job.job === 'trial') fire(s);
  }
  tickTrials(s);
  if (c.subject !== null && c.keptUntil !== null && s.tick >= c.keptUntil && !c.job) release(s, true);
}

function loadIn(s: GameState, id: number): void {
  const c = s.hook.chamber;
  const b = bodyOf(s, id);
  const room = chamberRoom(s);
  if (!b || !room || !loadable(s, b)) return;
  if (b.place === 'carried') {
    s.scientist.hand = null;
    c.home = homeFor(s, b);
  } else c.home = { place: b.place, x: b.x, y: b.y };
  b.place = 'chamber';
  b.x = room.x * 1000 + room.w * 500;
  b.y = (room.y + room.h) * 1000;
  b.motion = 'still';
  c.subject = b.id;
  c.trial = null;
  c.keptUntil = null;
}

/**
 * The mounted device fires on the subject at the end of the trial, every end of it (a dish fills the chamber); the
 * console's operator is the one who used it.
 */
function fire(s: GameState): void {
  const c = s.hook.chamber;
  const d = deviceOf(s, c.device)!;
  const subject = bodyOf(s, c.subject)!;
  const room = chamberRoom(s)!;
  const operator = s.bodies[s.scientist.body]!;
  const used = useDevice(s, d, c.dose, { from: 'chamber', subject }, operator, { x: room.x * 1000 + room.w * 500, y: (room.y + room.h) * 1000 - 500 });
  c.trial = used.trial?.n ?? null;
  c.keptUntil = s.tick + HOOK.keepTicks;
  const mine = used.landed.filter((x) => x.body === subject.id);
  if (mine.some((x) => x.massChanged)) resized(s, subject, mine[0]!.massBefore, c.trial);
}
