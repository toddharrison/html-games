// The inspection at a berth (SPEC 13.4, 13.5), M4: a check by strictness and standing; the customs declaration,
// on which the captain ticks what is aboard, signed with an answer: comply, bluff (Talking against strictness),
// or bribe (Talking and marks against corruption); then, unless an answer came off, the inspectors come aboard
// as two figures who walk to the open hold and to each hidden compartment, looking, and roll the search. The
// papers (permits, forgeries, the registry) and the people aboard are checked at the open hold. What was left
// off the declaration and found is a false declaration (2 more). Delivery waits until they have gone.

import { MAIL } from '../content/mail.ts';
import { moveName, postOf, sackOpenChance, sealRespected } from './mail.ts';
import { checkRumours } from './rumours.ts';
import { liftFound } from './work.ts';
import { gearBonus } from './gear.ts';
import { BLUFF, BRIBE, INSPECTORS, LAW, PAPERS, SEARCH } from '../content/law.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { learnFromCheck, skillOf } from './body.ts';
import { crossLine, takeOff } from './crew.ts';
import { type Plan } from './deck.ts';
import { addCharge, arrest, authorityHere, bannedAboard, chargeHere, corruptionHere, standingAt, standingStep, stopForPaper } from './law.ts';
import { armsAgainst, takeArms } from './gear.ts';
import { goneFrom, lawPort, trouble, whereNow } from './contacts.ts';
import { takeIn } from './boarding.ts';
import type { Offence } from '../content/law.ts';
import { berthBusiness } from './port.ts';
import { addLog } from './log.ts';
import { lawAt } from './market.ts';
import { clamp } from './math.ts';
import { spend } from './money.ts';
import { moment } from './moments.ts';
import { CAPTAIN } from './newGame.ts';
import { permitFor, tieDowns } from './papers.ts';
import { getPlan } from './plans.ts';
import { nextInt } from './rng.ts';
import type { Government } from './sector/types.ts';
import type { Charge, Contact, GameState, Inspection, Node, Walker } from './state.ts';
import { holdStands, panelStand } from './stowage.ts';
import { stationSpot } from './tasks.ts';
import { walk } from './walk.ts';
import { sendNear } from './standing.ts';

/** The chance (percent) of a check at a berth (or by a patrol, M4b) of `place`: strictness and her standing (hidden by a forged registry). Wanted: certain. */
export function customsChance(s: GameState, g: Government, place = s.ship.docked!): number {
  const c = LAW.customs;
  const sum = s.law.registry > 0 ? 0 : standingAt(s, place).sum;
  if (sum >= LAW.wantedAt) return 100;
  return clamp(c.base + c.perStrict * g.strictness.value + c.perPoint * sum, c.least, c.most);
}

/** The smuggler's edge (SPEC 11.4): her own compartments hide better, and her bluffs are better told. */
function smuggler(s: GameState): boolean {
  return s.setup.applicant.background === 'exSmuggler';
}

/** SPEC 13.5: the chance a bluff is believed. */
function bluffChance(s: GameState, g: Government): number {
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  return clamp(BLUFF.base + BLUFF.perPoint * (skillOf(me, 'talking') - g.strictness.value) + (smuggler(s) ? BLUFF.smuggler : 0) + gearBonus(me, 'talking'), BLUFF.least, BLUFF.most);
}

/** SPEC 13.5: the bribe asked, and the chance it is taken. The chance is the same for a sergeant at a raided card table (SPEC 7.7). */
export function bribeOf(s: GameState, g: Government, place: number): { sum: number; chance: number } {
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  const sum = BRIBE.base + BRIBE.perStrict * g.strictness.value;
  const chance = clamp(BRIBE.chance + BRIBE.perCorrupt * corruptionHere(s, g, place) + BRIBE.perTalking * skillOf(me, 'talking') - BRIBE.perStrictLess * g.strictness.value + gearBonus(me, 'talking'), BRIBE.least, BRIBE.most);
  return { sum, chance };
}

/** Goods in the open hold, in GOODS order: what the declaration lists before she ticks anything. */
function openGoods(s: GameState): Good[] {
  return GOODS.filter((g) => s.ship.cargo.some((l) => l.good === g && l.hidden === undefined));
}

/** Every good aboard, in GOODS order: the hold, the compartments, and what a fence put in the sacks. */
function goodsAboard(s: GameState): Good[] {
  return GOODS.filter((g) => s.ship.cargo.some((l) => l.good === g) || s.ship.mail.some((b) => b.hidden?.good === g));
}

/**
 * On arrival at a port under a government (sim/port.ts `arrive`): rolled on the `law` stream every time, so the
 * roll is no tell. Wanted or worse (and no forged registry to hide it) she is arrested on contact; else the
 * declaration is handed over to be signed, and the roll decides whether customs then comes aboard to look.
 * `sure`: a check that comes (the tour's shortcut and the tests).
 */
export function inspectAtBerth(s: GameState, sure = false): void {
  const g = authorityHere(s);
  if (!g) return;
  const roll = nextInt(s.rng.law, 100);
  // Her notes (SPEC 5.8, M5a): a berth under this government, and whether it searched her; what she heard of it settled.
  const place = s.ship.docked!;
  const seen = lawSeenOf(s, g.polity);
  seen.berths++;
  checkRumours(s, { patrol: { polity: g.polity, system: s.sector.places[place]!.system } });
  const check = sure || roll < customsChance(s, g);
  if (check) seen.checks++;
  const { sum } = standingAt(s, place);
  if (check && sum >= LAW.wantedAt && s.law.registry <= 0) {
    // Arrested on contact: what is in plain sight in the hold is charged and seized too.
    const found = bannedAboard(s, true);
    const charges = found.map((f) => chargeHere(s, f.tons >= LAW.loadTons ? 'bannedLoad' : 'banned')!.id);
    arrest(s, charges, found);
    return;
  }
  openInspection(s, g, place, '', check);
}

/**
 * The declaration on the counter (or brought aboard by a patrol, `auth` its system's sheet): thoroughness, the
 * bribe, the odds, and whether they will look (a patrol always does).
 */
function openInspection(s: GameState, g: Government, place: number, auth: string, check = true): void {
  const sum = standingAt(s, place).sum;
  const tipped = s.law.tips.includes(g.polity);
  s.law.tips = s.law.tips.filter((x) => x !== g.polity);
  const b = bribeOf(s, g, place);
  const thorough = clamp(g.strictness.value + standingStep(s.law.registry > 0 ? 0 : sum) + (tipped ? SEARCH.tip : 0), 0, 5);
  s.law.inspection = {
    t: s.time, place, polity: g.polity, stage: 'declare', check, declared: openGoods(s), thorough, bribe: b.sum, bluffOdds: bluffChance(s, g), bribeOdds: b.chance,
    answer: '', passed: false, party: [], stops: [], stop: 0, look: 0, opened: [], found: [], lied: false, charges: [], taken: [], ...(auth ? { auth } : {}),
  };
  if (check) s.tally.inspections++;
  addLog(s, auth ? 'log.inspectionTransit' : 'log.declaration', { gov: `#g${g.polity}` });
  stopForPaper(s);
}

/**
 * A patrol alongside (SPEC 10.7, 13.4, M4b): the same declaration and the inspectors through the lock, under the
 * government's law as its port in this system reads it; charges go on the system's sheet (the squadron's).
 */
export function inspectInTransit(s: GameState, c: Contact): void {
  const g = s.sector.governments.find((x) => x.polity === c.polity);
  const at = whereNow(s);
  const place = at ? lawPort(s, at.system, c.polity) : -1;
  if (!g || !at || place < 0) {
    goneFrom(s, c, 'done');
    return;
  }
  openInspection(s, g, place, `s${at.system}:${c.polity}`);
}

/** The government an inspection is held for. */
function govOf(s: GameState, i: Inspection): Government {
  return s.sector.governments.find((g) => g.polity === i.polity)!;
}

/** A charge laid by the inspection: at the port's office at a berth, on the system's sheet under way. */
function chargeFor(s: GameState, i: Inspection, o: Offence): Charge | null {
  return i.auth ? addCharge(s, i.auth, o, i.place) : chargeHere(s, o);
}

/**
 * Why the declaration can't be signed or answered so (a text key), or null. Signed at `declare` (`sign` alone, or
 * an answer given ahead in case they look); answered at `called` (the goods as signed).
 */
function declareRefused(s: GameState, goods: readonly Good[], answer: string): string | null {
  const i = s.law.inspection;
  if (!i || (i.stage !== 'declare' && i.stage !== 'called')) return 'why.noInspection';
  if (!Array.isArray(goods) || goods.some((g) => !GOODS.includes(g))) return 'why.badSum';
  if (!['sign', 'comply', 'bluff', 'bribe'].includes(answer) || (answer === 'sign' && i.stage !== 'declare')) return 'why.badSum';
  if (answer === 'bribe' && i.bribe > s.money) return 'why.short';
  return null;
}

/**
 * The declaration signed (SPEC 13.4): not checked, customs waves her through on her word, true or not; checked,
 * they mean to come aboard, and the answer (SPEC 13.5) is given then, or with the signature if given ahead.
 */
export function declare(s: GameState, goods: readonly Good[], answer: 'sign' | 'comply' | 'bluff' | 'bribe'): boolean {
  if (declareRefused(s, goods, answer)) return false;
  const i = s.law.inspection!;
  const plan = getPlan(s.ship.plan);
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  if (i.stage === 'declare') {
    i.declared = GOODS.filter((g) => goods.includes(g));
    // Anyone aboard who keeps their word takes a false declaration badly (SPEC 12.2).
    if (goodsAboard(s).some((g) => !i.declared.includes(g))) {
      for (const p of s.people) if (p.crew?.lines.some((l) => l.id === 'keepsWord')) crossLine(s, p, 'keepsWord');
    }
    if (!i.check) {
      s.clock.paused = false;
      addLog(s, 'log.wavedThrough', { gov: `#g${i.polity}` });
      finish(s, true);
      return true;
    }
    if (answer === 'sign') {
      i.stage = 'called';
      if (!i.auth) addLog(s, 'log.inspection', { gov: `#g${i.polity}` });
      s.saveMarks++;
      return true;
    }
  }
  if (answer === 'sign') return false;
  i.answer = answer;
  s.clock.paused = false;
  if (answer !== 'comply') {
    const odds = answer === 'bluff' ? i.bluffOdds : i.bribeOdds;
    const pass = nextInt(s.rng.inspect, 100) < odds;
    learnFromCheck(s, me, 'talking', answer === 'bluff' ? 2 : 1, pass);
    i.passed = pass;
    if (pass && answer === 'bribe') {
      spend(s, 'bribes', i.bribe);
      s.tally.bribes++;
      lawSeenOf(s, i.polity).bribes++;
      addLog(s, 'log.bribed', { sum: i.bribe });
      moment(s, 'moment.bribed', { sum: i.bribe, place: `#l${i.place}` });
      finish(s);
      return true;
    }
    if (pass) {
      // Believed: they take her word, and the declaration is all they look at.
      s.tally.bluffs++;
      addLog(s, 'log.bluffed');
      lookAt(s, -1, true);
      finish(s);
      return true;
    }
    i.thorough = clamp(i.thorough + SEARCH.failed, 0, 5);
    if (answer === 'bribe') {
      const c = chargeFor(s, i, 'bribe');
      if (c) i.charges.push(c.id);
    }
    addLog(s, answer === 'bribe' ? 'log.bribeRefused' : 'log.bluffFailed');
  } else addLog(s, 'log.complied');
  // Aboard: the open hold, then each compartment.
  const lock = plan.fixtures.find((f) => f.kind === 'lock');
  const start = (lock && stationSpot(plan, lock.id)) || plan.start;
  i.party = Array.from({ length: INSPECTORS.party }, () => ({ at: { ...start }, path: [], along: 0 }));
  // The open hold by its stacks, from the doors in (a glance at each, `-2 - band`), the look and its verdict at
  // the deepest (`-1`); then the panels along the hold's sides, a compartment each.
  const stacks = holdStands(s, plan).length;
  i.stops = [...Array.from({ length: Math.max(0, stacks - 1) }, (_, k) => -2 - (stacks - 1 - k)), -1, ...s.ship.compartments.map((_, k) => k)];
  i.stage = 'search';
  i.stop = 0;
  i.look = 0;
  goToStop(s, plan, i, start);
  return true;
}

/**
 * The tile an inspector stands on to look at a stop (SPEC 13.4): a stack in the open hold (`-2 - band`, or `-1`
 * for the deepest), the hold's side by a compartment's panels, and failing those the tie-downs, else `fallback`.
 */
function stopTile(s: GameState, plan: Plan, stop: number, fallback: Node): Node {
  const t = tieDowns(plan);
  const usual = (t && stationSpot(plan, t)) || fallback;
  if (stop >= 0) return panelStand(plan, stop) ?? usual;
  const stands = holdStands(s, plan);
  return stands[stop === -1 ? 0 : -2 - stop] ?? stands[0] ?? usual;
}

/**
 * The party walks to the stop it is at. One looks at it; the other goes on to the next stack if there is one
 * (they work the hold between them), else stands beside. Nobody stops on a tile somebody else has (SPEC 9.1).
 */
function goToStop(s: GameState, plan: Plan, i: Inspection, fallback: Node): void {
  const stop = i.stops[i.stop]!;
  const to = stopTile(s, plan, stop, fallback);
  const next = i.stops[i.stop + 1];
  const other = stop < 0 && next !== undefined && next < 0 ? stopTile(s, plan, next, fallback) : to;
  i.party.forEach((w, k) => {
    if (!sendNear(s, plan, w, k > 0 ? other : to)) sendNear(s, plan, w, fallback);
  });
}

/** The party walks to `to`, the second to the free tile nearest it. */
function goTo(s: GameState, plan: Plan, i: Inspection, to: Node): void {
  for (const w of i.party) sendNear(s, plan, w, to);
}

const still = (w: Walker) => w.path.length === 0;

/** Each step (before the calendar's still check: they walk as people do): the party walks, looks, and goes. */
export function inspectionStep(s: GameState, plan: Plan, dt: number): void {
  const i = s.law.inspection;
  if (!i || i.stage === 'declare' || i.stage === 'called') return;
  for (const w of i.party) walk(w, dt, plan);
  if (!i.party.every(still)) return;
  if (i.stage === 'leave') {
    finish(s);
    return;
  }
  i.look += dt;
  const stop = i.stops[i.stop]!;
  // A stack on the way in gets a glance; the last of the hold, and a compartment's panels, the look.
  if (i.look < (stop < -1 ? INSPECTORS.glance : INSPECTORS.look) * 10) return;
  if (stop >= -1) lookAt(s, stop, false);
  i.stop++;
  i.look = 0;
  const lock = plan.fixtures.find((f) => f.kind === 'lock');
  const start = (lock && stationSpot(plan, lock.id)) || plan.start;
  if (i.stop >= i.stops.length) {
    i.stage = 'leave';
    goTo(s, plan, i, start);
  } else goToStop(s, plan, i, start);
}

/** The chance a compartment is found (SPEC 13.4): thoroughness against concealment. */
export function findChance(s: GameState, i: Inspection, k: number): number {
  const c = s.ship.compartments[k]!;
  const livestock = s.ship.cargo.some((l) => l.good === 'livestock' && l.hidden === undefined) ? SEARCH.livestock : 0;
  const conceal = c.grade + livestock + (smuggler(s) ? SEARCH.smuggler : 0);
  return clamp(SEARCH.base + SEARCH.perPoint * (i.thorough - conceal), SEARCH.least, SEARCH.most);
}

/** A forgery seen through (SPEC 13.7): its quality against strictness. */
function seenThrough(s: GameState, g: Government, quality: number): boolean {
  return nextInt(s.rng.inspect, 100) < clamp(PAPERS.seen + PAPERS.perPoint * (g.strictness.value - quality), PAPERS.least, PAPERS.most);
}

/**
 * Look at a stop: -1 the open hold (and the papers and the people), or a compartment, which is found or not.
 * `word` (a bluff believed): only what she declared is looked at. Banned goods found are seized at once.
 */
function lookAt(s: GameState, stop: number, word: boolean): void {
  const i = s.law.inspection!;
  const g = govOf(s, i);
  const charge = (o: Offence) => {
    const c = chargeFor(s, i, o);
    if (c) i.charges.push(c.id);
  };
  if (stop >= 0) {
    if (nextInt(s.rng.inspect, 100) >= findChance(s, i, stop)) return;
    i.opened.push(stop);
    addLog(s, 'log.compartmentFound');
  }
  const here = s.ship.cargo.filter((l) => (stop < 0 ? l.hidden === undefined : l.hidden === stop) && (!word || i.declared.includes(l.good)));
  const seized: { good: Good; tons: number }[] = [];
  for (const good of GOODS) {
    const lots = here.filter((l) => l.good === good);
    const tons = lots.reduce((n, l) => n + l.tons, 0);
    if (!tons) continue;
    const law = lawAt(s, i.place, good);
    if (law === 'banned') {
      charge(tons >= LAW.loadTons ? 'bannedLoad' : 'banned');
      seized.push({ good, tons });
      for (const l of lots) l.tons = 0;
    } else if (law === 'licensed' && lots.some((l) => l.dark && l.job < 0)) {
      // Bought without the duty: it wants a permit (SPEC 13.7), and a forged one may be seen through.
      const p = permitFor(s, g.polity, good);
      if (p && p.quality > 0 && seenThrough(s, g, p.quality)) {
        charge('forgery');
        s.law.permits = s.law.permits.filter((x) => x !== p);
      }
      if (!permitFor(s, g.polity, good)) charge('duty');
    } else continue;
    if (!i.declared.includes(good)) i.lied = true;
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  for (const f of seized) {
    const x = i.found.find((y) => y.good === f.good);
    if (x) x.tons += f.tons;
    else i.found.push(f);
  }
  if (stop >= 0 || word) return;
  // The mail (SPEC 7.6): under a government that doesn't pass the seal, a sack opened at a roll; goods in it are
  // tampering, besides their own charge here, and her name with that post is gone.
  if (!sealRespected(s, i.place)) {
    for (const b of s.ship.mail) {
      if (!b.hidden || nextInt(s.rng.inspect, 100) >= sackOpenChance(i.thorough)) continue;
      const { good, tons, cost } = b.hidden;
      b.hidden = undefined;
      b.opened = true;
      charge('tampering');
      moveName(s, postOf(s, b.from), MAIL.name.opened);
      addLog(s, 'log.sackOpened', { good: `@good.${good}` });
      if (lawAt(s, i.place, good) === 'banned') {
        charge(tons >= LAW.loadTons ? 'bannedLoad' : 'banned');
        const x = i.found.find((y) => y.good === good);
        if (x) x.tons += tons;
        else i.found.push({ good, tons });
      } else s.ship.cargo.push({ good, tons, job: -1, cost, dark: true });
      if (!i.declared.includes(good)) i.lied = true;
    }
  }
  // The papers: a forged registry (SPEC 13.7).
  if (s.law.registry > 0 && seenThrough(s, g, s.law.registry)) {
    s.law.registry = 0;
    charge('forgery');
    addLog(s, 'log.registrySeen');
  }
  // Arms carried against the carry rule (SPEC 13.2, 11.6, M4b): a charge, and they are taken.
  if (armsAgainst(s, g.polity).length) {
    charge('arms');
    takeArms(s, g.polity);
    addLog(s, 'log.armsTaken', { gov: `#g${g.polity}` });
  }
  // A bad idea's passenger (SPEC 7.1, M5a): the government that put them out finds them, and she harboured them.
  if (liftFound(s, g.polity)) charge('harbouring');
  // The people (SPEC 13.4): a hand wanted by this government is taken off; harbouring, if she knew.
  for (const p of [...s.people]) {
    const past = p.crew?.past;
    if (!past || !((past.id === 'wanted' && past.slots.polity === `#g${g.polity}`) || (past.id === 'deserter' && past.slots.side === `#g${g.polity}`))) continue;
    if (p.crew!.known.includes('past')) charge('harbouring');
    i.taken.push(p.note);
    addLog(s, 'log.handTaken', { person: `#p${p.note}`, gov: `#g${g.polity}` });
    moment(s, 'moment.handTaken', { person: `#p${p.note}`, gov: `#g${g.polity}` });
    takeOff(s, p, 'arrested');
  }
}

/**
 * They go (SPEC 13.4): a false declaration found out adds its charge; with charges laid, the arrest and its
 * notice; else a clean slip. Delivery and any impound wait for the notice to be read.
 */
function finish(s: GameState, waved = false): void {
  const i = s.law.inspection!;
  s.law.inspection = null;
  if (i.lied) {
    const c = chargeFor(s, i, 'falseDeclaration');
    if (c) i.charges.push(c.id);
  }
  // Under way (M4b): charges laid, the patrol takes her in to its port; none, they cast off and she goes on.
  if (i.auth) {
    const c = trouble(s);
    if (i.charges.length) takeIn(s, i.polity, i.auth, i.charges, i.found, true);
    else {
      addLog(s, i.taken.length ? 'log.inspectedTaken' : 'log.patrolClean', { gov: `#g${i.polity}` });
      if (c) goneFrom(s, c, 'done');
      if (s.flight) s.flight.hove = false;
    }
    s.saveMarks++;
    return;
  }
  if (i.charges.length) {
    arrest(s, i.charges, i.found, { lied: i.lied, opened: i.opened.length, taken: i.taken }, false);
    return;
  }
  if (!waved) addLog(s, i.taken.length ? 'log.inspectedTaken' : 'log.customsClean', { gov: `#g${i.polity}` });
  berthBusiness(s);
  s.saveMarks++;
}

/**
 * Is a paper waiting at the berth (the declaration, the notice, the collectors, a delivery receipt), or the
 * inspectors aboard? M4b: or someone alongside, or a fight.
 */
export function lawWaiting(s: GameState): boolean {
  return !!s.law.inspection || !!s.law.notice || !!s.law.collector || s.deliveries.length > 0 || !!s.boarding || !!s.fight;
}

/** Her notes on a government (SPEC 5.8, M5a), made the first time she berths under it. */
export function lawSeenOf(s: GameState, polity: number): GameState['lawSeen'][number] {
  let n = s.lawSeen.find((x) => x.polity === polity);
  if (!n) {
    n = { polity, berths: 0, checks: 0, bribes: 0 };
    s.lawSeen.push(n);
    s.lawSeen.sort((a, b) => a.polity - b.polity);
  }
  return n;
}
