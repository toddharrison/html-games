// How an M0 run starts, and the two points of the scripted first flight (SPEC 19.1, 9.5). From M1a the
// sector's history supplies the places, the year, the ship's name and her components' condition (SPEC 4.5,
// 8.11); until then they are set here.

import type { ComponentId } from './ships/format.ts';

export interface RouteData {
  from: string;
  to: string;
  /** Game hours at full speed with the helm manned. M0. */
  hours: number;
}

/** Places are named in the text table as `place.<id>`. */
export const ROUTES: RouteData[] = [
  { from: 'haddon', to: 'pells', hours: 6 },
  { from: 'pells', to: 'haddon', hours: 6 },
];

export const START = {
  plan: 'dray',
  shipName: 'Second Wind',
  place: 'haddon',
  year: 211,
  /** The hour of day 1 the run begins. */
  hour: 8,
  /** Used spares aboard (SPEC 8.6). M0. */
  spares: 2,
  captain: { mechanics: 2, piloting: 2 },
  /** Condition and ceiling, 0-100. M0 (from M1a her past sets them, SPEC 8.11). */
  components: {
    drive: [62, 85],
    reactor: [71, 88],
    lifeSupport: [80, 90],
    helm: [77, 92],
    sensors: [68, 85],
    comms: [55, 80],
    hull: [70, 86],
    cargoGear: [58, 84],
  } satisfies Record<ComponentId, [number, number]>,
};
