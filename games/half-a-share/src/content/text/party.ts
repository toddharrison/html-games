// The party's lines (SPEC 7.9, 9.7, 10.5, 12.4): their names, what they say (orders by tone, replies by how an order
// went, the four lines of the route, and in a fight: what is seen, Ivaine's call and spells, binding, the dead, going
// up), why a follow of them or a Wait ended, and why a party command was refused. Keys start `party.`. They speak to
// the hireling as to a stranger, never by name. Which key a spoken line takes: content/party.ts `LINES`. Then the
// page's own: how the log names a speaker, the answers' buttons, the foot line.

export const PARTY_TEXT: Record<string, string> = {
  'party.name.aldith': 'Aldith Corrow',
  'party.name.bram': 'Bram Tolley',
  'party.name.ivaine': 'Ivaine Sedge',

  'party.light.well.1': 'Light, if you please!',
  'party.light.plain.1': 'Light! Light, here!',
  'party.light.sour.1': 'Light, damn you!',
  'party.closer.well.1': 'A little closer with that, friend.',
  'party.closer.plain.1': 'Closer with that light!',
  'party.closer.sour.1': 'Closer. Must I draw you a picture?',
  'party.follow.well.1': 'On we go. Stay by us.',
  'party.follow.well.2': 'Come along, friend. Keep close.',
  'party.follow.plain.1': 'Follow. And keep up.',
  'party.follow.plain.2': "Follow. Don't dawdle.",
  'party.follow.sour.1': 'Follow, if your legs still work.',
  'party.follow.sour.2': 'Follow. Try to keep up this time.',
  'party.wait.well.1': 'Hold there a moment, would you?',
  'party.wait.plain.1': "Wait there. Don't move the light.",
  'party.wait.sour.1': 'Stand still. You can manage that.',

  'party.reply.prompt.1': 'Good.',
  'party.reply.prompt.2': 'Better.',
  'party.reply.slow.1': 'At last.',
  'party.reply.slow.2': 'In your own time.',
  'party.reply.refused.1': "No? I'll remember that.",
  'party.reply.refused.2': "No? We'll speak of this up top.",
  'party.reply.letPass.1': 'Are you deaf?',
  'party.reply.letPass.2': 'Did you hear me at all?',

  'party.say.crystal': 'There. Look at it drink the light.',
  'party.say.home': "We've seen what we came for. Up.",
  'party.say.giveUp': 'This is no good. Back, by the wall.',
  'party.say.mouth': "Daylight. That's us.",

  // The fight: what the leader calls when one of them sees a creature, or something strikes in the dark; and over.
  'party.sight.tapper.1': 'On the rock, there! Ware!',
  'party.sight.tapper.2': 'Something at the edge of the light. Stand!',
  'party.sight.moth.1': 'Moths! Mind the light!',
  'party.sight.moth.2': 'Moths, coming for the flame. Swat them!',
  'party.sight.dark.1': "Something's at us! Stand where you are!",
  'party.say.clear.1': 'Gone. On, then.',
  'party.say.clear.2': "That's done. Move.",
  // Ivaine calls the flame over (the Closer order, in her words), says her spells, and finds nothing to draw on.
  'party.call.well.1': 'The light, please, close by me. I need it near to work.',
  'party.call.plain.1': "The flame, here, by me! I can't draw on it from there!",
  'party.call.sour.1': 'Bring that light here! Now, before it has us!',
  'party.cast.spill.1': 'A spill! Mind your eyes!',
  'party.cast.spill.2': 'Spill, there, on it!',
  'party.cast.pale.1': 'A pale. Stay close, inside it.',
  'party.cast.pale.2': 'Pale! Close in, close in!',
  'party.say.nothing.1': "Nothing. There's nothing on me to draw.",
  'party.say.nothing.2': "It won't come. The light isn't reaching me.",
  'party.say.lost': "I've lost it. Where did it go?",
  // Binding: one of theirs, and the hireling.
  'party.bind.1': 'Hold still. This will hurt.',
  'party.bind.2': 'Lie still. Let me see it.',
  'party.bindYou.well.1': "Lie still, friend. We need you on your feet.",
  'party.bindYou.plain.1': "Hold still. Can't have you bleeding all over the way out.",
  // A word for the dead; turning for the mouth; going up without the hireling.
  'party.dead.aldith': "She's gone. Leave her. We can't carry her out.",
  'party.dead.bram': "He's gone. Leave him. Nothing more we can do for him.",
  'party.dead.ivaine': "She's gone. Leave her be. There's nothing to be done.",
  'party.say.turnHome': "That's enough. We're going back. Up, now.",
  'party.up.well.1': "We can't wait any longer. Up. Follow us if you can.",
  'party.up.plain.1': "We've waited long enough. Up.",
  'party.up.sour.1': "We're not waiting on you. Up.",

  'party.stop.order': 'One of them wants something.',
  'party.stop.halt': 'The party has stopped.',
  'party.stop.home': 'The party is out, at the mouth.',
  'party.stop.gone': 'There is no one standing to follow.',
  'party.stop.done': 'They are done waiting.',

  'party.refuse.noOrder': 'Nobody has asked for anything.',
  'party.refuse.noParty': 'There is no party to follow.',
  'party.refuse.already': 'That is being done already.',
  'party.refuse.closest': 'The light is as close as it can be brought.',

  // The page: a line in the log, by a speaker seen or only heard; a voice from the dark over its lines.
  'party.page.said': '{name}: "{line}"',
  'party.page.heard': '{name}, from the dark: "{line}"',
  'party.page.dark': '{name}, from the dark:',
  // The answers' buttons (Enter, named for what it does with each order, and N) and F's.
  'party.answer.light': 'Enter bring a light',
  'party.answer.closer': 'Enter come closer',
  'party.answer.follow': 'Enter follow',
  'party.answer.wait': 'Enter wait',
  'party.answer.refuse': 'N refuse',
  'party.answer.followParty': 'F follow them',
  // The foot line: each of the three, what they think of the hireling by tone, and that they can't see, if so.
  'party.foot.member': '{name} {words}',
  'party.foot.blind': "{name} {words}, and can't see",
  'party.foot.down': '{name} is down',
  'party.foot.well': 'thinks well of you',
  'party.foot.plain': 'has no opinion of you',
  'party.foot.sour': 'has had enough of you',
};
