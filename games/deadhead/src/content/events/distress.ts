// Calls for help (SPEC 6.9.10, 14.1): the slip off the comms' printer, and what she can do alongside. Fired by
// sim/distress.ts with the hull's slots; never rolled. What each choice does is the sim's (`aid`).

import type { EventChoice, EventData } from './types.ts';

const base = (): Pick<EventData, 'where' | 'when' | 'cast' | 'weight' | 'cooldown' | 'once'> => ({ where: 'chain', when: [], cast: [], weight: 0, cooldown: 0, once: false });
const ALONGSIDE = ['ship', 'master', 'cls', 'cause', 'to', 'souls', 'units', 'fuelPay', 'fixPay', 'repair', 'rations', 'rationsPay', 'days', 'berths', 'head', 'port', 'towPay', 'towHours', 'tug', 'tugName'] as const;

/** In a Mule: take her in tow to her own port. Rations left, to last her until someone comes. Or nothing. */
const TOW: EventChoice = { label: 'ev.distress.tow', needs: [{ k: 'aid', what: 'tow' }], pass: [{ k: 'aid', what: 'tow' }] };
const RATIONS: EventChoice = { label: 'ev.distress.rations', needs: [{ k: 'aid', what: 'rations' }], pass: [{ k: 'aid', what: 'rations' }] };
const LEAVE: EventChoice = { label: 'ev.distress.leave', pass: [{ k: 'aid', what: 'leave' }] };

export const DISTRESS_EVENTS: EventData[] = [
  {
    ...base(),
    id: 'distress.call',
    text: 'ev.distress.call',
    given: ['ship', 'master', 'cls', 'cause', 'from', 'to', 'where', 'off', 'hours', 'board', 'bplace', 'bother', 'bdays'],
    choices: [
      { label: 'ev.distress.call.stand', pass: [{ k: 'aid', what: 'standTo' }] },
      { label: 'ev.distress.call.pass', pass: [{ k: 'aid', what: 'pass' }] },
    ],
  },
  {
    ...base(),
    id: 'distress.spares',
    text: 'ev.distress.spares',
    given: ALONGSIDE,
    choices: [
      {
        label: 'ev.distress.fix',
        needs: [{ k: 'aid', what: 'fix' }],
        check: { skill: 'mechanics', difficulty: 2, who: 'best' },
        pass: [{ k: 'aid', what: 'fixed' }],
        fail: [{ k: 'aid', what: 'notFixed' }],
      },
      TOW,
      RATIONS,
      LEAVE,
    ],
  },
  {
    ...base(),
    id: 'distress.fuel',
    text: 'ev.distress.fuel',
    given: ALONGSIDE,
    choices: [{ label: 'ev.distress.fuel.give', needs: [{ k: 'aid', what: 'fuel' }], pass: [{ k: 'aid', what: 'fuel' }] }, TOW, RATIONS, LEAVE],
  },
  {
    ...base(),
    id: 'distress.off',
    text: 'ev.distress.off',
    given: ALONGSIDE,
    choices: [{ label: 'ev.distress.off.take', needs: [{ k: 'aid', what: 'off' }], pass: [{ k: 'aid', what: 'off' }] }, LEAVE],
  },
];
