# 9. Progression

Part of the design spec; the index is [SPEC.md](../SPEC.md).

- **Permadeath.** Losing the reactor ends the run in a reactor detonation (§5.1), and the run save is deleted. Kills from the blast still count toward milestones, so a good death is still progress.
- **Persistent unlocks** (profile save) are earned by meeting **milestones** during runs, e.g. *destroy 3 Monoliths → unlock the railgun*, or *win with a trailer → unlock the drone bay*. Unlocks add to the depot pools and the starting options: weapons, add-ons, trailer modules, chassis classes, Directives, starting loadouts. Unlocks **give you more options rather than raw stats**, so skill stays the main thing that carries a run.
- **First-sight achievements** (user request, Nov 2026; to be worked out as we go): every enemy unit type has an achievement for seeing it the first time, kept in the profile save across runs. They're the start of a record of everything met (a bestiary or codex later). What an achievement shows, and whether any unlock anything, is still open (§16 Q32). **Discoveries** (*implemented*; user request, Dec 6, 2026: "every discovery of every unit should have a popup just like the special units do, the first time they are spotted"): every unit kind without a callout of its own gets a banner and a radio call the first time one is ever seen, a name and one line of advice ("Light tanks / Fast: they circle for your flanks"), kept in its own save across runs (my call: once ever, not once a run, so a new run isn't a string of popups; the biome units keep their once-a-run banner and the siege tank its every-time one). Train cars have none: the train's own banner announces them. Units met together are called one after another, 3 s each.
- **New Game Plus (Protocol levels).** Winning a run unlocks the next Protocol level (NG+1, NG+2, …). Each level adds a cumulative modifier: more Pursuits, fewer depot actions, less intel, tougher defender mixes, a faster alert clock. All unlocks carry into every level, and some can only be earned at higher levels.

## 9.1 The service record

*User's request (Dec 15, 2026): "let's add an achievements view from the main screen, show what enemies they've encountered. we can then lock new behemoth types behind achievements, winning, etc, same with play modes." The view, the locks, and that deeds open them are the user's; the name, the list of deeds, what each opens, and every number are mine and provisional (§15 "The service record (Dec 15)", §16 Q61).*

The title screen opens the **Service record**: the machine's own file, kept across runs in the profile save. It has two pages.

- **Recognition:** every kind of enemy the player can meet, in the roster's order and groups (field units, fixed defenses, the biome units, the armored train, the Monolith). A kind that has been seen shows its sprite, its name, its line of advice (the one its first-sight banner gave), and how many have been destroyed. A kind not yet seen is a dark silhouette marked *Unidentified*, with no name. The Monolith's group is not named either until the Monolith has been seen (the user, Dec 15: "the category for the monolith achievement should be unknown as well, no surprises"): its heading reads *Unidentified* over its one silhouette, and nothing else in the record or the run setup names it before then. The same holds outside the record (the user, Dec 15: "remove the mention of the monolith from the decapitation start text", then "yes, hide it on the map too"): Decapitation's orders don't mention it, and until it has been identified the sector map shows the last objective as it shows any Decapitation objective (a Breach on the high command, with no icon, mode, or ask that gives the Monolith away), and the battle opens on the same ask ("Destroy the command post"). The Monolith names itself when it arrives. The title's preview plays no Pursuit clip either until then (the user, Dec 15: "no title screen views of the monolith either"). Once identified, the map and the banner say what they said before. The page counts them ("Identified 14 of 37": 21 kinds outside the train, the train's 15 cars, the Monolith). Train cars and the Monolith have no line of advice, so they show a name and a count. A train's cars are identified together, when the train is first seen.
- **Commendations:** the deeds below. Each shows its name, what it asks, how far along it is where that is a count ("4 of 10"), and what it authorizes. One not yet earned is listed and readable (nothing is hidden), dimmed.

A header gives the record's totals: runs finished, Directives complete, enemies destroyed.

**What counts.** A sighting counts wherever it happens, as discoveries always have (practice runs included), **but only at Normal or harder** (the user, Dec 15: "only normal should give credit for discoveries"; that Hard and Very hard count too is my reading): on Easy nothing is identified, though the first-sight banners still show. Kills and the other deeds count on any difficulty (my reading: he named discoveries; §16 Q61). Kills, battles, and every commendation count only in a real run: not in a practice run, the title's preview, or a bot's run. A destroyed run's deeds count, the final blast's kills included (a good death is still progress).

**Commendations** (milestones only, no currency: §16 Q7):

| Commendation | Deed | Authorizes |
|---|---|---|
| First extraction | Win a battle | (the record only; Interdiction when it is released, below) |
| Objective taken | Take a sector's objective | Hull: Lance |
| Trainspotter | Identify every car of the armored train (all 15 kinds) | Hull: Strider |
| Skirt chaser | Destroy 10 hovercraft | Hull: Skimmer |
| Deep strike | Reach the third sector of a run | (the record only; Breakthrough when it is released, below) |
| Directive complete | Complete any Directive | Hull: Carrier |
| Full measure | Complete a Directive on Normal or harder | Difficulty: Hard |
| Long campaign | Complete a Directive of three sectors or more | Run length: 5 sectors |
| Hard line | Complete a Directive on Hard or harder | Hull: Dreadnought |
| Hard campaign | Complete a Directive of three sectors or more on Hard or harder | Difficulty: Very hard |
| Very hard campaign | Complete a Directive of three sectors or more on Very hard or harder | Difficulty: Impossible (the user, Dec 27, 2026: "unlocked by very hard"; the deed and its name are mine, §16 Q106) |
| Parting gift | Destroy 5 enemies with one reactor detonation | (the record only) |
| End of the line | Win an Intercept | (the record only) |
| Decapitation, Interdiction, Breakthrough | Complete that Directive (one each) | (the record only) |
| Full recognition | Identify every kind of enemy | (the record only) |
| Scrap merchant | Destroy 500 enemies in all | Directive list: No extraction (the endless run, §3.2) |

The Strider's deed was *Threat library* (identify 10 kinds) as first built; one Intercept gave it away, since a train's cars are identified together (the user, Dec 15: "maybe strider should require seeing all train cars, not 10").

**Open from the start:** the Class II, Decapitation, Easy and Normal, runs of 1 and 3 sectors. **Five sectors is locked** (the user, Dec 15: "5 sectors should be an unlock too"): a won run of three sectors opens it (the deed is mine). **Hard is locked** (the user, Dec 15: "hard should be locked as well"; "maybe hard is required to unlock something?"): a Directive complete on Normal opens it (*Full measure*), and a Directive complete on Hard opens the Dreadnought (which deeds are mine). **Very hard** (§3 "Difficulty") is locked too, my call since Hard is: a three-sector Directive complete on Hard opens it (*Hard campaign*).

**Held back** (the user, Dec 15, 2026: "interdiction should start locked too, and don't have ways of enabling them until i do playtesting on them"; asked which, he named Interdiction and Breakthrough): the two Directives are locked and **no deed opens them** for now. They are listed with the padlock like any locked choice, and their lock line reads "Locked. Not yet authorized." When the user has played them they go back to their deeds (*First extraction* for Interdiction, *Deep strike* for Breakthrough), a change to the table alone. Practice URLs and the dev switches still open them, which is how they are played until then.

**In the run setup,** a locked hull, Directive, difficulty, or run length is still listed, dimmed and marked locked; with the cursor on it, the line under the rows says what opens it and how far along that is ("Locked. Destroy 10 hovercraft: 4 of 10."). A run can't be started on a locked choice. A run already under way on a hull is never stopped by a lock.

**When one is earned,** it is announced where it happens (in battle, on the banner that calls a discovery: "Commendation: Skirt chaser" over "Skimmer hull authorized") and listed again on the run summary with what it opened. The title's *Service record* entry is marked until the record has been opened.

**A browser that has played before** keeps what its old saves prove: every kind already discovered is identified, and the score list's runs are credited with what they show (a Directive complete, its length, its difficulty, the sector reached). Kills by kind were never kept, so those start at zero. Nothing else is granted (§16 Q61).

**Commendations are credited on load** (the user, Dec 27, 2026: "credit commendations on load"). When the game loads the service record, every commendation whose deed the saved record already proves is credited then, and what it opens is open at once. *As built:* the proof is the record file alone (the score list is read only for a browser with no record file, as before, because it can hold a bot's runs); and the two commendations that count kinds identified (*Trainspotter*, *Full recognition*) are not credited on load and keep the old rule, since a practice run identifies kinds too and a reload would then earn them from practice. So a deed done before its commendation existed (a three-sector win on Very hard, before *Very hard campaign* was added) counts the next time the game starts, not at the next deed in a real run as it did. It is credited quietly, with no banner; the title marks the record as it does for any new entry. A practice run, the title's preview, and a bot's run still earn nothing.

**Starting over** (the user, Dec 15, 2026: "we need to be able to reset all of this as well, to start from the beginning"): the Service record has an *Erase record* entry, with a confirm that says what goes. It empties the record for good: every commendation, every count, every kind identified, and the discoveries, so first-sight banners come again and every lock is back. The score list is cleared with it (the user, Dec 15: "reset should clear the score list too"), so nothing is left to credit the record from and an erased record stays erased. A run under way is ended with it (the user, Dec 15: "reset should end the run under way too"): its save is deleted without a summary or a score, so the title offers no run to continue. The survivors kept for No extraction (§3.2, Dec 22, 2026) are cleared with it, and the confirm says so. After an erase the browser is as a new player's.

**Practice and dev:** practice URLs that name a hull or a mode ignore the locks, as do the title's preview and the bots. The mission builder can open everything, wipe the record, and grant or take back any one commendation.

**The secret phrase** (the user, Dec 22, 2026: "a secret keystroke on the start screen that unlocks everything \"allyourbasearebelongtous\""; §15 "The secret phrase (Dec 22)", §16 Q94). Typed on the title, letter by letter, **allyourbasearebelongtous** opens everything a lock holds: every hull, every Directive (the two held back included), No extraction, every difficulty and run length, and every weapon a field trial would authorize. Nothing on screen hints at it. The title answers with a banner when it takes. It is kept with the record, so it is still open on the next visit. Mine and provisional: it opens and does not award, so the commendations and counts stay what was really earned and the Recognition pages stay honest; typing it again closes it, and the locks go back to what the record has earned; *Erase record* clears it with everything else; runs played with it count as any run does. It is not in the README or the release notes.

## 9.2 Field trials

*The user's (Dec 16, 2026): "i wanted to make the weapons unlocks as well, so the player is not overwhelmed with all the immediate variety", then "would there be a way to incorporate into the game the player running with the weapon to get a feel for how they all work?", and to the design below, "yes! love it". That weapons unlock, and by being carried, are the user's; which are open, the goals, the order, and every number are mine and provisional (§15 "Field trials (Dec 16)", §16 Q69).*

**A new player's depots sell twelve weapons.** Each of the other fourteen is opened by a **field trial**: a depot lends it, the player fights with it, and meeting its goal **authorizes** it, so depots sell it in every run from then on.

**Open from the start:** heavy cannon, titan cannon, siege howitzer (L); autocannon, missile rack, rotary gun, mortar, flamethrower (M); anti-personnel guns, point-defense guns, point-defense laser, pulse laser (S). That is all the Class II carries, and at least four of each size, so the rule that a depot stocks every size (§8.2) holds.

**The loan.** While any weapon is still closed, a depot offers one on trial, at the head of the For sale list:

- It is **free and takes no action**. It goes on any mount it fits, whole and fully loaded, and the depot **holds the gun it replaces**, as it was.
- It stays on until its goal is met, past further depots if need be. A lent weapon can't be sold or covered over; it can be handed back at any depot, and the held gun goes back on.
- The battle opens with the weapon's name and its goal, the HUD counts it, and the banner calls it when it is passed. The depot adds one line on how to use the weapon. **The offer says plainly that it is a loan** (the user, Dec 19, 2026: "when someone selects a field trial, the text should be clear that they want it back or you have to buy it after the trial"): its price reads *Loan*, not *Free*, and its panel says that once the goal is met it is bought at half price or handed back, the held gun waiting at the depot.
- At the next depot after it is passed the player **keeps it for half its price**, less what the held gun sells for, or **hands it back**. Rolling out without choosing hands it back, and **the depot warns first** (the user, Dec 26, 2026: "a warning modal that let's you know if you're going to lose a test weapon that was approved so it's not a surprise"): rolling out with a passed trial's weapon neither kept nor handed back stops at a warning that names the weapon, what goes back on its mount, what keeping it costs now, and that it stays authorized, with three choices: keep it and roll out, hand it back and roll out, or stay (§15 "A warning before a passed trial's weapon goes back (Dec 26)"). Neither takes an action. That depot also offers the next trial.
- Trials are never required. Losing the lent weapon in battle costs nothing, and the count carries over, between battles and between runs, won or lost.

**Which is offered.** The simplest first (the tiers below), only one that fits a mount the hull has, and one already begun before any other.

| Tier | Weapon | Goal, with that weapon alone |
|---|---|---|
| 1 | Flak cannon | Destroy 6 infantry or hovercraft |
| 1 | Beam laser | Destroy 8 enemies |
| 1 | Swarm missile pod | Destroy 10 enemies |
| 1 | Tesla coil | Destroy 4 enemies |
| 2 | Heavy laser | Destroy 12 enemies |
| 2 | Arc projector | Strike 3 or more enemies with one bolt, 3 times |
| 2 | Ballistic missile launcher | Destroy 10 enemies |
| 2 | Rocket artillery | Destroy 6 enemies |
| 2 | Bunker-buster missiles | Destroy 3 vehicles or fortifications |
| 2 | Coilgun | Hit 2 or more enemies with one slug, 3 times |
| 3 | Railgun | Hit 2 or more enemies with one slug, 3 times |
| 3 | Thermobaric launcher | Set 8 enemies burning |
| 3 | Plasma thrower | Destroy 5 enemies |
| 3 | EMP emitter | Disable 6 vehicles |

**A hull brings its guns.** Opening a hull (§9.1) authorizes what it comes with: the Lance the arc projector, the Strider the heavy laser, the Skimmer the ballistic missile launcher. The Skimmer has started with the siege howitzer since Dec 26, 2026, which is open from the start, and opening it still authorizes the launcher it came with before: nothing a record had is taken away (mine, provisional: §16 Q98).

**The service record** has a third page, *Field trials*: the fourteen weapons, each with its goal, how far along it is, and, once authorized, what it is for. The run summary lists what the run authorized. *Erase record* closes them all again.

**What ignores it:** a run already under way keeps depots that sell everything; so do practice runs, the mission builder, and the bots. Only weapons are gated: add-ons, modules, and upgrades are sold as before.
