// Speculative trade (SPEC 7.1, 6.3): the captain buys at one market and sells at another on their own money.
// The price moves ton by ton as the captain's own trade moves the stock.

import { handled } from './papers.ts';
import { STOCK_PER_TON } from '../content/economy.ts';
import type { Good } from '../content/goods.ts';
import { cargoTons, holdTakes, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { costToBuy, GOOD_INDEX, market, remember, worthSelling } from './market.ts';
import { earn, spend } from './money.ts';
import type { GameState } from './state.ts';
import { goodsCrossLines } from './crew.ts';
import { shareOut } from './wages.ts';

export function ownTons(s: GameState, good: Good): number {
  return s.ship.cargo.filter((l) => l.job < 0 && l.good === good).reduce((n, l) => n + l.tons, 0);
}

/** Why `tons` of a good can't be bought here, as a text key, or null. */
export function buyRefused(s: GameState, good: Good, tons: number): string | null {
  const m = s.ship.docked === null ? null : market(s, s.ship.docked);
  if (!m) return 'why.noMarket';
  if (!Number.isInteger(tons) || tons < 1) return 'why.badSum';
  if (!holdTakes(s, good)) return 'why.tanksOnly';
  if (cargoTons(s) + tons > shipClass(s).hold) return 'why.holdFull';
  const cost = costToBuy(s, m, GOOD_INDEX[good], tons);
  if (!cost) return 'why.notSold';
  if (cost > s.money) return 'why.short';
  return null;
}

export function buyGoods(s: GameState, good: Good, tons: number): boolean {
  if (buyRefused(s, good, tons)) return false;
  const m = market(s, s.ship.docked!)!;
  const i = GOOD_INDEX[good];
  const cost = costToBuy(s, m, i, tons);
  m.stock[i]! -= tons * STOCK_PER_TON;
  spend(s, 'goods', cost);
  goodsCrossLines(s, good);
  const lot = s.ship.cargo.find((l) => l.job < 0 && l.good === good && l.hidden === undefined && !l.dark);
  if (lot) {
    lot.cost = Math.floor((lot.cost * lot.tons + cost) / (lot.tons + tons));
    lot.tons += tons;
  } else s.ship.cargo.push({ good, tons, job: -1, cost: Math.floor(cost / tons) });
  addLog(s, 'log.bought', { tons, good: `@good.${good}`, cost });
  handled(s, tons);
  remember(s);
  return true;
}

export function sellRefused(s: GameState, good: Good, tons: number): string | null {
  const m = s.ship.docked === null ? null : market(s, s.ship.docked);
  if (!m) return 'why.noMarket';
  if (!Number.isInteger(tons) || tons < 1 || tons > ownTons(s, good)) return 'why.badSum';
  if (worthSelling(s, m, GOOD_INDEX[good], tons) <= 0) return 'why.noBuyer';
  return null;
}

export function sellGoods(s: GameState, good: Good, tons: number): boolean {
  if (sellRefused(s, good, tons)) return false;
  const m = market(s, s.ship.docked!)!;
  const i = GOOD_INDEX[good];
  const got = worthSelling(s, m, i, tons);
  m.stock[i]! += tons * STOCK_PER_TON;
  earn(s, 'trade', got);
  // A share of the profit (SPEC 12.4): what it fetched over what it cost.
  shareOut(s, got - (s.ship.cargo.find((l) => l.job < 0 && l.good === good)?.cost ?? 0) * tons);
  let left = tons;
  for (const l of s.ship.cargo) {
    if (left <= 0 || l.job >= 0 || l.good !== good) continue;
    const take = Math.min(left, l.tons);
    l.tons -= take;
    left -= take;
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  addLog(s, 'log.sold', { tons, good: `@good.${good}`, got });
  handled(s, tons);
  remember(s);
  return true;
}
