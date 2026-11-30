// The events' words (SPEC 14.1): each event's text, its choices, and the log lines its effects write.

export const EVENT_TEXT: Record<string, string> = {
  'ev.driftingCan': 'The scope picks out a cargo can tumbling slowly off the lane, its beacon long dead. Somebody lost it. It is a fiddly job to match its spin and get a line on it.',
  'ev.driftingCan.haul': 'Match its spin and haul it in (2 h)',
  'ev.driftingCan.leave': 'Leave it to tumble',
  'ev.log.canHauled': 'The can comes aboard: machine parts, by the stencils. Somebody will want them.',
  'ev.log.canScraped': 'The can kisses the hull on the way past and is gone. Three hours lost and a scrape to show for it.',
  'ev.log.canLeft': 'You let the can go.',

  'ev.hotReading': 'A drive temperature creeps up the gauge and sits there, a needle\'s width past where it should be.',
  'ev.hotReading.look': 'Go down and look (1 h)',
  'ev.hotReading.ignore': 'Tap the gauge and leave it',
  'ev.log.hotFixed': 'A clogged strainer. Cleared, and the needle drops back.',
  'ev.log.hotMissed': 'Two hours with a torch and you find nothing. The needle drops back on its own.',
  'ev.log.hotFaded': 'The needle drops back. Probably the gauge.',

  'ev.thirstyHail': 'A little ore hauler hails you, her captain hoarse. She misjudged the crossing and her tanks are nearly dry. Ten units would see her home.',
  'ev.thirstyHail.sell': 'Sell her ten units (160 marks)',
  'ev.thirstyHail.give': 'Give her ten units',
  'ev.thirstyHail.refuse': 'Wish her luck',
  'ev.log.soldFuel': 'Ten units across, 160 marks back. She thanks you without much warmth.',
  'ev.log.gaveFuel': 'Ten units across. Her captain says she won\'t forget it.',
  'ev.log.refusedFuel': 'You wish her luck. The comm stays quiet a long time after.',

  'ev.restlessFare': '{fare} has been pacing the gallery for an hour and now wants to know why the trip is taking so long.',
  'ev.restlessFare.talk': 'Sit down and explain the crossing',
  'ev.restlessFare.rations': 'Open the good tins',
  'ev.log.fareCalmed': 'An hour of talk about lanes and beacons, and a tip of 40 marks at the end of it.',
  'ev.log.fareSulked': 'It doesn\'t help. An hour of your time and a sulk for the rest of the trip.',
  'ev.log.fareFed': 'Two days\' rations go on making the trip pleasant.',

  'ev.harbourFee': '{official} meets you at the lock with a slate. There is an inspection fee, apparently, new this month: 60 marks.',
  'ev.harbourFee.pay': 'Pay the 60',
  'ev.harbourFee.argue': 'Ask to see the regulation',
  'ev.log.feePaid': 'You pay. The slate gets a tick.',
  'ev.log.feeWaived': 'The regulation can\'t be found. The fee is waived, with bad grace.',
  'ev.log.feeDoubled': 'The regulation is found, and with it a fee for disputing it. 120 marks and two hours.',

  'ev.lenderClerk': 'A young clerk from {lender} is waiting at the lock, with your account in a folder and an apologetic face.',
  'ev.lenderClerk.promise': 'Promise payment by the 1st',
  'ev.lenderClerk.charm': 'Talk him round',
  'ev.log.clerkPromised': 'He writes down your promise, and the date.',
  'ev.log.clerkCharmed': 'He leaves with a story about your next haul, and a softer note in the folder.',
  'ev.log.clerkFined': 'He leaves with a 100 mark charge for his trouble, which he is sorry about.',

  'ev.gearMan': 'An old rigger on the dock has been watching your cargo gear work, and says the main winch is running rough. He will strip and grease it for 150 marks.',
  'ev.gearMan.hire': 'Let him at it (150 marks)',
  'ev.gearMan.no': 'It runs well enough',
  'ev.log.gearDone': 'An afternoon later the winch runs sweet.',
  'ev.log.gearRefused': 'He shrugs and goes back to his pipe.',

  'ev.canOwner': '{official} is at the lock, and with them a shipping agent with a manifest. The cargo can you hauled in was theirs.',
  'ev.canOwner.handOver': 'Hand it over for the salvage fee (300 marks)',
  'ev.canOwner.keep': 'Salvage is salvage',
  'ev.log.canReturned': 'The parts go back where they belong, and 300 marks come your way.',
  'ev.log.canKept': 'The agent can\'t make the claim stick. The parts are yours.',
  'ev.log.canSeized': 'The claim sticks. The parts go, and a 200 mark fine with them.',

  'fault.event': 'trouble the gauges warned of',
};
