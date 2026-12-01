// The mail's events (SPEC 7.6, 14.1; M5+): what sacks of other people's letters bring aboard. Each offers at
// least two ways to go (pillar 2.6). Text is in content/text/mail.ts.

import type { EventData } from './types.ts';

export const MAIL_EVENTS: EventData[] = [
  {
    // A sack splits in the hold: letters everywhere, some under the deck plates.
    id: 'mail.split',
    where: 'transit',
    when: [{ k: 'mail', min: 4 }],
    cast: [],
    weight: 8,
    cooldown: 20,
    once: false,
    text: 'ev.mail.split',
    choices: [
      {
        label: 'ev.mail.split.sew',
        check: { skill: 'mechanics', difficulty: 1, who: 'best' },
        pass: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.mailSewn' }],
        fail: [{ k: 'hours', n: 1 }, { k: 'sacks', n: -1 }, { k: 'postName', n: -1 }, { k: 'log', key: 'ev.log.mailSpilt' }],
      },
      { label: 'ev.mail.split.leave', pass: [{ k: 'sacks', n: -1 }, { k: 'postName', n: -2 }, { k: 'log', key: 'ev.log.mailLeft' }] },
    ],
  },
  {
    // A letter for someone aboard, in the sacks she is carrying.
    id: 'mail.letter',
    where: 'transit',
    when: [{ k: 'mail', min: 1 }, { k: 'crew', min: 1 }],
    cast: [{ role: 'mate', from: 'crew' }],
    weight: 6,
    cooldown: 40,
    once: false,
    text: 'ev.mail.letter',
    choices: [
      { label: 'ev.mail.letter.give', pass: [{ k: 'mood', role: 'mate', n: 8 }, { k: 'loyalty', role: 'mate', n: 3 }, { k: 'postName', n: -1 }, { k: 'log', key: 'ev.log.mailLetterGiven' }] },
      { label: 'ev.mail.letter.post', pass: [{ k: 'mood', role: 'mate', n: -3 }, { k: 'log', key: 'ev.log.mailLetterPosted' }] },
    ],
  },
  {
    // A parcel at the lock with no stamp on it and money with it.
    id: 'mail.unstamped',
    where: 'port',
    when: [{ k: 'docked' }, { k: 'portSize', min: 2 }, { k: 'mail', min: 1 }],
    cast: [],
    weight: 5,
    cooldown: 45,
    once: false,
    text: 'ev.mail.unstamped',
    choices: [
      { label: 'ev.mail.unstamped.take', pass: [{ k: 'money', n: 150 }, { k: 'postName', n: -2 }, { k: 'tip' }, { k: 'log', key: 'ev.log.mailParcelTaken' }] },
      { label: 'ev.mail.unstamped.refuse', pass: [{ k: 'log', key: 'ev.log.mailParcelRefused' }] },
      { label: 'ev.mail.unstamped.report', pass: [{ k: 'postName', n: 2 }, { k: 'log', key: 'ev.log.mailParcelReported' }] },
    ],
  },
  {
    // A hand with a sack open and a letter held up to the lamp.
    id: 'mail.read',
    where: 'transit',
    when: [{ k: 'mail', min: 2 }, { k: 'crew', min: 1 }],
    cast: [{ role: 'mate', from: 'crew' }],
    weight: 5,
    cooldown: 40,
    once: false,
    text: 'ev.mail.read',
    choices: [
      { label: 'ev.mail.read.let', crosses: 'keepsWord', pass: [{ k: 'mood', role: 'mate', n: 4 }, { k: 'rumour', via: 'crew' }, { k: 'postName', n: -3 }, { k: 'log', key: 'ev.log.mailRead' }] },
      { label: 'ev.mail.read.stop', pass: [{ k: 'mood', role: 'mate', n: -4 }, { k: 'log', key: 'ev.log.mailUnread' }] },
    ],
  },
  {
    // A love letter going the wrong way: addressed back to the port it was posted at.
    id: 'mail.wrongWay',
    where: 'transit',
    when: [{ k: 'mail', min: 1 }],
    cast: [],
    weight: 4,
    cooldown: 60,
    once: false,
    text: 'ev.mail.wrongWay',
    choices: [
      { label: 'ev.mail.wrongWay.right', pass: [{ k: 'postName', n: 2 }, { k: 'log', key: 'ev.log.mailPutRight' }] },
      { label: 'ev.mail.wrongWay.leave', pass: [{ k: 'log', key: 'ev.log.mailLeftWrong' }] },
    ],
  },
  {
    // The dead-letter shelf cleared: letters nobody came for, sold by the bundle.
    id: 'mail.deadLetters',
    where: 'port',
    when: [{ k: 'docked' }, { k: 'portSize', min: 3 }],
    cast: [],
    weight: 4,
    cooldown: 60,
    once: false,
    text: 'ev.mail.deadLetters',
    choices: [
      { label: 'ev.mail.deadLetters.buy', needs: [{ k: 'money', min: 40 }], pass: [{ k: 'money', n: -40 }, { k: 'rumour', via: 'bar', subject: 'wreck' }, { k: 'log', key: 'ev.log.mailDeadBought' }] },
      { label: 'ev.mail.deadLetters.pass', pass: [{ k: 'log', key: 'ev.log.mailDeadPassed' }] },
    ],
  },
  {
    // Her own wanted notice, in a bundle for the harbour office, in her own sacks.
    id: 'mail.wanted',
    where: 'arrival',
    when: [{ k: 'docked' }, { k: 'wanted' }, { k: 'mail', min: 1 }],
    cast: [],
    weight: 10,
    cooldown: 30,
    once: false,
    text: 'ev.mail.wanted',
    choices: [
      { label: 'ev.mail.wanted.burn', pass: [{ k: 'sacks', n: -1 }, { k: 'postName', n: -5 }, { k: 'log', key: 'ev.log.mailWantedBurned' }] },
      { label: 'ev.mail.wanted.deliver', pass: [{ k: 'log', key: 'ev.log.mailWantedDelivered' }] },
    ],
  },
];
