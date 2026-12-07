// The mail (SPEC 7.6, M5+): the sector's letters in sacks, posted by its ties, waiting in the post offices'
// pigeonholes, carried by whatever ship is going their way. This file holds the posts, her name with each, and
// the daily posting; the counter, contracts, the news, letters, and the seal come with M5+'s later items.

import { MAIL } from '../content/mail.ts';
import { DAY } from '../content/tuning.ts';
import { cargoTons, holdTakes, mailTons, routeBetween, shipClass } from './course.ts';
import { polityCrossLines } from './crew.ts';
import { deadlineFor, withEdge } from './jobs.ts';
import { postLetter } from './debt.ts';
import { addLog } from './log.ts';
import { earn, spend } from './money.ts';
import { shareOut } from './wages.ts';
import { shareToLoans } from './credit.ts';
import { fronts } from './market.ts';
import { clamp } from './math.ts';
import { heardAt, newsHere, portOf, systemDays } from './port.ts';
import { nextInt } from './rng.ts';
import type { Sector } from './sector/types.ts';
import type { GameState, Hull, Job, Pigeonhole } from './state.ts';
import type { Good } from '../content/goods.ts';
import { backRoomFound, backRoomHere } from './law.ts';

/** The post a port's office belongs to (SPEC 7.6): its government's (`g` + id), or a free port's own (`p` + id). */
export function postOf(s: GameState, place: number): string {
  const owner = s.sector.places[place]?.owner ?? -1;
  return owner >= 0 ? `g${owner}` : `p${place}`;
}

/** A post office here: a port of size 2+ (SPEC 7.6, 6.6). */
export function postOfficeAt(s: GameState, place: number): boolean {
  return (portOf(s, place)?.size ?? 0) >= MAIL.postSize;
}

/** Her name with a post, -100 to 100 (SPEC 7.6, 7.5): 0 until she has carried its mail. */
export function postName(s: GameState, post: string): number {
  return s.postNames.find((x) => x.post === post)?.n ?? 0;
}

/** Move her name with a post, held to -100 to 100. */
export function moveName(s: GameState, post: string, by: number): void {
  let row = s.postNames.find((x) => x.post === post);
  if (!row) {
    row = { post, n: 0 };
    s.postNames.push(row);
    s.postNames.sort((a, b) => (a.post < b.post ? -1 : a.post > b.post ? 1 : 0));
  }
  row.n = clamp(row.n + by, -100, 100);
}

/** A post office's reach (SPEC 7.6): the ports with an office within `MAIL.reachDays` by route, and the days. */
interface Reach {
  to: number;
  days: number;
}

/**
 * The sector's reach as it stands (derived, never saved): the offices, the charted lanes and their days, and the
 * day's distances all change in play (SPEC 6.9.9, 5.11), so each is in what it is kept by. Kept for the sector
 * as it was at a run's start, a game loaded from a save went another way from one played straight through.
 */
let reachOf: { sec: Sector; dist: Sector['distances']; key: string; reach: { from: number; list: Reach[] }[] } | null = null;

/** Every post office's reach, by place, worked out when the sector's offices, lanes, or distances change. */
export function postReach(sec: Sector): { from: number; list: Reach[] }[] {
  const offices = sec.ports.filter((p) => p.size >= MAIL.postSize).map((p) => p.place).sort((a, b) => a - b);
  const key = `${offices.join(',')}/${sec.lanes.reduce((n, l) => n + (l.charted >= 0 ? 1 + l.days * 7 : 0), 0)}`;
  if (reachOf && reachOf.sec === sec && reachOf.dist === sec.distances && reachOf.key === key) return reachOf.reach;
  const out: { from: number; list: Reach[] }[] = [];
  for (const a of offices) {
    const list: Reach[] = [];
    for (const b of offices) {
      if (b === a) continue;
      const r = routeBetween(sec, a, b);
      if (!r) continue;
      const days = Math.max(1, Math.ceil(r.hours / 24));
      if (days <= MAIL.reachDays) list.push({ to: b, days });
    }
    out.push({ from: a, list });
  }
  reachOf = { sec, dist: sec.distances, key, reach: out };
  return out;
}

/** The government between two places (SPEC 7.6): the same, a relation's word, or war; a free port is cordial. */
export function tieOf(s: GameState, a: number, b: number): keyof typeof MAIL.ties {
  const sec = s.sector;
  const x = sec.places[a]!.owner;
  const y = sec.places[b]!.owner;
  if (x >= 0 && x === y) return 'same';
  if (x < 0 || y < 0) return 'cordial';
  if (sec.wars.some((w) => w.ended < 0 && ((w.a === x && w.b === y) || (w.a === y && w.b === x)))) return 'war';
  const r = sec.relations.find((q) => q.a === Math.min(x, y) && q.b === Math.max(x, y));
  if (!r) return 'cold';
  if (r.treaty === 'alliance') return 'allied';
  return r.score >= 25 ? 'cordial' : r.score >= -25 ? 'cold' : 'hostile';
}

/**
 * Sacks a day from `a` to `b`, in hundredths (SPEC 7.6): the smaller place's people, the government between them,
 * a front's soldiers writing home to their capital, a charted lane between their systems, over the route's days.
 * `front`: the systems at the front today (`fronts`), passed in so a day's posting works it out once.
 */
export function mailRate(s: GameState, a: number, b: number, days: number, front: number[]): number {
  const sec = s.sector;
  const pa = sec.places[a]!;
  const pb = sec.places[b]!;
  const tie = MAIL.ties[tieOf(s, a, b)];
  if (!tie) return 0;
  const home = pa.owner >= 0 && front.includes(pa.system) && sec.polities[pa.owner]?.capital === b ? MAIL.front : 100;
  const sa = Math.min(pa.system, pb.system);
  const sb = Math.max(pa.system, pb.system);
  const lane = sa !== sb && sec.lanes.some((l) => l.a === sa && l.b === sb && l.charted >= 0) ? MAIL.lane : 100;
  return Math.floor((Math.min(pa.pop, pb.pop) * MAIL.perThousand * tie * home * lane) / (1000 * 100 * 100 * 100 * days));
}

/** A whole number from hundredths: the whole part, and the rest by a roll on the `mail` stream. */
function sacksOf(s: GameState, hundredths: number): number {
  return Math.floor(hundredths / 100) + (nextInt(s.rng.mail, 100) < hundredths % 100 ? 1 : 0);
}

/**
 * A day of the sector's mail (SPEC 7.6): every post office posts for the ports in its reach. What is posted waits
 * for a hull going its way (`loadMail`, SPEC 6.9.6). Pigeonholes are kept by from, then to.
 */
export function mailDay(s: GameState): void {
  const reach = postReach(s.sector);
  const front = fronts(s);
  const keep: Pigeonhole[] = [];
  for (const h of s.mail) {
    const days = reach.find((x) => x.from === h.from)?.list.find((r) => r.to === h.to)?.days ?? 0;
    if (!days) continue;
    const stale = s.time - days * MAIL.staleTimes * DAY;
    if (h.t < stale) h.t = stale;
    if (h.n > 0) keep.push(h);
  }
  s.mail = keep;
  // An index for the day only, by from and to, looked up and never walked; the pigeonholes stay a sorted list.
  const at: Record<number, Pigeonhole> = {};
  for (const h of keep) at[h.from * 100000 + h.to] = h;
  for (const { from, list } of reach) {
    for (const r of list) {
      const n = sacksOf(s, mailRate(s, from, r.to, r.days, front));
      if (!n) continue;
      const h = at[from * 100000 + r.to];
      if (h) h.n += n;
      else s.mail.push({ from, to: r.to, n, t: s.time });
    }
  }
  s.mail.sort((a, b) => a.from - b.from || a.to - b.to);
}

/**
 * A hull casting off takes the mail she is going toward (SPEC 6.9.6): the sacks for her port, and those for any
 * port nearer from there than from here, to be posted on.
 */
export function loadMail(s: GameState, h: Hull): void {
  if (!s.mail.some((p) => p.from === h.at)) return;
  const onward = postReach(s.sector).find((r) => r.from === h.to)?.list ?? [];
  const here = postReach(s.sector).find((r) => r.from === h.at)?.list ?? [];
  const keep: Pigeonhole[] = [];
  for (const p of s.mail) {
    const fromHere = here.find((r) => r.to === p.to)?.days ?? 0;
    const fromThere = onward.find((r) => r.to === p.to)?.days ?? 0;
    if (p.from === h.at && (p.to === h.to || (fromThere > 0 && fromThere < fromHere))) h.sacks.push({ to: p.to, n: p.n, t: p.t });
    else keep.push(p);
  }
  s.mail = keep;
}

/** She lands her mail: delivered where it is for (or where there is no office to post it on), else into the pigeonhole here. */
export function landMail(s: GameState, h: Hull, place: number): void {
  if (!h.sacks.length) return;
  if (postOfficeAt(s, place)) {
    for (const k of h.sacks) {
      if (k.to === place) continue;
      const p = s.mail.find((x) => x.from === place && x.to === k.to);
      if (p) {
        p.n += k.n;
        p.t = Math.min(p.t, k.t);
      } else s.mail.push({ from: place, to: k.to, n: k.n, t: k.t });
    }
    s.mail.sort((a, b) => a.from - b.from || a.to - b.to);
  }
  h.sacks = [];
}

/** The post offices open with a few days' mail in them, as the markets open with weeks of trade behind them. */
export function openPost(s: GameState): void {
  for (let d = 0; d < MAIL.warmDays; d++) mailDay(s);
}

/** The route's days between two post offices, or 0 if out of reach. */
export function reachDays(s: GameState, from: number, to: number): number {
  return postReach(s.sector).find((r) => r.from === from)?.list.find((r) => r.to === to)?.days ?? 0;
}

/** The post office's counter where she is docked (SPEC 7.6): each pigeonhole, its route's days, and the pay a sack. */
export function counter(s: GameState): { to: number; n: number; hand: number; t: number; days: number; perSack: number }[] {
  const here = s.ship.docked;
  if (here === null || !postOfficeAt(s, here)) return [];
  return s.mail
    .filter((h) => h.from === here)
    .map((h) => {
      const days = reachDays(s, here, h.to);
      return { to: h.to, n: h.n, hand: handed(s, here, h.to), t: h.t, days, perSack: withEdge(s, days * MAIL.perSackDay) };
    })
    .filter((x) => x.days > 0);
}

/** Has she a signed run between two ports (SPEC 7.6), either way? */
export function runBetween(s: GameState, a: number, b: number): boolean {
  return s.mailContracts.some((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));
}

/**
 * The sacks the clerk here will still hand her for `to` (SPEC 7.6, Q71): a share of the pigeonhole by her name
 * with this post, all of it on a signed run. The share is of the pile as it was when she came to the counter
 * (what she has taken from it this call counts against it), so taking a few and asking again gets no more.
 */
export function handed(s: GameState, here: number, to: number): number {
  const pile = s.mail.find((x) => x.from === here && x.to === to)?.n ?? 0;
  if (!pile) return 0;
  if (runBetween(s, here, to)) return pile;
  const name = postName(s, postOf(s, here));
  if (name < MAIL.name.noSacks) return 0;
  const taken = s.ship.mail.reduce((n, b) => n + (b.from === here && b.to === to ? b.n : 0), 0);
  const whole = pile + taken;
  const percent = clamp(MAIL.hand.stranger + MAIL.hand.perPoint * name, 0, 100);
  const share = Math.max(Math.min(whole, MAIL.hand.least), Math.floor((whole * percent) / 100));
  return Math.max(0, Math.min(pile, share - taken));
}

/** Sacks she has room for in the hold. */
export function sackRoom(s: GameState): number {
  if (!holdTakes(s, 'mail')) return 0;
  const sacks = s.ship.mail.reduce((n, b) => n + b.n, 0);
  const free = shipClass(s).hold - (cargoTons(s) - mailTons(sacks));
  return Math.max(0, free * MAIL.perTon - sacks);
}

/** Why she can't take `n` sacks for `to` here (a text key), or null. */
export function mailRefused(s: GameState, to: number, n: number): string | null {
  const here = s.ship.docked;
  if (here === null || !postOfficeAt(s, here)) return 'why.noPost';
  if (postName(s, postOf(s, here)) < MAIL.name.noSacks) return 'why.postRefuses';
  const h = s.mail.find((x) => x.from === here && x.to === to);
  if (!h || !Number.isInteger(n) || n < 1 || n > h.n || !reachDays(s, here, to)) return 'why.noMail';
  if (n > handed(s, here, to)) return 'why.postName';
  if (n > sackRoom(s)) return 'why.holdFull';
  return null;
}

/**
 * Take `n` sacks from the pigeonhole for `to` (SPEC 7.6): a mail job, paid on delivery by the sack and the route's
 * days; the sacks keep their oldest postmark.
 */
export function takeMail(s: GameState, to: number, n: number): boolean {
  if (mailRefused(s, to, n)) return false;
  const here = s.ship.docked!;
  const h = s.mail.find((x) => x.from === here && x.to === to)!;
  const days = reachDays(s, here, to);
  const pay = withEdge(s, n * days * MAIL.perSackDay);
  const j: Job = {
    id: s.nextId++, kind: 'mail', giver: `#l${here}`, from: here, to, good: null, tons: 0, pay, penalty: 0,
    deadline: deadlineFor(s, days * 24, MAIL.deadlinePercent, MAIL.slackDays), expires: s.time, who: '', sacks: n,
  };
  s.contracts.push(j);
  // The news the office here has heard that the far end hasn't yet: the sacks carry it (SPEC 7.6).
  const there = newsHere(s, to);
  s.ship.mail.push({ job: j.id, from: here, to, n, t: h.t, heard: newsHere(s, here).filter((e) => !there.includes(e)), loaded: s.time });
  h.n -= n;
  if (!h.n) s.mail = s.mail.filter((x) => x !== h);
  s.tally.jobs++;
  polityCrossLines(s, [here, to]);
  addLog(s, 'log.take.mail', { n, place: `#l${to}`, pay });
  return true;
}

/**
 * A mail job handed over (SPEC 7.6): in full on time, `latePercent` late, nothing if its sacks are gone; never a
 * penalty in cash. Her name with the post it was taken from moves; the sacks leave the hold.
 */
export function mailSettled(s: GameState, j: Job): { pay: number; penalty: number; late: boolean; lost: boolean } {
  const bag = s.ship.mail.find((b) => b.job === j.id);
  s.ship.mail = s.ship.mail.filter((b) => b.job !== j.id);
  const post = postOf(s, j.from);
  if (!bag) {
    moveName(s, post, MAIL.name.lost);
    return { pay: 0, penalty: 0, late: true, lost: true };
  }
  const late = s.time > j.deadline;
  // An opened sack has already cost her name everything it will (SPEC 7.6).
  if (!bag.opened) moveName(s, post, late ? MAIL.name.late : MAIL.name.onTime);
  // What a fence put in the sacks comes out before they are handed over.
  if (bag.hidden) s.ship.cargo.push({ good: bag.hidden.good, tons: bag.hidden.tons, job: -1, cost: bag.hidden.cost, dark: true });
  bringNews(s, bag.heard, j.to);
  bringLetters(s, bag, j.to);
  // A contract's way carried this month (SPEC 7.6), late or not.
  for (const c of s.mailContracts) {
    if (c.from === j.from && c.to === j.to) c.out = true;
    if (c.from === j.to && c.to === j.from) c.back = true;
  }
  // Paid for the sacks that got there (an event may have lost some on the way).
  const got = j.sacks ? Math.floor((j.pay * Math.min(bag.n, j.sacks)) / j.sacks) : j.pay;
  return { pay: late ? Math.floor((got * MAIL.latePercent) / 100) : got, penalty: 0, late, lost: false };
}

/** A contract between these two ports, either way round. */
function contractFor(s: GameState, a: number, b: number) {
  return s.mailContracts.find((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));
}

/**
 * What the postmaster here offers (SPEC 7.6): at a size 3+ office, to a name of 0 or better with room for another
 * contract, the pairs with this port with the steadiest mail both ways (sacks a day, hundredths), none she holds.
 */
export function contractOffers(s: GameState): { to: number; days: number; rate: number }[] {
  const here = s.ship.docked;
  if (here === null || (portOf(s, here)?.size ?? 0) < MAIL.contract.size) return [];
  if (postName(s, postOf(s, here)) < MAIL.name.noContract || s.mailContracts.length >= MAIL.contract.most) return [];
  const front = fronts(s);
  const list = postReach(s.sector).find((r) => r.from === here)?.list ?? [];
  return list
    .filter((r) => !contractFor(s, here, r.to))
    .map((r) => ({ to: r.to, days: r.days, rate: mailRate(s, here, r.to, r.days, front) + mailRate(s, r.to, here, r.days, front) }))
    .filter((x) => x.rate > 0)
    .sort((a, b) => b.rate - a.rate || a.to - b.to)
    .slice(0, MAIL.contract.offers);
}

/** Sign the postmaster's contract for the run between here and `to` (SPEC 7.6). */
export function signContract(s: GameState, to: number): boolean {
  if (!contractOffers(s).some((o) => o.to === to)) return false;
  const here = s.ship.docked!;
  const post = postOf(s, here);
  s.mailContracts.push({ id: s.nextId++, post, from: here, to, retainer: MAIL.contract.retainer, since: s.time, out: false, back: false, missed: 0 });
  addLog(s, 'log.contractSigned', { place: `#l${to}`, retainer: MAIL.contract.retainer });
  return true;
}

/** End a contract at her word (SPEC 7.6): the post takes it as a small broken promise. */
export function endContract(s: GameState, id: number): boolean {
  const c = s.mailContracts.find((x) => x.id === id);
  if (!c) return false;
  s.mailContracts = s.mailContracts.filter((x) => x !== c);
  moveName(s, c.post, MAIL.name.late);
  addLog(s, 'log.contractEnded', { place: `#l${c.to}`, from: `#l${c.from}` });
  return true;
}

/**
 * On the 1st (SPEC 7.6): each contract signed at least `firstDays` ago pays its retainer if the pair's mail went
 * both ways in the month; else a letter, and after `endAfter` missed in a row it is ended and her name falls.
 */
export function mailMonth(s: GameState): void {
  for (const c of [...s.mailContracts]) {
    if (s.time - c.since < MAIL.contract.firstDays * DAY) continue;
    const slots = { from: `#l${c.from}`, place: `#l${c.to}`, retainer: c.retainer };
    if (c.out && c.back) {
      c.missed = 0;
      earn(s, 'mail', c.retainer);
      shareOut(s, c.retainer);
      shareToLoans(s, c.retainer);
      addLog(s, 'log.retainer', slots);
    } else if (++c.missed >= MAIL.contract.endAfter) {
      s.mailContracts = s.mailContracts.filter((x) => x !== c);
      moveName(s, c.post, MAIL.name.lost);
      postLetter(s, 'letter.contractEnded', slots, c.from);
    } else postLetter(s, 'letter.contractMissed', slots, c.from);
    c.out = false;
    c.back = false;
  }
}

/**
 * The news in her sacks reaches the port they are for (SPEC 7.6, 5.8): what it hadn't heard by traffic is heard now,
 * marked as brought by her; the log says what she brought (the latest of note), and the board's own line won't.
 */
export function bringNews(s: GameState, heard: number[], place: number): void {
  const fresh: number[] = [];
  for (const entry of heard) {
    const n = s.news.find((x) => x.entry === entry);
    if (!n || heardAt(s, n, place)) continue;
    n.brought = [...(n.brought ?? []), place].sort((a, b) => a - b);
    fresh.push(entry);
    s.flags.push(`news:${entry}`);
  }
  if (!fresh.length) return;
  const notable = fresh.filter((e) => s.sector.chronicle[e]!.fame >= 2);
  const last = notable[notable.length - 1];
  if (last !== undefined) addLog(s, 'log.newsBrought', { entry: last, place: `#l${place}` });
  else addLog(s, 'log.newsBroughtSome', { n: fresh.length, place: `#l${place}` });
}

/**
 * Has a letter reached a post office (SPEC 7.6)? Handed to her, or posted there; by traffic once the route's days
 * from where it was posted have passed (a month if no route goes); or brought there in her own sacks.
 */
export function letterHere(s: GameState, l: GameState['post'][number], place: number): boolean {
  if (l.from < 0 || l.from === place || l.brought?.includes(place)) return true;
  const d = systemDays(s, s.sector.places[l.from]!.system, s.sector.places[place]!.system);
  return s.time - l.t >= (d < 0 ? MAIL.lostRouteDays : d) * DAY;
}

/** The letters posted at the sacks' office before they came aboard ride with them to where they are going. */
function bringLetters(s: GameState, bag: { from: number; loaded: number }, place: number): void {
  for (const l of s.post) {
    if (l.read || l.from !== bag.from || l.t > bag.loaded || letterHere(s, l, place)) continue;
    l.brought = [...(l.brought ?? []), place].sort((a, b) => a - b);
  }
}

/** Does the government over a place pass sealed mail at an inspection (SPEC 7.6, Q57)? A free port's has none to pass. */
export function sealRespected(s: GameState, place: number): boolean {
  const owner = s.sector.places[place]!.owner;
  const g = s.sector.governments.find((x) => x.polity === owner);
  const kind = s.sector.polities[owner]?.kind;
  return !!g && !!kind && (MAIL.seal.kinds as readonly string[]).includes(kind) && g.strictness.value <= MAIL.seal.strictness;
}

/** The chance an inspection opens a sack with something in it (SPEC 7.6): its thoroughness, against the seal. */
export function sackOpenChance(thorough: number): number {
  return clamp(MAIL.seal.openBase + MAIL.seal.openPerPoint * thorough, MAIL.seal.openLeast, MAIL.seal.openMost);
}

/** Her own tons of a good in the open hold (not a compartment's): what a fence can put in the sacks. */
export function openTons(s: GameState, good: Good): number {
  return s.ship.cargo.filter((l) => l.job < 0 && l.good === good && l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
}

/** The fence's fee to put `tons` of her own `good` in the sacks. */
export function sackFee(s: GameState, good: Good, tons: number): number {
  const lot = s.ship.cargo.find((l) => l.job < 0 && l.good === good && l.hidden === undefined);
  return Math.max(MAIL.smuggle.feeLeast, Math.ceil(((lot?.cost ?? 0) * tons * MAIL.smuggle.feePercent) / 100));
}

/** Why the fence here won't put `tons` of `good` in the sacks (a text key), or null. */
export function sackRefused(s: GameState, good: Good, tons: number): string | null {
  if (!backRoomFound(s) || !backRoomHere(s)) return 'why.noBackRoom';
  if (!s.ship.mail.some((b) => !b.hidden)) return 'why.noSacks';
  if ((MAIL.smuggle.never as readonly string[]).includes(good)) return 'why.wontSack';
  if (!Number.isInteger(tons) || tons < 1 || tons > MAIL.smuggle.tons || tons > openTons(s, good)) return 'why.badSum';
  if (sackFee(s, good, tons) > s.money) return 'why.short';
  return null;
}

/** The fence puts her goods in a sack (SPEC 7.6): out of the open hold, into the first sacks with nothing in them. */
export function sack(s: GameState, good: Good, tons: number): boolean {
  if (sackRefused(s, good, tons)) return false;
  const fee = sackFee(s, good, tons);
  spend(s, 'bribes', fee);
  let left = tons;
  let cost = 0;
  for (const l of s.ship.cargo) {
    if (l.job >= 0 || l.good !== good || l.hidden !== undefined || !left) continue;
    const take = Math.min(l.tons, left);
    l.tons -= take;
    left -= take;
    cost = l.cost;
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  s.ship.mail.find((b) => !b.hidden)!.hidden = { good, tons, cost };
  addLog(s, 'log.sacked', { tons, good: `@good.${good}`, fee });
  return true;
}

/** How a post's clerks know her (SPEC 7.6), as a word: never carried for it, stopped, poor, fair, or good. */
export function nameWord(s: GameState, post: string): 'none' | 'bad' | 'poor' | 'fair' | 'good' {
  if (!s.postNames.some((x) => x.post === post)) return 'none';
  const n = postName(s, post);
  return n < MAIL.name.noSacks ? 'bad' : n < MAIL.name.noContract ? 'poor' : n < MAIL.name.good ? 'fair' : 'good';
}

/** A post's name in words: the post of a government, or a free port's post office. */
export function postRef(post: string): { key: string; slots: Record<string, string> } {
  return post.startsWith('g') ? { key: 'post.government', slots: { polity: `#g${post.slice(1)}` } } : { key: 'post.free', slots: { place: `#l${post.slice(1)}` } };
}

