// A use of a device, and what is seen of it (SPEC 10.7, 10.8, 11.3, 11.6): every use the scientist sees is a trial,
// numbered, with its line. In the chamber (sim/hook/chamber.ts) the eye and the scale read the subject, watched from
// the console. From the hand (sim/hook/hand.ts) the eye alone reads, the scientist being one kind of subject; a use
// on a cell or a door writes what it did to the base as a note, in cells, and is tallied on no page. The scientist
// always sees their own use from the hand (its target is within 8 cells on the beam's clear line).
//
// The flaws (SPEC 10.8): each of the device's flaws rolls on the `trials` stream, in order, at every use. Misfire
// stops it (nothing lands, the charges spent, nothing else shows but burnout); kickback lands the same principle,
// at one step, on whoever used it (in the chamber the console's operator), at once; scald is 10 harm to the hand
// holding it (none in the mount); echo lands it all again an hour later; bang is a report heard through the base;
// burnout breaks the device after this use. A flaw only adds or stops: none of them is ever a sign.
//
// Watching: what happens later (a delayed landing, an echo, an effect wearing off or staying) is seen, for a
// chamber trial, only while the scientist is at the console and the subject still in (the rack's rats by eye); for
// a use from the hand, wherever the scientist sees it (sim/hook/ray.ts `sees`).

import { chance, clamp, dist } from '@html-games/core';
import { HOOK } from '../../content/hook.ts';
import type { FlawId } from '../../content/flaws.ts';
import type { ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../../content/principles.ts';
import { PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { Body } from '../body.ts';
import { harmState, hurt } from '../harm.ts';
import { coreOf, modOf } from '../laws.ts';
import { noise } from '../noise.ts';
import type { GameState } from '../state.ts';
import { giveBack } from './bench.ts';
import { resized } from './breakout.ts';
import { endEffect, land, principleFor, rawSteps, rollSpread, stepsOn, type Seen } from './effect.ts';
import { flawSeen, inkedAs, loneUninked, tally, who, writeLine } from './notebook.ts';
import { endCells, landCells, sees, seesCell, rayCell, struck, type Hit } from './ray.ts';
import { stationAt } from './stations.ts';
import type { Device, Expect, Landing, Phrase, Ray, Trial } from './types.ts';

export function bodyOf(s: GameState, id: number | null): Body | null {
  return id === null ? null : (s.bodies.find((b) => b.id === id) ?? null);
}

/** A scale reading: grams under 10 kg, whole kilograms above. */
function mass(g: number): Phrase {
  return g < HOOK.scaleKg ? { key: 'hook.g', slots: { n: g } } : { key: 'hook.kg', slots: { n: Math.floor(g / 1000) } };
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

/** What a device is used on: a body, or the base where a beam stopped (a cell, or a door). */
type Target = { body: Body } | { ray: Ray; hit: Hit };

/** A use, done: its trial, whether it fired (not a misfire), and what landed on bodies at once. */
interface Used {
  trial: Trial;
  fired: boolean;
  landed: Seen[];
}

/**
 * Device `d` is used at `dose` (SPEC 10.7, every step in order): the flaws rolled, the landings made or set for
 * later, the trial and its line written. `user` is who used it (the console's operator, or the hand), for kickback
 * and scald; `at` is where the device is, for its sound.
 */
export function useDevice(s: GameState, d: Device, dose: 1 | 2 | 3, from: Trial['from'], target: Target, user: Body, at: { x: number; y: number }): Used {
  const core = coreOf(s.laws, d.core)!;
  const mods = d.mods.map((k) => modOf(s.laws, k)!.modifier);
  const count = (m: ModifierId) => mods.filter((x) => x === m).length;
  const p = principleFor(core.principle, count('invert'));
  const raw = rawSteps(dose, count('amplify'), count('damp'));
  const spread = rollSpread(s.rng.trials);
  const shows: FlawId[] = [];
  for (const f of s.laws.flaws) if (f.device === d.n && chance(s.rng.trials, 1, f.odds)) shows.push(f.flaw);
  d.charges -= dose;

  const subject = 'body' in target ? target.body : null;
  const lone = subject ? loneUninked(s.known, [d.core, ...d.mods]) : null;
  const trial: Trial = {
    n: s.hook.trials.length + 1,
    device: d.n,
    from,
    subject: subject?.id ?? null,
    species: subject?.species ?? null,
    dose,
    firedAt: s.tick,
    lone,
    expect: lone && subject ? expectOf(s, d, lone, dose, subject) : null,
    signed: false,
  };
  s.hook.trials.push(trial);
  s.known.devices.find((x) => x.n === d.n)?.trials.push(trial.n);

  const phrases: Phrase[] = [];
  if (from === 'chamber') phrases.push({ key: 'hook.line.head', slots: { n: trial.n, who: who(subject!), device: d.n, dose } });
  else if (subject) phrases.push({ key: 'hook.line.hand', slots: { n: trial.n, who: who(subject), device: d.n, dose } });
  else phrases.push({ key: 'hook.line.handAt', slots: { n: trial.n, device: d.n, dose, at: struck(s, (target as { hit: Hit }).hit) } });

  let landed: Seen[] = [];
  const fired = !shows.includes('misfire');
  if (!fired) {
    phrases.push({ key: 'hook.flaw.misfire.line' });
    flawSeen(s, d.n, 'misfire');
  } else {
    noise(s, { kind: 'fire', x: at.x, y: at.y, device: d.n, dose });
    const fixes = count('fix');
    const fades = count('fade');
    const lasting = fixes > fades ? true : fixes < fades ? false : PRINCIPLES[p].lasting;
    const when = s.tick + count('delay') * HOOK.delayTicks;
    let landings: Landing[];
    if (subject) {
      const kin = count('kin') > 0 ? s.bodies.filter((b) => b.id !== subject.id && b.id !== s.scientist.body && b.species === subject.species && dist(b.x, b.y, subject.x, subject.y) <= HOOK.kinReach) : [];
      landings = [subject, ...kin].map((b) => ({ at: when, trial: trial.n, body: b.id, principle: p, steps: stepsOn(p, raw, b, spread, b !== subject), lasting, echo: false }));
    } else {
      // Cells read nothing (SPEC 10.7, step 3).
      const t = target as { ray: Ray; hit: Hit };
      landings = [{ at: when, trial: trial.n, body: null, principle: p, steps: clamp(raw + spread, 0, HOOK.maxSteps), lasting, echo: false, cells: { ray: t.ray, hit: t.hit.i, door: t.hit.door } }];
    }
    if (shows.includes('echo')) s.hook.pending.push(...landings.map((l) => ({ ...l, at: l.at + HOOK.echoTicks, echo: true })));
    if (when > s.tick) s.hook.pending.push(...landings);
    else if (subject) landed = landings.flatMap((l) => land(s, l) ?? []);
    if (!subject) phrases.push(...(when > s.tick ? [{ key: 'hook.cells.none' }] : landCells(s, landings[0]!)));
    if (subject) phrases.push(...observe(s, trial, landed.filter((x) => watched(s, trial, x.body)), false));
    if (shows.includes('kickback')) {
      // The one who used it takes it too, at one step, at once: a flaw, never a sign.
      const kick = land(s, { at: s.tick, trial: trial.n, body: user.id, principle: p, steps: 1, lasting, echo: false, kick: true });
      phrases.push(kick?.eye ? { key: 'hook.flaw.kickback.line', slots: { who: who(user), word: { key: `hook.word.${kick.sign}` } } } : { key: 'hook.flaw.kickback.none', slots: { who: who(user) } });
      flawSeen(s, d.n, 'kickback');
    }
    if (shows.includes('scald')) {
      if (from === 'hand') {
        hurt(s, user, HOOK.scaldHarm, 'scald');
        phrases.push({ key: 'hook.flaw.scald.line' });
      } else phrases.push({ key: 'hook.flaw.scald.mount' });
      flawSeen(s, d.n, 'scald');
    }
    if (shows.includes('bang')) {
      noise(s, { kind: 'bang', x: at.x, y: at.y, device: d.n });
      phrases.push({ key: 'hook.flaw.bang.line' });
      flawSeen(s, d.n, 'bang');
    }
  }
  if (shows.includes('burnout')) {
    phrases.push({ key: 'hook.flaw.burnout.line', slots: { device: d.n, look: { key: `hook.look.${burnOut(s, d)}` } } });
    flawSeen(s, d.n, 'burnout');
  }
  writeLine(s, trial.n, phrases);
  return { trial, fired, landed };
}

/** Burnout: the device breaks; its first modifier, else its core, is ruined; the rest go back to the cabinet. */
function burnOut(s: GameState, d: Device): string {
  const parts = [d.core, ...d.mods];
  const ruined = d.mods.length > 0 ? d.mods[0]! : d.core;
  parts.splice(parts.indexOf(ruined), 1);
  for (const k of parts) giveBack(s, k);
  if (d.where === 'mount') s.hook.chamber.device = null;
  if (d.where === 'hand') s.scientist.hand = null;
  d.where = 'broken';
  d.charges = 0;
  return ruined;
}

/** A sign seen by eye, as a phrase of the line: with the body's state for wounds, the other mind for a swap. */
function eyePhrase(s: GameState, x: Seen): Phrase {
  const b = bodyOf(s, x.body)!;
  if (x.sign === 'healed' || x.sign === 'wounded') return { key: `hook.eye.${x.sign}`, slots: { state: { key: `hook.harm.${harmState(b)}` } } };
  if (x.sign === 'mindsExchanged') return { key: 'hook.eye.mindsExchanged', slots: { other: who(bodyOf(s, x.other)!) } };
  return { key: `hook.eye.${x.sign}` };
}

/**
 * What a landing showed, as phrases of the line, and the trial's sign tallied on its one uninked kind's page.
 * `later` is a landing after the trial (a delay): "no effect seen" is tallied only at the trial itself. From the
 * hand only the eye reads.
 */
function observe(s: GameState, trial: Trial, landed: Seen[], later: boolean): Phrase[] {
  const seen = trial.from === 'hand' ? landed.map((x) => ({ ...x, scale: null, visible: x.eye })) : landed;
  // The subject is on the scale in the chamber; others of its kind, in the rack, only the eye sees.
  const mine = seen.find((x) => x.body === trial.subject && x.visible) ?? null;
  const kin = seen.filter((x) => x.body !== trial.subject && x.eye);
  const phrases: Phrase[] = [];
  if (mine) {
    if (mine.scale) {
      phrases.push({ key: `hook.obs.mass.${mine.sign}`, slots: { a: mass(mine.scale.a), b: mass(mine.scale.b) } });
      const device = s.hook.devices.find((d) => d.n === trial.device)!;
      if (inkedAs(s.known, device.core) !== null) phrases.push(mine.steps === 1 ? { key: 'hook.obs.step' } : { key: 'hook.obs.steps', slots: { n: mine.steps } });
    } else phrases.push(eyePhrase(s, mine));
  } else if (!later) phrases.push({ key: 'hook.obs.none' });
  if (kin.length > 0) phrases.push({ key: 'hook.obs.kin', slots: { count: kin.length, sign: { key: `hook.word.${kin[0]!.sign}` } } });

  const ex = trial.expect;
  if (!trial.lone || !ex || trial.signed || trial.species === null) return phrases;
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
      const e = s.hook.effects.find((x) => x.trial === trial.n && x.body === trial.subject && x.landedAt === s.tick && !x.kick);
      // The scale gives the steps that landed. The eye alone doesn't, so the check waits past the most the one
      // uninked kind could have added were it amplify (two steps a copy) with a step of spread: an effect still
      // in force then was fixed, not only made stronger.
      const copies = s.hook.devices.find((d) => d.n === trial.device)!.mods.filter((k) => k === trial.lone).length;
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
 * Is a landing or an ending on this body, from this trial, watched? From the hand: if the scientist sees it. In the
 * chamber the scientist must be at the console: the trial's subject is watched while it is still in the chamber;
 * others of its kind where they are kept (the rack beside the console), by eye.
 */
function watched(s: GameState, trial: Trial, body: number): boolean {
  const b = bodyOf(s, body);
  if (!b) return false;
  if (trial.from === 'hand') return sees(s, b);
  if (!stationAt(s, 'console')) return false;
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
    /** The line's head, and an echo's flaw line (tallied only when seen), then what was seen. */
    const write = (head: Phrase, seen: Phrase[]) => {
      if (first.echo) flawSeen(s, trial.device, 'echo');
      writeLine(s, trial.n, [head, ...(first.echo ? [{ key: 'hook.flaw.echo.line' }] : []), ...seen]);
    };
    if (first.cells) {
      // On the base: written if the scientist sees the cell struck.
      const c = rayCell(first.cells.ray, first.cells.hit);
      const note = landCells(s, first);
      if (seesCell(s, c.x, c.y)) write({ key: 'hook.line.laterAt', slots: { n: trial.n } }, note);
      continue;
    }
    const subject = bodyOf(s, trial.subject);
    const landed = group.flatMap((l) => land(s, l) ?? []);
    const seen = landed.filter((x) => watched(s, trial, x.body));
    if (subject && seen.some((x) => (trial.from === 'hand' ? x.eye : x.visible))) {
      // An echo writes what it did, never a sign: it is a flaw (SPEC 11.3).
      write({ key: 'hook.line.later', slots: { n: trial.n, who: who(subject) } }, observe(s, first.echo ? { ...trial, lone: null } : trial, seen, true));
    }
    const mine = group.find((l) => l.body === trial.subject);
    if (subject && mine && subject.place === 'chamber' && s.hook.chamber.subject === subject.id) {
      resized(s, subject, landed.find((x) => x.body === subject.id)?.massBefore ?? subject.mass, trial.n);
    }
  }
}

/** Passing effects come to their end and are undone. One seen on its subject is written as worn off. */
function endDue(s: GameState): void {
  for (const e of s.hook.effects.filter((x) => x.until !== null && x.until <= s.tick)) {
    const b = bodyOf(s, e.body);
    const before = b?.mass ?? 0;
    const scale = endEffect(s, e);
    if (!b) continue;
    const c = s.hook.chamber;
    const trial = s.hook.trials[e.trial - 1];
    const isSubject = c.subject === b.id && b.place === 'chamber';
    const seen = e.visible && !e.kick && ((isSubject && stationAt(s, 'console')) || (trial?.from === 'hand' && trial.subject === b.id && sees(s, b)));
    if (seen && trial) {
      const phrases: Phrase[] = [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }];
      if (scale && isSubject) phrases.push({ key: 'hook.obs.mass', slots: { a: mass(scale.a), b: mass(scale.b) } });
      phrases.push({ key: 'hook.obs.woreOff' });
      writeLine(s, trial.n, phrases);
      // A lasting effect, by the inked parts, seen to wear off: fade's sign.
      const ex = trial.expect;
      if (trial.lone && ex && ex.core !== null && ex.lasting === true && !trial.signed && trial.subject === b.id && trial.species) {
        tally(s, trial.lone, 'woreOff', trial.species);
        trial.signed = true;
      }
    }
    if (isSubject && b.mass !== before) resized(s, b, before, e.trial);
  }
  for (const e of endCells(s)) {
    const trial = s.hook.trials[e.trial - 1]!;
    const where = e.door ? s.fixtures.find((f) => f.id === e.door!.id) : e.cells[0];
    if (where && seesCell(s, where.x, where.y)) writeLine(s, trial.n, [{ key: 'hook.line.laterAt', slots: { n: trial.n } }, { key: 'hook.cells.back' }]);
  }
}

/** A passing effect still in force past what the inked parts allow, seen: fix's sign. */
function checkStayed(s: GameState): void {
  for (const e of s.hook.effects) {
    if (e.check === null || e.check > s.tick) continue;
    e.check = null;
    const trial = s.hook.trials[e.trial - 1]!;
    if (!e.visible || e.kick || !watched(s, trial, e.body) || !trial.lone || trial.signed || !trial.species) continue;
    const b = bodyOf(s, e.body)!;
    writeLine(s, trial.n, [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }, { key: 'hook.obs.stayed' }]);
    tally(s, trial.lone, 'stayed', trial.species);
    trial.signed = true;
  }
}

/** A tick of what devices have done: landings due, effects ending (on bodies and the base), effects that stayed. */
export function tickTrials(s: GameState): void {
  landDue(s);
  endDue(s);
  checkStayed(s);
}
