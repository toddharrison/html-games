# 4.4 Pursuit: the Monolith

Part of the design spec; the index is [SPEC.md](../SPEC.md). **A draft; two slices of it are built** (on the branch `behemoth-monolith`: "The first slice, as built" and "The second slice: batteries and bays" at the foot of this page; FEATURES §9). The direction and the command post are the user's (Dec 13, 2026; §15 "The Monolith, and no enemy Behemoths (Dec 13)"); everything marked *mine* is provisional, and the open points are §16 Q58. He read the draft the same day ("sounds good"), which settles the two readings under "Killing it".

## Why this and not a duel
*The user (Dec 13, 2026): "the small size of the screen, the large size of the behemoth. trying to add another one on the screen, or within range to engage, they both have to be going the same direction. there's no duel opportunity. Also, the behemoth is the behemoth for a reason."*

A machine that only drives forward can meet a big enemy in five places. Four are built: ahead and fleeing (Chase's convoy), alongside (the trains), fixed across the path (Breach's fortress), and head-on, which is one pass of a few seconds and not a fight. A second Behemoth would have to stand in one of them, and would be a convoy or a train with another sprite. **Behind** is the one left, and it keeps the Behemoth the only one of its kind. So **the Duel and enemy Behemoths as peers are cut** (§7.1), and Pursuit is this.

## What it is
*The user: "a giant monolith tank, takes the whole screen, has bays to release other units, marks on the screen for where guns will hit."*

The **Monolith** is the enemy's land fortress: wider than the field, so only its prow is ever seen, filling the bottom of the frame from edge to edge when it is close. It comes on behind the Behemoth for the whole battle. Guns don't kill it. The battle is a flight toward the one thing that does.

## The rule that makes it work on every hull
The user's problem with it: the hulls have different speeds, not all can fire behind themselves, and not all are quick enough to dodge. The answer (his: "yes, right direction") is the bots' rule: **the encounter is written in the hull's own terms, read from its data, never its id.** This holds for every set piece, not only this one; Chase's convoy (1.2× the hull's rated cruise) and the attack trains (twice its present top speed) already do it.

1. **Its pace is a share of the hull's.** A Dreadnought (cruise 25) and a Skimmer (cruise 49) face the same clock.
2. **Winning goes through forward fire and driving,** which every hull has. Nothing a hull lacks (a turret, a gun that bears astern, speed to spare) is needed to win.
3. **What a hull has beyond that is a bonus,** not the entry fee.
4. **A warning is sized to the hull:** how long a mark shows comes from how fast this hull can move aside.

## The lead
The **lead** is the distance from the Monolith's prow to the hull's stern. The HUD shows it (§10's distance meter).
- **Pace** (*mine*): the Monolith runs at a fixed share of the hull's cruise **as the hull enters the battle**, treads as they are: about 1.3×, between cruise (which loses ground) and top speed (which gains it; top is about 1.8× cruise on every hull). A hull that arrives worn is not caught at the door; tread damage taken during the pursuit is what costs lead.
- **What moves it:** surging gains; braking, plowing, wading, and a damaged drive lose. The ground between is where the hulls already differ (the Strider over rock, the Skimmer down the river, the Dreadnought through the town, the Lance choosing a line), so the pursuit is a race over terrain and each hull runs it its own way.
- **A ceiling** (*mine*): the lead stops growing at a set distance. The Monolith is never out of range of its own guns, and a hull can't bank the whole battle in its first stretch.
- **Slowing it** (*mine*): what the hull wrecks on its way past is in the Monolith's way: a bridge shot down behind the hull (the Monolith fords, slowly), a fuel farm set burning, rock blasted into a cut. Each buys lead. None kills it.

## What it does to you
- **Batteries:** marks on the ground ahead of the hull, then the rounds (the field battery's zone, §7). The warning is as long as this hull needs to clear the mark, from its sideways speed and acceleration, with a margin (*mine*): a choice of lane made early, not a reflex. A slow hull still takes more of it, which is what its armor is for.
- **Bays:** it releases units that run up past the hull on both flanks and fight as raiders do: fast, light things (hovercraft, light tanks, bomb trucks; *mine*). These are what a turret, an aft gun, drones, and the autos are for.
- **Caught** (lead gone): not the end. The prow grinds on the rear armor, the trailer, and the drive, its close guns fire point-blank, and it shoves the hull on. An **Immobilized** hull goes under it: no last stand, and the reactor's detonation is the last thing done to it.

## Killing it: the command post
*The user (Dec 13, 2026): "you need to destroy the command post to self destruct it. also, objectives with a command post should be failed if you don't destroy them."*

- The Monolith is run from a **command post** (the Decapitation post, §3: unarmed, heavy, thick all round; shot or plowed through). **Destroy the post and the Monolith destroys itself** behind the hull.
- The post stands **on the ground ahead** (my reading, accepted by the user), late on the route behind its own defenders, not on the Monolith. Every hull can reach it with forward fire or its prow (rule 2), and the flight has somewhere to go.
- The hull can't turn back: **a post driven past is a post missed.** The Monolith then follows to the extraction line, and reaching the line is only an escape.
- **An objective with a command post is failed if the post isn't destroyed** (the user's rule, for this and for Decapitation). Escaping the Monolith does not take the objective. "Failed" means what a missed objective already costs (my reading, accepted by the user) (§3: the sector's +1 depot action; on the last sector, the Directive). Decapitation already judges its objective this way.

## Not decided
Where Pursuit appears (a Directive of its own, an ordinary node's mode, or both), every number, the name, and the points above marked *mine*: §16 Q58.

## The first slice, as built (Dec 13, 2026)
Built to find out whether one pursuer is fair on six hulls; every number is `PURSUIT` in `content/tuning.ts` and none is tuned. All of it is provisional and unseen by the user. What isn't in it: the batteries and the bays (the second slice, below), slowing it with what the hull wrecks, sound, and any place on the map (a Pursuit is fought only by `mode=pursuit`).
- **The clock is in seconds of the hull's entry cruise** (drive wear and load both counted), so it is the same on every hull: the pace is 1.3× that cruise, fixed for the battle; the lead opens 1.5 s behind, with the prow's teeth just inside the frame's foot, and a hull that only cruises is caught 5 s in; the ceiling is 8.5 s, reached in about 17 s of surging, and from it a cruising hull is caught in 28 s.
- **Caught:** the prow holds at the machine's rear, carries it at no less than the Monolith's pace, and grinds 9 damage a second (a trailer first; then the rear armor, with 35% to the drive). The grind is not scaled to the hull: held against it, a Class II loses its rear armor in 10 s and is Immobilized in 26, a Lance in 5 and 21.5, a Dreadnought in 16 and 70.
- **Immobilized while it lives:** no last stand; it rolls over the hull and the reactor goes up 3 to 4 s later. With the Monolith dead, the ordinary last stand.
- **The post:** one, three quarters of the way along the route, garrisoned by the node's own nearest defenders; the mode's one target (bonus 100). Destroyed, the Monolith destroys itself at once, taking enemy units within 160 ahead of its prow and never the hull, and the alert clock is cut as in Decapitation. Passed, or rolled over: missed, and the extraction is an escape.
- **Under it:** enemy units (no kill, no salvage), mines, the ground, fire, smoke, pools, and oil are gone. Water, bridges, ice, and explosives are left.
- **The frame:** while the prow is in or near the frame, the frame gives the rear the room it gives any threat behind; with the Monolith far off it sits as in any battle.
- **On screen:** only the prow, across the field at the frame's foot, drawn as one giant tank (the user's call the day it was built: "a large tread on the left most side and on the right most side"): a great tread down each edge of the field, and between them the hull's ram teeth, gun ports, red running lamps, and a deck with closed bay doors. The HUD has a **Lead** row above the alert clock (meters and a bar: green, amber under half the ceiling, red under a quarter, *CAUGHT* blinking) and the command post's state (ahead, standing, destroyed, missed). Banners name it at the opening, when it comes back into view, when it has the hull, and at the post's end. Its self-destruct is a blast along the whole prow, bigger than the reactor detonation (§11.3).
- **The bot** (§12 "Playtest bots") keeps its lead by its style's margin and plows the post when it has nothing that could shoot it.
- **What the bots got** (24 battles a hull, three styles, random and stock fits; FEATURES §9 "Title attract mode", *In a Pursuit*): five hulls extract 18 to 23 of 24 whatever the style or fit, the Lance (no gun that bears astern) among them; the Skimmer extracts 11 to 16. The stock Carrier and Skimmer destroy the post least (6 to 11 of 24). The Skimmer's trouble is mostly the bot's, in every mode: its planner seldom lets it surge.

## The second slice: batteries and bays (Dec 14, 2026)
*The user: "build the next slice: batteries and bays."* Built as the draft's "What it does to you" says, with the calls below mine and provisional; every number is `PURSUIT.battery` and `PURSUIT.bays`, untuned (FEATURES §9 "The Monolith's batteries and bays").
- **Batteries:** a volley every 9 s (the first 8 s in) marks two zones and puts four shells into each. The first zone is where the hull will be as the rounds land; the second stands beside it, on a side that always leaves the hull a lane. They are the field battery's zones, so the marks, the whistle, and the bot's dodging are the ones already built.
- **The warning is the hull's own** (rule 4): the time this hull takes to slide clear of a mark it sits in, from its sideways speed, acceleration, and jerk as it enters, × 1.35, never under 2 s: the Strider 2.3 s, the Lance 2.7, the Class II 2.9, the Carrier 3.0, the Skimmer 3.2, the Dreadnought 4.8. A test turns each hull aside as the mark shows and finds it clear before the first round.
- **Under its guns:** the batteries hold their fire while the prow is on the machine. Being caught costs the grind, not the shells as well.
- **Bays:** every 16 s (the first 12 s in) two doors open in the bow, and a second later a unit rolls out of each: hovercraft and light tanks, and only those fast enough to get clear of the Monolith on this hull (rule 1 again: read from the pace). No more than four of its units are out at once.
- **No bomb trucks,** against the draft. Their own rule (§7.4) is that a truck you can't see coming isn't fair, and with the prow out of the frame it would come from behind unseen.
- **Rear alert waves** come out of the bays too, or across a side if they're too slow to get clear. That answers the first slice's lost waves (§16 Q58).
- **What the bots got** (standard style, 24 battles a hull, random fits; extracted with neither, then with both): Class II 18 → 15, Lance 18 → 12, Strider 22 → 15, Skimmer 15 → 7, Dreadnought 20 → 20, Carrier 22 → 15. The batteries are what cost; the bays alone cost a battle or two. Not tuned.
- **Not in it:** knocking out a battery or a bay with guns that bear astern, the close guns firing point-blank on a caught hull, and sound for any of it.
