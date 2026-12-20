// The ending screen's lines (SPEC 4.3, 10.4, 10.5): plain and specific. The ending's name; what did it and where on
// the body, where in the Deep, who was near, whether anyone came back; what became of each of the party; about how
// long it took; and the two ways on. Slots: {wound} an `end.wound.*` line, {place} a `fight.place.*` line, {by} and
// {name} a body as the log names one, {where} an `end.where.*` line, {list} names joined by `end.and`. Keys start
// `end.`. The Companion's voice: dry, never winking, no gore.

export const END_TEXT: Record<string, string> = {
  'end.title.withParty': 'Up with the party',
  'end.title.alone': 'Up alone',
  'end.title.ran': 'Ran',
  'end.title.dead': 'Dead',

  'end.wound.1': 'a graze to {place}',
  'end.wound.2': 'a wound to {place}',
  'end.wound.3': 'a grave wound to {place}',
  'end.wound.by': '{wound} from {by}',
  'end.you': 'you',

  'end.where.mouth': 'near the mouth',
  'end.where.gallery': 'in the gallery',
  'end.where.breakthrough': 'at the breakthrough',
  'end.where.chamber': 'in the chamber',
  'end.where.crystal': 'by the crystal',
  'end.where.passage': 'in a passage off the chamber',

  'end.death': 'What did it was {wound}, {where}. It bled until there was nothing left to bleed.',
  'end.near': 'Near you at the end: {list}.',
  'end.near.none': 'Nobody was near you at the end.',
  'end.cameBack': '{list} came back for you, and bound what could be bound.',
  'end.cameBack.dead': '{list} came back for you. It was not enough.',
  'end.cameBack.none': 'Nobody came back for you.',
  'end.hurt': 'You came up with {list}.',
  'end.unhurt': 'You came up without a mark on you.',

  'end.fate.there': '{name} came up with you.',
  'end.fate.waiting': '{name} was waiting at the mouth.',
  'end.fate.up': '{name} had already gone up.',
  'end.fate.below': '{name} was still below, on their feet.',
  'end.fate.down': '{name} was still below, down.',
  'end.fate.dead': '{name} died below, {where}: {wound}.',

  'end.time.minute': 'About a minute in the Deep.',
  'end.time.minutes': 'About {n} minutes in the Deep.',
  'end.time.hours': 'About {n} hours in the Deep.',

  'end.and': '{list} and {last}',
  'end.again.new': 'Another hireling',
  'end.again.same': 'The same again',
};
