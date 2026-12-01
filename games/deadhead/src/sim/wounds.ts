// Wounds and death (SPEC 11.5), M4. Harm (SPEC 8.8) is read as a wound: grazed (a level off the physical
// skills), wounded (walks slowly, works at half), grave at 100: down, and dying within hours unless someone
// treats them (a Medicine check, beside them; a doctor ashore). A treated wound heals faster. A crew member's
// death is felt by those bonded to them; the captain's ends the run (Q29, SPEC 20's M4 block).

import { gearBonus } from './gear.ts';
import { HOUR } from '../content/tuning.ts';
import { HARM, MEDICAL, PHYSICAL, WOUNDS } from '../content/upkeep.ts';
import { learnFromCheck, skillOf } from './body.ts';
import { bondOf, crewOf, takeOff } from './crew.ts';
import { index, inside, type Plan } from './deck.ts';
import { airAt, fireAt } from './hazards.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { spend } from './money.ts';
import { moment } from './moments.ts';
import { CAPTAIN } from './newGame.ts';
import { portOf } from './port.ts';
import { nextInt } from './rng.ts';
import type { GameState, Node, Person, Skill } from './state.ts';
import { AIR } from '../content/upkeep.ts';

type Wound = '' | 'grazed' | 'wounded' | 'grave';

export function woundOf(p: Person): Wound {
  return p.hurt >= HARM.down ? 'grave' : p.hurt >= WOUNDS.wounded ? 'wounded' : p.hurt >= WOUNDS.grazed ? 'grazed' : '';
}

/** A wound's cost to a skill (SPEC 11.5): a level off the physical skills. */
export function woundPenalty(p: Person, k: Skill): number {
  return p.hurt >= WOUNDS.grazed && (PHYSICAL as readonly string[]).includes(k) ? 1 : 0;
}

/** Walking wounded take longer a tile: the percent of the time a tile takes. */
export function woundedPercent(p: Person): number {
  return woundOf(p) === 'wounded' ? WOUNDS.walkPercent : 100;
}

/** The healing rate's percent: a treated wound heals faster. */
export function healPercent(p: Person): number {
  return p.treated ? WOUNDS.treatedPercent : 100;
}

/** The difficulty of treating `patient` (SPEC 11.5): their own wound at the cot is harder. */
function difficulty(medic: Person, patient: Person): number {
  return medic.id === patient.id ? WOUNDS.difficulty.self : woundOf(patient) === 'grave' ? WOUNDS.difficulty.grave : WOUNDS.difficulty.wounded;
}

/** The chance a treatment takes (SPEC 11.2): Medicine against the wound, worse with no medical stores aboard. */
export function treatChance(s: GameState, medic: Person, patient: Person): number {
  // A medical kit (SPEC 11.6) helps away from the cot: anywhere but one's own wound, which is treated on it.
  const kit = medic.id === patient.id ? 0 : gearBonus(medic, 'medicine');
  const stores = s.ship.medical > 0 ? 0 : MEDICAL.without;
  return clamp(50 + 20 * (skillOf(medic, 'medicine') - difficulty(medic, patient)) + kit - stores, 5, 95);
}

/** A walkable tile beside a person (or theirs, for treating oneself at the cot), nearest the medic first. */
function besideOf(plan: Plan, at: Node, from: Node): Node | null {
  let best: Node | null = null;
  let d = Infinity;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    const m = { deck: at.deck, x: at.x + dx, y: at.y + dy };
    if (!inside(plan, m) || !plan.walkable[index(plan, m)]) continue;
    const dd = (m.deck === from.deck ? 0 : 1000) + Math.abs(m.x - from.x) + Math.abs(m.y - from.y);
    if (dd < d) {
      d = dd;
      best = m;
    }
  }
  return best;
}

/** Why `medic` can't treat `patient` (a text key), or null. One's own wound only at the cot; a grave one by someone else. */
export function treatRefused(s: GameState, plan: Plan, medicId: number, patientId: number): string | null {
  const medic = s.people.find((p) => p.id === medicId);
  const patient = s.people.find((p) => p.id === patientId);
  if (!medic || !patient || patient.hurt < WOUNDS.wounded || patient.treated) return 'why.noWound';
  if (medic.dozing) return 'why.asleep';
  if (medic.id === patient.id) return plan.fixtures.some((f) => f.kind === 'cot') ? null : 'why.noCot';
  return besideOf(plan, patient.at, medic.at) ? null : 'why.noPlace';
}

/** Where `medic` stands to treat `patient`: beside them, or (their own wound) at the cot. */
export function treatSpot(_s: GameState, plan: Plan, medic: Person, patient: Person): Node | null {
  if (medic.id === patient.id) {
    const cot = plan.fixtures.find((f) => f.kind === 'cot');
    const u = cot?.use[0];
    return cot && u ? { deck: cot.deck, x: cot.x + u.x, y: cot.y + u.y } : null;
  }
  return besideOf(plan, patient.at, medic.at);
}

/** The treatment's work is done: the check, and what it gives (SPEC 11.5). */
export function finishTreat(s: GameState, medic: Person, patientId: number): boolean {
  const patient = s.people.find((p) => p.id === patientId);
  if (!patient) return true;
  const chance = treatChance(s, medic, patient);
  // A pack of the stores goes into it, whether it takes or not (SPEC 8.7).
  if (s.ship.medical > 0) s.ship.medical--;
  const pass = nextInt(s.rng.wounds, 100) < chance;
  learnFromCheck(s, medic, 'medicine', difficulty(medic, patient), pass);
  if (!pass) {
    addLog(s, 'log.treatFailed', { person: `#p${medic.note}`, patient: `#p${patient.note}`, chance });
    return false;
  }
  stabilise(s, patient);
  addLog(s, 'log.treated', { person: `#p${medic.note}`, patient: `#p${patient.note}`, chance });
  return true;
}

/** Treated: a grave wound no longer kills (they are still down a while), and every wound heals faster. */
function stabilise(s: GameState, p: Person): void {
  p.treated = true;
  if (p.dying >= 0) {
    p.dying = -1;
    p.hurt = WOUNDS.stable;
    s.alerts = s.alerts.filter((a) => !(a.kind === 'dying' && a.who === p.id));
  }
}

/** A doctor ashore (SPEC 11.5): in a port of size 2+, for a fee. */
export function doctorRefused(s: GameState, patientId: number): string | null {
  const p = s.people.find((q) => q.id === patientId);
  if (s.ship.docked === null || (portOf(s, s.ship.docked)?.size ?? 0) < WOUNDS.doctorSize) return 'why.noDoctor';
  if (!p || p.hurt < WOUNDS.wounded || p.treated) return 'why.noWound';
  if (WOUNDS.doctor > s.money) return 'why.short';
  return null;
}

export function callDoctor(s: GameState, patientId: number): boolean {
  if (doctorRefused(s, patientId)) return false;
  const p = s.people.find((q) => q.id === patientId)!;
  spend(s, 'medical', WOUNDS.doctor);
  stabilise(s, p);
  addLog(s, 'log.doctor', { patient: `#p${p.note}`, fee: WOUNDS.doctor });
  return true;
}

/** What killed them, as the hazards have it (SPEC 8.8): thin air, fire, hunger, or their wounds. */
function causeOf(s: GameState, plan: Plan, p: Person): string {
  if (airAt(s, plan, p.at) < AIR.thin) return 'vacuum';
  if (fireAt(s, index(plan, p.at)) > 0) return 'fire';
  if (s.hungry >= 0) return 'hunger';
  return 'wounds';
}

/** A death (SPEC 11.5, 14.4): the captain's ends the run; a hand's is felt by everyone aboard, most by friends. */
function die(s: GameState, plan: Plan, p: Person): void {
  const cause = causeOf(s, plan, p);
  s.deaths.push({ note: p.note, role: p.role, t: s.time, place: s.ship.docked ?? s.flight?.to ?? -1, cause, crew: p.crew ? JSON.parse(JSON.stringify(p.crew)) : null });
  s.tally.deaths++;
  s.alerts = s.alerts.filter((a) => !(a.kind === 'dying' && a.who === p.id));
  addLog(s, 'log.died', { person: `#p${p.note}`, cause: `@cause.${cause}` });
  moment(s, 'moment.died', { person: `#p${p.note}`, cause: `@cause.${cause}` });
  if (p.id === CAPTAIN) {
    s.ending = { kind: 'dead', t: s.time, flyOn: false, by: cause };
    s.saveMarks++;
    return;
  }
  for (const q of crewOf(s)) {
    if (q.id === p.id) continue;
    const c = q.crew!;
    c.mood = clamp(c.mood + WOUNDS.allMood + (bondOf(s, p.id, q.id) >= WOUNDS.bondedAt ? WOUNDS.bondedMood : 0), 0, 100);
  }
  takeOff(s, p, 'dead');
}

/**
 * Each step time moves (sim/step.ts): someone come to a grave wound starts dying, with an alert (action pace,
 * paused); someone dying past their hours dies.
 */
export function woundStep(s: GameState, plan: Plan): void {
  for (const p of [...s.people]) {
    if (p.hurt >= HARM.down && p.dying < 0) {
      p.treated = false;
      p.dying = s.time + WOUNDS.dyingHours * HOUR;
      s.alerts.push({ id: s.nextId++, kind: 'dying', component: null, room: -1, who: p.id });
      s.clock.pace = 'action';
      s.clock.paused = true;
      s.wait = null;
      if (s.plan) s.plan.broken = true;
      addLog(s, 'log.dying', { person: `#p${p.note}`, hours: WOUNDS.dyingHours });
    } else if (p.dying >= 0 && s.time >= p.dying) {
      die(s, plan, p);
      if (s.ending) return;
    }
    if (p.hurt === 0 && p.treated) p.treated = false;
  }
}
