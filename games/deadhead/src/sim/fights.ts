// Text fights (SPEC 15.1), M4b: when pirates or collectors board, an arrest is resisted, or an event turns
// violent. The captain chooses who stands with them from those present (crew may refuse: a line against firing on
// the law, or fed up); the other side has a number, a quality, and a goal. Each round the captain picks press,
// hold, fall back, talk, or run. A round is a check (SPEC 11.2) each way with the strengths' difference as the
// modifier: each side's best fighter's Fighting, numbers, and a doorway held, a weapon's bonus on top. Wounds
// land on particular people, rolled on the `fights` stream: ours through harm (SPEC 8.8, 11.5: a vest a step
// lighter), theirs counted. A side breaks when half of it is down or its nerve fails; most would rather leave
// than die. The soldier's edge: her crew hold their nerve longer. The captain can be killed.

import { FIGHT } from '../content/trouble.ts';
import { HARM, WOUNDS } from '../content/upkeep.ts';
import { learnFromCheck, skillOf } from './body.ts';
import { crossLine } from './crew.ts';
import { type Plan } from './deck.ts';
import { gearBonus, wearsVest } from './gear.ts';
import { harm } from './hazards.ts';
import { addCharge, stopForPaper } from './law.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { spend } from './money.ts';
import { moment } from './moments.ts';
import { CAPTAIN } from './newGame.ts';
import { refusal } from './orders.ts';
import { getPlan } from './plans.ts';
import { nextInt, nextRange, pick } from './rng.ts';
import type { Fight, GameState, Person } from './state.ts';
import { creditName } from './credit.ts';
import { cargoValue, goneFrom, lawPort, trouble, whereNow } from './contacts.ts';
import { collected, roughedUp, stripped, takeCargo, takeIn } from './boarding.ts';
import { COLLECTORS } from '../content/law.ts';
import { EDGES } from '../content/start.ts';

interface FightFrom {
  foe: Fight['foe'];
  who: string;
  where: Fight['where'];
  n: number;
  quality: number;
  contact: number;
  loan: number;
  polity: number;
  sum: number;
}

const GOAL: Record<Fight['foe'], Fight['goal']> = { pirate: 'cargo', collector: 'money', hunter: 'person', law: 'person', thugs: 'money' };

/** Is a person here for it: aboard, or ashore by the lock (SPEC 15.1, "those present"), and on their feet? */
function present(plan: Plan, p: Person, where: Fight['where']): boolean {
  if (p.hurt >= WOUNDS.wounded || p.dying >= 0) return false;
  if (where === 'ship') return true;
  const lock = plan.fixtures.find((f) => f.kind === 'lock');
  return p.id === CAPTAIN || (!!lock && p.at.deck === lock.deck && Math.abs(p.at.x - lock.x) <= 3 && Math.abs(p.at.y - lock.y) <= 3);
}

/** Why a hand won't stand with her (a text key), or null: a line against firing on the law; asleep, down, or fed up (SPEC 9.4, 12.2). */
function standRefused(p: Person, foe: Fight['foe']): string | null {
  if (p.id === CAPTAIN) return null;
  if (foe === 'law' && p.crew?.lines.some((l) => l.id === 'noFiringOnLaw')) return 'refuse.law';
  return refusal(p);
}

/** A fight starts: the sides paper waits for the captain to choose (SPEC 15.1). */
export function startFight(s: GameState, from: FightFrom): void {
  const plan = getPlan(s.ship.plan);
  const nerve = FIGHT.nerve[from.foe];
  const side: number[] = [];
  const refused: { who: number; why: string }[] = [];
  for (const p of s.people) {
    if (!present(plan, p, from.where)) continue;
    const why = standRefused(p, from.foe);
    if (why) refused.push({ who: p.id, why });
    else side.push(p.id);
  }
  s.fight = {
    t: s.time, foe: from.foe, who: from.who, goal: GOAL[from.foe], where: from.where, stage: 'sides', side, refused, fled: [],
    foes: Array.from({ length: Math.max(1, from.n) }, () => 0), quality: from.quality, ground: 0, nerve, round: 0, lines: [], result: '', killed: 0,
    contact: from.contact, loan: from.loan, polity: from.polity, sum: from.sum,
  };
  s.tally.fights++;
  addLog(s, `log.fight.${from.foe}`, { who: from.who, n: from.n });
  for (const r of refused) if (r.why === 'refuse.law') addLog(s, 'log.fight.refusesLaw', { person: `#p${s.people.find((p) => p.id === r.who)!.note}` });
  stopForPaper(s);
}

/** Why the sides can't be so: the captain always stands; only those present and willing. */
function sidesRefused(s: GameState, side: number[]): string | null {
  const f = s.fight;
  if (!f || f.stage !== 'sides') return 'why.noFight';
  if (!Array.isArray(side) || !side.includes(CAPTAIN)) return 'why.badSum';
  return side.every((id) => f.side.includes(id)) ? null : 'why.badSum';
}

/** The sides chosen; the first blow. Against the law that is assault on an officer (SPEC 13.3, 13.5). */
export function chooseSides(s: GameState, side: number[]): boolean {
  if (sidesRefused(s, side)) return false;
  const f = s.fight!;
  f.side = [CAPTAIN, ...side.filter((id) => id !== CAPTAIN).sort((a, b) => a - b)];
  f.stage = 'rounds';
  s.clock.paused = false;
  // A hand who won't fire on the law takes it badly that the captain does (SPEC 12.2).
  if (f.foe === 'law') {
    for (const p of s.people) if (p.crew?.lines.some((l) => l.id === 'noFiringOnLaw')) crossLine(s, p, 'noFiringOnLaw');
    lawCharge(s, f, 'assault');
  }
  f.lines.push({ t: s.time, key: 'fight.line.start', slots: { n: f.side.length, them: f.foes.length, who: f.who } });
  return true;
}

/** A charge laid by the law for a fight (SPEC 13.3): on the system's sheet under way, at the port's office in port. */
function lawCharge(s: GameState, f: Fight, o: 'assault' | 'killing'): void {
  const at = whereNow(s);
  const port = at ? lawPort(s, at.system, f.polity) : s.ship.docked ?? -1;
  if (port < 0) return;
  addCharge(s, at ? `s${at.system}:${f.polity}` : `p${port}`, o, port);
}

/** Ours still in it: on the side, on their feet, not fled. */
function standing(s: GameState, f: Fight): Person[] {
  return f.side.map((id) => s.people.find((p) => p.id === id)).filter((p): p is Person => !!p && p.hurt < WOUNDS.wounded && !f.fled.includes(p.id));
}

const up = (f: Fight) => f.foes.filter((h) => h < FIGHT.downAt).length;

/** Each side's strength (SPEC 15.1): its best fighter's Fighting, numbers, and a doorway held. */
function strengths(s: GameState, f: Fight): { ours: number; theirs: number; weapon: number } {
  const ours = standing(s, f);
  const best = Math.max(0, ...ours.map((p) => skillOf(p, 'fighting')));
  const weapon = Math.max(0, ...ours.map((p) => gearBonus(p, 'fighting')));
  const n = up(f);
  const more = (a: number, b: number) => Math.min(FIGHT.numbersMost, Math.max(0, a - b));
  // Her own ship, a door held, while they haven't gained ground (SPEC 15.1: defending a doorway helps).
  const door = f.where === 'ship' && f.ground === 0 ? FIGHT.doorway : 0;
  return { ours: best + more(ours.length, n) + door, theirs: f.quality + more(n, ours.length), weapon };
}

/** The odds of each choice, percent: to hurt them and to be hurt, a talk, a run. Shown before choosing (SPEC 11.2). */
export function fightOdds(s: GameState, f: Fight): { hit: number; hurt: number; press: [number, number]; fallBack: [number, number]; talk: number; run: number } {
  const st = strengths(s, f);
  const hit = clamp(50 + 20 * (st.ours - st.theirs) + st.weapon, 5, 95);
  const hurt = clamp(50 + 20 * (st.theirs - st.ours), 5, 95);
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  const talk = clamp(50 + 20 * (skillOf(me, 'talking') - FIGHT.talk[f.foe]) + 10 * (f.foes.length - up(f)) + gearBonus(me, 'talking'), 5, 95);
  const runner = runnerOf(s, f);
  const run = clamp(50 + 20 * ((runner ? skillOf(runner, f.where === 'ship' ? 'piloting' : 'fighting') : 0) - FIGHT.run), 5, 95);
  return {
    hit, hurt,
    press: [clamp(hit + FIGHT.press.hit, 5, 95), clamp(hurt + FIGHT.press.hurt, 5, 95)],
    fallBack: [clamp(hit + FIGHT.fallBack.hit, 5, 95), clamp(hurt + FIGHT.fallBack.hurt, 5, 95)],
    talk, run,
  };
}

/** Who makes the run: aboard, the best pilot standing (to the helm, and pull away); ashore, the captain. */
function runnerOf(s: GameState, f: Fight): Person | null {
  const ours = standing(s, f);
  if (f.where === 'shore') return ours.find((p) => p.id === CAPTAIN) ?? null;
  return [...ours].sort((a, b) => skillOf(b, 'piloting') - skillOf(a, 'piloting') || a.id - b.id)[0] ?? null;
}

function roundRefused(s: GameState, choice: string): string | null {
  const f = s.fight;
  if (!f || f.stage !== 'rounds') return 'why.noFight';
  if (!['press', 'hold', 'fallBack', 'talk', 'run'].includes(choice)) return 'why.badSum';
  return null;
}

/** One of ours hurt: a wound (SPEC 11.5) through harm, a vest a step lighter (SPEC 11.6). */
function hurtOne(s: GameState, f: Fight): void {
  const ours = standing(s, f);
  if (!ours.length) return;
  const p = pick(s.rng.fights, ours);
  let n = nextRange(s.rng.fights, FIGHT.harm[0], FIGHT.harm[1]);
  if (wearsVest(p)) n = Math.max(0, n - FIGHT.vest);
  harm(s, p, n);
  f.lines.push({ t: s.time, key: n >= HARM.down ? 'fight.line.downOurs' : n >= WOUNDS.wounded ? 'fight.line.hurtOurs' : 'fight.line.grazedOurs', slots: { person: `#p${p.note}` } });
  // Once one of ours is hurt, the others may break (SPEC 15.1); the soldier's edge, they hold longer (SPEC 11.4).
  const nerve = EDGES[s.setup.applicant.background].nerve;
  for (const q of standing(s, f)) {
    if (q.id === CAPTAIN || q.id === p.id || !q.crew) continue;
    const odds = Math.floor((Math.max(0, FIGHT.breakPercent - Math.floor(q.crew.loyalty / FIGHT.loyaltyPer)) * nerve) / 100);
    if (nextInt(s.rng.fights, 100) < odds) {
      f.fled.push(q.id);
      f.lines.push({ t: s.time, key: 'fight.line.fled', slots: { person: `#p${q.note}` } });
    }
  }
}

/** One of theirs hurt: down at FIGHT.downAt, dead at 100. */
function hitOne(s: GameState, f: Fight): void {
  const on = f.foes.map((h, i) => (h < FIGHT.downAt ? i : -1)).filter((i) => i >= 0);
  if (!on.length) return;
  const i = pick(s.rng.fights, on);
  const n = nextRange(s.rng.fights, FIGHT.harm[0], FIGHT.harm[1]);
  f.foes[i] = Math.min(100, f.foes[i]! + n);
  f.nerve -= FIGHT.perHit;
  if (f.foes[i]! >= FIGHT.downAt) {
    f.nerve -= FIGHT.perDown;
    if (f.foes[i]! >= 100) f.killed++;
  }
  f.lines.push({ t: s.time, key: f.foes[i]! >= 100 ? 'fight.line.killed' : f.foes[i]! >= FIGHT.downAt ? 'fight.line.downTheirs' : 'fight.line.hitTheirs', slots: { who: f.who } });
}

/** A round (SPEC 15.1): the choice, the checks both ways, who is hurt, and whether a side breaks. */
export function fightRound(s: GameState, choice: 'press' | 'hold' | 'fallBack' | 'talk' | 'run'): boolean {
  if (roundRefused(s, choice)) return false;
  const f = s.fight!;
  const o = fightOdds(s, f);
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  const r = s.rng.fights;
  f.round++;
  let free = false;
  if (choice === 'talk') {
    const pass = nextInt(r, 100) < o.talk;
    learnFromCheck(s, me, 'talking', FIGHT.talk[f.foe], pass);
    f.lines.push({ t: s.time, key: pass ? 'fight.line.talked' : 'fight.line.talkFailed', slots: { who: f.who } });
    if (pass) return over(s, f, 'terms');
    free = true;
  } else if (choice === 'run') {
    const pass = nextInt(r, 100) < o.run;
    const runner = runnerOf(s, f);
    if (runner) learnFromCheck(s, runner, f.where === 'ship' ? 'piloting' : 'fighting', FIGHT.run, pass);
    f.lines.push({ t: s.time, key: pass ? `fight.line.ran.${f.where}` : 'fight.line.runFailed', slots: { who: f.who } });
    if (pass) return over(s, f, 'ran');
    free = true;
  }
  const [hit, hurt] = free ? [0, clamp(o.hurt + FIGHT.free, 5, 95)] : choice === 'press' ? o.press : choice === 'fallBack' ? o.fallBack : [o.hit, o.hurt];
  const fighter = [...standing(s, f)].sort((a, b) => skillOf(b, 'fighting') - skillOf(a, 'fighting') || a.id - b.id)[0];
  if (!free) {
    const pass = nextInt(r, 100) < hit;
    if (fighter) learnFromCheck(s, fighter, 'fighting', f.quality, pass);
    if (pass) hitOne(s, f);
    else f.lines.push({ t: s.time, key: 'fight.line.missed', slots: {} });
  }
  if (nextInt(r, 100) < hurt) hurtOne(s, f);
  if (choice === 'press') f.ground = Math.max(0, f.ground - 1);
  if (choice === 'fallBack') {
    f.ground++;
    f.lines.push({ t: s.time, key: 'fight.line.gaveGround', slots: { who: f.who } });
  }
  // Who breaks: they, at half down or out of nerve; we, the captain down, nobody standing, or their goal reached.
  if (up(f) * 2 <= f.foes.length || f.nerve <= 0) return over(s, f, 'won');
  if (me.hurt >= WOUNDS.wounded || !standing(s, f).length || f.ground >= 3) return over(s, f, 'lost');
  return true;
}

/** It is over: what happened is written; what it costs comes when the paper is read (`fightOver`). */
function over(s: GameState, f: Fight, result: Fight['result']): boolean {
  f.result = result;
  f.stage = 'over';
  if (result === 'won') s.tally.won++;
  if (result === 'lost') s.tally.lost++;
  if (result !== 'ran') f.lines.push({ t: s.time, key: `fight.line.${result}.${f.foe}`, slots: { who: f.who } });
  stopForPaper(s);
  return true;
}

/**
 * The paper read: what the fight's end costs or gains (SPEC 15.1, 10.7, 13.5). Won, they go (against the law, she
 * is wanted for it). Lost, they have what they came for: pirates her cargo and cash, collectors what is due, the
 * law and hunters take her in. On terms: pirates half, collectors what is due, the law and hunters take her in
 * quietly. Ran: aboard, the chase is on again; ashore, she is back aboard.
 */
export function fightOver(s: GameState): boolean {
  const f = s.fight;
  if (!f || f.stage !== 'over') return false;
  s.fight = null;
  s.clock.paused = false;
  const c = trouble(s);
  if (f.killed > 0 && f.foe === 'law') lawCharge(s, f, 'killing');
  const leave = () => {
    if (c) goneFrom(s, c, 'done');
    if (s.flight) s.flight.hove = false;
  };
  addLog(s, `log.fight.end.${f.result}`, { who: f.who });
  moment(s, `moment.fight.${f.result}`, { who: f.who, foe: `@fight.foe.${f.foe}` });
  if (f.result === 'ran') {
    if (c && s.flight) {
      c.stage = 'chase';
      c.range = 2500;
      s.flight.hove = false;
    }
    return true;
  }
  if (f.result === 'won') {
    if (f.foe === 'collector') creditName(s, COLLECTORS.name);
    leave();
    return true;
  }
  const half = f.result === 'terms';
  if (f.foe === 'law' || f.foe === 'hunter') {
    takeIn(s, f.polity, '', [], [], false);
    return true;
  }
  if (f.foe === 'collector') {
    const got = stripped(s, f.sum, true, 'credit');
    collected(s, f, got);
    if (!half) roughedUp(s);
  } else if (f.foe === 'pirate') {
    // On terms, half their price (cash, then cargo); beaten, everything in the hold and their price in cash.
    if (half) stripped(s, Math.floor(f.sum / 2), false, 'pirates');
    else {
      takeCargo(s, cargoValue(s), false);
      const cash = Math.min(s.money, f.sum);
      if (cash > 0) spend(s, 'pirates', cash);
    }
  } else {
    const cash = Math.min(s.money, half ? Math.floor(f.sum / 2) : f.sum);
    if (cash > 0) spend(s, 'event', cash);
  }
  leave();
  s.saveMarks++;
  return true;
}

/** A fight ashore or at the berth from an event or collectors: where there is no contact (SPEC 15.1). */
export function fightAt(s: GameState, from: Omit<FightFrom, 'contact' | 'where'> & { where?: Fight['where'] }): void {
  startFight(s, { contact: -1, where: from.where ?? 'shore', ...from });
}
