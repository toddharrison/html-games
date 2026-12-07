# Deadhead — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 19.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it and it leaves this file (finished checklists and old hand-off notes: [features/00-build-log.md](features/00-build-log.md)). Also: [PLAYTEST.md](PLAYTEST.md) (what to look at, by feature), [KNOWN.md](KNOWN.md) (gaps found while building).

## Hand-off notes
- **Released:** 0.3.0 (2026-12-05, tag `deadhead-v0.3.0`). On `main` since, not pushed: the playtest of 2026-12-05 and the band (`f95d15e`, FEATURES §122-§132); then in `1ecbfba`, with the night's list below: the log's size and the shelf (§133, §134), the evening's playtest (§135-§141; its docs are written: SPEC 8.11, 10.6, 14.1, 18.2, 18.3, SPEC 20's "evening's playtest" block, Q76 answered). The next release is a minor bump.
- **The night's list of 2026-12-05 is done** (FEATURES §142-§148, `1ecbfba`; its last pieces and the design pass for ships in `3ef5a1c` on branch `deadhead-ships`).
- **Where the code stands:** typecheck passes; `npm test` 1426 of 1426; the whole tour passes. Save schema 27.
- **Items 7 and 7a are committed** (`5704a42` §159, `4093727` §160). 7a's numbers were taken while building and still wait on the user (Q78-Q81).
- **Item 11, government hulls, is built and not committed** (2026-12-07, §161; SPEC 8.9.1 as built). Governments build cutters, Mastiffs, and a Palfrey for causes and strike them off to a lender's lot; she may start in one from the form; her old navy's patrols find her through cover and say so; patrols come in a named hull of their navy (a Mastiff where a war is fought), a band in a fast hull it took, a capital's Palfrey passes; a ship alongside is her class's plan. **Provisional, for the user:** `SHIPS.navy` and `PATROL`, and Q82 (what remembering does), Q83 (a band flies only a fast hull it took), Q84 (the three on the form from the first run), Q85 (a ship alongside mostly out of the view). Every seed's history changed: pins re-found, five new pins with rules (`firstFlight`, `post`, `wayCall`, `fleetByClass`, `surplus`), goldens `61020b58` / `3216a681`. Bots before → after: v2 0/10/10/0 → 0/10/10/0; v3 two 0/14/6/0 → 0/9/11/0; v4 alone 10/6/4/0 (452) → 11/6/3/0 (328); v4 two 8/11/1/0 (374) → 6/11/3/0 (401); the smuggler 6/11/3/0 (341) → 11/7/2/0 (419). New sectors, not a change aimed at the bots; nothing retuned.
- **Next:** the user's answers (Q77-Q85), then item 12 (a refit in the sim). All seven plans still wait on the user's eye (`docs/ships.md`, each "not yet approved"). How a plan was drawn: the data written by hand, compiled and checked in a scratch script (`compilePlan`, `checkPlan(plan, NEEDS_FIXTURES)`, `planPicture`), the file written by `sim/builder.ts` `planSource` with a head comment added; then `PLANS`, `CLASSES`, `RACKS`, `MEDICAL.room`, the `want` table in `tests/deck.test.ts`, `SHIPS` in `scripts/tour.mjs`, `docs/ships.md`. A class that trades joins `TRADE_CLASSES` and every table keyed by it (the typecheck names them); a government's kind joins `GOV_CLASSES`, `SEEN.at`, `SPEED.of`, `contact.cls.*`, `ORGS.shipPrice`, `LIVING.yields`. Branch `deadhead-ships` (not merged to `main`).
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
- [x] 7. **The commercial four in the history, the fleet, the lots, and the form.** §159. *Provisional, for the user:* the four open on the form, one price for the first hull (Q77), the tow's hours and fee as they were (Q78).
- [x] 7a. **Distress calls.** §160. *Provisional, for the user:* every number (Q79-Q81), the call as an event slip not a contact report, the tow's hours as they were (Q78).
- [x] 8. **The Cutter.** §156. An arrowhead in four steps, the brig. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=cutter`). (`cutter` is already a class in the history and on the scope: item 11.)
- [x] 9. **The Mastiff.** §157. An armoured lozenge, a magazine, four empty hardpoints. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=mastiff`).
- [x] 10. **The Palfrey.** §158. A teardrop, the stateroom in the bow, a mail room. *Waiting on the user's eye* (`docs/ships.md`, `/builder.html?ship=palfrey`).
- [x] 11. **Government hulls in the history and in play.** §161. *Provisional, for the user:* the navy's numbers, what remembering does (Q82), what a band flies (Q83), the three on the form (Q84), the ship alongside's size (Q85).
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
- The playtest ([PLAYTEST.md](PLAYTEST.md)) and answers to Q64-Q66, Q69, Q70, Q74, Q75, Q77-Q85 (SPEC 21; next question Q86); the band heard (§132).
- Whether the in-development notice comes off (Q13, Q1).
