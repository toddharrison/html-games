# Deadhead — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 19.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it and it leaves this file (finished checklists and old hand-off notes: [features/00-build-log.md](features/00-build-log.md)). Also: [PLAYTEST.md](PLAYTEST.md) (what to look at, by feature), [KNOWN.md](KNOWN.md) (gaps found while building).

## Hand-off notes
- **Released:** 0.3.0 (2026-12-05, tag `deadhead-v0.3.0`). On `main` since, not pushed: the playtest of 2026-12-05 and the band (`f95d15e`, FEATURES §122-§132); then in `1ecbfba`, with the night's list below: the log's size and the shelf (§133, §134), the evening's playtest (§135-§141; its docs are written: SPEC 8.11, 10.6, 14.1, 18.2, 18.3, SPEC 20's "evening's playtest" block, Q76 answered). The next release is a minor bump.
- **The night's list of 2026-12-05 is done but for items 7-9** (FEATURES §142-§148, committed `1ecbfba`). Finished on 2026-12-06 and **not committed:** the goldens re-recorded (`b8fe6a08` / `c2f0125e`; the first job goes to port 6), the lift's test on `live-1`, the tables' test on `tour-372`'s commune, the spec edits (5.2.8, 5.5, 5.7, 5.10.3, 8.11, 9.1, 10.3, 13.4, 18.3) and SPEC 20's block, the moved seeds in CLAUDE.md, PLAYTEST.md, and FEATURES, the bots' before → after (§147), and the tour's `clearLaw` answering an event before it signs (SPEC 14.1).
- **Where the code stands:** typecheck passes; `npm test` 1338 of 1338; the tour in full passes (20 sections, 160 shots, 166 s).
- **Next: the user's eye on the seven plans, then item 7 of the ships' checklist below** (the commercial four in the history, the fleet, the lots, and the form; every seed's history changes). All seven are drawn (2026-12-06): the Sumpter (v2), the Hackney, the Tun, the Mule, the Cutter, the Mastiff, and the Palfrey wait on the user's eye (`docs/ships.md`, each "not yet approved"). How a plan was drawn: the data written by hand, compiled and checked in a scratch script (`compilePlan`, `checkPlan(plan, NEEDS_FIXTURES)`, `planPicture`), the file written by `sim/builder.ts` `planSource` with a head comment added; then `PLANS`, `CLASSES` (widen its key), `RACKS`, `MEDICAL.room`, the `want` table in `tests/deck.test.ts`, `SHIPS` in `scripts/tour.mjs`, `docs/ships.md`. Committed on branch `deadhead-ships` (`3ef5a1c`: the night's list closed, §149-§151, the design pass); the Sumpter in `395cb39`; the Hackney, the Sumpter's tenth hold row, and the loosened squat rule in `7d85570`; the Tun in `69014bc`; the Mule in `5cb0474`; the Cutter and the Mule's fix in `05888c5`; the Mastiff in `b93c980`; the Palfrey (§158) is not committed. **The Sumpter was redrawn (v2: two hulls and a neck) after the user's look at v1** ("the ships should look different from each other"): give each plan to come an outline of its own (SPEC 8.9.1), and keep it inside the squat rule (`tests/deck.test.ts`: never more than two fifths longer than wide, loosened by the user 2026-12-06). Shapes used so far: Whippet a dart, Dray one hull with wings amidships, Bullock a brick, Sumpter head-neck-body, Hackney twin hulls, Tun casks on a spine with the house aft, Mule a yoke wider than long with a drive on each arm, Cutter an arrowhead whose hull widens in steps, Mastiff a lozenge widest amidships with a double hull, Palfrey a teardrop widest at the bow shoulders (the stateroom in the bow, the bridge behind it). **A hull that steps in:** run the bulkhead across the step the wider width, or `unsealed` fires on the corner (§158). **After drawing a plan, check every outside part can be reached** (§156; `tests/upkeep.test.ts` does). **A full `npm test` on a busy machine times out in places:** check `uptime` and run `npx vitest run --maxWorkers=3`. **For item 7, the Tun:** she has no hold room (§154 lists what in play takes one for granted). **For item 7:** the Hackney's mail room is only a room (sacks are still stowed in the hold), and her fares have cabins nobody walks to yet. **Drawing a plan:** the first `bed` is the captain's and the first `desk` hers, so other berths are `bunk`s and no other room gets a desk. **After any history change: `npm run repin -w deadhead`** (add `-- --goldens` when the goldens are meant to move), then `npm test`, then the tour.
- **Also 2026-12-06 (§149):** the smuggler bot takes only a load that fits behind the panels (8/6/6/0 of 20, was 6/8/6/0), and a port's name in the system view keeps clear of the star.
- **Found on the way, not acted on (KNOWN.md, top):** the bot casts off with a fault that came in port and dies of it; rations run out on a long leg.
- **Answered in the conversation:** why the map regenerated (§146: SPEC 5.7's checks fail about 2 sectors in 5; the player now never watches a history that is thrown away).

## The night's list (the user, 2026-12-05)
- [x] 1. **Inspectors walk the cargo.** §142.
- [x] 2. **Standing room.** §143.
- [x] 3. **Planets on the chart.** §145.
- [x] 4. **Why the map regenerates**, and the reason said. §146.
- [x] 5. **Lenders hold several hulls.** §147, §148.
- [x] 6. **The watch stands down in port** (added mid-way). §144.
- Items 7 (more ships), 8 (refits), and 9 (fewer seeds that fail) became the checklist below after the design pass of 2026-12-06 (SPEC 8.9.1, 8.10, 8.12; SPEC 20's block). 9a (relaxing SPEC 5.7 so fewer sectors are made again) is not asked for.

## Ships and refits (the design pass of 2026-12-06)
Each plan: the data file in `src/content/ships/`, drawn in the builder or by hand, passing `sim/plan.ts`; its row in `CLASSES`; `docs/ships.md`; the tour's `builder` shot. Every number provisional.
- [x] 1. **Pinned seeds found again by a command** (`npm run repin`; built another way than first written: no scene writes into a sector). §150.
- [x] 2. **The plan in the save, and her numbers from it.** §151.
- [x] 3. **The Sumpter.** §152. Redrawn as v2 (two hulls and a neck; 25 x 31 since the squat rule was loosened). *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=sumpter`): changes to her drawing come back here.
- [x] 4. **The Hackney.** §153. Twin hulls. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=hackney`).
- [x] 5. **The Tun.** §154. Casks on a spine, no hold room. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=tun`).
- [x] 6. **The Mule.** §155. A yoke, two drives. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=mule`).
- [ ] 7. **The commercial four in the history, the fleet, the lots, and the form:** yards build by what the port's trade asked for; the fleet carries by class; the Mule is the tow. Every seed's history changes. SPEC 8.9.1, 5.2.2, 6.9.1, 8.8.
- [ ] 7a. **Distress calls** (the user, 2026-12-06): hulls of the fleet in trouble for a cause, the call heard by range and sky, a Mule putting out, the captain answering (fuel, spares, rations, a hand's hours, people taken off; the tow in a Mule) or passing by; a lure; her own call. A frame in SPEC 6.9.10: settle its numbers with the user first. After item 7.
- [x] 8. **The Cutter.** §156. An arrowhead in four steps, the brig. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=cutter`). (`cutter` is already a class in the history and on the scope: item 11.)
- [x] 9. **The Mastiff.** §157. An armoured lozenge, a magazine, four empty hardpoints. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=mastiff`).
- [x] 10. **The Palfrey.** §158. A teardrop, the stateroom in the bow, a mail room. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=palfrey`).
- [ ] 11. **Government hulls in the history and in play:** built by navy and war, a Palfrey at a capital, decommissioned to a lot as surplus for a cause, remembered by its government's patrols; contacts by class; a ship alongside drawn from her plan. SPEC 8.9.1, 8.11, 10.7, 6.9.7.
- [ ] 12. **A refit in the sim:** the command (a list of changes to her plan), the refit's rules over `sim/plan.ts`, prices and days, held in the yard, her history. SPEC 8.12.
- [ ] 13. **The drawing table at a yard** (the builder's editor on paper, the estimate, red pencil). SPEC 8.12, 18.6.
- [ ] 14. **The ship trade at a yard:** buy, sell, trade in, the mortgage moves. SPEC 8.10.
- [ ] 15. **The bots, the tour, the playtest lines** for all of it; the bots' before → after.

## Open from earlier lists
- [ ] **More games at the card table** (the user: liar's dice too): liar's dice first (among people, no house), then a house game of pure odds; then cheating, crew gamblers, staking cargo or the ship, sound. SPEC 7.7.
- [ ] *Left of the law at the tables:* an arrest at a raid where she is wanted; the others minding who was there; an informer she knows costing trust; the bots at a table.
- [ ] *Her post, if the playtest asks:* a file of everything sent; a sound when post is picked up; a bill's envelope clearing itself once paid.
- *Left from finished items, one line each* (built when asked or a playtest wants them): more tunes, a volume, tunes for places (§132); a hand asking for a tool, a gift that is theirs (§124, Q75); the chart's layers kept, pinch to zoom (§127); the bots standing drinks, the market report's wrap checked (§130, Q74); masters in the bar, speaking a hull (§108); raiders and cutters as hulls, ransom, bounties, bands ending (§110, §111); a rush drawing hands, a ghost port's look, her lender failing (§112); the course bending to a moving port (§113); comets, a dark beacon, a rough entry (§114); unplanned way-station calls, credit at the pumps (§117).

## Waiting on the user
- The playtest ([PLAYTEST.md](PLAYTEST.md)) and answers to Q64-Q66, Q69, Q70, Q74, Q75 (SPEC 21; next question Q77); the band heard (§132).
- Whether the in-development notice comes off (Q13, Q1).
