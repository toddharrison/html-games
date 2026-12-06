# Deadhead — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 19.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it and it leaves this file (finished checklists and old hand-off notes: [features/00-build-log.md](features/00-build-log.md)). Also: [PLAYTEST.md](PLAYTEST.md) (what to look at, by feature), [KNOWN.md](KNOWN.md) (gaps found while building).

## Hand-off notes
- **Released:** 0.3.0 (2026-12-05, tag `deadhead-v0.3.0`). Committed on `main` since, not pushed: the playtest of 2026-12-05 and the band (`f95d15e`, FEATURES §122-§132). **Uncommitted** (all in one working tree, with the night's list below): the log's size and the shelf (§133, §134), the evening's playtest (§135-§141; its docs are written: SPEC 8.11, 10.6, 14.1, 18.2, 18.3, SPEC 20's "evening's playtest" block, Q76 answered). The next release is a minor bump.
- **In progress, uncommitted: the night's list of 2026-12-05** (the user's message: lenders' lots, more ship designs, refits, the map regenerating, inspectors, standing room, planets on the chart; then "crew should stop their watch bill tasks when in port"). Built and written up: FEATURES §142-§148. Not yet done for them: their SPEC section edits and SPEC 20 rows; the bots' before → after; the tour in full.
- **Where the code stands:** typecheck passes. `npm test`: everything passes but what the lenders' lots moved (every seed's history changed):
  - The goldens: re-record with the scratchpad's `regold.ts` (or `playFirstFlight` by hand) into `src/tools/goldens.ts` (were `ad3f7745` / `ca88443d`).
  - `tests/living.test.ts`: pinned to `tour-12` (was `tour-64`); only "a bad idea's steps are events at their ports" fails, because its own seed `live-21` no longer has a fixer or fence offering the lift: find a seed that does.
  - `tests/gamingLaw.test.ts` "in play, a government in debt may let the tables back" fails on `tour-361`: find a seed (or a government) where it turns within 120 months.
  - The pinned seeds already moved in `src/tools/scenes.ts`, `scripts/tour.mjs`, and the tests: `tour-76` → `tour-361` (gaming lawful at the start, every scene plays), `tour-121` → `tour-372` (gaming banned at the start), `pirate-89`/`pirate-116`/`pirate-47` → `pirate-77`; `sky-20` stands; `upkeep.test.ts`'s no-Bullock seed `bot-27` → `pirate-36`. Still to move: both CLAUDE.md files, the README, SPEC 20's seed notes, PLAYTEST.md's lines (its header says how to read them meanwhile).
- **Answered in the conversation:** why the map regenerated (§146: SPEC 5.7's checks fail about 2 sectors in 5; the player now never watches a history that is thrown away).

## The night's list (the user, 2026-12-05)
- [x] 1. **Inspectors walk the cargo.** §142.
- [x] 2. **Standing room.** §143.
- [x] 3. **Planets on the chart.** §145.
- [x] 4. **Why the map regenerates**, and the reason said. §146.
- [x] 5. **Lenders hold several hulls.** §147, §148. *Left:* the goldens, two tests' seeds, the bots, the docs (above).
- [x] 6. **The watch stands down in port** (added mid-way). §144.
- [ ] 7. **More ship designs: commercial, patrol, military, government.** Not started. Today: three playable classes (Dray, Whippet, Bullock), the cutter and the colony ship as names in the history only. Needs a design pass with the user first (SPEC 8.9 is the classes' frame; phase-2 rule): which are playable and which only met (the fleet, patrols, pirates), what each class is for, how the history builds them. Recommendation: four or five freighters across sizes first (they feed the fleet and the lenders' lots), then a patrol cutter and a gunboat drawn for the contacts already in play.
- [ ] 8. **Refits in port: add, replace, and rearrange systems and walls.** Not started. Needs the same design pass (SPEC 8.10 yards is phase 1's frame; the dev-only builder `/builder.html` and `sim/plan.ts`'s checks are the base). Recommendation: a yard's refit as a paper plan of her decks, where fixtures are moved, added (a second tank, a bigger hold, a compartment), or taken out, and walls between rooms moved, each priced and taking days, checked by `sim/plan.ts` before it is signed; her plan then lives in the save (today plans are code: `PLANS` in `sim/plans.ts`).
- [ ] 9. **Fewer seeds that fail** (the user asked whether we should). Two different things: (a) *sectors made again* (§146) cost the player nothing now; relaxing SPEC 5.7's "two governments" would cut most of them, but it is a design rule, so only if the user wants it. (b) *scenes and tests pinned to seeds* break whenever the history changes because a scene finds its situation in the sector (pirates near the start, a back room in reach, a fixer with a bad idea). Recommendation: make the fragile scenes set up their situation where the sector lacks it (recorded as cheats, as the tour's shortcuts are), so a history change moves no pins. Not started.

## Open from earlier lists
- [ ] **More games at the card table** (the user: liar's dice too): liar's dice first (among people, no house), then a house game of pure odds; then cheating, crew gamblers, staking cargo or the ship, sound. SPEC 7.7.
- [ ] *Left of the law at the tables:* an arrest at a raid where she is wanted; the others minding who was there; an informer she knows costing trust; the bots at a table.
- [ ] *Her post, if the playtest asks:* a file of everything sent; a sound when post is picked up; a bill's envelope clearing itself once paid.
- *Left from finished items, one line each* (built when asked or a playtest wants them): more tunes, a volume, tunes for places (§132); a hand asking for a tool, a gift that is theirs (§124, Q75); the chart's layers kept, pinch to zoom (§127); the bots standing drinks, the market report's wrap checked (§130, Q74); masters in the bar, speaking a hull (§108); raiders and cutters as hulls, ransom, bounties, bands ending (§110, §111); a rush drawing hands, a ghost port's look, her lender failing (§112); the course bending to a moving port (§113); comets, a dark beacon, a rough entry (§114); unplanned way-station calls, credit at the pumps (§117).

## Waiting on the user
- The playtest ([PLAYTEST.md](PLAYTEST.md)) and answers to Q64-Q66, Q69, Q70, Q74, Q75 (SPEC 21; next question Q77); the band heard (§132).
- Whether the in-development notice comes off (Q13, Q1).
- The design pass for items 7 and 8 above.
