// The ship classes' numbers (SPEC 8.9), all *(tuning)*. The plans are in their own files; this is what a
// class carries, how fast it goes, and what it burns.

import type { Good } from '../goods.ts';

export interface ClassData {
  berths: number;
  /** Tons. */
  hold: number;
  /** Cruise speed, percent of a Dray's. */
  speed: number;
  /** Fuel units a day at cruise, and the tank. */
  fuelPerDay: number;
  tank: number;
  /** Rations the stores hold, person-days. M1b. */
  stores: number;
  /** Wear, percent. */
  upkeep: number;
  price: number;
  /** The only goods her hold takes (SPEC 8.9.1: a tanker's casks), where it isn't any. */
  carries?: readonly Good[];
}

/**
 * The classes a yard builds for trade (SPEC 8.9, 8.9.1): what the chronicle's merchants and the fleet's hulls
 * are, and what a lender may have on its lot for her. In this order wherever one is kept by its place in a list.
 */
export const TRADE_CLASSES = ['whippet', 'dray', 'bullock', 'sumpter', 'hackney', 'tun', 'mule'] as const;
export type TradeClass = (typeof TRADE_CLASSES)[number];

/**
 * The classes a government builds for itself (SPEC 8.9.1): a navy's cutters and Mastiffs, a capital's Palfrey.
 * They carry nothing for freight and no port's trade asks for one; she may own one that was struck off as surplus.
 */
export const GOV_CLASSES = ['cutter', 'mastiff', 'palfrey'] as const;
export type GovClass = (typeof GOV_CLASSES)[number];

/** Every class with a plan: what a captain may own (SPEC 8.9.1), and what may be alongside her. */
export const OWN_CLASSES = [...TRADE_CLASSES, ...GOV_CLASSES] as const;
export type OwnClass = (typeof OWN_CLASSES)[number];

export const isGov = (cls: string): cls is GovClass => (GOV_CLASSES as readonly string[]).includes(cls);

export const CLASSES: Record<OwnClass, ClassData> = {
  whippet: { berths: 3, hold: 20, speed: 140, fuelPerDay: 6, tank: 90, stores: 120, upkeep: 80, price: 70000 },
  dray: { berths: 6, hold: 60, speed: 100, fuelPerDay: 10, tank: 160, stores: 240, upkeep: 100, price: 120000 },
  bullock: { berths: 9, hold: 160, speed: 70, fuelPerDay: 18, tank: 520, stores: 360, upkeep: 140, price: 210000 },
  // SPEC 8.9.1 (2026-12-06), provisional. The commercial four are built by the history, work in the fleet, and
  // may be hers; the government's three are built by navies and may be hers as surplus (item 11).
  sumpter: { berths: 7, hold: 100, speed: 85, fuelPerDay: 14, tank: 300, stores: 280, upkeep: 120, price: 160000 },
  hackney: { berths: 14, hold: 25, speed: 120, fuelPerDay: 11, tank: 150, stores: 420, upkeep: 110, price: 150000 },
  mule: { berths: 4, hold: 8, speed: 100, fuelPerDay: 12, tank: 140, stores: 140, upkeep: 100, price: 110000 },
  // Her hold is her casks (fuel and ice only): no bay on her plan, so no refit changes it.
  tun: { berths: 5, hold: 120, speed: 70, fuelPerDay: 16, tank: 400, stores: 200, upkeep: 110, price: 170000, carries: ['fuel', 'ice'] },
  cutter: { berths: 8, hold: 10, speed: 160, fuelPerDay: 14, tank: 200, stores: 240, upkeep: 130, price: 180000 },
  mastiff: { berths: 12, hold: 15, speed: 110, fuelPerDay: 20, tank: 360, stores: 360, upkeep: 160, price: 260000 },
  palfrey: { berths: 6, hold: 12, speed: 150, fuelPerDay: 11, tank: 180, stores: 200, upkeep: 110, price: 150000 },
};
