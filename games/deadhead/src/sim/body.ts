// The body (SPEC 10.6, 11.1, 11.3): fatigue, the skill a tired person really has, and experience. Fatigue
// rises awake (faster at hard work), falls asleep in a berth, and a little at rest; tired costs a level,
// exhausted two and nodding off on watch, and at 100 a person drops where they stand. Experience comes from
// the hours at a station or a task in its skill, and from checks; each level costs more than the last.

import { woundPenalty } from './wounds.ts';
import { FATIGUE, LEARN } from '../content/crew.ts';
import { SKILLS } from '../content/start.ts';
import { HOUR } from '../content/tuning.ts';
import { traitPercent } from './crew.ts';
import { fixture, type Plan } from './deck.ts';
import { addLog } from './log.ts';
import { chance } from './rng.ts';
import { HARM } from '../content/upkeep.ts';
import { staleAir } from './upkeep.ts';
import type { GameState, Person, Skill } from './state.ts';

/** Fatigue is held in units of a point an hour per ds, so +4 an hour is +4 a ds. */
export const FATIGUE_POINT = HOUR;
const MOST = FATIGUE.out * FATIGUE_POINT;

export function fatigueOf(p: Person): number {
  return Math.floor(p.fatigue / FATIGUE_POINT);
}

/** SPEC 10.6: what fatigue takes off every skill. */
function tiredBy(p: Person): number {
  const f = fatigueOf(p);
  return f >= FATIGUE.exhausted ? 2 : f >= FATIGUE.tired ? 1 : 0;
}

/** The skill a person brings now: their level less what fatigue takes. */
export function skillOf(p: Person, k: Skill): number {
  return Math.max(0, p.skills[k] - tiredBy(p) - woundPenalty(p, k));
}

/** The skill a station is worked with (SPEC 9.3), by fixture kind. */
function stationSkill(kind: string): Skill | null {
  return kind === 'helm' || kind === 'console' ? 'piloting' : kind === 'board' ? 'mechanics' : kind === 'stove' ? 'cooking' : kind === 'cot' ? 'medicine' : null;
}

/** Lying in a berth asleep (a bed or bunk, manned), or dropped where they stand. */
export function asleep(plan: Plan, p: Person): boolean {
  if (p.dozing) return true;
  const t = p.task;
  if (t?.kind !== 'man' || !t.doing) return false;
  const k = fixture(plan, t.station)?.kind;
  return k === 'bed' || k === 'bunk';
}

/**
 * Coming in to a port wakes the ship (SPEC 10.6; the user, 2026-12-05): whoever dropped asleep where they stood
 * comes round, as tired as they were, and the captain gets up out of her berth. Someone down with a wound stays down.
 */
export function wakeForPort(s: GameState, plan: Plan): void {
  for (const p of s.people) {
    const was = asleep(plan, p);
    if (p.dozing && p.hurt < HARM.wake) p.dozing = false;
    if (p.role !== 'captain' || p.dozing || !was) continue;
    if (asleep(plan, p)) p.task = null;
    addLog(s, 'log.wokeInPort');
  }
}

function resting(plan: Plan, p: Person): boolean {
  const t = p.task;
  return t?.kind === 'man' && t.doing && fixture(plan, t.station)?.kind === 'table';
}

/** Hours to go from level `n` to the next (SPEC 11.3). */
export function levelHours(n: number): number {
  return (n + 1) * LEARN.levelHours;
}

/** Add experience (in ds of work) to a skill, with the person's way of learning; a level when it is enough. */
export function learn(s: GameState, p: Person, k: Skill, ds: number): void {
  if (ds <= 0 || p.skills[k] >= 5) return;
  const pct = p.crew ? traitPercent(p.crew.traits, 'learn') : 100;
  p.xp[k] += Math.floor((ds * pct) / 100);
  const need = levelHours(p.skills[k]) * HOUR;
  if (p.xp[k] >= need) {
    p.xp[k] -= need;
    p.skills[k]++;
    addLog(s, 'log.levelUp', { person: `#p${p.note}`, skill: `@skill.${k}`, level: `@level.${p.skills[k]}` });
  }
}

/** SPEC 11.3: a check is a lump of experience, more for a hard one and double for a failure. */
export function learnFromCheck(s: GameState, p: Person, k: Skill, difficulty: number, passed: boolean): void {
  const hours = (LEARN.checkHours + LEARN.checkPerDifficulty * difficulty) * (passed ? 1 : 2);
  learn(s, p, k, hours * HOUR);
}

/** Is anyone aboard at least a level better at this, at the bench too (SPEC 11.3)? */
function teacherBeside(s: GameState, p: Person, k: Skill): boolean {
  const t = p.task;
  if (t?.kind !== 'man') return false;
  return s.people.some((q) => q.id !== p.id && q.skills[k] > p.skills[k] && q.task?.kind === 'man' && q.task.doing && q.task.station === t.station);
}

/** Each person, as time moves (SPEC 10.6, 11.3): fatigue up or down, dropping off, waking, and experience. */
export function bodyStep(s: GameState, plan: Plan, dt: number): void {
  const docked = s.ship.docked !== null && s.flight === null;
  for (const p of s.people) {
    // Fatigue. Time passed in port is time ashore: everyone gets their sleep (M2).
    if (docked || asleep(plan, p)) p.fatigue = Math.max(0, p.fatigue - FATIGUE.asleep * dt);
    else if (resting(plan, p)) p.fatigue = Math.max(0, p.fatigue - FATIGUE.rest * dt);
    else {
      const hard = p.task?.kind === 'repair' && p.task.doing ? FATIGUE.hardWork : FATIGUE.awake;
      const pct = p.crew ? traitPercent(p.crew.traits, 'tire') : 100;
      // Stale air tires everyone a point an hour more (SPEC 8.3).
      const stale = s.flight && staleAir(s) ? 1 : 0;
      p.fatigue = Math.min(MOST, p.fatigue + Math.floor(((hard + stale) * dt * pct) / 100));
    }
    const f = fatigueOf(p);
    const hour = Math.floor((s.time + dt) / HOUR) !== Math.floor(s.time / HOUR);
    // Nobody drops in port: the hours there are rest already (SPEC 10.6).
    if (docked) {
      if (p.dozing && f < FATIGUE.wakeBelow && p.hurt < HARM.wake) p.dozing = false;
    } else if (!p.dozing && f >= FATIGUE.out) {
      p.dozing = true;
      addLog(s, 'log.dropped', { person: `#p${p.note}` });
    } else if (!p.dozing && f >= FATIGUE.exhausted && hour && onWatch(plan, p) && chance(s.rng.crew, FATIGUE.nod, 100)) {
      p.dozing = true;
      addLog(s, 'log.noddedOff', { person: `#p${p.note}` });
    } else if (p.dozing && f < FATIGUE.wakeBelow && p.hurt < HARM.wake) p.dozing = false;
    if (p.dozing || docked) continue;
    // Experience: the hours at a station in its skill, a repair, training at the bench.
    const t = p.task;
    if (!t || !t.doing) continue;
    if (t.kind === 'repair') learn(s, p, 'mechanics', dt);
    else if (t.kind === 'man') {
      if (t.skill) learn(s, p, t.skill, teacherBeside(s, p, t.skill) ? Math.floor((dt * LEARN.taught) / 100) : dt);
      else {
        const k = stationSkill(fixture(plan, t.station)?.kind ?? '');
        if (k) learn(s, p, k, dt);
      }
    }
  }
}

/** Standing a watch: at the helm, the console, or the engine board. */
function onWatch(plan: Plan, p: Person): boolean {
  const t = p.task;
  if (t?.kind !== 'man' || !t.doing) return false;
  const k = fixture(plan, t.station)?.kind;
  return k === 'helm' || k === 'console' || k === 'board';
}

/** A fresh person: no experience, rested. */
export function freshXp(): Record<Skill, number> {
  const xp = {} as Record<Skill, number>;
  for (const k of SKILLS) xp[k] = 0;
  return xp;
}
