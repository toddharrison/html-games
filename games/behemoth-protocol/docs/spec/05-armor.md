# 5.7 Kinds of armor (a draft of Dec 27, 2026; not built)

Part of the design spec; the index is [SPEC.md](../SPEC.md).

*The user (Dec 27, 2026): "let's spec different kinds of armor that optimize against different kinds of damage". That armor comes in kinds, each best against a kind of damage, is his. **His rulings on the first draft, the same day:** "one kind for whole hull. fire kind for now, we'll need to expand sources or more evenly distribute. no enemy armor kinds." Then, on seeing fire drawn up as a fourth kind with an armor of its own: "maybe fire should not be it's own kind". So the hull has one kind of armor, **fire is heat** (three kinds of damage, as first drafted), the enemy's units have no armor kinds, and the kinds of damage want more sources on the enemy's side or a more even spread before the armors are worth choosing between. Everything else below is mine, a draft (§15 "Kinds of armor (Dec 27)", §16 Q105). It stands on the armor's grade (§8.2a), which is being built first.*

## Why
The hull's armor is one number a zone today: a zone takes every hit whole until it is gone (§5.1). So there is nothing to choose about armor but more of it. The sector map already tells the player who is ahead (the doctrine, §3, §7.2), and each doctrine hurts in its own way: tank guns, rockets and shells, beams and fire. A kind of armor turns that intel into a choice at the depot, as the choice of guns already is.

## Three kinds of damage
Every hit on the hull's armor is one of three kinds, by what delivered it. The words are for the player, so they are plain.

| Kind | What it is | From |
|---|---|---|
| **Kinetic** | A solid shot that strikes | Tank guns (the heavy tank and the light tank are over half of it), AT guns (the hedge gun), autocannon and twin guns, rifles and machine guns, a siege tank's shot, a city's gun cars |
| **Blast** | An explosion at or on the hull | Guided missiles, lobbed shells and mortars (the field battery, the railway gun), mines, a sapper's charge, the bomb truck, a Scorcher's wreck, fuel tanks and filling stations going up, a train's fire blasts |
| **Heat** | A beam or a burn. Fire is heat, not a kind of its own (the user, Dec 27, 2026) | The laser tower's beam (three quarters of all heat today), lightning (a fifth), the Scorcher's flame, plasma pools |

*This column is from the code, by the measure of Dec 27, 2026 ([playtests/armor-kinds-measure.md](../playtests/armor-kinds-measure.md) has all 56 sources). The enemy has no laser but the tower's, no plasma weapon, and no arc; fire on the ground never hurts the hull. An infantry rocket (a squad's, a ski troop's, a rocket bunker's, a troop car's) puts nothing on the armor at all: every point goes to the treads.*

What is none of them and is changed by no armor: ramming and plowing (the plow's and the ram gear's business), a cook-off from inside, drowning and wading wear, and damage that goes past the armor to a part (an infantry rocket on the treads, the half of a missile that reaches a hardpoint, §5.1).

A weapon's kind is one field in its table row, so a new weapon declares it and the typecheck asks for it. A shell that strikes and bursts is the kind of its larger share: a tank's shell is kinetic, a howitzer's is blast.

## Four kinds of armor
The armor is one part (§8.2a): its kind, like its grade, is every zone's. A kind changes how much of a hit of each kind the armor takes off its points. It never changes which zone is struck or what reaches the parts once a zone is gone.

| Armor | Kinetic | Blast | Heat | In a line |
|---|---|---|---|---|
| **Composite** | ×1 | ×1 | ×1 | What every hull is built with. No weakness and no strength. |
| **Face-hardened** | ×0.65 | ×1.25 | ×1 | A hard face that breaks up shot. Brittle under a blast. For the armored fist. |
| **Reactive** | ×1 | ×0.65 | ×1.25 | Tiles that blow outward against a warhead. Nothing to a beam, and they cook off in a fire. For the long guns and the entrenched. |
| **Ablative** | ×1.25 | ×1 | ×0.65 | A coat that boils away and takes the heat with it. Soft against shot. For laser towers, plasma, and fire. |

- **One strength, one weakness, in a ring:** each special armor is a third better against its kind and a quarter worse against the next, so no armor is best everywhere and composite is never wrong.
- **The same mass and price as composite of its grade** in the first pass, so the choice is the matchup and nothing else. (A later pass might make ablative lighter and face-hardened heavier.)
- **A kind and a generation together name an armor:** *Gen 2 reactive armor*. A depot's stock holds at most one armor, a kind and a grade rolled by the sector's odds; a kind other than the one fitted is on offer at the fitted grade or above. Fitting one replaces the armor whole, the old one sells back, and Plate goes with the old one and has to be bought again (the user, Dec 27, 2026, §8.2a).
- **Told plainly:** the depot's panel for an armor shows its three figures as "takes 35% less from blast, 25% more from heat". The schematic and the HUD name the armor. A hit the armor is strong against and one it is weak against look different on the hull in a battle (a duller or a brighter flash on the struck zone), so the player learns the matchup by watching. After a battle the summary says how much the armor took of each kind, which is what he needs to choose at the next depot.
- **Seen on the hull:** each kind has its own look on the hull's plates in the game's pixel art (face-hardened plain and dark, reactive in tiles, ablative pale and scorched), drawn once the rules are approved. Until then the name alone says it.

## What it is not
- Not per zone. One kind for the whole hull (the user, Dec 27, 2026).
- Not for the enemy (the user, Dec 27, 2026: "no enemy armor kinds"). Enemy units keep their armor facings and the armor-piercing rule.
- Not a shield. The shield projector is a module and unchanged.
- Nothing for the treads, the skirts, the plow, or the trailer.

## Before it is built
- **Measure first:** over the bench's battles by doctrine and biome, what share of the damage the hull's armor takes is kinetic, blast, and heat today. If one kind is most of it everywhere, one armor is always right.
- **More sources, or a more even spread** (the user, Dec 27, 2026: "we'll need to expand sources or more evenly distribute"). Heat is thin on the enemy's side as the roster stands: the laser tower, the Scorcher, and burning ground. With the measure in hand, the draft's next step is a proposal for him of one or both: new or changed enemy weapons that deal heat (a laser on a vehicle, an incendiary shell or rocket, a flame team on foot), and doctrines and biomes weighted so that each kind is a real share somewhere. Ablative is not built until one of them is true.
- **The build, in small sections, each seen by him before the next:** (1) every enemy weapon's kind as data and the measure above, changing no battle; (2) the proposal for more sources or a more even spread, and what of it he approves, built; (3) the armor's kind in the sim, the depot's stock, and the save, with its figures shown; (4) the hit's look, the summary's line, and the hull's plates drawn.

## What the measure found (Dec 27, 2026)
On his word, "orchestrate the measure for armor kinds". The whole of it is [playtests/armor-kinds-measure.md](../playtests/armor-kinds-measure.md): a stock Class II on the autopilot, 600 Assault battles at a sector-1 threat and 600 at a sector-3 threat, every doctrine against every biome, on the game as committed before trenches were dug by posts. The tally is exact: what was counted by kind adds up to what the armor lost.

- **Kinetic is most of it nearly everywhere.** Of what the armor loses: 57% kinetic, 14% blast, 6% heat, and 23% that no armor changes (ramming and plowing) at sector 1; 62, 16, 7, and 15 at sector 3.
- **By doctrine:** the armored fist is 75 to 80% kinetic. The long guns are a third kinetic and a third blast. The entrenched are the only doctrine with every kind above 15% (34 kinetic, 17 blast, 22 heat). Biomes differ little.
- **Heat is the laser tower.** Three quarters of all heat is its beam, a fifth is lightning, and the Scorcher's flame is 5 to 6%. Most battles have no heat on the armor at all (1 to 4 in 120 against the armored fist, 38 to 50 against the entrenched).
- **So one armor is nearly always right.** By the draft's figures face-hardened is the best armor in 18 of 20 lines (it loses 82 to 84% of what composite does overall, 74% against the armored fist). Reactive is best only against the long guns (91 to 93%) and in a Pursuit or an Intercept. Ablative is worse than composite on nearly every line of the Class II (101 to 121%).
- **For ablative to be the best armor against a doctrine** that doctrine's heat would have to be two to three and a half times what it is: 29 to 43% of what the armor loses.
- **The infantry's rockets never touch the armor,** so no armor as drafted does anything against the entrenched's main arm.

## The proposal: more sources and a more even spread (a draft of Dec 27, 2026, for him to rule on)
*His words: "we'll need to expand sources or more evenly distribute". The measure says both are needed, and that the draft's ring cannot stand as it is. Three changes, which work together. Each is mine, and none is built.*

1. **Give each doctrine a kind of its own, so the map's intel names the armor.** The armored fist is kinetic already. The long guns become blast: their mix weighted further to missile launchers and batteries, which is nearly true now. **The raiders become heat:** a share of their hovercraft and gun trucks carry a laser in place of a gun (the same units, one weapon changed, a beam to see), so the fast doctrine is the one that burns. The entrenched stay the mixed one and get more of what they have: the laser tower a little more often, and a **flame team** on foot that fights from cover and from a trench. Combined arms stay even, which is composite's home.
2. **Let reactive armor catch what goes past the armor.** Today a rocket or a missile is exactly what armor cannot stop: an infantry rocket goes whole to the treads, and half of a missile to a hardpoint. With reactive armor a share of that (half, to start) lands on the armor instead, at reactive's own figure. That makes reactive the armor against infantry and missiles, which is what its name promises, and gives it the entrenched and the long guns.
3. **Size each armor's edge by how common its kind is,** so that being right about a rare kind pays as much as being right about a common one: face-hardened ×0.8 against kinetic, reactive ×0.65 against blast, ablative ×0.5 against heat, each still a quarter worse against the next kind round the ring.

**What I would not do:** read the tank's shell as blast to thin out kinetic (a tank gun striking is the plainest kinetic there is), or count ramming as a kind (the plow already answers it).

**Then measure again before building the armors:** the same 1,200 battles with the changed mixes and the reactive rule, asking the same question, whether each armor is the best somewhere and none is the best everywhere. Changes 1 and 2 move battles, so they are builds of their own, seen by him first.
