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
