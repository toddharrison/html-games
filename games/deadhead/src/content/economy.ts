// The trade's numbers (SPEC 6, 7.1, 7.3, 10.2). Those the spec gives are marked *(tuning)* there and built as
// written; the rest are M1b's starting values, marked M1b, and change the same way (SPEC 17.7).

import type { Good } from './goods.ts';
import { DAY, HOUR } from './tuning.ts';

/** Stock is held in hundredths of a ton, so small towns' daily use is a whole number. */
export const STOCK_PER_TON = 100;

/** M1b: a good's price at a market holding its target stock, marks a ton. Fuel is 10 a unit (SPEC 6.7). */
export const BASE_PRICE: Record<Good, number> = {
  grain: 40, livestock: 120, rations: 400,
  ice: 20, ore: 30, fuel: 100, chemicals: 120,
  metals: 150, machinery: 400, electronics: 600, textiles: 150, shipParts: 500,
  medicine: 800, liquor: 300, luxuries: 900, arms: 700, narcotics: 1000,
};

/** The ship's own supplies are the same stuff as the goods (SPEC 6.1): fuel units and person-days a ton. */
export const FUEL_UNITS_PER_TON = 10;
export const RATIONS_PER_TON = 50;

/** SPEC 6.3 (tuning): price factor (percent) by stock / target (percent), piecewise linear; flat past the ends. */
export const PRICE_CURVE: readonly (readonly [number, number])[] = [
  [0, 300], [50, 160], [100, 100], [200, 60], [400, 40],
];

/** SPEC 6.3 (tuning): the port buys 8% under and sells 8% over. M1b: the owner's tariff on licensed goods. */
export const SPREAD_PERCENT = 8;
export const TARIFF_PERCENT = 12;

/**
 * M1b: production and use, hundredths of a ton a day. What a works makes per size of each of its goods, and
 * takes of each input; what people use per 1,000. Set so a typical sector makes about 15% more of each
 * good than it uses (measured over eight seeds), with fuel and ice from a few big works.
 */
export const MAKE_PER_SIZE: Record<Good, number> = {
  grain: 750, livestock: 230, rations: 55,
  ice: 2500, ore: 380, fuel: 2100, chemicals: 300,
  metals: 180, machinery: 190, electronics: 130, textiles: 43, shipParts: 20,
  medicine: 26, liquor: 29, luxuries: 16, arms: 12, narcotics: 9,
};
export const USE_PER_SIZE = 100;
export const PEOPLE_USE: Partial<Record<Good, number>> = {
  grain: 25, rations: 10, textiles: 8, medicine: 3, liquor: 6, luxuries: 2, narcotics: 1, fuel: 15, shipParts: 3, arms: 2,
};
/** M1b: a works short of inputs still runs at this share (percent); people short of a good use this share of their want at none in stock. */
export const STALLED_SHARE = 35;
export const SHORT_USE = 40;
/** M1b: a sector's works make this share (percent) of what it uses, each good scaled between these bounds. */
export const OUTPUT_MARGIN = 115;
export const OUTPUT_SCALE = [25, 1500] as const;
/** Hard ground (no fields) also needs ice and livestock brought in. */
export const HARD_GROUND_USE: Partial<Record<Good, number>> = { ice: 30, livestock: 6 };

/** SPEC 6.2 (tuning): a target is about 30 days of use or output; M1b: never under 8 t for a good it trades. */
export const TARGET_DAYS = 30;
export const TARGET_FLOOR = 8 * STOCK_PER_TON;
/** M1b: works cut back once their stock is this many times the target. */
export const STOCK_CAP_TIMES = 4;

/**
 * M1b: background traffic a day (SPEC 6.4): the share of the gap moved, per thousand, in a system and over a
 * lane; an embargo, a war, or a blockade cuts it to `cutPercent` (smugglers and neutrals still run). Fuel
 * moves `fuelTimes` faster and is never cut: every ship that passes bunkers and sells on what it can spare.
 */
export const TRAFFIC = { system: 150, lane: 80, minGapPercent: 12, cutPercent: 15, fuelTimes: 3 };

/**
 * Q22 (tuning): every port keeps a bunkering reserve. When its fuel stock is dry (under a ton) it still sells
 * fuel, out of the reserve, at this share (percent) of the base price, plus the spread: about 3x the usual,
 * which is what the price curve asks at an empty stock. The reserve has no bottom and doesn't move the market.
 */
export const BUNKER_PRICE_PERCENT = 300;

/** M1b: markets are run this many days before the run starts, so they open as trade has left them. */
export const WARM_UP_DAYS = 120;

/** SPEC 10.2 (tuning): burns, percent of cruise. */
export const BURNS = {
  economy: { speed: 75, fuel: 55, wear: 70 },
  cruise: { speed: 100, fuel: 100, wear: 100 },
  hard: { speed: 135, fuel: 200, wear: 200 },
} as const;
export type Burn = keyof typeof BURNS;
export const BURN_ORDER: Burn[] = ['economy', 'cruise', 'hard'];

/** SPEC 10.2 (tuning): a full hold makes the trip up to 15% longer. */
export const FULL_HOLD_SLOWER_PERCENT = 15;
/** SPEC 9.3: the engine board manned burns less fuel. M1b: 10% less. */
export const ENGINE_WATCH_SAVES_PERCENT = 10;

/** SPEC 4.3 (tuning): docking and undocking take 2 h each. */
export const DOCKING_DS = 2 * HOUR;

/** SPEC 6.6 (tuning): the dock fee per started day, 20-120 marks by the port's size (1-5). */
export const DOCK_FEE = [0, 20, 40, 60, 90, 120];

/** SPEC 4.5 (tuning): the run's starting cash. M1b: rations aboard at the start, person-days. */
export const START_MONEY = 3000;
export const START_RATIONS = 30;

/** Fuel and rations are held in these units so each step's use is a whole number (fuel a day x burn %). */
export const FUEL_UNIT = DAY * 100;
export const RATION_UNIT = DAY;
