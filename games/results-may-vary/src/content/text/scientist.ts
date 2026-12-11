// The scientist's lines: the top strip, hover names, the bed and the night (SPEC 7, 4.3, 19.3). Keys start `scientist.`.

export const SCIENTIST_TEXT: Record<string, string> = {
  // The top strip (SPEC 19.2): what a wall clock would show, and nothing else.
  'scientist.strip.day': 'Day {n}',
  'scientist.strip.time': '{h}:{m}',
  'scientist.strip.speed': '{n}×',
  'scientist.strip.paused': 'Paused',
  'scientist.strip.night': 'Asleep; the night running fast',
  // Bodies on hover, as the scientist would name them: the scientist is the applicant; the rat's name is core's.
  'scientist.body.human': '{name}',
  'scientist.body.boar': 'Boar {n}',
};
