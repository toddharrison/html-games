// The hands readout's words (M0's stand-in for the hands strip, SPEC 12.2) and the flame keys' (SPEC 12.6): what each
// hand and the hook hold, how a flame is held and how much is left of it, the spare light carried, the keys that do
// something now, and what a key says when there is nothing for it to act on. Then the rest of the quiet foot (SPEC
// 10.5): the fight's keys, the hireling's own state and wounds in words, and each of the party's state beside what
// they think of you. Never a number. Keys start `hands.`.

export const HANDS_TEXT: Record<string, string> = {
  'hands.left': 'Left',
  'hands.right': 'Right',
  'hands.hook': 'Hook',
  'hands.empty': 'empty',

  'hands.item.torch': 'torch',
  'hands.item.lantern': 'lantern',
  'hands.item.candle': 'candle',
  'hands.item.knife': 'knife',
  'hands.item.chalk': 'chalk',
  'hands.item.flint': 'flint and steel',
  'hands.item.oil': 'flask of oil',
  'hands.item.rope': 'rope',
  'hands.item.bread': 'bread',
  'hands.item.water': 'water',
  'hands.item.sack': "the party's sack",

  'hands.unlit': 'unlit',
  'hands.height.high': 'held high',
  'hands.height.low': 'held low',
  'hands.hood.slit': 'shut to a slit',
  'hands.hood.dark': 'shut',
  'hands.wick.down': 'wick down',
  'hands.wick.up': 'wick up',

  'hands.life.full': 'whole',
  'hands.life.most': 'most of it left',
  'hands.life.half': 'half left',
  'hands.life.low': 'getting low',
  'hands.life.guttering': 'guttering',
  'hands.life.end': 'near its end',
  'hands.life.spent': 'spent',
  'hands.life.empty': 'no oil',

  'hands.spare': 'Spare: {list}.',
  'hands.spare.none': 'No spare light.',
  'hands.count.torch.one': 'a torch',
  'hands.count.torch.many': '{n} torches',
  'hands.count.candle.one': 'a candle',
  'hands.count.candle.many': '{n} candles',
  'hands.count.lantern.one': 'a lantern',
  'hands.count.lantern.many': '{n} lanterns',
  'hands.count.oil.one': 'a flask of oil',
  'hands.count.oil.many': '{n} flasks of oil',

  'hands.do.light': 'L light',
  'hands.do.raise': 'R raise',
  'hands.do.lower': 'V lower',
  'hands.do.hood.open': 'H open',
  'hands.do.hood.slit': 'H slit',
  'hands.do.hood.dark': 'H shut',
  'hands.do.wick.down': 'T wick down',
  'hands.do.wick.ordinary': 'T wick ordinary',
  'hands.do.wick.up': 'T wick up',
  'hands.do.drop': 'G set down',
  'hands.do.take': 'G take up',
  'hands.do.putOut': 'O put out',
  'hands.do.fill': 'P fill',
  'hands.do.hang': 'K hang on the hook',
  'hands.do.unhang': 'K off the hook',

  'hands.none.flame': 'No flame in hand.',
  'hands.none.lantern': 'No lantern in hand or on the hook.',
  'hands.none.lit': 'Nothing burning within reach.',
  'hands.none.floor': 'No flame in hand, and none within reach to take up.',

  // The fight's keys (SPEC 10.5), free keys SPEC 12.6 gives nothing else: J jab, I bind. Down, the arrows crawl. On
  // either tile of the mouth, the way up: a step out of the level, which the adit opens west (sim/deep/level.ts puts
  // the mouth on its left edge), walking or crawling.
  'hands.do.stab': 'J strike',
  'hands.do.bind': 'I bind',
  'hands.do.crawl': 'arrows crawl',
  'hands.do.out': '← or A go up',
  'hands.do.out.crawl': '← or A crawl up',
  // Letting a turn pass (SPEC 12.6): Space in turns, `.` either way; running, Space holds the clock, and lets it go on.
  'hands.do.wait.turns': 'Space or . wait',
  'hands.do.wait': '. wait',
  'hands.do.hold': 'Space hold',
  'hands.do.go': 'Space go on',

  // The hireling: how they are, and each wound by its place, a wound still bleeding or bound said so.
  'hands.you.dead': 'You are dead',
  'hands.you.down': 'You are down',
  'hands.you.cold': 'You are out cold',
  'hands.you.bound': 'You are down, bound, waiting to come round',
  'hands.you.round': 'You have come round, slowly',
  'hands.wounds': 'Hurt: {list}',
  'hands.wound.1': 'a graze to {place}',
  'hands.wound.2': 'a wound to {place}',
  'hands.wound.3': 'a grave wound to {place}',
  // Several alike: in one place, counted ("two grazes to the left arm"); one in each of several places, said once
  // ("wounds to the body and each leg"). {n} is `hands.n.*`; {place} a `fight.place.*` line, or `hands.place.each.*`.
  'hands.wounds.1': '{n} grazes to {place}',
  'hands.wounds.2': '{n} wounds to {place}',
  'hands.wounds.3': '{n} grave wounds to {place}',
  'hands.wounds.some.1': 'grazes to {place}',
  'hands.wounds.some.2': 'wounds to {place}',
  'hands.wounds.some.3': 'grave wounds to {place}',
  'hands.n.2': 'two',
  'hands.n.3': 'three',
  'hands.n.4': 'four',
  'hands.n.5': 'five',
  'hands.n.many': 'many',
  'hands.place.each.arm': 'each arm',
  'hands.place.each.leg': 'each leg',
  'hands.and': '{list} and {last}',
  'hands.wound.bleeding': '{wound}, bleeding',
  'hands.wound.bound': '{wound}, bound',

  // Each of the party, when something other than their opinion is the news.
  'hands.party.cold': '{name} is down, out cold',
  'hands.party.bound': '{name} is down, bound',
  'hands.party.round': '{name} is up again, slowly, and {words}',
  'hands.party.dead': '{name} is dead',
  'hands.party.up': '{name} has gone up',
};
