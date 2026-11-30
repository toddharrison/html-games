// Events in transit (SPEC 14.1). M1b's first handful: what the lanes throw at a captain alone.

import type { EventData } from './types.ts';

export const TRANSIT_EVENTS: EventData[] = [
  // M4b (SPEC 11.6): gear found aboard, left by someone before your time.
  {
    id: 'oilclothBundle',
    where: 'transit',
    when: [{ k: 'trips', min: 2 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 2,
    cooldown: 400,
    once: true,
    text: 'ev.oilclothBundle',
    choices: [
      { label: 'ev.oilclothBundle.leave', pass: [{ k: 'log', key: 'ev.log.bundleLeft' }] },
      { label: 'ev.oilclothBundle.keep', pass: [{ k: 'gear', kind: 'sidearm', quality: 1 }, { k: 'gear', kind: 'vest', quality: 1 }, { k: 'log', key: 'ev.log.bundleKept' }] },
    ],
  },
  {
    id: 'driftingCan',
    where: 'transit',
    when: [{ k: 'cargoTons', max: 54 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 10,
    cooldown: 20,
    once: false,
    text: 'ev.driftingCan',
    choices: [
      {
        label: 'ev.driftingCan.haul',
        check: { skill: 'piloting', difficulty: 2, who: 'captain' },
        pass: [{ k: 'hours', n: 2 }, { k: 'cargo', good: 'machinery', tons: 4 }, { k: 'flag', flag: 'salvagedCan' }, { k: 'chain', id: 'canOwner', at: 'arrival' }, { k: 'log', key: 'ev.log.canHauled' }],
        fail: [{ k: 'hours', n: 3 }, { k: 'condition', part: 'hull', points: -3 }, { k: 'log', key: 'ev.log.canScraped' }],
      },
      { label: 'ev.driftingCan.leave', pass: [{ k: 'log', key: 'ev.log.canLeft' }] },
    ],
  },
  {
    id: 'hotReading',
    where: 'transit',
    when: [{ k: 'conditionBelow', part: 'drive', points: 85 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 8,
    cooldown: 30,
    once: false,
    text: 'ev.hotReading',
    choices: [
      {
        label: 'ev.hotReading.look',
        check: { skill: 'mechanics', difficulty: 2, who: 'best' },
        pass: [{ k: 'hours', n: 1 }, { k: 'condition', part: 'drive', points: 2 }, { k: 'log', key: 'ev.log.hotFixed' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.hotMissed' }],
      },
      {
        label: 'ev.hotReading.ignore',
        check: { skill: 'mechanics', difficulty: 4, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.hotFaded' }],
        fail: [{ k: 'fault', part: 'drive' }],
      },
    ],
  },
  {
    id: 'thirstyHail',
    where: 'transit',
    when: [{ k: 'trips', min: 2 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 6,
    cooldown: 25,
    once: false,
    text: 'ev.thirstyHail',
    choices: [
      { label: 'ev.thirstyHail.sell', needs: [{ k: 'fuelAbove', units: 20 }], pass: [{ k: 'fuel', units: -10 }, { k: 'money', n: 160 }, { k: 'log', key: 'ev.log.soldFuel' }] },
      { label: 'ev.thirstyHail.give', needs: [{ k: 'fuelAbove', units: 20 }], pass: [{ k: 'fuel', units: -10 }, { k: 'flag', flag: 'kindToStrangers' }, { k: 'log', key: 'ev.log.gaveFuel' }] },
      { label: 'ev.thirstyHail.refuse', pass: [{ k: 'log', key: 'ev.log.refusedFuel' }] },
    ],
  },
  {
    id: 'restlessFare',
    where: 'transit',
    when: [{ k: 'fares', min: 1 }],
    cast: [{ role: 'captain', from: 'captain' }, { role: 'fare', from: 'fare' }],
    weight: 6,
    cooldown: 15,
    once: false,
    text: 'ev.restlessFare',
    choices: [
      {
        label: 'ev.restlessFare.talk',
        check: { skill: 'talking', difficulty: 1, who: 'captain' },
        pass: [{ k: 'money', n: 40 }, { k: 'log', key: 'ev.log.fareCalmed' }],
        fail: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.fareSulked' }],
      },
      { label: 'ev.restlessFare.rations', pass: [{ k: 'rations', days: -2 }, { k: 'log', key: 'ev.log.fareFed' }] },
    ],
  },
  // Adrift (SPEC 8.7): a chain, fired by the sim when she has no thrust, never drawn by chance.
  {
    id: 'adrift',
    where: 'chain',
    when: [{ k: 'adrift' }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 0,
    cooldown: 0,
    once: false,
    text: 'ev.adrift',
    choices: [
      { label: 'ev.adrift.tow', needs: [{ k: 'comms' }], pass: [{ k: 'tow', percent: 100 }] },
      { label: 'ev.adrift.wait', pass: [{ k: 'adriftWait' }] },
    ],
  },
  {
    id: 'passingShip',
    where: 'chain',
    when: [{ k: 'adrift' }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 0,
    cooldown: 0,
    once: false,
    text: 'ev.passingShip',
    choices: [
      { label: 'ev.passingShip.fuel', needs: [{ k: 'fuelBelow', units: 1 }], pass: [{ k: 'buyFuel' }, { k: 'adriftWait' }] },
      { label: 'ev.passingShip.tow', pass: [{ k: 'tow', percent: 60 }] },
      { label: 'ev.passingShip.pass', pass: [{ k: 'adriftWait' }] },
    ],
  },
];
