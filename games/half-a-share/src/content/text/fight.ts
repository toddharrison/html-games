// The fight's lines (SPEC 10.2, 10.5, 4.3): a blow landed or missed, a thing dropped, down, binding and bound, coming
// round, death, the expedition's end and what the step out of the mouth would be, the words for a wound's place, and
// why a strike, a binding, a crawl, or leaving was refused. Keys start `fight.`. An event's `why` is its line's key. A line about the hireling is a key of its own,
// in the second person (`.you`: it happens to them; `.yours`: they do it), and takes no slot for them. {name} is the
// event's `body` and {target} its `target`, named as the log names a body (one of the party by name, a creature by
// its `creatures.name.*` line); no line begins with a slot a creature's name could fill, except {name} where only a
// person can be meant (binding, coming round). {place} is a `fight.place.*` line; {flame} the thing dropped, as the
// hands readout words it (`hands.item.*`). The Companion's voice: plain, dry, grim where it must be, never gory.

export const FIGHT_TEXT: Record<string, string> = {
  'fight.place.head': 'the head',
  'fight.place.leftArm': 'the left arm',
  'fight.place.rightArm': 'the right arm',
  'fight.place.body': 'the body',
  'fight.place.leftLeg': 'the left leg',
  'fight.place.rightLeg': 'the right leg',
  'fight.place.feelers': 'a feeler',
  'fight.place.legs': 'a leg',
  'fight.place.wings': 'a wing',

  // A blow that lands, by its grade (1 a graze, 2 a wound, 3 a grave wound).
  'fight.struck.1.you': 'You are grazed on {place} by {name}.',
  'fight.struck.2.you': 'You are wounded in {place} by {name}. It bleeds.',
  'fight.struck.3.you': 'You are gravely wounded in {place} by {name}.',
  'fight.struck.1.yours': 'Your knife lands on {target}: {place}, a graze.',
  'fight.struck.2.yours': 'Your knife lands on {target}: {place}, a wound.',
  'fight.struck.3.yours': 'Your knife lands on {target}: {place}, and deep.',
  'fight.struck.1.them': 'A blow from {name} lands on {target}: {place}, a graze.',
  'fight.struck.2.them': 'A blow from {name} lands on {target}: {place}, a wound.',
  'fight.struck.3.them': 'A blow from {name} lands on {target}: {place}, a grave wound.',

  'fight.missed.you': 'A blow from {name} goes past you.',
  'fight.missed.yours': 'Your knife misses {target}.',
  'fight.missed.them': 'A blow from {name} misses {target}.',
  'fight.shield.you': 'A blow from {name} meant for you lands on a shield.',
  'fight.shield.them': 'A blow from {name} meant for {target} lands on a shield.',
  'fight.paled.you': 'A blow from {name} comes to nothing in the pale round you.',
  'fight.paled.yours': 'Your knife comes to nothing in the pale round {target}.',
  'fight.paled.them': 'A blow from {name} comes to nothing in the pale round {target}.',

  'fight.dropped.you': 'Your hand lets go of what it held: {flame}.',
  'fight.dropped.them': 'Something falls from the hand of {name}.',

  'fight.down.you': 'You are down. The floor is nearer than it was, and less use.',
  'fight.down.cold.you': 'You are down, and know nothing more about it.',
  'fight.down.them': 'That is {name} down.',
  'fight.down.cold.them': 'That is {name} down, and not moving.',

  'fight.binding.self': 'You set to binding {place}.',
  'fight.binding.yours': 'You kneel to bind {target}: {place}.',
  'fight.binding.you': '{name} kneels by you and sets to binding {place}.',
  'fight.binding.own': '{name} stops to bind a wound.',
  'fight.binding.them': '{name} kneels to bind {target}.',
  'fight.bound.self': 'Bound. No more blood from {place}.',
  'fight.bound.yours': 'Bound. {target} bleeds no more from {place}.',
  'fight.bound.you': '{name} has bound {place} for you.',
  'fight.bound.own': '{name} has bound the wound.',
  'fight.bound.them': '{name} has bound {target}.',

  'fight.round.you': 'You come round. Everything still works, slowly, and nothing in you will fight again today.',
  'fight.round.them': '{name} comes round, and gets up slowly.',

  'fight.died.you': 'The bleeding stops by itself, in the end. You are dead.',
  'fight.died.them': 'That is the end of {name}.',

  'fight.end.withParty': 'Daylight, and the party with you.',
  'fight.end.alone': 'Daylight, and nobody with you.',
  'fight.end.ran': 'Daylight. They are still down there.',
  'fight.end.dead': 'The Deep keeps you.',

  // The first push out at the mouth (the page's, ui/hands.ts `outLine`): this is the way out, one more step goes up,
  // and, if it would be running, who of the party it leaves (names as the log gives them, listed).
  'fight.out.withParty': 'The mouth, and the party with you. One more step out and you are all up in the daylight.',
  'fight.out.alone': 'The mouth. One more step out and you are up in the daylight.',
  'fight.out.ran.one': 'The mouth. One more step out and you are up in the daylight, and {names} is left below.',
  'fight.out.ran.many': 'The mouth. One more step out and you are up in the daylight, and {names} are left below.',

  'fight.refuse.ended': 'That expedition is over.',
  'fight.refuse.cold': 'Out cold.',
  'fight.refuse.noKnife': 'No knife in hand.',
  'fight.refuse.weakArm': 'That arm will not strike.',
  'fight.refuse.noOne': 'Nothing within reach to strike at.',
  'fight.refuse.spent': 'There is no more fight in you this time down.',
  'fight.refuse.noWound': 'There is no wound here to bind.',
  'fight.refuse.standing': 'They are on their feet, and can see to it themselves.',
  'fight.refuse.noHands': 'Neither hand will do it.',
  'fight.refuse.notDown': 'Crawling is for when the legs are done.',
  'fight.refuse.notMouth': 'The way up is at the mouth.',
};
