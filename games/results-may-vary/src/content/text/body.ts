// Bodies' lines: what is said of a body and its state (SPEC 7.7, 8.1, 16.1), in the notebook's register (SPEC
// 19.4): third person, past tense, no gore. Keys start `body.`. `{who}`, `{whom}`, and `{by}` are bodies' names.

export const BODY_TEXT: Record<string, string> = {
  'body.who.applicant': '{name}',
  'body.down': '{who} collapsed and lay still.',
  'body.fight.attacked': '{who} attacked {whom}.',
  'body.fight.broke': '{who} broke off and ran.',
  'body.dead.fall': '{who} fell from a height and did not survive the landing.',
  'body.dead.blow': '{who} was attacked by {by} and did not survive it.',
  'body.dead.heat': '{who} was overcome by the heat.',
  'body.dead.cold': '{who} was overcome by the cold.',
  'body.dead.wither': '{who} wasted away where they lay.',
  'body.dead.spark': '{who} took a discharge and did not survive it.',
  'body.dead.scald': '{who} was scalded and did not survive it.',
  'body.dead.mind': 'The mind of {name} was in that body at the time, and did not outlast it.',
  'body.dead.away': 'The mind of {name}, then elsewhere, did not outlast it.',
};
