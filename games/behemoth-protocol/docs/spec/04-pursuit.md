# 4.4 Pursuit: the Monolith

Part of the design spec; the index is [SPEC.md](../SPEC.md). **A draft, not built.** The direction and the command post are the user's (Dec 13, 2026; §15 "The Monolith, and no enemy Behemoths (Dec 13)"); everything marked *mine* is provisional, and the open points are §16 Q58. He read the draft the same day ("sounds good"), which settles the two readings under "Killing it".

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
