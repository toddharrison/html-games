// The scientist's lines: the top strip, hover names, the bed and the night (SPEC 7, 4.3, 19.3). Keys start `scientist.`.

export const SCIENTIST_TEXT: Record<string, string> = {
  // The top strip (SPEC 19.2): what a wall clock would show, and nothing else.
  'scientist.strip.day': 'Day {n}',
  'scientist.strip.time': '{h}:{m}',
  'scientist.strip.speed': '{n}×',
  'scientist.strip.paused': 'Paused',
  'scientist.strip.night': 'Asleep; the night running fast',
  // How the scientist is, by the harm states (SPEC 7.7), never a number.
  'scientist.strip.health.well': '{name} is in good health.',
  'scientist.strip.health.hurt': '{name} is hurt, and slower for it.',
  'scientist.strip.health.badly': '{name} is badly hurt and fit for no station.',
  'scientist.strip.health.down': '{name} has collapsed and lies still.',
  'scientist.strip.health.dead': '{name} is dead.',
  // Bodies on hover, as the scientist would name them: the scientist is the applicant; the rat's name is core's.
  'scientist.body.human': '{name}',
  'scientist.body.boar': 'Boar {n}',
};
