# 8. Between battles

Part of the design spec; the index is [SPEC.md](../SPEC.md).

## 8.1 Resources
- **Salvage** (currency): earned from destroyed enemies and structures (buildings 2, walls 2, bunkers 8, factories 5, wrecks 4, derricks 3, fuel tanks 2, tank traps 1), with bonuses for objectives and speed. Normal and Easy pay more for all of it (§3 "Difficulty"). In battle, what a kill or a structure pays flies from it to the hull as glowing motes, and the HUD counts it as it lands (user request, Nov 2026).
- **Ammo** (missiles, mortar shells, fuel): stored per weapon or in the trailer's ammo bunker.
- **Power** refills fully between battles. It's an in-battle resource only.
- **Depot actions:** the limit that forces choices.

## 8.2 Depot actions (each costs salvage and an action)
*An action you don't use isn't lost (user's call, Nov 29, 2026):* **Trade action** at the depot hands one back for 20 salvage (`DEPOT.actionSalvage`), and rolling out does the same for every action still left (the roll-out warning says how much). Not scaled by the difficulty; it's a depot transaction, like resale.

*And salvage buys one more (user's request, Dec 22, 2026: "a button in the depot to sell salvage to gain another action"):* **Buy action** at the depot, beside Trade action, sells one more action for salvage: **60** for the first at a depot and **30 more** for each further one bought at the same depot (60, 90, 120, …; `DEPOT`, both numbers mine and provisional, §16 Q87), as many as the purse covers. The price is dearer than the scavengers' spares (50, §8.3) and three times what an action trades in for, so the five the depot gives are still the plan and a bought one is the exception; the step keeps a rich hull late in a run from buying its way out of the limit altogether. It is an action like any other once bought: Undo takes the purchase back (and the price steps back with it), and left unused it trades in for 20 at roll out. Trading an action in does not make the next one cheaper. Not scaled by the difficulty and not counted as salvage spent on parts: a depot transaction, like the trade-in.

- Repair the drive (one action an **area**: all of a hull's legs, skirts, or treads together; the Dreadnought's fore treads and aft treads are two areas; outboard treads are their own action), the armor, the reactor, or an add-on
- Repair or reactivate a destroyed hardpoint
- Rearm one munitions weapon (or pod, cradle, or drone bay), or **Rearm all**: one action for everything spent, at the sum of the separate rearms' prices
- Install a weapon from the depot's (random) stock, or swap/remove one
- Borrow the weapon a depot offers on trial (§9.2): free, and takes no action. Depots sell only weapons that are open or authorized
- Upgrade a weapon tier
- Replace a core component with a higher grade from the stock, or buy a mod level on a part (§5.6)
- Bolt on an **add-on** or **trailer module** (§5.5)

A typical depot offers **5 actions** (plus one per supply cache picked up since the last depot, §3.1; raised from 3 after playtesting, when a depot was nearly all repairs). Decided in M2 (user's calls): a repair restores one component **fully**, priced by the damage it fixes, except that treads (any tread set) and armor can be **patched partway** when the salvage left won't cover the full job: the repair spends what it can (the flat fee plus as many whole integrity points as the rest buys) and still uses an action, and partial armor gives every zone (and the trailer) the same share of what it's missing; the armor zones are re-plated together as **one** action; a hull's own drive is repaired by **area**, and **Rearm all** rearms everything in one action beside the rearm of one thing (user's calls, Dec 8, 2026, §15 "Depot actions by area (Dec 8)"): an area's repair is the flat fee once plus the treads' rate for every point over its sets, patched partway with the same share to each set; Rearm all costs the sum of what the separate rearms cost, each with its fee, so it saves actions and no salvage, and needs the whole sum; **removing** a part takes no action and sells it back for **65%** of its depot price when whole, scaled by the integrity it has left (rounded down; a wreck is worth nothing); each depot stocks **4–5** random weapons, **always at least one of each hardpoint size** (user's call, Nov 24, 2026: "at each depot, you should have at least one option for a weapon of each slot type"; the sure one of each size is a weapon the Behemoth doesn't already carry, and the list runs L, M, S) (installing one replaces whatever is in the slot, arrives whole, and comes fully loaded) and **1–2** random add-ons it can take and doesn't have yet (bolting one on is an action; taking one off sells it back, with a mount's weapon or the trailer's modules). With a trailer fitted (or one for sale), it also stocks **1–2** trailer modules (an action each to put in a bay, replacing what's there; taking one out sells it back). A part an install displaces sells back too, so a swap costs the difference. Actions can be undone until the Behemoth rolls out.

**Generations** (user's call, Nov 24, 2026: "generations of things offered should increase gradually as you move to later sectors"). Everything a depot sells has a generation: a core component's grade is its own, and weapons, add-ons, and modules are Gen 1 unless marked up (Gen 2: the titan cannon, heavy laser, railgun, arc projector, ballistic missile launcher, the twin turret, the heavy trailer, the missile erector; Gen 3: the super-heavy trailer). A depot multiplies each item's stock weight by its **sector's** odds for that generation (`DEPOT.genOdds`):

| Sector | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| 1 | ×1 | ×0.4 | never |
| 2 | ×1 | ×0.8 | ×0.3 |
| 3 | ×0.9 | ×1 | ×0.6 |
| 4 | ×0.7 | ×1 | ×0.9 |
| 5 on | ×0.5 | ×1 | ×1.2 |

Measured over 2000 depots a sector with a stock hull: Gen 3 is none of the core parts for sale in sector 1, 29% in sector 2, 41% in sector 3, and 57% by sector 5; the titan cannon is in 17% of sector 1's depots, 25% of sector 3's, 29% of sector 5's; a four-bay trailer in none, 12%, and 28%; a twin turret in 7%, 12%, and 17% (it shares one or two add-on places with ten others). (Until then grades were gated by battles won: Gen 2 from the first depot, Gen 3 from the second, at half Gen 2's weight.)

The depot shows the Behemoth **taken apart** (user's pick, Dec 7, 2026, from six candidate looks, §15 "Depot looks (Dec 7)"): the machine's own display, side-on. The hull shell sits low, and every part that can be repaired or swapped hangs off it on a dashed axis back to its socket: guns lifted above, the reactor's core drawn out of its chamber, near-side mounts dropped below the hull and far-side ones raised above it, the treads dropped, the trailer's modules fanned off its bed. Nothing overlaps. A part is clicked on its piece; its color is its state; the picked piece slides further out; a stock item that fits shows a ghost riding its axis into the socket; an empty slot is an empty outline waiting on its axis.

## 8.2a Generations of armor, weapons, and enemies (a draft of Dec 27, 2026)

*The user (Dec 27, 2026): "orchestrate generations for armor, weapons, and enemies". That armor, weapons, and enemies come in generations is his. Everything below is mine and provisional until he has seen each section (§15 "Generations of armor, weapons, and enemies (Dec 27)", §16 Q104). It extends "Generations" above and the grades of §5.6, and it is §6's "weapons upgrade in tiers", built. The elite variants of §7.2 are a separate thing and stay unbuilt.*

**One idea, three places.** A generation is a better make of the same thing: Gen 1, Gen 2, Gen 3, the words the core parts already use. A higher generation is better and costs more of what the thing already costs: mass and salvage for the hull's, threat for the enemy's. Later sectors hold more of the higher ones, on both sides, so a run is an arms race and not only a head count.

**Armor.** The hull's armor is one part with a grade, as the treads are: the armor's grade is every zone's. Gen 2 is ×1.25 the armor of every zone, 12 t, and 160 salvage; Gen 3 is ×1.5, 24 t, and 280. A depot offers at most one, about as often as any one core part's grade, drawn apart from the rest of its stock so that nothing else a depot sells moves. It turns up in a depot's seeded stock as the core parts' grades do, by the sector's odds, only above what is fitted. It replaces the armor whole (every zone arrives at full), and the old armor sells back. **Plate goes with the old armor and has to be bought again** (the user, Dec 27, 2026: "i don't think plate mods should be kept, but have to be re-added"), as a core part's mods go with it when a higher grade replaces it (§5.6); what the old armor sells back for counts its Plate as a core part's resale counts its mods. Plate bought on the new armor multiplies what the grade gives. A Skimmer's skirts, the tread skirts, the plow, and the trailer's frame are not armor zones and have no grade. Kinds of armor, each best against a kind of damage, are a separate draft (§5.7), not part of this build.

**Weapons.** Every weapon the hull can mount comes in generations. A weapon's table row is its **first** generation: most are first made as Gen 1, and the ones marked up above (the titan cannon, heavy laser, railgun, arc projector, ballistic missile launcher) are first made as Gen 2 and have no Gen 1. Each generation above a weapon's first is one **step**, by its category:

| Category | A step gives | A step costs | What a unit of the cost buys, at one step and at two |
|---|---|---|---|
| Ballistic | damage ×1.15, reload ×0.9 (×1.28 damage over time) | mass ×1.4 | 0.91, then 0.83 of the damage over time a tonne bought |
| Energy | damage ×1.25 | power a shot ×1.4, mass ×1.1 | 0.89, then 0.80 of the damage a unit of power bought |
| Munitions (and fuel) | damage ×1.15, rounds carried ×1.1 (×1.27 damage carried) | mass ×1.4 | 0.90, then 0.82 of the damage carried a tonne bought |

**Diminishing returns, for every weapon** (the user, Dec 27, 2026: "better generations of weapons should not use less power, but the curve of increasing effect vs power should decrease"; then "same for other weapons, diminishing returns"; my draft had an energy step draw 10% less power and every step weigh only 10% more). No generation is cheaper to run than the one before it. Each gives more and costs more than it gives, in the thing its category already lives on: an energy weapon in power, at the reactor; a ballistic or a munitions weapon in tonnes, at the treads. So a higher generation is always the stronger gun and never the better bargain, and fitting one is a choice about the reactor or the load, as a core part's grade is. That ballistic and munitions weapons pay in mass is his too ("mass is fine for ballistic and munitions", the same day). The figures are mine. Every step is also half again the price.

Reach, blast size, spread, and what a weapon does (a railgun's line, an arc's leaps, a flame's burn) do not change: a Gen 3 autocannon is still an autocannon. A weapon with no damage of its own (point defense, the EMP emitter) steps what it has in place of damage: a point-defense gun's reload, the EMP's stun. A depot's stock offers a weapon at a generation by the sector's odds above, and it is bought and fitted as any weapon is, the old one selling back. There is no upgrade in place. The hull starts on first generations. A weapon opened by a trial or a commendation is opened in every generation. A trial's loaned weapon is its first generation. A generation above a weapon's first shows in its name wherever it is named (*Gen 2 autocannon*, *Gen 3 railgun*), as a grade does; a weapon at its first generation is named plainly, so nothing already in the game reads differently. The picture on the hull is the same.

**Enemies.** Every unit bought from a battle's threat comes in generations. Gen 2 has ×1.3 the hit points and ×1.15 the damage of its weapons; Gen 3 ×1.6 and ×1.3. Speed, reach, armor facings, and behaviour do not change. **A higher generation costs more threat, in proportion** (Gen 2 ×1.3, Gen 3 ×1.6, rounded as threat is), and pays more salvage by the same share, so a battle's threat means what it meant: later sectors meet fewer, better units for the same strength, not the same crowd made tougher. A unit's generation is rolled when it is bought, by the sector's odds, and it is Gen 1 if the budget can't pay for more:

| Sector | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| 1 | always | never | never |
| 2 | ×1 | ×0.4 | never |
| 3 | ×1 | ×0.8 | ×0.3 |
| 4 | ×0.9 | ×1 | ×0.6 |
| 5 on | ×0.7 | ×1 | ×0.9 |

So sector 1 is the game as it is, and a run of one sector never meets one. The endless run counts its supply lines as sectors for this. What is not bought from threat has no generation in this pass: the Monolith, an armored train and its cars, the convoy, a Breach wall's own guns, civilians. A Gen 2 or Gen 3 unit is told apart at a glance by a small mark in the game's pixel art that rides with it (one bar for Gen 2, two for Gen 3), under the light as the unit is, and by its name wherever a unit is named (*Gen 2 heavy tank*). The first of each generation seen puts up a banner once ever, as a first sighting does: *Gen 2 units / Tougher, and they hit harder. The enemy can field fewer of them.* and the same for Gen 3.

*As built (Dec 27, 2026):* one purchase is one generation (an APC and its riders, a regiment and its riflemen, a jump pair); a stepped threat is rounded up to the roster's quarter, so a unit of threat 1 costs 1.5 at Gen 2 and 1.75 at Gen 3; where the threat left can't pay for the generation rolled the unit takes the highest that fits; only weapons are stepped (a ram, a sapper's charge, the bomb truck's and the Scorcher's blasts are not), and a unit's point defence fires that much faster; the endless run reads the odds of one sector past the supply lines crossed. The bars are 6 pixels wide, pale amber in a dark edge, at the unit's upper left, and a masked unit shows none while its mask holds. Of what posts buy, a quarter is Gen 2 in sector 2, and 36% Gen 2 and 31% Gen 3 in sector 5.

**The autopilot's numbers are measured and reported, and nothing is tuned to them.** Every figure above is a first guess for him to play. **Measured, the enemy's generations made later sectors easier for the autopilot** (sector 5: 72 of 150 battles won before, 92 after), since the same threat buys fewer targets: §16 Q104 asks whether a higher generation should cost the enemy less than it gives.

**The build, in small sections, each seen by him before the next:** (1) the armor's grade; (2) weapon generations in the sim, the depot's stock, the save, and every place a weapon is named; (3) enemy generations: the buying, the stats, the mark, the names, the banner, and the bench before and after by sector; (4) whatever his look at 1 to 3 asks for.

## 8.3 Events (provisional)
Short text choices with seeded outcomes, e.g. *an abandoned supply convoy (salvage, possibly mined)*, *intercepted orders (reveals the intel on the next nodes)*. **These are kept provisional.** Build a few in M3, playtest, and expand or cut them. Route and approach choices (§3.1) are the main strategic layer either way.

*M3 (implemented; reworked Nov 29, 2026 from the user's playtest, §15 "Playtest notes (Nov 29)"; `content/mapEvents.ts`, `sim/mapEvents.ts`, `scenes/EventScene.ts`):* events are **map nodes** in place of some battles (§3.1), and an event always comes **straight after a battle** (user's call): every node leading into one is a battle, never a depot (the hull has just been put right there) or another event. An event screen shows the scene, the Behemoth's state (salvage, treads, armor, sensors, munitions), and up to three options with a hint each (the odds are never shown as numbers), then **Drive on**, which always pays a little salvage (30, with the difficulty's bonus; user's call: "if I choose nothing at the event, I should get bonus salvage"). An option's outcome is drawn from the node's seed and the option, so a reload can't change it, and choosing saves at once.

**Nothing useless is offered** (user's call). An option is listed only while it's of use to the Behemoth as it stands: a repair needs its part worn (treads at or below 85%, armor at or below 80% over every zone, `EVENTS.worn`), a rearm needs the munitions at or below 70% of a full load, decoding intel needs fog left in the sector, and an upgrade needs room on its track. The first three options that apply are shown, in the event's order, and every event has at least one that always applies.

**Upgrades past the normal limit** (user's call). Some options give a level of a mod track (§5.6) for nothing, and good for **one level past the depot's cap** (`EVENTS.overLimit`: Plate 4/3). It weighs what any level weighs. The tracks that are one level by nature (the Auto link, the Breaker) are never offered. A level on a core component still goes with the component when a better grade replaces it.

Effects: salvage, damage or repair to the treads, armor, or sensors (a share of full integrity; armor re-plates a share of what's missing; damage never below 5%), rearm every munitions weapon, extra actions at the next depot, the sector's intel revealed, the defenders' threat shifted (the first battle on every route ahead, or every battle left in the sector; the intel panel shows it as *Alerted +N* or *Weakened −N*), and a mod level. Ten events, dealt so none repeats until all have come up, and never two alike side by side (*when* an option is offered is in brackets):
- **Abandoned convoy:** strip it (+85 salvage; 35% mined: +55, treads −12%), or shell it first (+55, safe).
- **Intercepted orders:** decode it [fog left] (the sector's intel revealed) or plot their reliefs [no fog] (the next battles −1 threat); or send false orders (60%: battles ahead −1 threat; 40%: +1).
- **Derelict war machine:** cannibalize its treads [treads worn] (+30%; 30% its reactor discharges: sensors −35%); strip its plating [armor worn] (re-plate 40% of the damage); fit its glacis (**front armor Plate +1**, past the limit; 30% the discharge); take its running gear (**treads Harden +1**); or break it up for scrap (+65).
- **Ammunition dump:** load up [munitions low] (rearm everything; 30% the alarm: the next battles +2 threat); haul off what sells (+80; 30% the alarm); or blow it up (the next battles −2 threat).
- **Stray supply drop:** race for it (+1 depot action; 35% rough going: treads −10%), or wait for their recovery party (55%: +1 action and +70; 45%: nothing, and the next battles +1 threat).
- **Scavengers:** buy a field repair [treads or armor worn] (60 salvage: treads +20%, armor re-plates 25%); buy what's under the tarp (110: **treads Load +1**); or spares (50: +1 depot action).
- **Field workshop** (new): rebuild the turret ring (**main turret Traverse +1**), line the magazine (**magazine Harden +1**), or load the parts racks (+1 depot action, +30).
- **Power relay** (new): tap it (**reactor Cap bank +1**; 30% it bites: sensors −30%), or cut the line (the next battles −2 threat).
- **Deserters** (new): question their officer (80%: the sector's intel and battles ahead −1 threat) or take their stores (80%: +70); either way 20% the white flag was bait (armor −15%).
- **Sealed bunker** (new): blast it open (50%: +95; 30%: +50; 20%: +30, armor −15%), or cut it open (+110 and +1 depot action, and the next battles +1 threat).
Practice: `?event=<id>` (a worn Behemoth with 120 salvage at that event; `?event` alone, one drawn from the seed).
