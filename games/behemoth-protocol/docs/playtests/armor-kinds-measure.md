# Kinds of armor: the measure (Dec 27, 2026)

What share of the damage the hull's armor takes is kinetic, blast, and heat today, measured before kinds of armor are built (SPEC §5.7 "Before it is built", §16 Q105). The user, Dec 27: "let's spec different kinds of armor that optimize against different kinds of damage"; then "we'll need to expand sources or more evenly distribute"; then "orchestrate the measure for armor kinds". **As measured, nothing recommended:** the proposal for more sources or a more even spread is the director's to write from it.

## How it was measured
- **The game as committed at 125e270**, taken out with a read-only `git archive` into the notes folder, so the builds at work in the tree that hour (trenches, section 2; the armor's grade) changed no battle mid-run. A first run on the live tree was stopped by one of them half way through an edit, which is why.
- **Loaded in Node** with `loadGame` from `packages/tools`, no browser. One stand-in, outside the repo: inside `src/sim`, `./behemoth` is a wrapper that calls the real module's five ways of damaging the hull from another file (`applyHit`, `soak`, `damageArmor`, `damageComponent`, `damageTreads`) with the same arguments and notes, for each call, what the armor lost on each zone and what went past it to parts. A call is named by the functions on the stack that made it, a round by the projectile at the point it struck (its weapon, and the unit that fired it, the nearest one carrying that weapon when the round was put in the world), and a blast by what put it in the world's list of blasts. Nothing in the sim is changed.
- **The battles:** a stock Class II (its starting loadout) on the autopilot at its standard style, on the real battlefield (324 wide, 21 rows), each battle to extraction, destruction, or 300 s. Approaches drawn evenly as the sector map draws them, conditions by the game's own odds for the biome (thunderstorms included), no rivers. **Two strengths:** a normal battle's threat at the median of its sector on Normal (from 60 runs' maps): sector 1, 8 x 0.925 = 7.4; sector 3, 12 x 0.925 = 11.1.
- **Assault:** every doctrine against every biome, 24 seeds a cell, at both strengths: 600 battles a strength, 120 a doctrine and 120 a biome. Made 09:50 (sector 1) and 09:55 (sector 3) UTC. **Breach, Chase, Pursuit, Intercept (the armored train), and the Dreadnought's Assault:** sector 1's threat, 4 seeds a cell, 100 battles each, 20 a doctrine. Made 10:00 to 10:03 UTC.
- **How steady:** the seeds split in two halves (even and odd). The Assault's whole line moves 1 to 2 points between halves; a doctrine's or a biome's line (120 battles) up to 9 points, most from heat, which comes in lumps (a laser tower's rake is 40 points). A doctrine x biome cell (24 battles) and the other modes' doctrine lines (20) are rough: the Dreadnought's biome lines move up to 28 points.
- **The tally is whole.** Over every battle the armor tallied by source equals the armor the hull lost (60,081 and 52,314 points over the two Assault strengths, 0 battles and 0 steps off), and no call went unnamed. Sixteen battles (all five doctrines, four modes, at threats 7.4 and 16.7) are set out one by one in `check.txt`. The one estimate: when the hull's magazine cooks off inside a hit (10 battles in 600 at sector 1, 25 at sector 3), the armor that call took is split between the hit and the cook-off by the cook-off's own figures.
- **Where:** `~/.claude/projects/-Users-todd-Projects-html-games/behemoth-armor-kinds/out/`: `armor-kinds.mjs` (the harness; its head says how it sees a hit), `tap.mjs` (the stand-in), `kinds.mjs` (the kinds table as data), `snap.sh` (the snapshot), and the tables `kinds-table.txt`, `assault.txt`, `modes.txt`, `check.txt`.

## The kinds table, short
56 sources, found by the one place the armor goes down (`damageArmor`) and every call that reaches it or goes past it, grepped and read; every weapon an enemy's row or turret names was walked from the enemies' table and every one has a row (point defense left out, as it never shoots the hull). 14 kinetic, 30 blast, 5 heat, 7 none. The whole table, with who deals each, where it lands, and the zones it can strike, is `kinds-table.txt`.
- **Kinetic:** every tank gun, the fortress gun (and the train's gun cars), the hedge gun, the siege cannons, every autocannon and truck gun, the hovercraft's gun, the walker's cannons, the regiment's rifles.
- **Blast:** every missile (half of each goes past the armor to a hardpoint), the jump troops', trapdoor team's, and train's rockets, every lobbed shell (a quarter of each to a hardpoint), the railway gun, the Monolith's volleys and rocket, mines, fuel tanks, filling stations and derricks going up, the bomb truck, a sapper's charge on the ground, a Scorcher's wreck, the train's blasts, the hull's own trailer going up. The infantry squad's, ski troops', rocket bunker's, and troop car's rockets are blast but put **nothing on the armor**: all of each goes to the treads.
- **Heat:** the heavy laser tower, the Scorcher's flamethrower, the train engine's flamethrowers, lightning (weather, on a zone picked at random), and a plasma pool under the hull (treads only; the hull's own plasma thrower's or a train wreck's leak).
- **None:** ramming, plowing, and scraping; a train running into the hull; the Monolith's grind and its going over a stopped hull; the hull's own cook-off; deep water and a bridge or ice giving way.
- **No source strikes a top zone:** there is none. Lightning reports the top and lands on one of the five zones; a lobbed shell strikes the zone facing the way it flew. Measured at sector 1, the heavy tank's gun and the laser tower land mostly on the two front zones (78% and 86%), the light tank's all round, the hedge gun, batteries, and train howitzers mostly on the flanks, the hovercraft largely on the rear and flanks.
- **Judged (9):** the siege and twin siege cannons as kinetic (a blast of 8 that the hull never takes: on the hull a round does its whole damage, its burst only catches drones); the guided missile as blast (a shaped charge could be read as heat); the railway gun as blast; fuel tanks, filling stations, derricks, a Scorcher's wreck, and the train's fire blasts as blast (they throw fire, but fire on the ground never hurts the hull; what reaches it is the blast).
- **Against §5.7's "From" column.** Named but not in the game: enemy lasers other than the tower (the walker's laser is point defense), enemy plasma, arcs, a boat's depth charge (the boats carry a truck gun and a tank gun), a burning wood or building the hull drives through (fire on the ground never hurts it). Named under another kind: the railway gun's shell (kinetic there, a bursting lobbed shell in the code). In the game but not named: the weapon tower's, APC's, hedgehog's, and train's autocannon, the gun truck's, hovercraft's, and walker's guns; the jump troops', trapdoor team's, and train's rockets and missiles; the train engine's flamethrowers; the Monolith's guns; fuel tanks, filling stations, derricks; a city railway gun's magazine.

## The shares: Assault, stock Class II
Armor points lost a battle, and each kind's share of them; then what went past the armor to parts, a battle.

| | sector 1: armor | kinetic | blast | heat | none | past | sector 3: armor | kinetic | blast | heat | none | past |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| All | 100 | 57% | 14% | 6% | 23% | 56 | 170 | 62% | 16% | 7% | 15% | 129 |
| Combined arms | 97 | 56% | 15% | 4% | 25% | 57 | 158 | 63% | 16% | 5% | 16% | 98 |
| Armored fist | 166 | 75% | 6% | 0% | 18% | 90 | 293 | 80% | 7% | 0% | 12% | 312 |
| Entrenched | 82 | 34% | 17% | 22% | 27% | 59 | 119 | 43% | 18% | 20% | 19% | 73 |
| Mobile raiders | 84 | 61% | 13% | 2% | 23% | 36 | 149 | 68% | 13% | 5% | 14% | 76 |
| Long guns | 72 | 34% | 29% | 11% | 26% | 40 | 131 | 33% | 35% | 14% | 17% | 84 |
| Temperate | 101 | 60% | 11% | 8% | 20% | 52 | 168 | 68% | 10% | 8% | 13% | 114 |
| Arctic | 100 | 53% | 17% | 6% | 24% | 65 | 158 | 63% | 15% | 8% | 14% | 120 |
| Industrial | 95 | 49% | 21% | 6% | 23% | 58 | 168 | 53% | 25% | 8% | 14% | 128 |
| Desert | 101 | 61% | 14% | 5% | 20% | 53 | 172 | 65% | 16% | 5% | 14% | 125 |
| Blasted wasteland | 104 | 59% | 7% | 6% | 28% | 54 | 185 | 62% | 13% | 7% | 18% | 185 |

- **What went past the armor** at sector 1 was mostly ramming's tread strain (37%), the infantry's rockets on the treads (15%), and the missiles' half on a hardpoint (7%). At sector 3 kinetic fire going through zones already gone grows large (43 a battle, 174 against the armored fist).
- **The other modes and the Dreadnought** (sector 1's threat, 100 battles each):

| | armor | kinetic | blast | heat | none | past |
|---|---|---|---|---|---|---|
| Breach, Class II | 185 | 51% | 31% | 9% | 10% | 107 |
| Chase, Class II | 130 | 74% | 9% | 0% | 17% | 62 |
| Pursuit, Class II | 185 | 42% | 31% | 4% | 23% | 232 |
| Intercept, Class II | 328 | 56% | 37% | 1% | 5% | 437 |
| Assault, Dreadnought | 141 | 35% | 20% | 17% | 28% | 138 |

Breach's blast is the howitzer pits' (41%) and the field batteries' (33%); Pursuit's is the Monolith's; Intercept's is the railway gun's (69% of its blast). The Dreadnought takes far more heat than the Class II: against the entrenched 42% of its armor's loss (in 12 of 20 battles) and against long guns 31%, nearly all the laser tower's; its battles are half again as long (154 s against 102), which likely gives the towers more rakes. Twenty battles a line.

## The sources
- **Kinetic** (Assault, sector 3): the heavy tank 32% of it (20% of all the armor's loss), the light tank 24% (15%), the hovercraft 8%, a city's parked gun cars 6%, the siege tank 5%. At sector 1 a city's parked gun cars are third (9%).
- **Blast** (sector 3): the missile launcher 29% of it (5% of all), the field battery 19%, a city's railway gun 11%, the heavy weapons team's missile 9%, the bomb truck 13% (against the hull and beside it), the jump troops 5%, the train's howitzer cars on a city's lines 5%. At sector 1 the city's railway gun is first (20%), the launcher and battery beside it.
- **Heat** (both strengths): the laser tower about three quarters (77% and 74%; 5% of all the armor's loss), lightning about a fifth (19% and 20%), the Scorcher's flame 5% to 6%. **Heat is 6% to 7% of the armor's loss overall, and two sources are nearly all of it.**
- **None:** ramming and plowing at the front is 97% of it at sector 1 and 22% of all the armor's loss, falling to 14% at sector 3. No armor changes it, and it is a larger share than heat in every Assault line but the entrenched at sector 3.
- **Battles with any heat on the armor,** out of 120: at sector 1 combined arms 12, armored fist 1, entrenched 38, raiders 30, long guns 19; at sector 3 26, 4, 50, 58, 41. The raiders' heat is the Scorcher's flame and lightning, many battles with a little each; the entrenched's and long guns' is the laser tower, fewer battles with a lot.

## What each armor would have lost
Each armor's loss against composite's, by arithmetic on the same hits (each kind times its figure in §5.7's table; none times 1). It is first order: a zone that lasts longer under a better armor would have taken more of the hits that went through it, and one that breaks sooner fewer.

| Assault | sector 1: face-hardened | reactive | ablative | best | sector 3: face-hardened | reactive | ablative | best |
|---|---|---|---|---|---|---|---|---|
| All | 84% | 97% | 112% | face-hardened | 82% | 96% | 113% | face-hardened |
| Combined arms | 84% | 96% | 113% | face-hardened | 82% | 96% | 114% | face-hardened |
| Armored fist | 75% | 98% | 119% | face-hardened | 74% | 98% | 120% | face-hardened |
| Entrenched | 92% | 99% | 101% | face-hardened | 89% | 99% | 104% | face-hardened |
| Mobile raiders | 82% | 96% | 115% | face-hardened | 80% | 97% | 115% | face-hardened |
| Long guns | 95% | 93% | 105% | reactive | 97% | 91% | 103% | reactive |

Every biome's line is face-hardened at both strengths (79% to 88%). In the other modes: Breach face-hardened (90%, reactive 91%), Chase face-hardened (76%), Pursuit reactive (90%), Intercept reactive (87%), the Dreadnought's Assault face-hardened overall (93%) but **ablative against the entrenched (89%) and long guns (93%)**.
- **Is one armor best nearly everywhere?** Yes: face-hardened in 18 of the 20 Assault lines, and beats composite in every line measured but the Dreadnought against long guns (102%).
- **Is any armor never best?** On the Class II's lines, ablative: its loss is 101% to 121% of composite's in every one, its nearest the entrenched (101% at sector 1). Its best cases are one Class II cell (the entrenched in industrial at sector 3, 96%, on 24 battles) and the Dreadnought's two lines, on 20 battles each.
- **Each one's best case:** face-hardened against the armored fist (74% at sector 3; 71% to 73% in its temperate, arctic, desert, and wasteland cells); reactive against the long guns (91% at sector 3; 85% in the Intercept and 86% in Breach against long guns); ablative against the entrenched with the Dreadnought (89%).

## What would even it out (findings)
- **The ring puts ablative's weakness on the kind there is most of.** For ablative to beat face-hardened, heat has to be more than about 1.7 times kinetic less 0.7 times blast; to beat composite, more than 0.7 times kinetic (and it has to beat reactive too, which is seldom the harder test). Kinetic is the largest kind in every Assault line but the long guns at sector 3. Face-hardened loses to composite only when blast is more than 1.4 times kinetic, which no line comes near.
- **Heat a doctrine would need to field** (armor points a battle, kinetic and blast as they are) for ablative to be the best armor: at sector 1, long guns 27 (has 8), entrenched 38 (has 18), combined arms 83 (has 4), raiders 80 (has 2), armored fist 208 (has 0.5); at sector 3, 45, 72, 151, 159, 389. That is heat at 29% to 30% of the armor's loss against the long guns and 37% to 43% against the entrenched, two to three and a half times what each takes now.
- **Nearest to a kind of their own:** the long guns are nearest to blast (35% at sector 3, with kinetic 33%) and the only doctrine where reactive is best; the entrenched nearest to heat (20% to 22%) and the only doctrine with all three kinds above 15% (34/17/22 at sector 1, 43/18/20 at sector 3); the armored fist is kinetic (75% to 80%). Among biomes, industrial has the most blast (21% to 25%) and no biome stands out for heat (5% to 8%). The cells nearest a kind of their own: the entrenched in industrial at sector 3 (23/29/27/21, where ablative comes out best at 96%) and in the wasteland at sector 1 (heat 32%); the long guns in the arctic, industrial, desert, and wasteland, where reactive is best.
- **Existing weapons that could be read as another kind,** worked on the same hits: every missile as heat moves the long guns from 33/35/14 to 33/18/32 at sector 3 and makes face-hardened best against them (93%), and moves the entrenched heat from 20% to 25%; ablative is still best nowhere. The guided missile alone as heat moves heat 2 to 4 points. The siege cannons as blast take the armored fist's kinetic from 80% to 68% (face-hardened still 81%). Reading the railway gun as kinetic, as §5.7 does, adds kinetic. Fuel and a Scorcher's wreck as heat move heat 1 point or less; every rocket as heat moves it 1 to 4 points (the jump troops' and trapdoor team's: the infantry's rockets go to the treads, not the armor).
- **Damage a kind of armor would not touch as built:** ramming and plowing (14% to 23% of the armor's loss), and everything that goes past the armor, of which the infantry's rockets on the treads (8 to 13 a battle) and the missiles' half on a hardpoint are the largest blast. Q105 asks whether reactive should cut those.

## How the autopilot bends it
- It rams and plows what is on its line, so ramming is a fifth of the armor's loss; a player who steered round more would see every kind's share grow by as much.
- It prices a laser tower's marked lane and a marked artillery zone into its line and steers out of them, so the tower's heat and the batteries' blast are what a driver who avoids them takes.
- It shoots a mode's targets, then the most dangerous and nearest, so the tanks in front die early and the launchers, batteries, and towers at range live longer than the tanks; and it ends an Assault fast (102 s on average, 96% extracted at sector 1), which gives fire from range less time.
- The stock Class II is destroyed in 61 of 100 Pursuits and 65 of 100 Intercepts at sector 1's threat, so those lines are of hulls that took much of their damage after zones were gone.

## What to doubt
- **The arithmetic is first order** (above). Against the armored fist at sector 3, 174 points a battle of kinetic went through zones already gone: face-hardened would have kept the zones longer, so its real advantage there is larger than 74% says, and ablative's real cost larger than 120%.
- **Who fired a round** is the nearest unit carrying its weapon when the round appears, which can misname a shared weapon (the truck gun is carried by gun trucks, patrol boats, and hedgehogs) when two carriers stand close. The kind is never in doubt: it comes from the weapon.
- **The cook-off split** is estimated from its own figures when it happens inside a hit (35 cook-offs in 1,200 Assault battles; 1% to 5% of "none").
- **Rivers are left out** and approaches are drawn evenly; a run's real battle draws more combined arms (the opening and every objective) than this grid does.
- **The Dreadnought's heat and its two ablative lines** stand on 20 battles each, its halves moving up to 20 points in a doctrine line; worth a larger run before anything is built on them.
