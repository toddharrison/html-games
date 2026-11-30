# 15. Fights

Phase 1 fights are text. Phase 2 adds ship combat and fights on deck plans. All of them use the same people, skills, gear, and wounds (SPEC 11), so a phase 1 run and a phase 2 run are the same game with more of it drawn.

## 15.1 Text fights (phase 1, M4)
> **Built at M4b (2026-11-30):** sides, strength, the five choices and their odds, wounds, nerve, the soldier's edge, the ends and what they cost: as built in [15-trouble-built.md](15-trouble-built.md).

Used when pirates or collectors board, an arrest is resisted, or an event turns violent, on the ship or off it.
- **Sides.** The captain chooses who stands with them from those present; crew may refuse (SPEC 9.4). The other side has a number, a quality, and a goal (cargo, a person, the ship, getting away).
- **Rounds.** Each round the captain picks one:

| Choice | Effect |
|---|---|
| Press | Better odds of hurting them, worse of being hurt |
| Hold | Even |
| Fall back | Safer; gives ground (they get nearer their goal) |
| Talk | A Talking check to end it on terms: pay, hand over, walk away |
| Run | A check to break off; on the ship there may be nowhere to go |

- **Resolving a round.** Each side's strength is its fighters' Fighting levels with gear, numbers, and position (defending a doorway helps). The round is a check (SPEC 11.2) with the difference as the modifier. Results are wounds on particular people (SPEC 11.5), on both sides, rolled on the `fights` stream.
- **Ending.** A side breaks when enough of it is down or its nerve fails; most opponents would rather leave than die. The text names who did what, briefly and straight.
- The captain can be killed.

## 15.2 Ship combat (*phase 2*, M6)
A frame; a design pass with the user comes before M6.
- **Fought from the deck.** There is no separate flight view. The scope (SPEC 10.7) shows range and bearing, and the fight is decided by who is at which station.

| Station | In a fight |
|---|---|
| Helm | Close, hold, open the range, evade |
| Gun | One gunner per mount; Gunnery checks by range |
| Engine console | Overburn; keep the drive alive |
| Comms | Hail, threaten, bluff, surrender, jam |
| Anywhere | Damage control: fire, breaches, wounded (SPEC 8.8) |

- **Guns** are bolted on at hardpoints (SPEC 8.9): a few types differing in range, rate, and ammunition. Hits land on components and rooms, causing wear, fire, breaches, and wounds to whoever is there.
- **Who fights:** pirates want the cargo and disable rather than destroy; patrols want compliance; hunters want the captain.
- **Getting out** always exists: outrun them, reach a port's approach or a patrol, pay, or surrender (pillar 2.6). Winning leaves a disabled ship to board (SPEC 15.3).
- **The law** on guns is already in phase 1's tables (SPEC 13.2, 13.7).

## 15.3 Fights on deck (*phase 2*, M7)
A frame; a design pass comes before M7.
- Real time with pause on deck plans, with the controls the deck already has: the captain is moved directly, crew are ordered (move, attack, hold, take cover).
- Line of sight, cover from bulkheads and cargo, weapon ranges. Doors can be locked; rooms can be sealed and vented. Ladders are chokepoints.
- **Boarding both ways:** boarders arrive through the airlock or a breach; the captain's party crosses to the other ship, whose plan is drawn alongside.
- **Derelicts and stations** are deck plans to explore and fight in, in the same format as ships (SPEC 8.1).
- The fight code works on any plan, so it carries to site maps without change.

## 15.4 Site maps (*phase 2*, M10)
Off-ship fights get small maps (a warehouse, a dockside, a saloon) in the deck-plan format, using SPEC 15.3 as it stands. Until then, and wherever no map exists, off-ship fights stay text (SPEC 15.1).
