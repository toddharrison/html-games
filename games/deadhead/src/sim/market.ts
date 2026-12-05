// Markets (SPEC 6.2-6.5): each port keeps a stock and a target per good. Industries turn inputs into
// outputs each day by their size and stall without inputs; people use food, cloth, medicine, and the rest;
// background traffic carries goods from the cheaper end of each route to the dearer, cut by embargo and war.
// A price is the base price times a factor read off the stock-to-target curve. Integer maths only.

import { thinPercent } from './beasts.ts';
import { EDGES } from '../content/start.ts';
import {
  BASE_PRICE, HARD_GROUND_USE, MAKE_PER_SIZE, PEOPLE_USE, PRICE_CURVE, SPREAD_PERCENT, STOCK_CAP_TIMES, STOCK_PER_TON,
  OUTPUT_MARGIN, OUTPUT_SCALE, SHORT_USE, STALLED_SHARE, TARGET_DAYS, TARGET_FLOOR, TARIFF_PERCENT, TRAFFIC, USE_PER_SIZE, WARM_UP_DAYS,
} from '../content/economy.ts';
import { GOODS, INDUSTRIES, type Good } from '../content/goods.ts';
import { LIVING_POLITICS } from '../content/living.ts';
import { DAY } from '../content/tuning.ts';
import { clamp } from './math.ts';
import { nextRange } from './rng.ts';
import type { Place, Sector } from './sector/types.ts';
import type { GameState, Known, Market } from './state.ts';

export const GOOD_INDEX: Record<Good, number> = Object.fromEntries(GOODS.map((g, i) => [g, i])) as Record<Good, number>;
const FUEL = GOODS.indexOf('fuel');

/**
 * What a place makes and uses a day of each good, hundredths of a ton, in GOODS order. `scale` is the
 * sector's own output per good, percent (see `outputScale`); without it, the plain table.
 */
export function rates(sec: Sector, p: Place, stopped: readonly string[] = [], scale?: readonly number[]): { make: number[]; use: number[] } {
  const make = GOODS.map(() => 0);
  const use = GOODS.map(() => 0);
  for (const i of p.industries) {
    if (stopped.includes(i.kind)) continue;
    const d = INDUSTRIES[i.kind];
    for (const g of d.makes) make[GOOD_INDEX[g]]! += Math.floor((MAKE_PER_SIZE[g] * i.size * (scale?.[GOOD_INDEX[g]] ?? 100)) / 100);
    for (const g of d.uses) use[GOOD_INDEX[g]]! += USE_PER_SIZE * i.size;
  }
  const body = p.body >= 0 ? sec.bodies[p.body]! : null;
  const hard = !body || body.arable === 0;
  for (const g of GOODS) {
    const per = (PEOPLE_USE[g] ?? 0) + (hard ? HARD_GROUND_USE[g] ?? 0 : 0);
    // However few, people eat: a handful at a haven still want some of what everyone uses.
    use[GOOD_INDEX[g]]! += p.pop > 0 && per > 0 ? Math.max(1, Math.floor((p.pop * per) / 1000)) : 0;
  }
  return { make, use };
}

/**
 * Each good's output across the sector, percent of the table, so the sector makes about OUTPUT_MARGIN% of what
 * it uses: works are sized to the trade there is (a few ice works feed a sector's hard ground). M1b.
 */
export function outputScale(sec: Sector, places: readonly number[]): number[] {
  const make = GOODS.map(() => 0);
  const use = GOODS.map(() => 0);
  for (const id of places) {
    const r = rates(sec, sec.places[id]!);
    r.make.forEach((v, i) => (make[i]! += v));
    r.use.forEach((v, i) => (use[i]! += v));
  }
  return GOODS.map((_, i) => (make[i]! > 0 ? clamp(Math.floor((OUTPUT_MARGIN * use[i]!) / make[i]!), OUTPUT_SCALE[0], OUTPUT_SCALE[1]) : 100));
}

/** The targets a place's market keeps: about 30 days of use or output, 0 for a good it doesn't trade. */
function targets(sec: Sector, p: Place, scale: readonly number[]): number[] {
  const r = rates(sec, p, [], scale);
  const hub = p.role === 'hub';
  return GOODS.map((_, i) => (r.make[i]! > 0 || r.use[i]! > 0 || hub ? Math.max(TARGET_FLOOR, TARGET_DAYS * (r.make[i]! + r.use[i]!)) : 0));
}

/** Every port's market, its stock near its target, then run a few weeks so trade has shaped it. */
export function openMarkets(s: GameState): void {
  const sec = s.sector;
  const places = sec.ports.map((port) => port.place).sort((a, b) => a - b);
  s.output = outputScale(sec, places);
  s.markets = places
    .map((place) => {
      const target = targets(sec, sec.places[place]!, s.output);
      const stock = target.map((t) => (t > 0 ? Math.floor((t * nextRange(s.rng.economy, 60, 140)) / 100) : 0));
      return { place, stock, target };
    });
  for (let d = 0; d < WARM_UP_DAYS; d++) marketDay(s);
}

export function market(s: GameState, place: number): Market | null {
  return s.markets.find((m) => m.place === place) ?? null;
}

/** SPEC 6.3: the price factor, percent, from stock / target. */
export function priceFactor(stock: number, target: number): number {
  const r = target > 0 ? Math.floor((stock * 100) / target) : 400;
  const c = PRICE_CURVE;
  if (r <= c[0]![0]) return c[0]![1];
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i]!;
    const [x0, y0] = c[i - 1]!;
    if (r <= x1) return y0 + Math.floor(((y1 - y0) * (r - x0)) / (x1 - x0));
  }
  return c[c.length - 1]![1];
}

/** The law on a good where a place stands (SPEC 5.3): legal, licensed, or banned. Free ports have none. */
export function lawAt(s: GameState, place: number, good: Good): string {
  const owner = s.sector.places[place]!.owner;
  if (owner < 0) return 'legal';
  return s.sector.polities[owner]!.laws.find((l) => l.subject === good)?.status ?? 'legal';
}

/** The middle price a ton, before the spread, or 0 if the market doesn't trade it. */
export function midPrice(m: Market, i: number): number {
  if (m.target[i] === 0) return 0;
  return Math.max(1, Math.floor((BASE_PRICE[GOODS[i]!] * priceFactor(m.stock[i]!, m.target[i]!)) / 100));
}

/** The spread the captain pays (SPEC 6.3): a purser gets better prices (SPEC 11.4's edge). */
function spreadFor(s: GameState): number {
  return SPREAD_PERCENT - EDGES[s.setup.applicant.background].spread;
}

/** What the captain pays a ton here (8% over, and the tariff on a licensed good), or 0 if it can't be bought. */
export function buyPrice(s: GameState, m: Market, i: number): number {
  const law = lawAt(s, m.place, GOODS[i]!);
  const mid = midPrice(m, i);
  if (!mid || law === 'banned' || m.stock[i]! < STOCK_PER_TON) return 0;
  return Math.ceil((mid * (100 + spreadFor(s) + (law === 'licensed' ? TARIFF_PERCENT : 0))) / 100);
}

/** What the captain is paid a ton here (8% under, less the tariff on a licensed good), or 0 if nobody buys it. */
export function sellPrice(s: GameState, m: Market, i: number): number {
  const law = lawAt(s, m.place, GOODS[i]!);
  const mid = midPrice(m, i);
  if (!mid || law === 'banned') return 0;
  return Math.max(1, Math.floor((mid * (100 - spreadFor(s) - (law === 'licensed' ? TARIFF_PERCENT : 0))) / 100));
}

/** The cost of buying `tons` here, ton by ton, as the price rises with each one taken (SPEC 6.3). 0 if it can't. */
export function costToBuy(s: GameState, m: Market, i: number, tons: number): number {
  const was = m.stock[i]!;
  let sum = 0;
  for (let t = 0; t < tons; t++) {
    const p = buyPrice(s, m, i);
    if (!p) {
      m.stock[i] = was;
      return 0;
    }
    sum += p;
    m.stock[i]! -= STOCK_PER_TON;
  }
  m.stock[i] = was;
  return sum;
}

/** What selling `tons` here would bring, ton by ton, as the price falls with each one sold. */
export function worthSelling(s: GameState, m: Market, i: number, tons: number): number {
  const was = m.stock[i]!;
  let sum = 0;
  for (let t = 0; t < tons; t++) {
    const p = sellPrice(s, m, i);
    if (!p) break;
    sum += p;
    m.stock[i]! += STOCK_PER_TON;
  }
  m.stock[i] = was;
  // Her own beasts gone thin (SPEC 8.2) fetch less.
  if (GOODS[i] === 'livestock') sum = Math.floor((sum * (100 - thinPercent(s.ship.cargo.filter((l) => l.job < 0)))) / 100);
  return sum;
}

/** Note the prices where she is docked (SPEC 6.5): live while docked, remembered once she has gone. */
export function remember(s: GameState): void {
  if (s.ship.docked !== null) rememberAt(s, s.ship.docked);
}

/** Note a port's prices as they are now (where she is, or a market report bought from a contact, SPEC 14.2). */
export function rememberAt(s: GameState, place: number): void {
  const m = market(s, place);
  if (!m) return;
  const k: Known = { place, t: s.time, buy: GOODS.map((_, i) => buyPrice(s, m, i)), sell: GOODS.map((_, i) => sellPrice(s, m, i)) };
  const at = s.known.findIndex((x) => x.place === place);
  if (at >= 0) s.known[at] = k;
  else {
    s.known.push(k);
    s.known.sort((a, b) => a.place - b.place);
  }
}

/** Is trade between two places cut (SPEC 6.4): an embargo or a war between their owners, or a blockade? */
export function cut(s: GameState, a: number, b: number, lane: number): boolean {
  const sec = s.sector;
  const pa = sec.places[a]!;
  const pb = sec.places[b]!;
  if (lane >= 0 && sec.wars.some((w) => w.ended < 0 && (w.blockade === pa.system || w.blockade === pb.system))) return true;
  if (pa.owner < 0 || pb.owner < 0 || pa.owner === pb.owner) return false;
  const lo = Math.min(pa.owner, pb.owner);
  const hi = Math.max(pa.owner, pb.owner);
  const r = sec.relations.find((x) => x.a === lo && x.b === hi);
  if (r && r.embargo >= 0) return true;
  return sec.wars.some((w) => w.ended < 0 && ((w.a === lo && w.b === hi) || (w.a === hi && w.b === lo)));
}

/** One day of every market: works, people, then traffic (SPEC 6.2, 6.4). Ports in ID order. */
export function marketDay(s: GameState): void {
  const sec = s.sector;
  const front = fronts(s);
  for (const m of s.markets) {
    const p = sec.places[m.place]!;
    const stopped = s.strikes.filter((x) => x.place === p.id && x.until > s.time).map((x) => x.kind);
    // Works: each takes its inputs and makes its outputs in proportion to what it could get.
    for (const ind of p.industries) {
      if (stopped.includes(ind.kind)) continue;
      const d = INDUSTRIES[ind.kind];
      const full = d.makes.every((g) => m.stock[GOOD_INDEX[g]]! >= m.target[GOOD_INDEX[g]]! * STOCK_CAP_TIMES);
      if (full) continue;
      // Short of inputs, a works slows to what it can get, but never quite stops: it scrapes by on its own
      // stores and makeshifts at STALLED_SHARE (M1b), taking what inputs there are.
      let share = 100;
      const need = USE_PER_SIZE * ind.size;
      for (const g of d.uses) share = Math.min(share, Math.floor((m.stock[GOOD_INDEX[g]]! * 100) / need));
      for (const g of d.uses) m.stock[GOOD_INDEX[g]]! -= Math.min(m.stock[GOOD_INDEX[g]]!, Math.floor((need * share) / 100));
      share = Math.max(share, STALLED_SHARE);
      for (const g of d.makes) m.stock[GOOD_INDEX[g]]! += Math.floor((MAKE_PER_SIZE[g] * ind.size * s.output[GOOD_INDEX[g]]! * share) / 10000);
    }
    // People use what there is.
    const body = p.body >= 0 ? sec.bodies[p.body]! : null;
    const hard = !body || body.arable === 0;
    GOODS.forEach((g, i) => {
      const per = (PEOPLE_USE[g] ?? 0) + (hard ? HARD_GROUND_USE[g] ?? 0 : 0);
      // People go short when it's dear: use falls with the stock, to SHORT_USE percent at none.
      const r = m.target[i] ? Math.min(100, Math.floor((m.stock[i]! * 100) / m.target[i]!)) : 100;
      let want = Math.floor((p.pop * per * (SHORT_USE + Math.floor(((100 - SHORT_USE) * r) / 100))) / 100000);
      // A front (SPEC 5.9, M5a): a war wants arms, medicine, fuel, and food.
      if (front.includes(p.system) && LIVING_POLITICS.frontGoods.includes(g)) want = Math.floor((want * (100 + LIVING_POLITICS.frontUse)) / 100);
      m.stock[i] = Math.max(0, m.stock[i]! - want);
    });
  }
  // In a system: every pair of ports. Over a lane: for each good, from the best-stocked port at one end that
  // trades it to the worst-stocked at the other.
  for (const d of sec.distances) {
    const ma = market(s, d.a);
    const mb = market(s, d.b);
    if (!ma || !mb) continue;
    const k = cut(s, d.a, d.b, -1) ? Math.floor((TRAFFIC.system * TRAFFIC.cutPercent) / 100) : TRAFFIC.system;
    for (let i = 0; i < GOODS.length; i++) flow(ma, mb, i, i === FUEL ? TRAFFIC.system * TRAFFIC.fuelTimes : k);
  }
  for (const l of sec.lanes) {
    if (l.charted < 0) continue;
    const ends = [l.a, l.b].map((sys) => s.markets.filter((m) => sec.places[m.place]!.system === sys));
    for (let i = 0; i < GOODS.length; i++) {
      const [ta, tb] = ends.map((ms) => ms.filter((m) => m.target[i]! > 0).sort((x, y) => ratio(y, i) - ratio(x, i) || x.place - y.place));
      if (!ta!.length || !tb!.length) continue;
      const aHigh = ratio(ta![0]!, i) - ratio(tb![tb!.length - 1]!, i) >= ratio(tb![0]!, i) - ratio(ta![ta!.length - 1]!, i);
      const from = aHigh ? ta![0]! : tb![0]!;
      const to = aHigh ? tb![tb!.length - 1]! : ta![ta!.length - 1]!;
      const k = i === FUEL ? TRAFFIC.lane * TRAFFIC.fuelTimes : cut(s, from.place, to.place, l.id) ? Math.floor((TRAFFIC.lane * TRAFFIC.cutPercent) / 100) : TRAFFIC.lane;
      flow(from, to, i, k);
    }
  }
}

/**
 * The systems at the front (SPEC 5.9, M5a): each live war's goal's and its blockade's, and where a battle's news
 * is fresh (LIVING_POLITICS.frontDays).
 */
export function fronts(s: GameState): number[] {
  const sec = s.sector;
  const out: number[] = [];
  const add = (x: number) => {
    if (x >= 0 && !out.includes(x)) out.push(x);
  };
  for (const w of sec.wars) {
    if (w.ended >= 0) continue;
    add(sec.places[w.goal]!.system);
    add(w.blockade);
  }
  for (const n of s.news) if (s.time - n.t < LIVING_POLITICS.frontDays * DAY && sec.chronicle[n.entry]!.kind.startsWith('battle')) add(n.system);
  return out.sort((a, b) => a - b);
}

/** Stock over target, per thousand. */
function ratio(m: Market, i: number): number {
  return m.target[i] ? Math.floor((m.stock[i]! * 1000) / m.target[i]!) : 0;
}

/** Move a share (`k` per thousand a day) of what would even out two markets' stock of a good, toward the scarcer. */
function flow(ma: Market, mb: Market, i: number, k: number): void {
  const ta = ma.target[i]!;
  const tb = mb.target[i]!;
  if (!ta || !tb) return;
  const ra = ratio(ma, i);
  const rb = ratio(mb, i);
  const [from, to, hi, lo] = ra >= rb ? [ma, mb, ra, rb] : [mb, ma, rb, ra];
  if (hi * 100 <= lo * (100 + TRAFFIC.minGapPercent)) return;
  const gap = Math.floor(((hi - lo) * Math.floor((ta * tb) / (ta + tb))) / 1000);
  const move = clamp(Math.floor((gap * k) / 1000), 0, from.stock[i]!);
  from.stock[i]! -= move;
  to.stock[i]! += move;
}
