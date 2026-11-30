// M5b's events (SPEC 14.1): the full set, on M5a's vocabulary: the sector's people, what is going round, its
// tales, its wrecks, its wars and troubles. In transit and in port, with five chains among them.

import type { EventData } from './types.ts';

const ME = [{ role: 'captain', from: 'captain' as const }];
const HAND = [{ role: 'hand', from: 'crew' as const }];
const ev = (e: Omit<EventData, 'weight' | 'cooldown' | 'once' | 'cast'> & Partial<Pick<EventData, 'weight' | 'cooldown' | 'once' | 'cast'>>): EventData => ({ weight: 4, cooldown: 60, once: false, cast: ME, ...e });

export const SECTOR_EVENTS: EventData[] = [
  // ---- In transit ----
  ev({
    id: 'beaconChatter', where: 'transit', when: [], text: 'ev.beaconChatter',
    choices: [
      { label: 'ev.beaconChatter.listen', pass: [{ k: 'hours', n: 1 }, { k: 'rumour', via: 'bar' }, { k: 'log', key: 'ev.log.chatterHeard' }] },
      { label: 'ev.beaconChatter.off', pass: [{ k: 'log', key: 'ev.log.chatterOff' }] },
    ],
  }),
  ev({
    id: 'ghostSignal', where: 'transit', when: [{ k: 'wreckNear' }], text: 'ev.ghostSignal', given: ['ship', 'system'], weight: 3, cooldown: 120,
    choices: [
      {
        label: 'ev.ghostSignal.fix', check: { skill: 'piloting', difficulty: 2, who: 'captain' },
        pass: [{ k: 'wreckWord' }, { k: 'chain', id: 'ghostTalk', at: 'arrival' }, { k: 'log', key: 'ev.log.ghostFixed' }],
        fail: [{ k: 'log', key: 'ev.log.ghostLost' }],
      },
      { label: 'ev.ghostSignal.leave', pass: [{ k: 'log', key: 'ev.log.ghostLeft' }] },
    ],
  }),
  ev({
    id: 'ghostTalk', where: 'chain', when: [], text: 'ev.ghostTalk', weight: 0,
    choices: [
      { label: 'ev.ghostTalk.ask', pass: [{ k: 'rumour', via: 'bar', subject: 'wreck' }, { k: 'log', key: 'ev.log.ghostAsked' }] },
      { label: 'ev.ghostTalk.drop', pass: [{ k: 'log', key: 'ev.log.ghostDropped' }] },
    ],
  }),
  ev({
    id: 'distressCall', where: 'transit', when: [{ k: 'trips', min: 2 }], text: 'ev.distressCall', weight: 3, cooldown: 90,
    choices: [
      {
        label: 'ev.distressCall.go', check: { skill: 'mechanics', difficulty: 2, who: 'best' },
        pass: [{ k: 'hours', n: 4 }, { k: 'employer', n: 3 }, { k: 'chain', id: 'rescueThanks', at: 'arrival' }, { k: 'log', key: 'ev.log.rescued' }],
        fail: [{ k: 'hours', n: 4 }, { k: 'hurt', n: 15 }, { k: 'log', key: 'ev.log.rescueHurt' }],
      },
      { label: 'ev.distressCall.word', pass: [{ k: 'log', key: 'ev.log.distressPassed' }] },
      { label: 'ev.distressCall.on', pass: [{ k: 'crewMood', n: -5 }, { k: 'log', key: 'ev.log.distressIgnored' }] },
    ],
  }),
  ev({
    id: 'rescueThanks', where: 'chain', when: [], text: 'ev.rescueThanks', weight: 0,
    choices: [
      { label: 'ev.rescueThanks.envelope', pass: [{ k: 'money', n: 250 }, { k: 'log', key: 'ev.log.thanksEnvelope' }] },
      { label: 'ev.rescueThanks.bottle', pass: [{ k: 'employer', n: 2 }, { k: 'crewMood', n: 5 }, { k: 'log', key: 'ev.log.thanksBottle' }] },
    ],
  }),
  ev({
    id: 'tradersSwap', where: 'transit', when: [], text: 'ev.tradersSwap',
    choices: [
      { label: 'ev.tradersSwap.news', pass: [{ k: 'rumour', via: 'bar' }, { k: 'log', key: 'ev.log.swappedNews' }] },
      { label: 'ev.tradersSwap.fuel', needs: [{ k: 'fuelAbove', units: 40 }], pass: [{ k: 'fuel', units: -6 }, { k: 'spares', n: 1 }, { k: 'log', key: 'ev.log.swappedFuel' }] },
      { label: 'ev.tradersSwap.no', pass: [{ k: 'log', key: 'ev.log.swappedNothing' }] },
    ],
  }),
  ev({
    id: 'radioTale', where: 'transit', when: [], text: 'ev.radioTale',
    choices: [
      { label: 'ev.radioTale.listen', pass: [{ k: 'story' }, { k: 'log', key: 'ev.log.radioListened' }] },
      { label: 'ev.radioTale.off', pass: [{ k: 'log', key: 'ev.log.radioOff' }] },
    ],
  }),
  ev({
    id: 'pilgrims', where: 'transit', when: [{ k: 'rationsAbove', days: 10 }], text: 'ev.pilgrims', weight: 3,
    choices: [
      { label: 'ev.pilgrims.give', pass: [{ k: 'rations', days: -3 }, { k: 'employer', n: 3 }, { k: 'crewMood', n: 3 }, { k: 'log', key: 'ev.log.pilgrimsFed' }] },
      { label: 'ev.pilgrims.sell', pass: [{ k: 'rations', days: -3 }, { k: 'money', n: 90 }, { k: 'log', key: 'ev.log.pilgrimsSold' }] },
      { label: 'ev.pilgrims.none', pass: [{ k: 'log', key: 'ev.log.pilgrimsRefused' }] },
    ],
  }),
  ev({
    id: 'battleDebris', where: 'transit', when: [{ k: 'front' }], text: 'ev.battleDebris', weight: 6,
    choices: [
      {
        label: 'ev.battleDebris.pick', check: { skill: 'mechanics', difficulty: 2, who: 'best' },
        pass: [{ k: 'hours', n: 2 }, { k: 'spares', n: 2 }, { k: 'log', key: 'ev.log.debrisPicked' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'condition', part: 'hull', points: -4 }, { k: 'log', key: 'ev.log.debrisHit' }],
      },
      { label: 'ev.battleDebris.clear', pass: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.debrisAvoided' }] },
    ],
  }),
  ev({
    id: 'warshipHail', where: 'transit', when: [{ k: 'front' }], text: 'ev.warshipHail', weight: 5,
    choices: [
      { label: 'ev.warshipHail.straight', pass: [{ k: 'log', key: 'ev.log.warshipStraight' }] },
      {
        label: 'ev.warshipHail.ask', check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'rumour', via: 'contact', subject: 'politics' }, { k: 'log', key: 'ev.log.warshipTold' }],
        fail: [{ k: 'log', key: 'ev.log.warshipCurt' }],
      },
    ],
  }),
  ev({
    id: 'lonelyHand', where: 'transit', when: [{ k: 'crew', min: 1 }], cast: [{ role: 'hand', from: 'crew', filter: { moodBelow: 55 } }], text: 'ev.lonelyHand', weight: 3,
    choices: [
      { label: 'ev.lonelyHand.comms', pass: [{ k: 'hours', n: 1 }, { k: 'mood', role: 'hand', n: 10 }, { k: 'loyalty', role: 'hand', n: 3 }, { k: 'log', key: 'ev.log.lonelyCalled' }] },
      { label: 'ev.lonelyHand.leave', pass: [{ k: 'mood', role: 'hand', n: -3 }, { k: 'log', key: 'ev.log.lonelyLeft' }] },
    ],
  }),
  ev({
    id: 'fuelSmell', where: 'transit', when: [{ k: 'fuelAbove', units: 10 }], text: 'ev.fuelSmell',
    choices: [
      {
        label: 'ev.fuelSmell.trace', check: { skill: 'mechanics', difficulty: 2, who: 'best' },
        pass: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.fuelTraced' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'fuel', units: -6 }, { k: 'log', key: 'ev.log.fuelLost' }],
      },
      { label: 'ev.fuelSmell.vent', pass: [{ k: 'fuel', units: -3 }, { k: 'log', key: 'ev.log.fuelVented' }] },
    ],
  }),
  ev({
    id: 'cometTail', where: 'transit', when: [{ k: 'crew', min: 1 }], cast: [...ME, ...HAND], text: 'ev.cometTail', weight: 2, cooldown: 200,
    choices: [
      { label: 'ev.cometTail.look', pass: [{ k: 'hours', n: 1 }, { k: 'crewMood', n: 6 }, { k: 'log', key: 'ev.log.cometLooked' }] },
      { label: 'ev.cometTail.posts', pass: [{ k: 'crewMood', n: -2 }, { k: 'log', key: 'ev.log.cometPosts' }] },
    ],
  }),
  ev({
    id: 'contactCalls', where: 'transit', when: [{ k: 'contactHere', min: 30 }], text: 'ev.contactCalls', given: ['contact'], weight: 3,
    choices: [
      { label: 'ev.contactCalls.listen', pass: [{ k: 'rumour', via: 'contact' }, { k: 'trustHere', n: 1 }, { k: 'log', key: 'ev.log.contactListened' }] },
      { label: 'ev.contactCalls.busy', pass: [{ k: 'trustHere', n: -2 }, { k: 'log', key: 'ev.log.contactBusy' }] },
    ],
  }),
  ev({
    id: 'creakingCompartment', where: 'transit', when: [{ k: 'hidden' }, { k: 'crew', min: 1 }], cast: HAND, text: 'ev.creakingCompartment', weight: 4,
    choices: [
      { label: 'ev.creakingCompartment.truth', pass: [{ k: 'loyalty', role: 'hand', n: 5 }, { k: 'mood', role: 'hand', n: -3 }, { k: 'log', key: 'ev.log.creakTruth' }] },
      {
        label: 'ev.creakingCompartment.ballast', check: { skill: 'talking', difficulty: 1, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.creakBallast' }],
        fail: [{ k: 'loyalty', role: 'hand', n: -8 }, { k: 'log', key: 'ev.log.creakDoubt' }],
      },
    ],
  }),
  ev({
    id: 'stowaway', where: 'transit', when: [{ k: 'trips', min: 3 }, { k: 'rationsAbove', days: 4 }], text: 'ev.stowaway', weight: 2, cooldown: 300,
    choices: [
      { label: 'ev.stowaway.ride', pass: [{ k: 'rations', days: -2 }, { k: 'chain', id: 'stowawayAshore', at: 'arrival' }, { k: 'log', key: 'ev.log.stowawayRides' }] },
      { label: 'ev.stowaway.work', pass: [{ k: 'rations', days: -2 }, { k: 'crewMood', n: 2 }, { k: 'chain', id: 'stowawayAshore', at: 'arrival' }, { k: 'log', key: 'ev.log.stowawayWorks' }] },
      { label: 'ev.stowaway.call', pass: [{ k: 'hours', n: 2 }, { k: 'employer', n: -2 }, { k: 'log', key: 'ev.log.stowawayCalled' }] },
    ],
  }),
  ev({
    id: 'stowawayAshore', where: 'chain', when: [], text: 'ev.stowawayAshore', weight: 0,
    choices: [
      { label: 'ev.stowawayAshore.money', needs: [{ k: 'money', min: 20 }], pass: [{ k: 'money', n: -20 }, { k: 'employer', n: 2 }, { k: 'log', key: 'ev.log.stowawayPaid' }] },
      { label: 'ev.stowawayAshore.bye', pass: [{ k: 'log', key: 'ev.log.stowawayGone' }] },
    ],
  }),
  ev({
    id: 'autopilotDrift', where: 'transit', when: [], text: 'ev.autopilotDrift',
    choices: [
      {
        label: 'ev.autopilotDrift.hand', check: { skill: 'piloting', difficulty: 1, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.driftCorrected' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.driftWorse' }],
      },
      { label: 'ev.autopilotDrift.let', pass: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.driftLet' }] },
    ],
  }),
  ev({
    id: 'tollBuoy', where: 'transit', when: [{ k: 'trips', min: 2 }], text: 'ev.tollBuoy', weight: 3,
    choices: [
      { label: 'ev.tollBuoy.pay', needs: [{ k: 'money', min: 30 }], pass: [{ k: 'money', n: -30 }, { k: 'log', key: 'ev.log.tollPaid' }] },
      { label: 'ev.tollBuoy.ignore', pass: [{ k: 'log', key: 'ev.log.tollIgnored' }] },
    ],
  }),
  ev({
    id: 'driftingSuit', where: 'transit', when: [], text: 'ev.driftingSuit', weight: 2, cooldown: 200,
    choices: [
      { label: 'ev.driftingSuit.bring', pass: [{ k: 'hours', n: 2 }, { k: 'crewMood', n: -3 }, { k: 'story' }, { k: 'log', key: 'ev.log.suitBrought' }] },
      { label: 'ev.driftingSuit.leave', pass: [{ k: 'log', key: 'ev.log.suitLeft' }] },
    ],
  }),
  ev({
    id: 'courierFlare', where: 'transit', when: [{ k: 'war' }, { k: 'comms' }], text: 'ev.courierFlare', weight: 3,
    choices: [
      {
        label: 'ev.courierFlare.help', check: { skill: 'piloting', difficulty: 2, who: 'captain' },
        pass: [{ k: 'hours', n: 2 }, { k: 'money', n: 150 }, { k: 'log', key: 'ev.log.flareHelped' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.flareFailed' }],
      },
      { label: 'ev.courierFlare.pass', pass: [{ k: 'log', key: 'ev.log.flarePassed' }] },
    ],
  }),
  ev({
    id: 'grit', where: 'transit', when: [], text: 'ev.grit',
    choices: [
      { label: 'ev.grit.turn', pass: [{ k: 'hours', n: 1 }, { k: 'log', key: 'ev.log.gritTurned' }] },
      {
        label: 'ev.grit.ride', check: { skill: 'piloting', difficulty: 1, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.gritRidden' }],
        fail: [{ k: 'condition', part: 'hull', points: -3 }, { k: 'log', key: 'ev.log.gritScoured' }],
      },
    ],
  }),
  ev({
    id: 'raceOn', where: 'chain', when: [], text: 'ev.raceOn', weight: 0,
    choices: [
      {
        label: 'ev.raceOn.push', check: { skill: 'piloting', difficulty: 3, who: 'captain' },
        pass: [{ k: 'money', n: 200 }, { k: 'log', key: 'ev.log.raceWon' }],
        fail: [{ k: 'money', n: -200 }, { k: 'condition', part: 'drive', points: -3 }, { k: 'log', key: 'ev.log.raceLost' }],
      },
      { label: 'ev.raceOn.let', pass: [{ k: 'money', n: -200 }, { k: 'log', key: 'ev.log.raceConceded' }] },
    ],
  }),

  // ---- In port and on arrival ----
  ev({
    id: 'barBrawl', where: 'port', when: [{ k: 'portSize', min: 2 }], text: 'ev.barBrawl',
    choices: [
      { label: 'ev.barBrawl.out', pass: [{ k: 'log', key: 'ev.log.brawlOut' }] },
      {
        label: 'ev.barBrawl.in', check: { skill: 'fighting', difficulty: 2, who: 'captain' },
        pass: [{ k: 'employer', n: 2 }, { k: 'log', key: 'ev.log.brawlWon' }],
        fail: [{ k: 'hurt', n: 15 }, { k: 'log', key: 'ev.log.brawlLost' }],
      },
      { label: 'ev.barBrawl.chairs', needs: [{ k: 'money', min: 40 }], pass: [{ k: 'money', n: -40 }, { k: 'employer', n: 1 }, { k: 'log', key: 'ev.log.brawlPaid' }] },
    ],
  }),
  ev({
    id: 'friendAtRamp', where: 'arrival', when: [{ k: 'contactHere', min: 40 }], text: 'ev.friendAtRamp', given: ['contact'], weight: 5,
    choices: [
      { label: 'ev.friendAtRamp.drink', pass: [{ k: 'rumour', via: 'contact' }, { k: 'trustHere', n: 2 }, { k: 'log', key: 'ev.log.friendDrink' }] },
      { label: 'ev.friendAtRamp.later', pass: [{ k: 'log', key: 'ev.log.friendLater' }] },
    ],
  }),
  ev({
    id: 'dockWhisper', where: 'arrival', when: [{ k: 'hidden' }, { k: 'portSize', min: 2 }], text: 'ev.dockWhisper', weight: 5,
    choices: [
      { label: 'ev.dockWhisper.pay', needs: [{ k: 'money', min: 40 }], pass: [{ k: 'money', n: -40 }, { k: 'log', key: 'ev.log.whisperPaid' }] },
      { label: 'ev.dockWhisper.shrug', pass: [{ k: 'tip' }, { k: 'log', key: 'ev.log.whisperShrugged' }] },
    ],
  }),
  ev({
    id: 'foundingDay', where: 'port', when: [{ k: 'founding' }], text: 'ev.foundingDay', weight: 6, cooldown: 300,
    choices: [
      { label: 'ev.foundingDay.round', needs: [{ k: 'money', min: 40 }], pass: [{ k: 'money', n: -40 }, { k: 'crewMood', n: 8 }, { k: 'story' }, { k: 'log', key: 'ev.log.foundingRound' }] },
      { label: 'ev.foundingDay.aboard', pass: [{ k: 'crewMood', n: -2 }, { k: 'log', key: 'ev.log.foundingAboard' }] },
    ],
  }),
  ev({
    id: 'impoundAuction', where: 'port', when: [{ k: 'portSize', min: 3 }], text: 'ev.impoundAuction', weight: 3,
    choices: [
      { label: 'ev.impoundAuction.bid', needs: [{ k: 'money', min: 150 }], pass: [{ k: 'money', n: -150 }, { k: 'spares', n: 2 }, { k: 'log', key: 'ev.log.auctionWon' }] },
      { label: 'ev.impoundAuction.pass', pass: [{ k: 'log', key: 'ev.log.auctionPassed' }] },
    ],
  }),
  ev({
    id: 'strikePicket', where: 'arrival', when: [{ k: 'trouble', what: 'strike' }], text: 'ev.strikePicket', weight: 10, cooldown: 20,
    choices: [
      { label: 'ev.strikePicket.breakers', needs: [{ k: 'money', min: 100 }], pass: [{ k: 'money', n: -100 }, { k: 'employer', n: -4 }, { k: 'log', key: 'ev.log.picketBroken' }] },
      { label: 'ev.strikePicket.wait', pass: [{ k: 'hours', n: 12 }, { k: 'log', key: 'ev.log.picketWaited' }] },
      { label: 'ev.strikePicket.coffee', pass: [{ k: 'hours', n: 4 }, { k: 'employer', n: 2 }, { k: 'crewMood', n: 2 }, { k: 'log', key: 'ev.log.picketCoffee' }] },
    ],
  }),
  ev({
    id: 'quarantine', where: 'arrival', when: [{ k: 'trouble', what: 'plague' }], text: 'ev.quarantine', weight: 10, cooldown: 20,
    choices: [
      { label: 'ev.quarantine.accept', pass: [{ k: 'hours', n: 24 }, { k: 'log', key: 'ev.log.quarantined' }] },
      { label: 'ev.quarantine.pay', needs: [{ k: 'money', min: 150 }], pass: [{ k: 'money', n: -150 }, { k: 'log', key: 'ev.log.quarantinePaid' }] },
    ],
  }),
  ev({
    id: 'hungryRamp', where: 'arrival', when: [{ k: 'trouble', what: 'hunger' }, { k: 'rationsAbove', days: 10 }], text: 'ev.hungryRamp', weight: 10, cooldown: 20,
    choices: [
      { label: 'ev.hungryRamp.sell', pass: [{ k: 'rations', days: -5 }, { k: 'money', n: 200 }, { k: 'employer', n: -1 }, { k: 'log', key: 'ev.log.hungerSold' }] },
      { label: 'ev.hungryRamp.give', pass: [{ k: 'rations', days: -5 }, { k: 'employer', n: 4 }, { k: 'crewMood', n: 3 }, { k: 'log', key: 'ev.log.hungerGiven' }] },
      { label: 'ev.hungryRamp.shut', pass: [{ k: 'crewMood', n: -3 }, { k: 'log', key: 'ev.log.hungerShut' }] },
    ],
  }),
  ev({
    id: 'recruiter', where: 'port', when: [{ k: 'war' }, { k: 'crew', min: 1 }], cast: HAND, text: 'ev.recruiter', weight: 3,
    choices: [
      {
        label: 'ev.recruiter.leave', check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'loyalty', role: 'hand', n: 3 }, { k: 'log', key: 'ev.log.recruiterGone' }],
        fail: [{ k: 'leave', role: 'hand', why: 'quit.navy' }, { k: 'log', key: 'ev.log.recruiterWon' }],
      },
      {
        label: 'ev.recruiter.decide', check: { skill: 'talking', difficulty: 1, who: 'captain', loyalty: 'hand' },
        pass: [{ k: 'loyalty', role: 'hand', n: 6 }, { k: 'log', key: 'ev.log.recruiterStays' }],
        fail: [{ k: 'leave', role: 'hand', why: 'quit.navy' }, { k: 'log', key: 'ev.log.recruiterWon' }],
      },
    ],
  }),
  ev({
    id: 'refugeesAtRamp', where: 'arrival', when: [{ k: 'front' }, { k: 'rationsAbove', days: 6 }], text: 'ev.refugeesAtRamp', weight: 8, cooldown: 30,
    choices: [
      { label: 'ev.refugeesAtRamp.pay', pass: [{ k: 'money', n: 80 }, { k: 'rations', days: -3 }, { k: 'log', key: 'ev.log.refugeesPaid' }] },
      { label: 'ev.refugeesAtRamp.free', pass: [{ k: 'rations', days: -3 }, { k: 'employer', n: 3 }, { k: 'crewMood', n: 3 }, { k: 'log', key: 'ev.log.refugeesFree' }] },
      { label: 'ev.refugeesAtRamp.full', pass: [{ k: 'log', key: 'ev.log.refugeesRefused' }] },
    ],
  }),
  ev({
    id: 'raceChallenge', where: 'port', when: [{ k: 'portSize', min: 2 }, { k: 'trips', min: 2 }, { k: 'money', min: 200 }], text: 'ev.raceChallenge', weight: 2, cooldown: 120,
    choices: [
      { label: 'ev.raceChallenge.take', pass: [{ k: 'chain', id: 'raceOn', at: 'transit' }, { k: 'log', key: 'ev.log.raceTaken' }] },
      { label: 'ev.raceChallenge.laugh', pass: [{ k: 'log', key: 'ev.log.raceLaughed' }] },
    ],
  }),
  ev({
    id: 'cardTable', where: 'port', when: [{ k: 'money', min: 150 }], text: 'ev.cardTable',
    choices: [
      {
        label: 'ev.cardTable.sit', check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'money', n: 150 }, { k: 'log', key: 'ev.log.cardsWon' }],
        fail: [{ k: 'money', n: -150 }, { k: 'log', key: 'ev.log.cardsLost' }],
      },
      { label: 'ev.cardTable.watch', pass: [{ k: 'log', key: 'ev.log.cardsWatched' }] },
    ],
  }),
  ev({
    id: 'harbourMuseum', where: 'port', when: [{ k: 'portSize', min: 3 }], text: 'ev.harbourMuseum', weight: 2, cooldown: 200,
    choices: [
      { label: 'ev.harbourMuseum.look', needs: [{ k: 'money', min: 5 }], pass: [{ k: 'money', n: -5 }, { k: 'story' }, { k: 'log', key: 'ev.log.museumLooked' }] },
      { label: 'ev.harbourMuseum.on', pass: [{ k: 'log', key: 'ev.log.museumPassed' }] },
    ],
  }),
  ev({
    id: 'busker', where: 'port', when: [], text: 'ev.busker',
    choices: [
      { label: 'ev.busker.tip', needs: [{ k: 'money', min: 5 }], pass: [{ k: 'money', n: -5 }, { k: 'story' }, { k: 'log', key: 'ev.log.buskerTipped' }] },
      { label: 'ev.busker.on', pass: [{ k: 'log', key: 'ev.log.buskerPassed' }] },
    ],
  }),
  ev({
    id: 'clerkGossip', where: 'port', when: [{ k: 'portSize', min: 2 }], text: 'ev.clerkGossip',
    choices: [
      { label: 'ev.clerkGossip.lunch', needs: [{ k: 'money', min: 15 }], pass: [{ k: 'money', n: -15 }, { k: 'rumour', via: 'bar', subject: 'patrol' }, { k: 'log', key: 'ev.log.gossipLunch' }] },
      { label: 'ev.clerkGossip.leave', pass: [{ k: 'log', key: 'ev.log.gossipLeft' }] },
    ],
  }),
  ev({
    id: 'wantedPoster', where: 'arrival', when: [{ k: 'wanted' }], text: 'ev.wantedPoster', weight: 10, cooldown: 15,
    choices: [
      {
        label: 'ev.wantedPoster.tear', check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'log', key: 'ev.log.posterTorn' }],
        fail: [{ k: 'tip' }, { k: 'log', key: 'ev.log.posterSeen' }],
      },
      { label: 'ev.wantedPoster.head', pass: [{ k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.posterAvoided' }] },
    ],
  }),
  ev({
    id: 'strangerBuys', where: 'port', when: [{ k: 'strangerHere' }], text: 'ev.strangerBuys', given: ['stranger'], weight: 3,
    choices: [
      { label: 'ev.strangerBuys.sit', pass: [{ k: 'meet' }, { k: 'rumour', via: 'contact' }, { k: 'log', key: 'ev.log.strangerMet' }] },
      { label: 'ev.strangerBuys.back', pass: [{ k: 'log', key: 'ev.log.strangerRefused' }] },
    ],
  }),
  ev({
    id: 'oldShipmate', where: 'arrival', when: [{ k: 'formerHere' }], text: 'ev.oldShipmate', given: ['former'], weight: 6, cooldown: 90,
    choices: [
      { label: 'ev.oldShipmate.meal', needs: [{ k: 'money', min: 20 }], pass: [{ k: 'money', n: -20 }, { k: 'rumour', via: 'crew' }, { k: 'employer', n: 2 }, { k: 'log', key: 'ev.log.shipmateFed' }] },
      { label: 'ev.oldShipmate.nod', pass: [{ k: 'log', key: 'ev.log.shipmateNodded' }] },
    ],
  }),
  ev({
    id: 'holdThief', where: 'port', when: [{ k: 'cargoTons', min: 5 }], text: 'ev.holdThief', weight: 2,
    choices: [
      {
        label: 'ev.holdThief.harbour', check: { skill: 'talking', difficulty: 2, who: 'captain' },
        pass: [{ k: 'hours', n: 2 }, { k: 'log', key: 'ev.log.thiefCaught' }],
        fail: [{ k: 'hours', n: 2 }, { k: 'cargo', good: 'aboard', tons: -2 }, { k: 'log', key: 'ev.log.thiefGone' }],
      },
      { label: 'ev.holdThief.let', pass: [{ k: 'cargo', good: 'aboard', tons: -2 }, { k: 'log', key: 'ev.log.thiefLet' }] },
    ],
  }),
  ev({
    id: 'oldShipwright', where: 'port', when: [{ k: 'portSize', min: 2 }, { k: 'conditionBelow', part: 'drive', points: 80 }], text: 'ev.oldShipwright', weight: 3,
    choices: [
      { label: 'ev.oldShipwright.look', needs: [{ k: 'money', min: 100 }], pass: [{ k: 'money', n: -100 }, { k: 'condition', part: 'drive', points: 8 }, { k: 'log', key: 'ev.log.shipwrightLooked' }] },
      { label: 'ev.oldShipwright.thanks', pass: [{ k: 'log', key: 'ev.log.shipwrightThanked' }] },
    ],
  }),
  ev({
    id: 'friendlyCustoms', where: 'arrival', when: [{ k: 'portSize', min: 2 }, { k: 'trips', min: 4 }], text: 'ev.friendlyCustoms', weight: 3,
    choices: [
      { label: 'ev.friendlyCustoms.thank', pass: [{ k: 'log', key: 'ev.log.customsThanked' }] },
      { label: 'ev.friendlyCustoms.slip', needs: [{ k: 'money', min: 50 }], pass: [{ k: 'money', n: -50 }, { k: 'flag', flag: 'customsFriend' }, { k: 'log', key: 'ev.log.customsSlipped' }] },
    ],
  }),
  ev({
    id: 'salvorsTale', where: 'port', when: [{ k: 'wreckNear' }], text: 'ev.salvorsTale', given: ['ship', 'system'], weight: 4, cooldown: 90,
    choices: [
      { label: 'ev.salvorsTale.buy', needs: [{ k: 'money', min: 10 }], pass: [{ k: 'money', n: -10 }, { k: 'wreckWord' }, { k: 'log', key: 'ev.log.salvorBought' }] },
      { label: 'ev.salvorsTale.heard', pass: [{ k: 'log', key: 'ev.log.salvorIgnored' }] },
    ],
  }),
  ev({
    id: 'preacherAlms', where: 'port', when: [], text: 'ev.preacherAlms',
    choices: [
      { label: 'ev.preacherAlms.give', needs: [{ k: 'money', min: 30 }], pass: [{ k: 'money', n: -30 }, { k: 'employer', n: 2 }, { k: 'log', key: 'ev.log.almsGiven' }] },
      { label: 'ev.preacherAlms.past', pass: [{ k: 'log', key: 'ev.log.almsPassed' }] },
    ],
  }),
];
