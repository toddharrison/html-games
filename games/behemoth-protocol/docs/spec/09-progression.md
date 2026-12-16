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

**Starting over** (the user, Dec 15, 2026: "we need to be able to reset all of this as well, to start from the beginning"): the Service record has an *Erase record* entry, with a confirm that says what goes. It empties the record for good: every commendation, every count, every kind identified, and the discoveries, so first-sight banners come again and every lock is back. The score list is cleared with it (the user, Dec 15: "reset should clear the score list too"), so nothing is left to credit the record from and an erased record stays erased. A run under way is ended with it (the user, Dec 15: "reset should end the run under way too"): its save is deleted without a summary or a score, so the title offers no run to continue. After an erase the browser is as a new player's.

**Practice and dev:** practice URLs that name a hull or a mode ignore the locks, as do the title's preview and the bots. The mission builder can open everything, wipe the record, and grant or take back any one commendation.
