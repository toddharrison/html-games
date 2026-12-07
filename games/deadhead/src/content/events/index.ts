// Every event (SPEC 14.1), by id order of the files. The engine and tests read this list.

import { CREW_EVENTS } from './crew.ts';
import { LIVING_EVENTS } from './living.ts';
import { SECTOR_EVENTS } from './sector.ts';
import { PORT_EVENTS } from './port.ts';
import { TRANSIT_EVENTS } from './transit.ts';
import { MAIL_EVENTS } from './mail.ts';
import { DISTRESS_EVENTS } from './distress.ts';
import type { EventData } from './types.ts';

export const EVENTS: EventData[] = [...TRANSIT_EVENTS, ...PORT_EVENTS, ...CREW_EVENTS, ...LIVING_EVENTS, ...SECTOR_EVENTS, ...MAIL_EVENTS, ...DISTRESS_EVENTS];

/** SPEC 14.1 (M1b starting values): an event is rolled for every 6 game hours under way, and every 6 h of
 * time passed in port; the chance in 100 that one comes, and on docking. */
export const EVENT_ROLL = { everyHours: 6, transit: 10, port: 8, arrival: 30, damped: 30 };
