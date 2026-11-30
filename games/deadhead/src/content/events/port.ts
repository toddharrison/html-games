// Events on arrival and in port (SPEC 14.1), and the chains they start.

import type { EventData } from './types.ts';

export const PORT_EVENTS: EventData[] = [
  // M4b (SPEC 15.1): an event turned violent, ashore.
  {
    id: 'rampThugs',
    where: 'port',
    when: [{ k: 'portSize', min: 2 }, { k: 'money', min: 600 }, { k: 'trips', min: 2 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 3,
    cooldown: 90,
    once: false,
    text: 'ev.rampThugs',
    choices: [
      { label: 'ev.rampThugs.pay', needs: [{ k: 'money', min: 200 }], pass: [{ k: 'money', n: -200 }, { k: 'log', key: 'ev.log.thugsPaid' }] },
      {
        label: 'ev.rampThugs.talk',
        check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.thugsTalked' }],
        fail: [{ k: 'fight', foe: 'thugs', n: 3, quality: 1, sum: 400 }],
      },
      { label: 'ev.rampThugs.fight', pass: [{ k: 'fight', foe: 'thugs', n: 3, quality: 1, sum: 400 }] },
    ],
  },
  {
    id: 'harbourFee',
    where: 'arrival',
    when: [{ k: 'portSize', min: 2 }],
    cast: [{ role: 'official', from: 'official' }],
    weight: 8,
    cooldown: 20,
    once: false,
    text: 'ev.harbourFee',
    choices: [
      { label: 'ev.harbourFee.pay', needs: [{ k: 'money', min: 60 }], pass: [{ k: 'money', n: -60 }, { k: 'log', key: 'ev.log.feePaid' }] },
      {
        label: 'ev.harbourFee.argue',
        check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.feeWaived' }],
        fail: [{ k: 'money', n: -120 }, { k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.feeDoubled' }],
      },
    ],
  },
  {
    id: 'lenderClerk',
    where: 'arrival',
    when: [{ k: 'missed', min: 1 }],
    cast: [{ role: 'lender', from: 'lender' }],
    weight: 20,
    cooldown: 25,
    once: false,
    text: 'ev.lenderClerk',
    choices: [
      { label: 'ev.lenderClerk.promise', pass: [{ k: 'log', key: 'ev.log.clerkPromised' }] },
      {
        label: 'ev.lenderClerk.charm',
        check: { skill: 'talking', difficulty: 3, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.clerkCharmed' }, { k: 'flag', flag: 'clerkFriend' }],
        fail: [{ k: 'money', n: -100 }, { k: 'log', key: 'ev.log.clerkFined' }],
      },
    ],
  },
  {
    id: 'gearMan',
    where: 'port',
    when: [{ k: 'conditionBelow', part: 'cargoGear', points: 90 }, { k: 'money', min: 200 }],
    cast: [{ role: 'captain', from: 'captain' }],
    weight: 6,
    cooldown: 30,
    once: false,
    text: 'ev.gearMan',
    choices: [
      { label: 'ev.gearMan.hire', needs: [{ k: 'money', min: 150 }], pass: [{ k: 'money', n: -150 }, { k: 'condition', part: 'cargoGear', points: 5 }, { k: 'log', key: 'ev.log.gearDone' }] },
      { label: 'ev.gearMan.no', pass: [{ k: 'log', key: 'ev.log.gearRefused' }] },
    ],
  },
  {
    id: 'canOwner',
    where: 'chain',
    when: [{ k: 'flag', flag: 'salvagedCan' }],
    cast: [{ role: 'official', from: 'official' }],
    weight: 1,
    cooldown: 0,
    once: false,
    text: 'ev.canOwner',
    choices: [
      { label: 'ev.canOwner.handOver', pass: [{ k: 'cargo', good: 'machinery', tons: -4 }, { k: 'money', n: 300 }, { k: 'unflag', flag: 'salvagedCan' }, { k: 'log', key: 'ev.log.canReturned' }] },
      {
        label: 'ev.canOwner.keep',
        check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'unflag', flag: 'salvagedCan' }, { k: 'log', key: 'ev.log.canKept' }],
        fail: [{ k: 'cargo', good: 'machinery', tons: -4 }, { k: 'money', n: -200 }, { k: 'unflag', flag: 'salvagedCan' }, { k: 'log', key: 'ev.log.canSeized' }],
      },
    ],
  },
];
