# 15a. Trouble in transit, as built at M4b (provisional, SPEC 20 2026-11-30 "made while building M4b")

Part of [10-transit.md](10-transit.md) (10.7), [15-fights.md](15-fights.md) (15.1), and [11-people.md](11-people.md) (11.6). Every number is *(tuning)*, in `src/content/trouble.ts`; the rest of SPEC 10.7, 15.1, and 11.6 stands as the design. Ship combat and fights on the deck are still phase 2 (M6, M7).

## Contacts and the scope (10.7, 9.3, 8.3)
- **Who comes**, rolled each game hour under way on the `contacts` stream (never on the first trip, adrift, or with trouble already on the scope; every source is rolled every hour, so a roll is no tell), by the system she is crossing (on a lane, the nearer end):

| Kind | Comes, a day | Class | Wants |
|---|---|---|---|
| Patrol | 1% + 1% a point of strictness, per government with a living port in the system | cutter (160 km/h) | inspect at the berth's chance (5% + 10%/strictness + 10%/standing); wanted, arrest; else passes |
| Pirates | 2% a living band whose haven is in the system, 1% a lane off; ×1.5 on a lane crossing | fast ship (150) | her cargo or cash; an empty hull with under 500 marks is passed by |
| Collectors | 15% while a defaulted loan's creditor is based in the system (Q39) | freighter (110) | what is due and 10% |
| Hunters | 20% while hunted (8+) by a government over the system | fast ship (150) | her, for the bounty |
| Traders | 30% | any | nothing: they pass |

- **Range and speed.** A contact comes on 210-250 km off (it has seen her) and closes at its speed less hers (km/h: a Dray at cruise with the helm manned makes 100; hove to, nothing). Traders cross the scope and go.
- **Seen** at a range by its class (cutter 160 km, fast ship 110, freighter 140, big hauler 200) × the sensors' performance (SPEC 8.3's bands); someone awake at the sensors' console doubles it and adds 10% a level of their Piloting; dead sensors see only by eye (15 km). **Made out** (patrol, pirates, ...) at half that; until then the scope says *unknown*.
- **Seen hours out** (an hour or more at the present closing): the **contact report** (a strip off the sensors' printer) stops the lapse and waits: *carry on*, *burn hard*, *turn back* for the port she left, *heave to*. Burning, turning, and heaving to need someone at the helm. The planner comes up after, to re-plan (SPEC 10.4). **Seen late**: an alert (action pace, paused), no report.
- **The scope** sits at the top of the right-hand panel while anything is on it: a round face with each contact's blip, and a row each (range, closing or opening), with who is on the sensors and whether they are weak. The alerts (*Trouble*) are under it.

## The chase (10.7)
- Within **5 km** (trouble only) she is hailed and the last minutes play in action pace (an alert). Back past 10 km, it is a pursuit again.
- **Her side gains**: a pilot awake at the helm makes a Piloting check (difficulty 2) each minute, each made one 400 m; the **overburn**, set at the engine board by someone standing there, +25% speed, the drive wearing 6 points an hour and a 3% chance a minute of a drive fault; **dumping cargo** at the hold's cargo hatch (2 minutes a ton by the cargo gear, the open hold only, a shipper's last: that job then fails) lightens her, and pirates stop for cargo worth half of what they wanted.
- **She gets away** when they give up (patrol 4 h, pirates 6, collectors 8, hunters 12), drop off the scope (past 270 km), or she reaches the approach of a port (nobody follows her in).
- **Running from the law** (SPEC 13.5): hailed by a patrol and still making way from the helm two minutes later, or answering the report with a burn or a turn after the hail, or getting away from one that hailed her: *running from an inspection* (3) on the system's sheet, either way, and the patrol comes to arrest her now.

## Alongside (10.7, 13.4, 13.5)
- Caught, or hove to: she is held there (no way made, no fuel burned). **Heaving to is a button** (2026-12-04, the user's playtest): the scope's contact line has *Heave to* (and *Make way* once hove), so it needn't be found at the helm.
- **Contacts by class** (item 11, 2026-12-07; SPEC 8.9.1): a patrol is a hull of its navy (a named cutter, or a Mastiff at 120 km/h seen from 190 km where its war is fought, with 6 officers of Fighting 3); a band's raider is the fastest hull it took that is faster than a Dray, named, else its own boat; a capital's Palfrey (150 km/h, seen from 130 km) passes in its system. Every class on the scope has a range, a speed, and a word (`SEEN.at`, `SPEED.of`, `contact.cls.*`). A surplus hull's old navy knows her (8.9.1).
- **Their cutter alongside** (2026-12-04; her class's own plan from above since item 11): drawn sliding in off her lock; while the declaration is being signed (or they wait to be let aboard) the party stands at the lock, then walks the deck as at a berth.
- **A patrol come to inspect**: the M4a declaration and the inspectors through the lock, under the government's law as its port in this system reads it; charges go on the system's sheet (`s<system>:<polity>`, the squadron). Clean, they cast off. Charges laid: she is **taken in**.
- **Pirates**: they want a quarter of her cash (at least 300). *Pay*; *hand over cargo* (the dearest first, a shipper's too, to twice their price at base prices); *bluff* (Talking against 2, good clothes helping); *fight*. A bluff not believed: they take their price in cash and as much again in cargo. Their head speaks for them, and the paper says why they took to it: the chronicle's cause behind the band's founding (SPEC 3.2: pirates are people with reasons).
- **Collectors in transit**: *pay* (due + 10%), *cargo* (her own, at base prices), *bluff* (against 1), *fight*. At the berth (M4a's paper) they can now be fought too.
- **Hunters**: *pay them to have missed her* (twice her fine there, at least 1,000), *go quietly*, *bluff* (against 3), *fight*. **The law come to arrest her**: *go quietly* or *fight*.
- **Taken in**: brought on a line to the government's port in the system (the approach skipped, docking as usual), the arrest decided there (SPEC 13.6) with what was found already seized.

## Text fights (15.1)
- Started by a boarding answered *fight*, collectors at the berth, or an event (`{k: 'fight'}`: thugs on the ramp). **Sides**: everyone present (aboard: all; ashore: the captain and anyone by the lock) and on their feet; the captain always stands; a hand with the line *won't fire on the law* refuses to stand against a patrol, and takes the captain doing it badly; the fed up, asleep, or down refuse as orders are refused (SPEC 9.4). The captain unticks anyone to keep them out.
- **Strength**: the best standing fighter's Fighting (fatigue and wounds count), +1 for each fighter more than the other side (at most +2), +1 defending her own ship's door while they haven't gained ground. Theirs: their quality (pirates 2, patrol 2, collectors 2, hunters 3, thugs 1) and numbers (pirates 3 + 1 per 120 of the band's wealth, at most 6; patrol 4; collectors 2; hunters 3).
- **A round**: the chance to hurt them is 50% + 20% × (ours − theirs) + the best weapon's bonus; to be hurt, the same the other way. *Press* +15/+15 and takes back ground; *hold* even; *fall back* −20/−25 and gives ground; *talk* is a Talking check (against pirates 2, collectors 1, hunters 3, the law 3, thugs 2; +10% for each of theirs down; good clothes help) that ends it on terms; *run* is a Piloting check (aboard: to the helm, and break the collar; ashore, Fighting) against 3. A failed talk or run gives them a free round at +10%. The odds are on the buttons.
- **Wounds**: a hit is harm 15-100 on one person (SPEC 11.5: grazed, wounded and out of it from 30, grave and dying at 100); a vest takes 30 off. Theirs are out at 30, dead at 100. Each hit costs their nerve 5, each down 25 (pirates start at 60, collectors 45, hunters 70, the law 75, thugs 40). Once one of hers is hurt, each other hand may break and get out at 35% − loyalty ÷ 4, times the background's `nerve` (the ex-soldier's edge: half).
- **The end**: they break at half down or out of nerve; she loses with the captain wounded, nobody standing, or their goal reached (ground 3). **Won**: they go (against the law, *assault on an officer* (4) was laid at the first blow, *killing an officer* (5) for any dead; collectors cost her name with lenders 10). **Lost**: pirates strip the hold and take their price; collectors take cargo then cash and leave the captain hurt; the law and hunters take her in. **On terms**: pirates half their price; collectors what is due; the law and hunters, she goes quietly. **Ran**: aboard, the chase is on again at 2.5 km.

## Gear (11.6, 13.2)
- One of a kind each, kept by one person: sidearm, long gun, knife or blade (Fighting), vest (a wound a step lighter), tool roll (Mechanics), medical kit (Medicine, away from the cot: anyone but one's own wound), clothes (Talking: bluffs, bribes, haggling, events, a fight's talk). +10% at quality 1, +20% at 2.
- **The outfitter's**, a tab in the port's papers at a port of size 2+ (quality 2 at size 4+): 80-1,100 marks (`GEAR`). Bought for whoever is picked.
- **Arms and the law**: a sidearm or long gun is *arms*. An outfitter sells none where the carry rule says *none*, no long gun where arms must be *concealed*; an inspection (at a berth or under way) finding arms carried against the rule charges *unlicensed arms* (2) and takes them. Blades are not arms.
- **Found**: an event (*a bundle in oilcloth*: a sidearm and a vest) from the second trip.

## Crew in hazards (9.4, 8.8)
- A fire comes before a fault: everyone turns to it (initiative).
- A hand in air under 40% without a suit, or by a fire they aren't fighting (or are fighting hurt, 30+), gets out to the nearest room with 60% air and nothing burning, saying so; a sleeper in a bunk wakes to do it. Out, if nobody awake is left in the room they fled and it is still burning or losing its air, they go back and shut the door they came out by. Their post in a bad room waits.

## Sound (18.5)
- The scope pings (a blip every 1.2-3 s, quicker and louder the nearer the contact; one steady beat a sweep by range, scheduled ahead, not by frame or step, since 2026-12-04); a fight under way is heard as irregular cracks.
