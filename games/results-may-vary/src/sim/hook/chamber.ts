// The test chamber and its console (SPEC 11.1–11.3, 11.8): mounting the device, loading a subject, the dose, the
// trial, keeping the subject in to watch, releasing it, and the test gone wrong. Console work (5 minutes to mount
// or load, 20 for a trial) runs only on ticks the scientist is at the console. The device fires at the end of the
// trial's 20 minutes and the instruments (the eye and the scale) read; the line is written then.
//
// Watching: what happens in the chamber after a trial (a delayed landing, an echo, an effect wearing off or
// staying) is seen only while the scientist is at the console and the subject is still in. A subject goes back by
// itself 4 hours after its last trial. "Seen again" (a subject's change noticed when loaded later) is not built.
//
// A test gone wrong (SPEC 11.8, its first row only): whenever a landing or an ending changes a chamber subject's
// box past the chamber's interior, it breaks out through the weaker of the chamber's side walls (the one with fewer
// solid cells between the chamber and open space; the sealed door's wall is never the weaker; west on a tie). The
// wall's cells at the chamber's rows open, the bottom one left as rubble where it fell, and a fixture standing in
// them (the viewing window) goes with the wall; the subject stands loose outside; the clock drops to 1×;
// `incidentAt` is now; the notebook gets the incident's line.

import { chance, dist } from '@html-games/core';
import { CELL } from '../../content/cells.ts';
import { HOOK } from '../../content/hook.ts';
import type { ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../../content/principles.ts';
import { PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import { boxOf, type Body } from '../body.ts';
import type { Command } from '../commands.ts';
import { coreOf, modOf } from '../laws.ts';
import type { GameState } from '../state.ts';
import { isSolid, setCell, standable } from '../world.ts';
import { deviceOf, giveBack } from './bench.ts';
import { endEffect, land, principleFor, rawSteps, rollSpread, stepsOn, type Seen } from './effect.ts';
import { flawSeen, inkedAs, loneUninked, tally, who, writeLine } from './notebook.ts';
import { chamberRoom, fixtureOf, stationAt } from './stations.ts';
import type { Device, Expect, Landing, Phrase, Trial } from './types.ts';

/** Kept here for the screens that took it from this module; it lives in sim/hook/notebook.ts, which reads no laws. */
export { who } from './notebook.ts';

function bodyOf(s: GameState, id: number | null): Body | null {
  return id === null ? null : (s.bodies.find((b) => b.id === id) ?? null);
}

/** A scale reading: grams under 10 kg, whole kilograms above. */
function mass(g: number): Phrase {
  return g < HOOK.scaleKg ? { key: 'hook.g', slots: { n: g } } : { key: 'hook.kg', slots: { n: Math.floor(g / 1000) } };
}

/** Does a body's box fit the chamber's open interior? */
function fits(s: GameState, b: Body): boolean {
  const room = chamberRoom(s);
  const box = boxOf(b.species, b.mass);
  return room === null || box.shares || (box.w <= room.w && box.h <= room.h);
}

// --- Commands --------------------------------------------------------------------------------------------------

/** Apply a console command. True if it applied; a refused one changes nothing. */
export function applyConsole(s: GameState, cmd: Command): boolean {
  const c = s.hook.chamber;
  if (!stationAt(s, 'console')) return false;
  switch (cmd.c) {
    case 'mount': {
      const d = deviceOf(s, s.scientist.hand);
      if (c.job || c.device !== null || !d) return false;
      d.where = 'mount';
      s.scientist.hand = null;
      c.device = d.n;
      c.job = { job: 'mount', body: null, start: s.tick, done: 0, need: HOOK.mountTicks };
      return true;
    }
    case 'unmount': {
      const d = deviceOf(s, c.device);
      if (c.job || !d || s.scientist.hand !== null) return false;
      d.where = 'hand';
      s.scientist.hand = d.n;
      c.device = null;
      return true;
    }
    case 'load': {
      const b = bodyOf(s, cmd.body);
      if (c.job || c.subject !== null || !b || (b.place !== 'rack' && b.place !== 'pen') || !fits(s, b)) return false;
      c.job = { job: 'load', body: b.id, start: s.tick, done: 0, need: HOOK.loadTicks };
      return true;
    }
    case 'dose':
      if (c.job?.job === 'trial' || (cmd.n !== 1 && cmd.n !== 2 && cmd.n !== 3) || cmd.n === c.dose) return false;
      c.dose = cmd.n;
      return true;
    case 'trial': {
      const d = deviceOf(s, c.device);
      if (c.job || !d || c.subject === null || d.charges < c.dose) return false;
      c.job = { job: 'trial', body: null, start: s.tick, done: 0, need: HOOK.trialTicks };
      return true;
    }
    case 'release': {
      if (c.job || c.subject === null) return false;
      release(s, false);
      return true;
    }
    default:
      return false;
  }
}

/** The subject goes back where it came from: a rat to the rack, the boar to the pen. */
function release(s: GameState, timedOut: boolean): void {
  const c = s.hook.chamber;
  const b = bodyOf(s, c.subject)!;
  const home = c.home!;
  b.place = home.place;
  b.x = home.x;
  b.y = home.y;
  b.motion = 'still';
  if (timedOut) writeLine(s, c.trial, [{ key: home.place === 'rack' ? 'hook.line.returned.rack' : 'hook.line.returned.pen', slots: { who: who(b) } }]);
  c.subject = null;
  c.home = null;
  c.trial = null;
  c.keptUntil = null;
}

// --- The tick ---------------------------------------------------------------------------------------------------

export function tickChamber(s: GameState): void {
  const c = s.hook.chamber;
  const job = c.job;
  if (job && stationAt(s, 'console') && ++job.done >= job.need) {
    c.job = null;
    if (job.job === 'load') loadIn(s, job.body!);
    else if (job.job === 'trial') fire(s);
  }
  landDue(s);
  endDue(s);
  checkStayed(s);
  if (c.subject !== null && c.keptUntil !== null && s.tick >= c.keptUntil && !c.job) release(s, true);
}

function loadIn(s: GameState, id: number): void {
  const c = s.hook.chamber;
  const b = bodyOf(s, id);
  const room = chamberRoom(s);
  if (!b || !room || (b.place !== 'rack' && b.place !== 'pen')) return;
  c.home = { place: b.place, x: b.x, y: b.y };
  b.place = 'chamber';
  b.x = room.x * 1000 + room.w * 500;
  b.y = (room.y + room.h) * 1000;
  b.motion = 'still';
  c.subject = b.id;
  c.trial = null;
  c.keptUntil = null;
}

/** What the device's inked parts predict for this subject, from the notebook alone, its one uninked kind left out. */
function expectOf(s: GameState, d: Device, lone: string, dose: number, subject: Body): Expect {
  const mods = d.mods.filter((k) => k !== lone).map((k) => inkedAs(s.known, k) as ModifierId);
  const count = (m: ModifierId) => mods.filter((x) => x === m).length;
  const core = lone === d.core ? null : (inkedAs(s.known, d.core) as PrincipleId);
  const ex: Expect = { core, flip: count('invert') % 2 === 1, steps: null, lasting: null, delays: count('delay'), kin: count('kin') > 0 };
  if (core) {
    const p = principleFor(core, count('invert'));
    ex.steps = stepsOn(p, rawSteps(dose, count('amplify'), count('damp')), subject, 0, false);
    ex.lasting = count('fix') > count('fade') ? true : count('fix') < count('fade') ? false : PRINCIPLES[p].lasting;
  }
  return ex;
}

/** The device fires (SPEC 10.7): every step in order, the flaw rolled, the landings made or set for later, the line written. */
function fire(s: GameState): void {
  const c = s.hook.chamber;
  const d = deviceOf(s, c.device)!;
  const subject = bodyOf(s, c.subject)!;
  const core = coreOf(s.laws, d.core)!;
  const mods = d.mods.map((k) => modOf(s.laws, k)!.modifier);
  const count = (m: ModifierId) => mods.filter((x) => x === m).length;
  const p = principleFor(core.principle, count('invert'));
  const raw = rawSteps(c.dose, count('amplify'), count('damp'));
  const spread = rollSpread(s.rng.trials);
  const flaw = s.laws.flaws.find((f) => f.device === d.n) ?? null;
  const shows = flaw !== null && chance(s.rng.trials, 1, flaw.odds) ? flaw.flaw : null;
  d.charges -= c.dose;

  const lone = loneUninked(s.known, [d.core, ...d.mods]);
  const trial: Trial = {
    n: s.hook.trials.length + 1,
    device: d.n,
    subject: subject.id,
    species: subject.species,
    dose: c.dose,
    firedAt: s.tick,
    lone,
    expect: lone ? expectOf(s, d, lone, c.dose, subject) : null,
    signed: false,
  };
  s.hook.trials.push(trial);
  s.known.devices.find((x) => x.n === d.n)?.trials.push(trial.n);
  c.trial = trial.n;
  c.keptUntil = s.tick + HOOK.keepTicks;

  const phrases: Phrase[] = [{ key: 'hook.line.head', slots: { n: trial.n, who: who(subject), device: d.n, dose: c.dose } }];
  let landed: Seen[] = [];
  if (shows === 'misfire') {
    phrases.push({ key: 'hook.flaw.misfire.line' });
    flawSeen(s, d.n, 'misfire');
  } else {
    const fixes = count('fix');
    const fades = count('fade');
    const lasting = fixes > fades ? true : fixes < fades ? false : PRINCIPLES[p].lasting;
    const kin = count('kin') > 0 ? s.bodies.filter((b) => b.id !== subject.id && b.id !== s.scientist.body && b.species === subject.species && dist(b.x, b.y, subject.x, subject.y) <= HOOK.kinReach) : [];
    const at = s.tick + count('delay') * HOOK.delayTicks;
    const landings: Landing[] = [subject, ...kin].map((b) => ({ at, trial: trial.n, body: b.id, principle: p, steps: stepsOn(p, raw, b, spread, b !== subject), lasting, echo: false }));
    if (shows === 'echo') s.hook.pending.push(...landings.map((l) => ({ ...l, at: l.at + HOOK.echoTicks, echo: true })));
    if (at > s.tick) s.hook.pending.push(...landings);
    else landed = landings.flatMap((l) => land(s, l) ?? []);
    phrases.push(...observe(s, trial, landed.filter((x) => watched(s, trial, x.body)), false));
    if (shows === 'bang') {
      phrases.push({ key: 'hook.flaw.bang.line' });
      flawSeen(s, d.n, 'bang');
    }
  }
  if (shows === 'burnout') {
    phrases.push({ key: 'hook.flaw.burnout.line', slots: { device: d.n, look: { key: `hook.look.${burnOut(s, d)}` } } });
    flawSeen(s, d.n, 'burnout');
  }
  writeLine(s, trial.n, phrases);
  const mine = landed.find((x) => x.body === subject.id);
  if (mine?.massChanged) resized(s, subject, mine.massBefore, trial.n);
}

/** Burnout: the device breaks; its first modifier, else its core, is ruined; the rest go back to the cabinet. */
function burnOut(s: GameState, d: Device): string {
  const parts = [d.core, ...d.mods];
  const ruined = d.mods.length > 0 ? d.mods[0]! : d.core;
  parts.splice(parts.indexOf(ruined), 1);
  for (const k of parts) giveBack(s, k);
  d.where = 'broken';
  d.charges = 0;
  s.hook.chamber.device = null;
  return ruined;
}

/**
 * What a landing showed, as phrases of the line, and the trial's sign tallied on its one uninked kind's page.
 * `later` is a landing after the trial (a delay): "no effect seen" is tallied only at the trial itself.
 */
function observe(s: GameState, trial: Trial, seen: Seen[], later: boolean): Phrase[] {
  // The subject is on the scale; others of its kind, in the rack, only the eye sees.
  const mine = seen.find((x) => x.body === trial.subject && x.visible) ?? null;
  const kin = seen.filter((x) => x.body !== trial.subject && x.eye);
  const phrases: Phrase[] = [];
  if (mine) {
    if (mine.scale) {
      phrases.push({ key: `hook.obs.mass.${mine.sign}`, slots: { a: mass(mine.scale.a), b: mass(mine.scale.b) } });
      const device = deviceOf(s, trial.device)!;
      if (inkedAs(s.known, device.core) !== null) phrases.push(mine.steps === 1 ? { key: 'hook.obs.step' } : { key: 'hook.obs.steps', slots: { n: mine.steps } });
    } else phrases.push({ key: `hook.eye.${mine.sign}` });
  } else if (!later) phrases.push({ key: 'hook.obs.none' });
  if (kin.length > 0) phrases.push({ key: 'hook.obs.kin', slots: { count: kin.length, sign: { key: `hook.word.${kin[0]!.sign}` } } });

  const ex = trial.expect;
  if (!trial.lone || !ex || trial.signed) return phrases;
  let sign: SignId | null = null;
  if (ex.core === null) {
    // The core is the one unknown: its sign is what was seen, turned back through the inked inverts.
    if (mine) sign = ex.flip ? PRINCIPLE_SIGNS[PRINCIPLES[mine.principle].opposite].sign : mine.sign;
  } else {
    // A modifier is: its sign is what the inked parts don't predict.
    const predicted = principleFor(ex.core, ex.flip ? 1 : 0);
    if (mine && mine.principle !== predicted && mine.principle === PRINCIPLES[predicted].opposite) sign = 'opposite';
    else if (mine && mine.principle === predicted && mine.scale && ex.steps !== null && mine.steps - ex.steps >= 2) sign = 'stronger';
    else if (mine && mine.principle === predicted && mine.scale && ex.steps !== null && ex.steps - mine.steps >= 2) sign = 'weaker';
    else if (mine && s.tick - trial.firedAt > ex.delays * HOOK.delayTicks) sign = 'late';
    else if (kin.length > 0 && !ex.kin) sign = 'kinToo';
    // A passing effect seen to land: if it is still in force past what the inked parts allow, that is fix's sign.
    if (mine && mine.principle === predicted && ex.lasting === false && ex.steps !== null) {
      const e = s.hook.effects.find((x) => x.trial === trial.n && x.body === trial.subject && x.landedAt === s.tick);
      // The scale gives the steps that landed. The eye alone doesn't, so the check waits past the most the one
      // uninked kind could have added were it amplify (two steps a copy) with a step of spread: an effect still
      // in force then was fixed, not only made stronger.
      const copies = deviceOf(s, trial.device)!.mods.filter((k) => k === trial.lone).length;
      const steps = mine.scale ? mine.steps : Math.min(HOOK.maxSteps, ex.steps + 2 * copies + 1);
      if (e) e.check = s.tick + steps * PRINCIPLES[predicted].stepTicks;
    }
  }
  if (sign) {
    tally(s, trial.lone, sign, trial.species);
    trial.signed = true;
  } else if (!later) tally(s, trial.lone, null, trial.species);
  return phrases;
}

/**
 * Is a landing or an ending on this body, from this trial, watched? The scientist must be at the console: the
 * trial's subject is watched while it is still in the chamber; others of its kind where they are kept (the rack
 * beside the console), by eye.
 */
function watched(s: GameState, trial: Trial, body: number): boolean {
  if (!stationAt(s, 'console')) return false;
  const b = bodyOf(s, body);
  if (!b) return false;
  if (body === trial.subject) return b.place === 'chamber' && s.hook.chamber.subject === body;
  return b.place === 'rack' || b.place === 'pen';
}

/** Landings come due: delayed ones and echoes, a trial's together. */
function landDue(s: GameState): void {
  while (true) {
    const first = s.hook.pending.find((l) => l.at <= s.tick);
    if (!first) return;
    const group = s.hook.pending.filter((l) => l.at <= s.tick && l.trial === first.trial && l.echo === first.echo);
    s.hook.pending = s.hook.pending.filter((l) => !group.includes(l));
    const trial = s.hook.trials[first.trial - 1]!;
    const subject = bodyOf(s, trial.subject);
    const landed = group.flatMap((l) => land(s, l) ?? []);
    const seen = landed.filter((x) => watched(s, trial, x.body));
    if (subject && seen.some((x) => x.visible)) {
      const phrases: Phrase[] = [{ key: 'hook.line.later', slots: { n: trial.n, who: who(subject) } }];
      if (first.echo) {
        phrases.push({ key: 'hook.flaw.echo.line' });
        flawSeen(s, trial.device, 'echo');
        // An echo writes what it did, never a sign: it is a flaw (SPEC 11.3).
        phrases.push(...observe(s, { ...trial, lone: null }, seen, true));
      } else phrases.push(...observe(s, trial, seen, true));
      writeLine(s, trial.n, phrases);
    }
    const mine = group.find((l) => l.body === trial.subject);
    if (subject && mine && subject.place === 'chamber' && s.hook.chamber.subject === subject.id) {
      resized(s, subject, landed.find((x) => x.body === subject.id)?.massBefore ?? subject.mass, trial.n);
    }
  }
}

/** Passing effects come to their end and are undone. One on the watched subject is seen to wear off. */
function endDue(s: GameState): void {
  for (const e of s.hook.effects.filter((x) => x.until !== null && x.until <= s.tick)) {
    const b = bodyOf(s, e.body);
    const before = b?.mass ?? 0;
    const scale = endEffect(s, e);
    if (!b) continue;
    const c = s.hook.chamber;
    const isSubject = c.subject === b.id && b.place === 'chamber';
    if (isSubject && e.visible && stationAt(s, 'console')) {
      const trial = s.hook.trials[e.trial - 1]!;
      const phrases: Phrase[] = [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }];
      if (scale) phrases.push({ key: 'hook.obs.mass', slots: { a: mass(scale.a), b: mass(scale.b) } });
      phrases.push({ key: 'hook.obs.woreOff' });
      writeLine(s, trial.n, phrases);
      // A lasting effect, by the inked parts, seen to wear off: fade's sign.
      const ex = trial.expect;
      if (trial.lone && ex && ex.core !== null && ex.lasting === true && !trial.signed && trial.subject === b.id) {
        tally(s, trial.lone, 'woreOff', trial.species);
        trial.signed = true;
      }
    }
    if (isSubject && b.mass !== before) resized(s, b, before, e.trial);
  }
}

/** A passing effect still in force past what the inked parts allow, seen: fix's sign. */
function checkStayed(s: GameState): void {
  for (const e of s.hook.effects) {
    if (e.check === null || e.check > s.tick) continue;
    e.check = null;
    const trial = s.hook.trials[e.trial - 1]!;
    if (!e.visible || !watched(s, trial, e.body) || !trial.lone || trial.signed) continue;
    const b = bodyOf(s, e.body)!;
    writeLine(s, trial.n, [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }, { key: 'hook.obs.stayed' }]);
    tally(s, trial.lone, 'stayed', trial.species);
    trial.signed = true;
  }
}

// --- A test gone wrong -------------------------------------------------------------------------------------------

/** Solid cells straight out from the chamber on one side, at each of its rows (the sealed door's side counts as never weaker). */
function sideRuns(s: GameState, x0: number, dir: -1 | 1): number[] | null {
  const room = chamberRoom(s)!;
  const door = fixtureOf(s, 'door');
  const runs: number[] = [];
  for (let y = room.y; y < room.y + room.h; y++) {
    if (door && x0 >= door.x && x0 < door.x + door.w && y >= door.y && y < door.y + door.h) return null;
    let n = 0;
    while (n < 8 && isSolid(s.world, x0 + dir * n, y)) n++;
    runs.push(n);
  }
  return runs;
}

/**
 * A fixture standing in a wall cell the breakout opened goes with the wall (the viewing window). A station (a
 * fixture with a use cell) stays. The fixtures left keep their ids.
 */
function goWithTheWall(s: GameState, broken: { x: number; y: number }[]): void {
  s.fixtures = s.fixtures.filter((f) => f.use !== null || !broken.some((c) => c.x >= f.x && c.x < f.x + f.w && c.y >= f.y && c.y < f.y + f.h));
}

/**
 * The chamber's subject has changed size. One that no longer fits breaks out; one that still fits is stood clear
 * of the walls (it paces, so a wider box may have grown into one, and a box the chamber's whole width fits in
 * one place only).
 */
function resized(s: GameState, b: Body, massBefore: number, trial: number | null): void {
  const room = chamberRoom(s);
  if (!room) return;
  if (!fits(s, b)) {
    breakOut(s, b, massBefore, trial);
    return;
  }
  const box = boxOf(b.species, b.mass);
  if (box.shares) return;
  const lo = room.x * 1000 + box.w * 500;
  const hi = (room.x + room.w) * 1000 - box.w * 500;
  b.x = Math.min(Math.max(b.x, lo), hi);
}

/** A chamber subject whose box no longer fits breaks out (see the header). */
function breakOut(s: GameState, b: Body, massBefore: number, trial: number | null): void {
  const room = chamberRoom(s);
  if (!room || fits(s, b)) return;
  const west = sideRuns(s, room.x - 1, -1);
  const east = sideRuns(s, room.x + room.w, 1);
  const thick = (r: number[] | null) => (r === null ? Infinity : Math.max(...r));
  const dir: -1 | 1 = thick(east) < thick(west) ? 1 : -1;
  const runs = (dir === 1 ? east : west) ?? (dir === 1 ? west : east) ?? [0];
  const x0 = dir === 1 ? room.x + room.w : room.x - 1;
  const bottom = room.y + room.h - 1;
  const broken: { x: number; y: number }[] = [];
  for (let y = room.y; y <= bottom; y++) {
    const run = runs[y - room.y] ?? 0;
    for (let i = 0; i < run; i++) {
      setCell(s.world, x0 + dir * i, y, y === bottom ? CELL.rubble : CELL.air);
      broken.push({ x: x0 + dir * i, y });
    }
  }
  goWithTheWall(s, broken);
  // It stands outside, just past the breach, on the first cell it can stand on.
  const box = boxOf(b.species, b.mass);
  const out = x0 + dir * Math.max(...runs);
  let x = out;
  for (let i = 0; i <= 10; i++) {
    if (standable(s, out + dir * i, bottom, box.h)) {
      x = out + dir * i;
      break;
    }
  }
  b.x = x * 1000 + 500 + dir * (box.w - 1) * 500;
  b.y = (bottom + 1) * 1000;
  b.facing = dir;
  b.motion = 'still';
  b.place = 'loose';

  const c = s.hook.chamber;
  c.subject = null;
  c.home = null;
  c.trial = null;
  c.keptUntil = null;
  c.job = null;
  s.clock.speed = 1;
  s.clock.alarmAt = s.tick;
  s.incidentAt = s.tick;
  const pct = Math.floor(((b.mass * 100) / massBefore + 25) / 50) * 50;
  writeLine(s, trial, [
    { key: dir === 1 ? 'hook.incident.east' : 'hook.incident.west', slots: { who: who(b), pct } },
    { key: 'hook.incident.loose', slots: { who: who(b) } },
  ]);
}
