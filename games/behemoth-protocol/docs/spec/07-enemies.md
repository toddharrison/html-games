# 7. Enemies

Part of the design spec; the index is [SPEC.md](../SPEC.md).

All enemies are small next to the Behemoth. Variety comes from **role**, so the player has to prioritize targets.

| Unit | Role | Behavior | Threat to |
|---|---|---|---|
| Infantry squad | Swarm / anti-armor | Spreads out, hides in forests and buildings, fires short-range rockets at the treads | Treads |
| Heavy weapons team | Long-range anti-armor | Two soldiers and a guided missile on a tripod (user request, Nov 2026). Digs into cover well off the path, out-ranges the squads, and **locks on** before firing: a designator on the hull for about 2 s. Breaking line of sight or hitting the team breaks the lock | Armor |
| Light tank | Skirmisher | Circles and harasses, fast | Flank/rear armor |
| Heavy tank | Line unit | Slow, frontal assault, high armor | Front armor |
| Missile launcher | Glass cannon | Long range, volleys | Hardpoints |
| Hovercraft | Raider | Very fast, crosses water, hit-and-run from the rear | Rear armor, trailer |
| Artillery | Area denial | Stays at the edge; telegraphs a target zone, then shells it | Everything in the zone |
| Engineers | Support | Lay mines, repair units, **blow bridges** | Treads |
| Command post | Force multiplier | Static; buffs nearby units. Destroying it makes them panic. | — |
| Gun emplacement / bunker | Fortification | Static, armored, sits in walls | Front armor |
| Weapon tower | Fortification | Static; tall, so its bursts plunge onto the deck | Hardpoints |
| Armored hauler | Convoy | Unarmed; flees up the field in a column (Chase targets) | — |
| Mine layer | Convoy | Unarmed; drops mines in plain sight behind the convoy, on the line the Behemoth is driving | Treads |
| Gun truck | Convoy | Small, quick wheeled truck at the convoy's tail; a twin gun laid back over the tailgate fires at the hull chasing it | Front armor |
| Sniper team | Precision | Hides at long range; targets sensors and weapon barrels | Sensors, hardpoints |
| Sappers | Boarders / demolition | A team on foot with one heavy charge (§7.5). If the hull is slow enough they climb aboard, set the charge against a component, and jump clear; if it is too fast they lay the charge in its path and fire it as it passes | A component of their choosing; otherwise the treads |
| Anti-tank gun (towed) | Ambush | Dug in, camouflaged; high-velocity shots at the flanks. Temperate's **hedge gun** (§7.4) | Flank armor |
| Ski troops | Fast infantry | Arctic biome unit (§7.4): sweep round the hull on skis, stop to fire rockets | Treads |
| Bomb truck | Suicide vehicle | Industrial biome unit (§7.4): drives at the hull and blows on contact | Whatever it hits |
| Trapdoor team | Ambush | Desert biome unit (§7.4): pops out of a lidded hole to fire, can't be shot while it's shut | Flank and rear armor |
| Rocket artillery | Saturation | Fires ripple salvos over a wide zone | Everything in the zone |
| Mobile radar | Spotter / jammer | An unarmed truck with a turning dish (§7.8). While it holds a track on the hull, the guns it serves shoot straighter; its jammer turns tracking missiles away from itself and its neighbours, as the convoy's hauler does; kill it first | — (what it serves) |
| EW / jammer truck | Disruption | Slows power regen nearby (its missile jamming is the mobile radar's since Dec 15, 2026, §7.8) | Power |
| Shield generator | Support | Projects a dome over nearby units | — |
| Tank destroyer | Heavy hitter | Low, heavily armored front, one big gun | Front armor, hardpoints |
| Mine-laying hovercraft | Area denial | Strews mines along your path | Treads |
| Supply truck | Logistics | Destroy them to slow the reinforcement clock | — |
| Gunboat | River / coast | Patrols water; you can't reach it with ram or crush | Flank armor |
| Armored train | Mini-boss | Runs on rail lines; a chain of destructible cars (see §7.3) | Everything |
| Spider walker | Assault | Climbs ridges and rubble that block other vehicles. Wasteland biome unit (§7.4) | Rear armor, trailer |
| Siege tank | Mini-boss | Superheavy; slow; **two turrets** (a huge cannon and a second gun, each tracking its own target; user's call, Nov 2026) | Front armor |
| Twin siege tank | Mini-boss | The siege tank's hull with **one turret carrying two siege cannons** and no second turret (user's call, Dec 18, 2026): the pair fires one barrel after the other at one target, then a long reload. Nothing guards its rear deck | Front armor |
| Barrage tank | Mini-boss | The siege tank's hull with **a multi-missile launch pod in place of the main turret** (user's call, Dec 18, 2026): a rippled salvo of guided missiles from long range; it keeps the siege tank's second turret. The pod can't engage up close | Hardpoints |
| Jump troops | Fast armored infantry | A pair in powered armor with jump jets (§7.7). They keep pace with the hull in leaps and fire rockets from the ground between them; in the air only point defense and hunter drones can hit them | Flank and rear armor |
| Attack helicopter | Air | Fast strafing runs; only PD, flak, and AP can hit it | Hardpoints |
| *Stretch:* Bomber | Air | High-altitude bombing runs along a telegraphed line | Everything in the line |
| *Stretch:* Drone swarm | Air | Many tiny units; tesla and flak are good against them | Sensors |

*Implemented by M3:* the four M1 units; the **hovercraft** (hover mobility: skims deep water and ice that stop tracked vehicles, never needs a ford, otherwise goes where tracks go; fast and fragile; since Dec 6, 2026 it **dodges** the hull's fire (§4.4 Chase has the numbers); since the AI review's phase 4 (Nov 2026) a **raider**: it waits wide on a flank, on deep water when there's some near, makes a pass across the rear quarter firing at a drone, the trailer, or the rear armor, breaks out on the far side, and goes again); and the battle modes' units (§4.4): **gun emplacement**, **weapon tower**, **rocket bunker**, and since Dec 15, 2026 the **howitzer pit** (Breach fortress guns; the pit lobs onto a marked zone, §4.4) and the **armored hauler**, **mine layer**, and **gun truck** (the Chase convoy; the gun truck since Dec 6, 2026). Also the **field battery** (placed artillery, user request, Nov 2026; see §15 "Field artillery (M3)"): a fixed position dug in near a side of the field that lays a four-round volley on a **target zone** where the Behemoth will be if it holds its course; the zone is marked on the ground the moment the shells go up, about 2.4 s before the first lands, so a change of speed or course gets clear, and driving straight at the battery gets under its minimum range. And the **siege tank** (the superheavy dual-turret tank, user request, Nov 2026; see §15 "Siege tank (M3)"): a slow mini-boss that holds the line ahead with a huge main gun and a rear-deck autocannon that picks its own target, too big to crush (a ram hurts it and shoves it aside). And the **heavy weapons team** (user request, Nov 2026; see §15 "Feedback batch (Nov 22, 2026)"): troops in cover with twice a squad's range and a long, visible lock-on. And the first three **biome units** (§7.4): temperate's **hedge gun**, a hidden AT gun in the hedgerows that fires into the flank as the hull goes by; industrial's **bomb truck**, which strobes as it charges and blows up on the hull or wherever it's shot; arctic's **ski troops**, weaving skiers the automatic weapons can't track; the desert's **trapdoor team**, which pops out of a lidded hole to fire and can't be touched with the lid down; and the wasteland's **spider walker**, which strides over the rubble and works round behind to hunt the rear armor and the trailer.

**Fairness rules** (every enemy, every view):
- **No fire from off-screen.** A unit must be inside the visible frame to open fire. Leaving the frame mid-aim cancels the shot. Off-screen units show as edge arrows (§10).
- **Telegraphed shots.** Before each shot a unit visibly lines up (a muzzle glint for direct fire, for M0 about 0.45 s). Big attacks get longer, louder telegraphs (artillery zones, missile locks).
- **Rear attackers stay in view.** Units attacking from behind hold position well inside the frame, not at its edge.

**Facing armor.** Enemy vehicles are tougher from the front than from behind, as in nearly every tank game, so steering and turret aim pay off on the attack too. Each vehicle has a damage multiplier per arc (front / flank / rear), worked out from the direction the round arrives from relative to the hull's heading (front and rear within 45° of the hull's axis). A vehicle falling back from the Behemoth backs up with its front toward it, up to its own reverse speed; a faster retreat turns tail and shows its rear. Line units (heavy tanks) back up at full speed; light tanks circle too fast to reverse, so they show their tails while orbiting ahead. *Provisional:* front ×0.75, flank ×1, rear ×1.5 for most vehicles. The tank destroyer's front is much harder (around ×0.4) and its rear soft, and fixed emplacements are armored on the front only. Infantry have no facing. Splash damage counts as a flank hit, and top hits (lobbed shells, bombs) as a rear hit. A rear or flank hit gets a distinct spark and sound so players learn it. Enemy Behemoths and train cars use their full component model instead (§7.1, §7.3).

Encounters use a **threat budget**, shaped by the node's approach, biome, and the defenders' **doctrine** (§7.2). Defender makeup on the map comes from the same data, so the intel is accurate. *M3 (implemented, `sim/encounter.ts`):* each battle node has a **threat** (its strength on the map). **Defenders** are placed by distance: posts along the strip (every 550–850 units, ~7 a battle), each a group worth about half to two-thirds of the threat, met as the camera reaches it (troops already dug into cover, vehicles just beyond the top of the screen). **Reinforcements** come by time on the **alert clock**: the first wave at 30 s, then every 28 s, 1.5 s sooner each wave down to 15 s, each worth 0.3 × threat plus 0.4 more per wave. A wave's units roll in one at a time (troops dropped into cover ahead, vehicles from ahead, behind, or across a field edge; heavy tanks and launchers never from behind), held back while the field already holds 1.75 × threat. Each unit costs its own threat (light tank 1, infantry 1, missile launcher 1.5, heavy tank 2). The mix is the doctrine's, shaded by the ground: troops are commoner in forests, towns, and factory districts and rarer on open plains, snow, and sand; launchers favor plains and passes. Numbers are provisional.

## 7.2 Doctrines and elite variants
- **Doctrines** weight which units a defending force fields, so the same roster produces very different fights:

| Doctrine | Favors |
|---|---|
| Armored fist | Heavy tanks, tank destroyers, siege tanks |
| Entrenched | Infantry, AT guns, bunkers, minefields, trenches |
| Mobile raiders | Hovercraft, light tanks, helicopters |
| Long guns | Artillery, rocket artillery, radar, snipers |
| Electronic warfare | Jammers, shield generators, drones |
| Combined arms | A balanced mix; usually defends objectives |

- *M3 first pass (implemented, `content/doctrines.ts`):* combined arms, armored fist, entrenched, mobile raiders, and long guns, each a weighted mix of the four M1 units (heavy tanks; infantry; light tanks; missile launchers) plus hovercraft for the raiders (a river crossing doubles their odds again), field batteries for the long guns (a few for entrenched and combined arms), and siege tanks for the armored fist (rarely, combined arms), and the map's defender intel names it. Objectives and the opening battle are combined arms. A doctrine also **splits its force** between posts and alert waves (§7): entrenched holds bigger posts but reinforces at half strength; raiders hold smaller posts and send bigger waves. Later units join the mixes as they arrive; doctrines don't shape terrain yet (entrenched could bring more minefields and fortified lines).
- **Elite variants** roll on units more often in later sectors and at higher Protocol levels: *veteran* (accurate), *armored*, *shielded*, *camouflaged*, *volatile* (explodes on death), *commander* (buffs nearby units). They get a visual marker such as a colored outline or pennant.

## 7.1 The Monolith (in place of enemy Behemoths)
**Enemy Behemoths are cut** (the user, Dec 13, 2026: "there's no duel opportunity. Also, the behemoth is the behemoth for a reason"; §15 "The Monolith, and no enemy Behemoths (Dec 13)"). Two machines that only drive forward, on a screen this size, can only run side by side or pass once; and the Behemoth is the only one of its kind. Nothing here was built: no second Behemoth in the sim, no archetypes, no salvaging a wreck's hardpoints.

The enemy's own giant is the **Monolith**: a land fortress wider than the field that comes on from behind, with batteries that mark the ground ahead and bays that release raiders, run from a command post whose destruction makes it destroy itself. It is the Pursuit mode, and its design is §4.4 "Pursuit: the Monolith" ([04-pursuit.md](04-pursuit.md)); what is built of it is at the foot of that page.

## 7.3 Armored trains
A boss of its own kind. Where the Behemoth is one big machine, a train is **long and segmented**, and it moves on a fixed, predictable path.

**Composition.** A locomotive plus 3–8 cars assembled from content data, so trains vary as much as Behemoths do:

| Car | Role |
|---|---|
| **Locomotive** | Drives the train. Destroy it and the train coasts to a stop and becomes a static fortress. Heavily armored front. |
| **Gun car** | One heavy turret; the main threat |
| **Flak / AA car** | Point defense against your missiles and drones |
| **Rocket car** | Artillery salvos while the train moves |
| **Troop car** | Releases infantry squads and sappers when you get close or when it's damaged |
| **Command car** | Buffs the whole train; destroying it disables the turrets' coordinated fire for a while |
| **Ammo / fuel car** | Explodes violently when destroyed, damaging the neighboring cars (and you, if you're close) |
| **Armored flatbed** | Carries a tank or AT guns that dismount |
| **Shield car** | Projects a shield over nearby cars |

**Behavior and counterplay:**
- Trains follow **rail lines** placed by the terrain generator. They cross the battlefield (often diagonally or alongside your route), may stop, and can reverse.
- **Each car is its own entity** with armor and integrity. The train is a chain of linked cars, structurally similar to the Behemoth's trailer, so the code can be shared.
- **Destroying track** ahead of the train derails it: cars pile up and take heavy damage, and the wreck becomes cover and rubble terrain. Track tiles are destructible terrain (§4.5).
- **Ramming** a car from the side can push it off the rails if your chassis is heavy enough.
- **Pick your targets:** blow up the ammo car next to the gun cars for a chain reaction, or take out the locomotive first to pin it in place.
- **Salvage:** destroyed gun cars can yield turret weapons.

**Where trains appear:**
- As a **mini-boss** in Industrial, Desert, and Arctic biomes (anywhere with rail lines).
- **Intercept** (a Chase variant): stop a supply or troop train before it leaves the map. Derail it or kill the locomotive.
- **Escort** (a Directive variant): the enemy is moving a Behemoth or a superweapon on a heavy rail transport. Destroy it before it reaches the depot.
- As **moving cover for defenders** in Assault and Breach, with a train parked or running along a defended line.

Rail lines also affect your Behemoth: crossing a track is fine, but driving *along* rails damages them (and therefore disables train routes). That's a deliberate way to shut down the trains in an area.

## 7.5 Sappers

*User's request (Dec 15, 2026): "a new enemy type. infantry with a heavy bomb, they try to board the behemoth and place the bomb near an internal component, like the main turret. they can't be shot when on the behemoth, except by hunter drones. once they place the bomb they jump off and it explodes shortly after. they can only get on the behemoth if it's below a certain speed. if they can't they try to place the bomb in the way of the behemoth and detonate it." Everything not in those words is mine and provisional (§15 "Sappers (Dec 15)", §16 Q63). It builds the roster's sappers and §17 idea 1's boarders as one unit.*

A **sapper team** is four soldiers on foot: three, one of them carrying a heavy charge, behind a fourth with a shield (below). They wait in cover near the hull's line, as infantry do, and **stay hidden there until the last moment** (the user, Dec 15, 2026: "and hide in the trees till the last minute"): concealed as troops in woods and buildings are, they hold still and hold their fire, and break cover only when the hull is close enough that the sprint will reach it (or, too fast to board, close enough to get the charge onto its line in time). They prefer woods where there are any. *After the first bench (Dec 15, 2026: against a hull with working guns no team got aboard, the sensors finding a hidden team a second before the hull drew level and the Auto guns killing it; about half the teams waited too far from the hull's line to act), the user chose two changes: "go with 2 and 3".* **The hull's sensors do not find a hidden sapper team:** it is revealed only by breaking cover (or by its cover being destroyed or burned off it, as any troops' is). **A team is placed near the hull's line,** in the cover closest to it, close enough that its sprint can reach the hull from where it waits. On the ground they are ordinary troops: anything that kills infantry kills them, and the treads crush them.

**The shield bearer** (the user, Dec 15, 2026: "let's add a fourth member to the sapper team, that has a shield and stands in front as they run, should be resistant to small and medium arms fire"). A team is four: the fourth carries a heavy shield and runs at the front, between the team and the hull, whenever the team is on its feet and moving (the sprint for the hull, running the charge out onto its line, and running for cover afterwards). While the team is running, **small and medium arms fire that reaches it from the front does only a share of its damage** (one tuning number; a quarter to start, mine). Small and medium arms are the hull's bullets and autocannon-class rounds, and its drones' guns, by the game's existing weapon classes. Everything else hits as before: cannon and howitzer shells, missiles and rockets, blast, beams, fire, mines, and being crushed. Fire from the side or behind gets past the shield. The shield is not up while the team waits hidden, during the climb at the hull's side, or aboard (aboard nothing but a hunter drone reaches them anyway). The shield lasts as long as the team does. The team costs the defenders what it did (mine; §16 Q63). **The small guns get less through than the medium** (the user, Dec 15, 2026, on the first build's quarter for both: "it also looks like they take too much damage from the smaller guns"): a tenth of a small gun's bullet gets past the shield and a quarter of a medium gun's, two tuning numbers (the tenth is mine; §16 Q63). **The bearer stands between the team and the hull** (the user, Dec 15, 2026, on the first build, whose bearer stood ahead of the team on the way it ran and whose shield faced that way: "it doesn't protect the squad because the shield bearer isn't standing in the right spot"). The shield faces the Behemoth, wherever the team is running: a team cutting across to meet the hull carries the shield on its hull side, not ahead of it. So "from the front" means from the hull's side of the team: a small or medium round fired by the hull meets the shield; one from a drone that has got round the team does not. *As built (Dec 15, 2026, after both corrections):* the shield is up whenever the team is in the open and off the hull, a waiting team that has been revealed included; the team is drawn turned to the nearest point of the hull, and a bullet meets the shield when it comes from the hull's side of the team, which every round from the hull's own mounts does; resisted are the AP guns and the hunter drone's gun (a tenth) and the rotary gun and autocannon (a quarter), and not the main gun's AP or canister, the flak cannon's bursting shell, or the coilgun's slug. *The bench, the same seeds through three builds:* with the bearer ahead of the team, 32 of 67 bullets met the shield; on the hull's side, all of them. More teams reach the hull's side and begin the climb (a braking Carrier: 2 climbs in 12 battles before the shield, 4 now), and still none gets aboard a hull whose guns work: three quarters of the damage teams take is now shells and their splash, which the shield does not stop.

**Boarding.** They can climb aboard only while the hull is moving slower than the **boarding speed**, one number for every hull (so braking, worn treads, an overload, or a stop is what lets them on; a hull at cruise is safe). The climb takes a moment at the hull's side. **Once the climb has begun nothing damages them** (the user, Dec 15, 2026, after three benches in which no team got aboard a hull whose guns work: "once the sappers start the climb, don't apply damage to them"): no weapon, blast, fire, or drone, hunter drones included, which engage them once they are aboard (mine; §16 Q63). The answer to a climbing team is speed: if the hull passes the boarding speed during the climb they fall away, back on the ground where anything can hit them. The reactor's detonation treats a climbing team as it does one aboard. **They sprint for it** (the user, Dec 15, 2026: "the sappers might need to be able to move a bit faster"): going for the hull they run faster than the boarding speed (about 26 against a boarding speed first set at 22, provisional), so a hull slow enough to board is one they can catch; waiting and falling back they move as infantry do. **The boarding speed is 25** (the user, Dec 15, 2026, after the bench at 24.2 moved little but the Skimmer: "raise the boarding speed to 25"; the sprint stays 26, and a healthy Dreadnought at cruise, 25.4, clears it by less than half a unit, so any tread wear puts it in reach). *As built (Dec 15, 2026):* in practice a Dreadnought held at cruise is boarded: over 12 battles its speed was under 25 for more than half the time once its treads had taken any damage (4 teams of 45 aboard, against 1 at 24.2; two charges went off, nothing destroyed). The slow Skimmer's line did not move between 24.2 and 25, and whole runs with the bot driving are the same at both. *Before that it was about 24* (the user, Dec 15, 2026, after the safe climb's bench: "also allow sappers to board behemoths going faster than they can board now... maybe 10%?"): 22 raised a tenth, to 24.2. The sprint stays at 26, still faster. The speed that shakes a climbing team off is the same number, so it rises with it. A healthy Skimmer at its slowest (23.1) can now be boarded, which it never could; a healthy Dreadnought at cruise (25.4) still can't, with about one unit of speed to spare. *As built (Dec 15, 2026):* a Skimmer held at its slowest for a whole battle went from 2 teams aboard in 12 battles to 7, with 5 charges going off on it and one part destroyed; the other bench lines are unchanged, and whole runs move little (Dreadnought 0.04 to 0.09 teams aboard a battle, Strider 0 to 0.05). *As built (Dec 15, 2026):* a team on the hull, climbing or on deck, is out of reach of every weapon, blast, fire, mine, and drone, the auto guns and missile locks pass it by, and a missile already locked on it lets go; hunter drones take it as first prey once it is aboard.

**Aboard.** They cross the deck to one component they have picked (the main turret most often, otherwise a weapon mount, the sensors, or, seldom, the reactor) and set the charge against it, which takes a few seconds. Aboard, **nothing of the Behemoth's can hit them**: its guns can't bear on its own deck, the treads can't reach them, and no enemy round is aimed at them. **Hunter drones can**, and go for boarders before any other prey. Killed before the charge is set, the team and the charge are gone. Speeding up does not shake them off (not asked for; §16 Q63).

**The charge.** Set, the team jumps clear (troops on the ground again, running for cover) and the charge goes off a few seconds later. It strikes the component directly, past the armor: enough to wreck a small mount outright and to take about half of a main turret; never enough, alone, to destroy a healthy reactor. A team has one charge.

**Too fast to board.** If the hull is at or above the boarding speed when they commit, they run the charge out onto the line the hull is driving, leave it there, and fall back to fire it by hand when the hull is over it. The charge on the ground can be seen (it is marked as a swept mine is), steered round, and shot, which sets it off where it lies; with every sapper of its team dead there is no one to fire it and it is dead weight. It hits the treads and the belly as a mine does, harder.

**The last stand.** An Immobilized hull is below the boarding speed, so sappers board it freely.

**What the player is told.** The first sight of a team is a discovery, like any unit's ("Sappers" over one line of advice: slow down and they climb aboard). A team getting aboard is called on the banner and the radio, and the hull's schematic marks the component they are working on; the set charge shows its fuse running down there. A charge laid ahead is marked on the ground.

**Where they appear.** A roster unit bought from a battle's threat like any other, in the doctrines that field infantry; not in the run's opening battle. The train's troop car does not carry them yet (§T).

## 7.6 Gun trucks on guard

*User's request (Dec 15, 2026): "a gun truck should also be placed in defence of field batteries from time to time, and for the breach wall." How often, how many, and how the truck behaves on guard are mine and provisional (§15 "Gun trucks on guard (Dec 15)", §16 Q64).*

The convoy's gun truck (a small wheeled truck with a twin gun and a point-defense gun that shoots down the Behemoth's shells and missiles) also stands guard, now and then, over two things that have nothing else to stop a shell:

- **A field battery:** about one battery in three has a gun truck posted beside it.
- **A Breach wall:** about one wall in two has a gun truck behind it, near the middle; a sector objective's wall always has one.

A truck on guard does not run as the convoy's does. It **stays by what it guards**, close enough that its point defense covers it, shifts to keep the guns it covers between itself and the hull where it can, and fires its twin gun at the hull in reach. When what it guards is destroyed it behaves as a light skirmisher and comes for the hull. It is bought from the battle's threat like any unit, so a guarded battery or wall means a little less elsewhere, and the battle is no stronger overall. The map's defender intel doesn't name it. Its point defense is the convoy's, unchanged: shells and missiles only, never bullets or beams, so the answer is a gun that fires those, a ram, or killing the truck first.

## 7.7 Jump troops

*User's request (Dec 15, 2026): "let's also create a small squad, maybe 2, that are jump jet power armor soldiers. they can only be hit when in the air by point defence." He asked for thoughts; I recommended the job, the rhythm, and the rest below, and he answered: "yes to the job, incoming fire first. think that hunter drones should be able to engage them too". The rules in bold are his; the numbers and the rest are mine, provisional (§16 Q66).*

A **jump troop** unit is **two soldiers in powered armor with jump jets**. They are the first enemy that leaves the ground.

**Their job: the infantry you can't outrun.** They keep pace with a hull at cruise by leaping, and a leap clears what stops other units: water, walls, wreckage, rock. From the ground, between leaps, they fire short-range anti-armor rockets at the hull's flank or rear. They never fire from the air, so what can hurt the hull can be shot back at. (Sappers punish a slow hull; slowing down to shoot jump troops as they land is what lets sappers aboard.)

**The rhythm.** A leap is about 1.2 s in the air; a soldier then stands about 2 s on the ground, where it fires. The pair **leapfrog**: one goes up as the other comes down, so one of them is on the ground at any time while both live. A lone survivor keeps the same rhythm. *After the first bench (the user, Dec 15, 2026: "give jump troops less time on the ground and a lower cost"):* a soldier stands about **1.2 s** on the ground, down from 2 s, and a pair costs the defenders **2** threat, down from 3. Both numbers are mine; his direction was less and lower. With equal time up and down the leapfrog is exact, and a pair's best pace rises from about 47 to about 62, so it now keeps up with a Skimmer at cruise and nearly with a Class II at top speed; one rocket a landing means about a third more rockets. *As built (Dec 15, 2026):* a pair now stays in rocket reach of every hull at cruise, the Skimmer included; at top speed only the Dreadnought can't lose them. Pairs are bought more often early (raiders at threat 9: 0.21 to 0.38 a battle) and about as often late (0.71 to 0.75 at threat 15). A soldier still lives 4 to 10 s, killed mostly by ordinary fire on the ground, but point defense now kills several times more of them (Class II against raiders: 0.08 to 0.42 a battle), and rocket damage a battle roughly doubles (0 to 22; the Dreadnought still takes almost none).

**In the air, only point defense and hunter drones can hit them.** Point defense is whatever sits in the hull's point-defense slot (the laser, the flak), and it engages a soldier in the air as it does a shell or missile. **Incoming fire comes first**: point defense takes a shell or missile it can engage before a soldier, and a soldier only when it has nothing else. **Hunter drones engage them too**, in the air and on the ground. Nothing else reaches a soldier in the air: not bullets, shells, missiles, beams, blast, fire, mines, or the hull itself. The one exception is the reactor's detonation (the Final Protocol and the reactor's death), which catches them wherever they are.

**On the ground anything can hit them.** They are armored enough that a landing is not an instant kill, with no resistance to any class of weapon (the sappers' shield already blunts the light guns). They can be crushed, and they leap clear when the hull bears down on them if their jets are ready.

**What the player sees and is told.** Height reads from above: the figure's shadow separates from it, its jets flare, and it is drawn a little larger at the top of the leap. The hull's own guns do not fire at a soldier in the air and nothing locks on to one; its marker dims while it is up. The first sight is a discovery like any unit's ("Jump troops" over one line of advice: shoot them when they land; point defense and hunters reach them in the air).

**Where they appear.** A roster unit bought from a battle's threat, rare and dear, in the doctrines that field infantry or raiders; not in a run's opening battle. They join the service record's field units (Recognition: 39 kinds).

## 7.8 The mobile radar

*User's request (Dec 15, 2026): "let's identify one more kind, what makes sense based on the balance of conventional forces we have so far?" I counted the built roster by role (every unit a shooter; nothing in an ordinary battle worth killing first for what it does to the others; the day's other additions all infantry) and recommended the roster's mobile radar. **His answer: "go with the mobile radar, but what if it also reuses the ecm ability from the convoy?"** It does. The rest is mine, provisional (§16 Q67).*

The **mobile radar** is an unarmed, lightly armored truck with a turning dish: the first unit whose danger is what it does for the others.

**The track.** While the hull is in the frame and the radar has a line to it (rock, a ridge, a building, or a wall between them breaks it, by the rule that already stops a shot; a wood does not, since units in this game fire through woods: as built, Dec 15, 2026, where my first wording had a wood break it), the radar **holds a track**: a faint trace runs from the dish to the hull, so the player can see it and find the truck.

**What a track does.** The guns the radar **serves** shoot straighter while it holds a track: a field battery's and a howitzer pit's zones are laid with less error on where the hull will be, and missile launchers', heavy weapons teams', and rocket bunkers' fire spreads less and follows better. It serves those within a radius of itself (a tuning number, well beyond its jammer's reach). **No warning gets shorter**: zones are marked and locks shown for as long as they are without a radar (the fairness rules stand).

**The jammer** is the convoy hauler's, reused as it is: a tracking missile locked on a unit within the jammer's reach of a live radar loses its lock and bursts wide. So missiles are not the answer to the radar or to what stands beside it; guns, shells, beams, drones, and the ram are, and so is putting ground between it and the hull.

**How it moves.** It parks beside the guns it serves when its post has any, otherwise well off the hull's line with a view of it; it shifts to keep its line to the hull, and runs when the hull closes on it.

**What the player is told.** First sight is a discovery ("Mobile radar" over one line: it makes their guns shoot straighter and turns your missiles; kill it first). The first track in a battle gets a radio call.

**Where it appears.** Bought from a battle's threat: mostly by the long guns doctrine, sometimes combined arms and entrenched, only in a post or wave that has a gun for it to serve, one to a post, never in a run's opening battle. It joins the service record's field units.
