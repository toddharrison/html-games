# 5.7 Kinds of armor (a draft of Dec 27, 2026; all three sections built, waiting on his play)

Part of the design spec; the index is [SPEC.md](../SPEC.md).

*The user (Dec 27, 2026): "let's spec different kinds of armor that optimize against different kinds of damage". That armor comes in kinds, each best against a kind of damage, is his. **His rulings on the first draft, the same day:** "one kind for whole hull. fire kind for now, we'll need to expand sources or more evenly distribute. no enemy armor kinds." Then, on seeing fire drawn up as a fourth kind with an armor of its own: "maybe fire should not be it's own kind". So the hull has one kind of armor, **fire is heat** (three kinds of damage, as first drafted), the enemy's units have no armor kinds, and the kinds of damage want more sources on the enemy's side or a more even spread before the armors are worth choosing between. **His rulings after the measure, the same day:** shown that the first draft's ring (each armor a third better against one kind and a quarter worse against the next) made one armor right nearly everywhere, "what if the armor type provided only a bonus against a specific damage type, not a weakness against any?"; then "yes, composite is the plain armor. upgrades are priced and available only if offered alongside an armor type in a depot. we should playtest to find a balance between them, so one is not the always default choice option." So **a kind gives a bonus against one kind of damage and no weakness against any; composite is the plain armor; a kind is a priced upgrade, had only when a depot offers it; and the figures are balanced by his play until no kind is the one always chosen.** Everything else below is mine, a draft (§15 "Kinds of armor (Dec 27)", §16 Q105). It stands on the armor's grade (§8.2a), which is built.*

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

## The plain armor and three kinds
The armor is one part (§8.2a): its kind, like its grade, is every zone's. A kind takes less off the armor's points from one kind of damage. It never takes more from another, and it never changes which zone is struck.

| Armor | What it does | In a line |
|---|---|---|
| **Composite** | Every hit whole | The plain armor every hull is built with. Not a kind: what an armor is before it has one. |
| **Face-hardened** | Kinetic ×0.8 | A hard face that breaks up shot. For the armored fist. |
| **Reactive** | Blast ×0.65, and it catches half of what a rocket or a missile sends past the armor | Tiles that blow outward against a warhead. For the long guns, the infantry, and the train. |
| **Ablative** | Heat ×0.5 | A coat that boils away and takes the heat with it. For laser towers, fire, and storms. |

- **A bonus and no weakness** (the user, Dec 27, 2026). An armor of a kind is never worse than composite of its grade, so a higher grade is never a trap for being the wrong kind, and a wrong guess about the enemy only saves less.
- **What an armor saves is its figure times its kind's share of the damage.** So the rarer a kind of damage, the larger the edge against it: the three figures above are sized that way and are first guesses, mine.
- **Balanced by his play** (the user, Dec 27, 2026: "we should playtest to find a balance between them, so one is not the always default choice option"). The three figures and the price are knobs in the tuning table. They are built at the figures here, the autopilot's numbers are reported beside them, and nothing is retuned but on his word. "The balance", below, is where they start.
- **Reactive armor catches what goes past the armor** (mine, Q105). Today an infantry rocket goes whole to the treads and half of a missile to a hardpoint (§5.1). With reactive armor half of that lands on the struck zone's armor instead, at reactive's own figure, while that zone has armor left. It is what makes reactive the armor against infantry and missiles; without it reactive is best only against the long guns.
- **Priced, and had only when a depot offers it** (the user, Dec 27, 2026: "upgrades are priced and available only if offered alongside an armor type in a depot"; then, asked whether every armor a depot offers is now of a kind, "some plain is for sale"). So a kind is had only by buying an armor of that kind from a depot's stock, and a depot's armor is sometimes plain, as every one is today. A depot offers at most one armor, as now (§8.2a), its grade by the sector's odds. **Which it is, is drawn evenly from four by the depot's seeded stock: plain, face-hardened, reactive, ablative** (so one armor in four is plain; the share is a first guess, mine). A plain armor is offered only above the fitted grade, at the grade's price, as today. An armor of a kind is offered above the fitted grade, or at the fitted grade when its kind is not the one fitted, at **the grade's price and 80 salvage more** (80 for a Gen 1 armor of a kind, 240 for Gen 2, 360 for Gen 3; a first guess, mine); the mass is the grade's. Fitting one replaces the armor whole, the old one sells back, and Plate goes with the old one and has to be bought again (the user, Dec 27, 2026, §8.2a), which is what changing kinds costs beside the price. A plain armor of a higher grade fitted over an armor of a kind gives the kind up.
- **A kind and a generation together name an armor:** *Gen 2 reactive armor*; a Gen 1 armor of a kind is *Reactive armor*; composite is named as the armor is today (*Gen 2 armor*).
- **Told plainly:** the depot's panel for an armor shows what it does in a line, "takes 35% less from blast", and reactive's second line. The schematic and the HUD name the armor. A hit the armor is strong against flashes duller on the struck zone. **After a battle the sector map's report says how much the armor took of each kind** (`Armor took 88 kinetic, 31 blast, 12 heat, 11 other`; "other" is what no armor changes, ramming most of it), which is what he needs to choose at the next depot and to judge the balance.
- **Reachable from the dev console** (CLAUDE.md's rule): a URL param sets the armor's kind for a practice battle or run, and the mission builder shows it.
- **Seen on the hull:** each kind has its own look on the hull's plates in the game's pixel art (face-hardened plain and dark, reactive in tiles, ablative pale and scorched). Built as section 3, below.

## What it is not
- Not a weakness. No kind takes more from anything than composite does (the user, Dec 27, 2026).
- Not per zone. One kind for the whole hull (the user, Dec 27, 2026).
- Not for the enemy (the user, Dec 27, 2026: "no enemy armor kinds"). Enemy units keep their armor facings and the armor-piercing rule.
- Not a shield. The shield projector is a module and unchanged.
- Nothing for the treads, the skirts, the plow, or the trailer (but for what reactive armor catches on its way to the treads).
- Not waiting on new enemies. No doctrine is remade for it and no unit is added for it.

## The balance: where the figures start
What the armor would lose against composite of the same grade (100), by arithmetic on the measure's shares below (each kind's share times its figure; ramming and plowing times 1). It is first order and leaves out what reactive catches, which the measure cannot price: reactive armor loses more armor for it and saves treads and weapons, so it is judged by the repair bill and by who gets home, not by the armor's points.

| Stock Class II, Assault | sector 1: face-hardened | reactive | ablative | sector 3: face-hardened | reactive | ablative |
|---|---|---|---|---|---|---|
| All | 89 | 95 | 97 | 88 | 94 | 97 |
| Combined arms | 89 | 95 | 98 | 87 | 94 | 98 |
| Armored fist | 85 | 98 | 100 | 84 | 98 | 100 |
| Entrenched | 93 | 94 | **89** | 91 | 94 | **90** |
| Mobile raiders | 88 | 95 | 99 | 86 | 95 | 98 |
| Long guns | 93 | **90** | 95 | 93 | **88** | 93 |

- **Each kind is the best armor somewhere on the roster as it stands:** face-hardened against the armored fist, the raiders, and combined arms; ablative against the entrenched (by a point at sector 3, four at sector 1; by far more on a Dreadnought, whose armor loses 42% to heat against them); reactive against the long guns, and in a Breach, a Pursuit, and an Intercept, where blast is 31 to 37%.
- **Face-hardened is still the one to take against an enemy not yet known,** and the best against three doctrines of five. That is the thing his play is to balance. The knobs, in the order I would reach for them: a larger edge for the rare kinds (toward ×0.55 for reactive and ×0.4 for ablative); a smaller one for face-hardened; a price by kind.
- **Outside the armored fist the best and the next best are 1 to 5 points apart,** so being wrong costs little. Whether that is a choice worth making is his to feel.
- **Heat comes in lumps:** fewer than half of the battles against the entrenched put any heat on the armor (38 to 50 in 120), and three quarters of all heat is the laser tower's beam. So ablative pays a lot in some battles and nothing in most, unless the map says which nodes have towers or heat gets a steadier source.

## The build, in small sections, each seen by him before the next
1. **Every enemy weapon's kind as data, and the tally. Built (Dec 27, 2026; FEATURES §6 "Kinds of damage and what the armor took"), waiting on his look.** One field in a weapon's table row (the measure's table of 56 sources is the list), and the armor's loss counted by kind through a battle and shown after it on the sector map's report: `Armor took 88 kinetic, 31 blast, 12 heat, 11 other`. It changes no battle.
2. **The armors. Built (Dec 27, 2026, on his word "orchestrate section 2"; FEATURES §6 "Kinds of armor in a battle", §10 "Kinds of armor"), waiting on his play.** The kind in the sim (the three figures and reactive's catch, in the tuning table, `ARMOR_KIND`), in the depot's stock at its price, in the save (still version 18), behind `?armor=composite|faceHardened|reactive|ablative` and the mission builder, and on a lever in the dev console; the depot's lines for what an armor does; the armor named with its kind everywhere the depot names it and on the title's survivor line. The autopilot's numbers by doctrine for each armor are "What the bench found", below: reported, nothing tuned. **As built, where this chapter left room** (mine, Q105):
   - **What reactive catches:** the rockets of infantry, ski troops, a rocket bunker, and a troop car (whole to the treads); the Monolith's heavy rocket (a quarter to a hardpoint); the missiles of the missile launcher, the barrage tank, and the train's missile car (half to a hardpoint). Not a lobbed shell's quarter (the field battery, the howitzers, the railway gun) nor the weapon tower's autocannon. When the zone's armor runs out part way through the caught share, the rest goes on to the part the hit had chosen.
   - **What a zone could not hold:** when a hit of the armor's kind breaks through a zone, the part inside takes only what the zone did not stop (the zone's last points count for points ÷ the figure), so a kind never sends more inside than composite does.
   - **The depot's draw,** on the armor's own seeded stream, so nothing else in a depot's stock moved for any seed: whether the depot has an armor (the chance it had), then which of the four, then its grade by the sector's odds among the grades that armor may be offered at. So a stock hull still finds an armor in 19.3% of depots, a quarter of them plain (93 plain, 91 face-hardened, 100 reactive, 101 ablative of 385), and a kind is as often Gen 1 as the odds make it (sector 1: 10.6% of depots a Gen 1 kind, 8.7% Gen 2; sector 5: 3.2%, 7.0%, and 9.1% Gen 3). A hull already at Gen 3 finds an armor in 14.6% of depots past sector 1 (a kind at its own grade), where it found none, and so does a Gen 2 hull in sector 1.
   - **An old armor of a kind sells back its 80** with its grade's price and its Plate.
   - **Not built, though "Told plainly" above asks for it:** the HUD and the battle's schematic do not name the armor (neither names it today), and the sector map's depot preview does not list an armor for sale. The kind is named at the depot and on the title's survivor line only; in a battle the plates show it (section 3).
   - **For his ruling:** a change of kind at the same grade arrives whole, so at Gen 1 it is a cheaper way to buy all the armor back than the repair (80 against 200 for an empty Class II; at Gen 2, 240 against 248; at Gen 3 the repair is cheaper, 295 against 360).
3. **The look. Built (Dec 27, 2026, on his word "orchestrate section 3"; FEATURES §14 "Kinds of armor on the plates", §6 "A hit the armor bore flashes duller", §10 "Kinds of armor in the depot's profile"), waiting on his look.** Drawing only: no battle plays differently. **As built** (mine, Q105):
   - **The plates:** on all six hulls the front-left, front-right, and rear plates (and the Lance's flank plates) are drawn in the fitted armor's look, under the light at every quality. Composite is as it was, every picture. Face-hardened is one plain slab of blued steel, blue-black and cold against the hull's grey, with a light line where the slab meets the hull. Reactive is a grid of drab bricks with dark gaps (3 by 2 pixels; 2 by 2 on the Lance and the Strider). Ablative is a pale bone coat with soot trailing aft from its leading edges and a few pits. No plate's outline changes.
   - **Their wear:** reactive loses bricks to dark sockets; ablative chars from the front back until the pale is gone; face-hardened is gouged to bright bare steel and scorched to bronze. A lost plate is a lost plate on every kind.
   - **The flanks take the look too** (the user, Dec 27, 2026, on seeing the sheets of the plates alone: "the armor color should show on the tread pods, legs, flanks and skirts too"). As first built the side zones, which are drawn on the running gear, kept their look on every kind. Now everything that stands for a side zone is dressed: the tread pods' skirts on the Class II, the Carrier, the Dreadnought, and the Lance, outboard pods included, in the kind's full surface; the Strider's flank rows, and its legs' thighs in the kind's colour alone; the Skimmer's flank rows and the proud fingers of its skirt. Track links, knees, feet, and the skirt's rubber stay their own, so a tread still reads as a tread. The side wear is the kind's.
   - **The duller flash:** a hit of the armor's own kind (kinetic on face-hardened, blast on reactive, what it catches of a rocket or a missile included, heat on ablative) that lands on a zone with armor left flashes half as bright (`HIT_FLASH.dull`, the tuning table) for the same time: the struck plate goes half way to white, and the zone's part on the HUD's schematic goes grey where it went white. Lightning on ablative flashes the whole hull dull when the zone it struck had armor. Every other hit, every hit on composite, and a hit on a zone with no armor flash as before; sparks, shake, and sound are every hit's.
   - **The depot's profile** shows the fitted kind on its near-side plates in the display's own tones. The plates there are two or three pixels thick, so it shows little, and face-hardened least.
   - **Still not built:** the armor named on the HUD, the battle's schematic, or the map's depot preview ("Told plainly", above).

## What the bench found (Dec 27, 2026)
The armors as built, on the autopilot: `npm run bench -- --armor all`, a stock Class II, every doctrine's Assault at a sector-1 threat (7.4) and a sector-3 threat (11.1), 20 battles a doctrine and sector, the same seeds for every armor (800 battles; about 5 minutes). Means a battle: armor points lost, integrity the parts lost (treads included), the whole repair bill in salvage over the hulls that came out alive, and battles won. A battle goes its own way from the first hit an armor changes, so the armors share seeds and not hits, and at 20 battles a line a battle or two in the wins is noise. Nothing was tuned to any of it.

| Sector, doctrine | composite | face-hardened | reactive | ablative |
|---|---|---|---|---|
| 1 Combined arms | 105, 58, 121, 19 | 87, 39, 128, 20 | 98, 54, 116, 19 | 105, 58, 122, 19 |
| 1 Armored fist | 173, 98, 196, 18 | 152, 76, 178, 19 | 169, 90, 181, 18 | 172, 94, 188, 18 |
| 1 Entrenched | 82, 74, 109, 18 | 72, 58, 116, 19 | 81, 54, 106, 19 | 74, 71, 98, 18 |
| 1 Mobile raiders | 95, 32, 123, 20 | 83, 31, 114, 20 | 95, 30, 117, 20 | 98, 49, 105, 19 |
| 1 Long guns | 84, 42, 143, 20 | 80, 42, 140, 20 | 76, 40, 136, 20 | 82, 36, 133, 20 |
| 3 Combined arms | 175, 123, 180, 17 | 159, 110, 166, 17 | 165, 71, 188, 19 | 170, 122, 173, 17 |
| 3 Armored fist | 294, 268, 346, 12 | 256, 228, 303, 14 | 294, 275, 351, 12 | 292, 265, 334, 12 |
| 3 Entrenched | 132, 102, 162, 18 | 128, 100, 158, 18 | 133, 85, 141, 18 | 114, 80, 163, 19 |
| 3 Mobile raiders | 163, 50, 189, 20 | 140, 50, 176, 20 | 159, 55, 154, 19 | 157, 46, 179, 20 |
| 3 Long guns | 157, 88, 211, 19 | 148, 73, 226, 20 | 133, 51, 188, 20 | 133, 63, 203, 20 |
| 1 All (of 100) | 108, 61, 138, 95 | 95, 49, 135, 98 | 104, 53, 131, 96 | 106, 62, 129, 94 |
| 3 All (of 100) | 184, 126, 208, 86 | 166, 112, 202, 89 | 177, 107, 194, 88 | 173, 115, 201, 88 |

*Each cell: armor lost, parts lost, bill, won of 20.*

- **The armor's points went as the arithmetic said.** Against composite's 100, over every doctrine: face-hardened 88 at sector 1 and 90 at sector 3 (the arithmetic said 89 and 88), reactive 96 and 96 (95, 94), ablative 98 and 94 (97, 97).
- **Each kind has its home, and face-hardened has the most of them.** It lost the least armor against combined arms, the armored fist, and the raiders in both sectors, and it won the most battles overall (98 and 89 of 100 against composite's 95 and 86). Ablative lost the least against the entrenched at sector 3 (114 against face-hardened's 128; at sector 1 they are level, 74 and 72). Reactive lost the least against the long guns at sector 1 (76 against 80), level with ablative at sector 3 (133 each).
- **Reactive shows in the parts, not the armor,** as the chapter said it would: it caught 6 points a battle at sector 1 and 10 at sector 3 (14 and 12 against the entrenched), and at sector 3 the parts lost 71 against composite's 123 against combined arms, 51 against 88 against the long guns, and 85 against 102 against the entrenched.
- **By the repair bill the four are close:** 138, 135, 131, 129 at sector 1 and 208, 202, 194, 201 at sector 3. No kind is a mistake to carry and none is worth much salvage over composite on the autopilot, outside its home.
- **So the thing his play is to balance stands as the chapter left it:** face-hardened is the armor to take against an enemy not yet known, and the other two pay only where the map says their doctrine is ahead.

## What the measure found (Dec 27, 2026)
On his word, "orchestrate the measure for armor kinds". The whole of it is [playtests/armor-kinds-measure.md](../playtests/armor-kinds-measure.md): a stock Class II on the autopilot, 600 Assault battles at a sector-1 threat and 600 at a sector-3 threat, every doctrine against every biome, on the game as committed before trenches were dug by posts. The tally is exact: what was counted by kind adds up to what the armor lost.

- **Kinetic is most of it nearly everywhere.** Of what the armor loses: 57% kinetic, 14% blast, 6% heat, and 23% that no armor changes (ramming and plowing) at sector 1; 62, 16, 7, and 15 at sector 3.
- **By doctrine:** the armored fist is 75 to 80% kinetic. The long guns are a third kinetic and a third blast. The entrenched are the only doctrine with every kind above 15% (34 kinetic, 17 blast, 22 heat). Biomes differ little.
- **Heat is the laser tower.** Three quarters of all heat is its beam, a fifth is lightning, and the Scorcher's flame is 5 to 6%. Most battles have no heat on the armor at all (1 to 4 in 120 against the armored fist, 38 to 50 against the entrenched).
- **So under the first draft's ring one armor was nearly always right.** By its figures (×0.65 against its kind, ×1.25 against the next) face-hardened is the best armor in 18 of 20 lines (it loses 82 to 84% of what composite does overall, 74% against the armored fist). Reactive is best only against the long guns (91 to 93%) and in a Pursuit or an Intercept. Ablative is worse than composite on nearly every line of the Class II (101 to 121%).
- **For ablative to be the best armor against a doctrine under the ring** that doctrine's heat would have to be two to three and a half times what it is: 29 to 43% of what the armor loses.
- **The infantry's rockets never touch the armor,** so no armor does anything against the entrenched's main arm but reactive, by what it catches.

## What was drafted and dropped (Dec 27, 2026)
- **The ring:** each special armor ×0.65 against its kind and ×1.25 against the next, composite ×1 as a fourth choice, all at one price. By the measure face-hardened was best on 18 of 20 lines and ablative worse than composite on nearly every one, because its weakness was kinetic, which is a third of the damage even against the long guns. His bonus with no weakness replaced it.
- **A kind for each doctrine:** the raiders made the heat doctrine by lasers on a share of their hovercraft and gun trucks, the long guns weighted further to blast. Under the ring about 40% of the raiders' gun damage would have had to become heat for ablative to be the best armor against them. Not needed once no armor has a weakness, and not built.
- **A flame team on foot for the entrenched,** fighting from cover and from a trench: no longer something the armors wait on. Kept as an idea for a steadier source of heat, if his play finds ablative too much of a gamble.
- **His "we'll need to expand sources or more evenly distribute"** stands as the thing to come back to if play says so: by the arithmetic above each kind has a home without it.
