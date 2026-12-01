// The mail (SPEC 7.6, M5+): the sector's letters in sacks, posted by its ties, waiting in the post offices'
// pigeonholes, carried by whatever ship is going their way. This file holds the posts, her name with each, and
// the daily posting; the counter, contracts, the news, letters, and the seal come with M5+'s later items.

import { MAIL } from '../content/mail.ts';
import { DAY } from '../content/tuning.ts';
import { routeBetween } from './course.ts';
import { fronts } from './market.ts';
import { clamp } from './math.ts';
import { portOf } from './port.ts';
import { nextInt } from './rng.ts';
import type { Sector } from './sector/types.ts';
import type { GameState, Pigeonhole } from './state.ts';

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

/** The last sector's reach: routes don't change in play, and a run keeps one sector (derived, never saved). */
let reachOf: { sec: Sector; reach: { from: number; list: Reach[] }[] } | null = null;

/** Every post office's reach, by place, worked out once a sector. */
export function postReach(sec: Sector): { from: number; list: Reach[] }[] {
  if (reachOf?.sec === sec) return reachOf.reach;
  const offices = sec.ports.filter((p) => p.size >= MAIL.postSize).map((p) => p.place).sort((a, b) => a - b);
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
  reachOf = { sec, reach: out };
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
 * A day of the sector's mail (SPEC 7.6): other ships carry a share of every pigeonhole and anything stale, then
 * every post office posts for the ports in its reach. Pigeonholes are kept by from, then to.
 */
export function mailDay(s: GameState): void {
  const reach = postReach(s.sector);
  const front = fronts(s);
  const keep: Pigeonhole[] = [];
  for (const h of s.mail) {
    const days = reach.find((x) => x.from === h.from)?.list.find((r) => r.to === h.to)?.days ?? 0;
    if (!days) continue;
    h.n -= sacksOf(s, h.n * MAIL.trafficPercent);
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

/** The post offices open with a few days' mail in them, as the markets open with weeks of trade behind them. */
export function openPost(s: GameState): void {
  for (let d = 0; d < MAIL.warmDays; d++) mailDay(s);
}
