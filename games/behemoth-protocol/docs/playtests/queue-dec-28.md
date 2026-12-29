# His feedback on the whole playtest queue (Dec 28, 2026)

On Dec 28, 2026 the user played the whole playtest queue, [PLAYTEST.md](../PLAYTEST.md) as it stood at `0ef2ca7` (59 entries, newest first), and gave his feedback on all of it in one message, written here word for word. **The links he played from were the lead links of each entry** (each entry's first practice link), given to him in chat. The queue's entries as they stood, with every practice link and every question, are in git at `0ef2ca7` (`games/behemoth-protocol/docs/PLAYTEST.md`).

What came of it: every entry but the convoy's is closed and approved, and its FEATURES entries are tagged `playtest: approved`; the SPEC §16 and §W8 questions those entries asked are resolved (the ledger is in each file, on his words below); ten changes he asked for are open tasks in [TODO.md](../TODO.md) "Playtest feedback of Dec 28", each with a row in SPEC §15. **The build of the ten is planned in `~/.claude/projects/-Users-todd-Projects-html-games/behemoth-feedback-dec28/`** (`requirements.md`, the director's reading of each change, and the lead's `briefs/`).

## His words (Dec 28, 2026)

> * light section 12: all good
> * bridges that fall in a city: the shadow transition when driving over a bridge is too sudden. the behemoth should show it's normal shadow on the bridge, but it's higher shadow on terrain where the bridge shows its shadow as well
> * the scrambler: good
> * kinds of armor: good
> * enemy generations: increase their strength by 10%
> * generations: lessen the probability of getting gen2 items. you should not get gen3 items in a 3 map run, only in a 5 or higher. so in map 1, gen 1 only, in map 2 and 3, up to gen 2, and in map 3 and 4, up to gen 3.
> * trenches should better protect infantry
> * impossible: good
> * amphibious: good
> * the scale: good
> * gunboat: increase base speed by 50%, adjust shallows accordingly
> * skimmer: good and main weapon good, but let's introduce some drift to it's movement
> * trial weapon: instead of "stay", "stay in depot"
> * barrel's shadow: good
> * rock: good
> * hedgehog: should spin and fire when one weapon is cooling down
> * scorcher: good
> * the river: good
> * the cleanup: good, but show which units are affected by radar, similar to the command jeep.
> * older: the lights on the monolith should reach 100% further, and lockon to the behemoth that much further as well.
> * keep the convoy questions open
> * everything not mentioned is closed and good

"Map" is his word for a sector of a run (a run is 3 sectors, or 5, or more).

## Which entries each line was about

Each line, the queue's entries it answers (by their titles at `0ef2ca7`), and the questions they asked. **Readings marked the director's are provisional,** taken so the work can go on, and his to overrule; each is recorded as provisional in its §15 row and is to be put to him in the queue's entry for the change when it is built.

- **"light section 12: all good":** "The light, stage 3, section 12: the old pictures and the switch deleted" (`3e111b3`). Approved; it is on `main` and not pushed, and is pushed at his word. Its own questions (whether the boats should be redrawn sooner than the river's section 6, and whether what is left of `src/render/oldPictures/` should move to a truer name) close with it as built: neither is done.
- **"bridges that fall in a city: …":** the five entries "Bridges that fall in a city", sections 1 to 5 (SPEC §16 Q108). The shadow answers section 3's question of whether the step in the hull's shadow as it reaches and leaves a bridge was acceptable or should be eased in: it is to change (**change 1**). The director's reading, provisional: the part of the hull's shadow on the deck is its normal shadow; the part that falls past the deck's edge onto the lower ground, where the bridge's own shadow falls, is thrown from the deck's height; the change happens at the deck's edge, in space, so nothing jumps as the hull drives on, across, or off; the trailer the same; his earlier ruling stands, that the bridge does not shade the hull as it crosses the side edge. Everything else the five entries asked closes as built.
- **"the scrambler: good":** "The scrambler" (Q107).
- **"kinds of armor: good":** "Kinds of armor", sections 1 to 3 (Q105).
- **"enemy generations: increase their strength by 10%":** "Generations, section 3: enemy generations" (Q104). **Change 2.** The director's reading: a Gen 2 or Gen 3 unit's hit points and weapon damage each go up by a tenth (Gen 2 ×1.43 and ×1.265, where they were ×1.3 and ×1.15; Gen 3 ×1.76 and ×1.43, where they were ×1.6 and ×1.3); **provisional:** what a generation costs the enemy in threat and pays in salvage stays as it is, so the added strength is not paid for with fewer units; Gen 1 and the point defence's rate by generation unchanged.
- **"generations: lessen the probability of getting gen2 items. …":** "Generations, section 2: weapon generations" and "Generations, section 1: the armor's grade" (Q104). **Change 3.** The director's reading: sector 1 offers nothing above Gen 1; sectors 2 and 3 up to Gen 2; from sector 4 on, up to Gen 3, so a run of three sectors never sees Gen 3. **Provisional:** "in map 3 and 4, up to gen 3" contradicts the sentence before it and is taken as sectors 4 and 5 and beyond; Gen 2 weapons for sale come up half as often wherever they are allowed; the armor's grade keeps its odds (about a fifth of depots) under the same limits; this holds everywhere the player can get a stepped item. Left for the lead to report: what the core parts' grades are offered by, and whether they already keep to these limits. The enemy's generations by sector are not part of it.
- **"trenches should better protect infantry":** "Trenches, section 1: the trench and its rules, by hand" and "Trenches, section 2: who digs" (Q103). **Change 4.** The director's reading, provisional: troops on foot in a trench take a quarter of direct fire (half, as built) and half of a blast that is not a lobbed shell's (all, as built); a lobbed shell and fire stay whole, as the answers to a trench; not crushed, as now; the game's words on what a trench does kept true.
- **"impossible: good":** "The Impossible difficulty" (Q106), with commendations credited on load.
- **"amphibious: good":** "The amphibious kit" (Q102).
- **"the scale: good":** "The scale: two world units to a metre" (Q101).
- **"gunboat: increase base speed by 50%, adjust shallows accordingly":** "A larger ship crosses the shallows, slowly" (§W8 Q28, which offered keeping it further behind the view, making it faster, or leaving it: faster), and the gunboat in "The river, section 3". **Change 5.** The director's reading: its base speed ×1.5. **Provisional:** "adjust shallows accordingly" is taken as still half of its speed over shallows, so the crossing is half again as fast too; what else is worked out from its speed (the reach it holds, how far behind the view it is kept, its banner's words) is looked at and kept true. The patrol boat unchanged.
- **"skimmer: good and main weapon good, but let's introduce some drift to it's movement":** "The Skimmer: the siege howitzer, tougher skirts, and skirts that carry its start" (Q98, Q100). Both close as built. **Change 6,** the drift: the director's reading, provisional: as it steers its heading answers first and its course follows, so it slides wide through a turn and settles; felt in every turn, never out of control, no worse at holding a lane on a straight; it still never stops or reverses; what it hits is where it is; the amount one number in the hull's data with a URL param; no other hull changes.
- **"trial weapon: instead of "stay", "stay in depot"":** "A warning before a passed trial's weapon goes back" (Q99, which asked about the words and whether it should open on *Stay*). **Change 7:** the choice labelled *Stay* reads *Stay in depot*, fitting its button at both screen sizes. The rest closes as built.
- **"barrel's shadow: good":** "A barrel's shadow no longer shows through its turret". Its question (a barrel still shades a turret it does not belong to) closes as built.
- **"rock: good":** "Rock at different heights" (Q97).
- **"hedgehog: should spin and fire when one weapon is cooling down":** "The Hedgehog and the Scorcher, two new enemy vehicles" (Q95). **Change 8.** The director's reading, provisional: while it has a target in reach it turns its hull, so that as a gun that has fired cools, the next comes round to bear and fires; it keeps up its fire by spinning, and is seen to spin; its guns' own numbers unchanged.
- **"scorcher: good":** the same entry (Q96).
- **"the river: good":** "The river", sections 1 to 4 (§W8 Q1, Q3 to Q27).
- **"the cleanup: good, but show which units are affected by radar, similar to the command jeep.":** the six entries of "The architecture review's cleanup" (steps 2a and 2b, 3a, 3b, 3c, 5, 6c; 6c's look named a mobile radar tracking). **Change 9.** It also answers the mobile radar's entry (Q67), which said served guns carry no mark. The director's reading: a mobile radar shows which units it is giving a track to while it does, in the manner of the jeep's chevrons, pixel art; drawing only, and shown with the light off.
- **"older: the lights on the monolith should reach 100% further, and lockon to the behemoth that much further as well.":** read as a note from the queue's older entries, where the Monolith is met (the nearest is "The Monolith's command post is always the mobile one", Q58); no entry asked about its searchlights (FEATURES §12 "Searchlights"). **Change 10:** the Monolith's searchlights reach twice as far and lock on to the hull from twice as far; whatever in play follows from the lights finding the hull follows from the new distance. How "twice as far" is shared among the numbers that make up the reach and the lock is the lead's to decide and report.
- **"keep the convoy questions open":** "The convoy no longer sticks at water" stays in the queue word for word, and what it points at (FEATURES §7 "Chase convoy, harder", the *Stuck at water* bullet) stays `playtest: pending`. His "still investigating" of Dec 22 stands.
- **"everything not mentioned is closed and good":** every other entry, each closed and approved as built: the secret phrase (Q94); the Monolith's command post always the mobile one (Q58); No extraction ramps five times faster (Q65); the siege tank that catches a braking hull (Q88); buying a depot action (Q87); auto shots falling short, the regiment smaller and closer, the jeep's ring lighter; the command jeep, the laid charge's call, the EMP against charges, a laid laser lane fired (Q78, Q79); the infantry regiment (Q77); the mobile command post (Q73); the APC (Q74); No extraction scores salvage (Q76); the heavy laser tower (Q75); the twin siege tank and the barrage tank (Q72); field trials (Q69); the mobile radar (Q67, but for change 9); jump troops (Q66); No extraction (Q65); sappers (Q63); gun trucks on guard (Q64); a missed objective pays less, and no Monolith on Easy (Q62); the service record (Q61); howitzer pits on a Breach wall (Q59); missile launchers mark the hull; the trailer against rock and trains. **Closed on those words, not chosen one by one:** where an entry or a question offered a choice, what is built stands, and any part of it reopens on his word.

## What stays open

Besides the convoy's entry and its questions, these questions the queue's entries touched stay open, because an open task other than a wait on his play still carries them: SPEC §16 Q58 (the Monolith, his "i think it's currently too easy" of Dec 15, M4); and of Q61, closed as built, its **Next** (the depot's other pools, a completion mark for each hull and Directive, Protocol levels), which is M5's open work. The questions no entry asked are untouched (among them Q53 the attack trains, Q55 the autopilot in urban districts, Q57 the hulls, Q81 the searchlights, and the train's §T18).

## What he said after section 1 (Dec 28, 2026)

Section 1 of the ten changes (changes 2, 3, 5, 7, and 10) was built and put in the queue the same day. His words on it, in the order he gave them.

On the generations a depot offers (change 3), after his look at the depots:

> generations are not balanced right, should get 1-2 gen 2 weapons in sector 2, 2-3 in sector 3, 1-2 gen 3 weapons in sector 4, and 2-3 in sector 5

> titan cannon, heavy laser, railgun, arc projector, ballistic missile launcher are not gen2 weapons, but unique types

> the counts are per depot. titan cannon, heavy laser, railgun, arc projector, ballistic missile launcher should have gen 1, 2 and 3 available

and, on the reading that a unique type's plain one is Gen 1 and its one step Gen 2:

> yes, today's gen 3 railgun becomes gen 2

So the shares became counts per depot, and the five unique types became weapons of Gen 1 to 3 that count like any other (SPEC §15 "Generations the player is offered, by sector (Dec 28)").

Then his answers to the section's questions, numbered as the director's questions were:

> 1. core parts, add-ons and modules stay as is, so that gen 2 upgrades are offered in sectors 1-2, gen 3 in sectors 2-5
> 2. they can be in sector 1
> 3. how is this built?
> 4. stronger generations cost more, so that numbers of enemies don't get huge, but get offset by stronger enemies too
> 5. half again as fast over shallows

- **1:** the core parts' grades, the add-ons, and the modules keep their odds as they are. Settled, as built.
- **2:** the five unique types may be sold in sector 1, at Gen 1. Settled, as built.
- **3:** his question back, on how "map 3 and 4, up to gen 3" was built (sector 1 nothing above Gen 1, sectors 2 and 3 up to Gen 2, sector 4 and after up to Gen 3); answered in chat, and the queue's question on it is kept short until he says.
- **4:** a stronger enemy generation costs more threat, and pays more salvage, in step with its new hit points, by the rule it had from the first (Gen 2 ×1.43, Gen 3 ×1.76): the director's reading, provisional, still asked in the queue (§15 "Enemy generations a tenth stronger (Dec 28)").
- **5:** the gunboat crosses the shallows half again as fast too, as built. Settled (§15 "The gunboat half again as fast (Dec 28)").

Then, on his look at the Monolith's searchlights at twice the reach (change 10):

> reduce the monolith searchlights just a little, so that the player can get to where they are in searching pattern and not on the behemoth

The reach came down a quarter, from 680 to 510 px (half again the first 340), the most the director's brief allowed. On a Class II run out to the Monolith's lead ceiling, the left and right beams let go and search while the middle stays on; a Lance or a Skimmer gets clear of all three. Whether to take off more is asked in the queue (§15 "The Monolith's searchlights reach twice as far (Dec 28)").
