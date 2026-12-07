# 19. Milestones

Each milestone ends playable, tested, and deployable. "Done" means: its list works in the browser, `npm test` and `npm run typecheck` pass, FEATURES.md has its entries, and the user has playtested it or it is in the playtest queue.

## 19.1 Phase 1: the hauling game

| | Name | Done when | SPEC |
|---|---|---|---|
| **M0** | **The deck** | The workspace exists and meets the repo's rules (scripts, `title`, `description`, `base: './'`, an in-development notice). Layers, the RNG streams, the fixed step, commands, and saves are in place. One Dray, both decks on screen; the captain walks by click, climbs ladders, uses stations; pause and speeds. One scripted flight with the helm, the autopilot, and one fault to fix. Determinism guard, one golden replay, originality test. Root CLAUDE.md and README list the game. | 4.3, 8.1–8.3, 9.1–9.3, 17, 18.1–18.3 |
| **M1a** | **The sector** | A sector generates from a seed by simulating its history: places, polities, organisations, people, and ships of note, with a chronicle of causes. Governments, laws, and ports come out of it. The setup form's first parts; the generation screen; the map; the almanac with its chains of causes; the captain's ship and its logbook. `npm run sector` with `--why` and `--life`; property tests; a sweep. **Take the time this needs: the user reads chronicles from several seeds before M1b starts.** | 5, 8.11, 17.6 |
| **M1s** | **The ships** | Between M1a and M1b. The ship design pass of 2026-11-29 built: the spec's ship changes (cramped, squat hulls; superstructure and external systems; the wider component list; landing; EVA; roof surface); the zoomable, scrollable deck view; fixtures with any shape and use spots; the ship builder as a dev tool; the Dray redrawn, with the Whippet's and the Bullock's plans as data. | 2.2, 8.1–8.3, 8.9, 8.12, 18.2 |
| **M1b** | **The trade** | The economy runs. Course plotting, burns, the planner and the lapse for a captain alone. Port screens: dock, market, jobs (hauls, couriers, fares), lender. Cargo, money, the mortgage, payday, Free and Clear's win and repossession. The monthly history step. The event engine with a first handful. Bot v1 and its report. | 5.5, 6, 7.1, 7.3, 10.1–10.4, 14.1, 17.7 |
| **M1b+** | **The money and the black market** | The M1b follow-up (2026-11-30): wires from any port; the bunkering reserve; bot v2 and the freight retune (Q21); brought forward from M4, the back room, sheets per government, a customs check on arrival, fines, the hold, the cell, and the long sentence. | 6.4, 6.7, 6.8, 7.3, 13.1–13.3, 13.6, 17.7 |
| **M2** | **Crew** | Crew generate with full personalities; hiring, firing, and quitting; wage and share; posts, orders, initiative, refusal; watches and fatigue; skills improve; mood, loyalty, bonds; talks; banter; crew events; captain backgrounds. | 9.4, 10.3–10.6, 11, 12 |
| **M2+** | **The first job** | The integrated tutorial (SPEC 20, user 2026-11-30): a set first contract signed with the papers to a port chosen for its work (in reach, a job board), signed for ashore; the shipper's slip with nine steps ticked by the sim, pencil hints, put away and taken out; skipped from the form's Help part. Both bots take it; the goldens fly it. | 4.5.1, 7.1, 9.5, 18.6 |
| **M3** | **Upkeep** (built 2026-11-30, `8c8f456`; [08-ship-upkeep.md](08-ship-upkeep.md)) | Wear, ceilings, tells, faults, the four kinds of fixing, spares grades; supplies running out and being adrift; fire and vacuum; sound, with the drive's hum following its condition; the Whippet and the Bullock; yards; the ship's quirks, marks, and things left aboard. | 8.4–8.11, 18.5 |
| **M3+** | **New debt** | Built right after M3 (SPEC 20, user 2026-11-30): the application for an advance when she can't pay for a tow, fuel, rations, or the yard (and at any lender's desk); creditors drawn from the sector, each on its own terms; bills on the 1st paid by hand; falling behind (letters, fees, a worse rate, jobs demanded, her name); their jobs through the job system; the form's Terms part; the bots borrow when stuck. Collectors wait for M4. | 7.3, 7.3.1, 4.5 |
| **M4** | **Law and trouble** (built 2026-11-30: M4a the law, death, the epitaph, [13-law-built.md](13-law-built.md); M4b other ships, chases, pirates, text fights, gear, crew in hazards, [15-trouble-built.md](15-trouble-built.md)) | The port and system authorities, charges that travel; permits, forgeries, hidden compartments, the declaration; inspections on the deck; bribes and bluffs; impound for a lien; notices; other ships on the scope; patrols and chases; pirates and collectors (the mortgage's and new debt's, SPEC 7.3.1); text fights; gear; death and the epitaph. (Sheets per government, the back room, customs on arrival, fines, cells, and the long sentence came early, M1b+.) | 10.7, 11.5–11.6, 13, 14.4, 15.1 |
| **M5** | **A living sector** (built 2026-11-30, `0fb5859`: M5a contacts, their jobs and bad ideas, salvage, rumours, stories, politics monthly, the almanac, [14-living-built.md](14-living-built.md); M5b the full event set, Open Sky, the register of captains and its unlocks, starting again, [16.5](16-legacy.md). The in-development notice is ready to come off when the user says) | Contacts and trust; smuggling, salvage, and bad-idea jobs; rumours and stories; politics moving each month; the almanac; the full event set; Open Sky; the legacy and both ways to start again. The in-development notice comes off. | 5.5, 5.8, 7.1–7.2, 14, 16 |
| **M5+** | **The mail** (the user, 2026-12-01; built 2026-12-01, items 1-11) | Mail is posted by the sector's ties and waits at post offices; she carries sacks for pay and on mail contracts; her name with each post; the mail carries the news and her own letters; contraband in the sacks and the seal; mail events; sacks drawn in the hold; bots carry mail | 7.6, 7.1, 7.5, 5.8, 13, 14.1, 18.6 |
| **M5s** | **The sky** (the user, 2026-12-04; built 2026-12-04, items 1-9) | Stars born, living, and dying by their mass, deciding their bodies; nebulae, dark clouds, dust lanes, remnants, magnetic fields, clusters, and rogue planets between the systems; their effects on a trip (days, sight, wear, comms, flares, belts); the chart, the system map, the ship's backdrop, and the gazetteer show them | 5.10, 5.1, 10.7, 8.4, 18.1 |
| **M5L** | **The living lanes** (the user, 2026-12-04; items 1-11 built 2026-12-04: way stations for the captain and the clerk by her name at the user's word) | Every ton in a hull: the fleet, its voyages, hulls fitted out and laid up; ships on the chart, the harbour's board, masters in the bar, real hulls on the scope; the mail and news by hull; raiders and cutters as hulls; war on the lanes; the history's yearly rules in play; orbits and the day's distances; weather. SPEC 6.9, 5.11 | The bot's numbers before and after; a `fleet` scene; a sector left alone for a year changes, and the chart shows it |
| **Cards** | **The card table** (the user, 2026-12-04; built 2026-12-04; more games later) | Short Haul at the bar: three cards, a draw, a bet and a raise, against the people in port by their character, reads off Talking, three stakes by the port; the house always wins in the end. SPEC 7.7 | The `cards` scene; a night ends ahead about three times in ten, nobody is ahead after fifty; no mark made or lost but the chairs' charges. Gaming against the law by each government's own law on the tables, with a history (5.3): the game in the back room, an informer some days, a look at the table, the watch, the sergeant's price (2026-12-05) |

The setup form (SPEC 4.5) starts at M1a with the applicant and sector parts, and each later milestone adds the options for what it builds.

## 19.2 Phase 2: guns and company
Each starts with a design pass with the user (Q9–Q11).

| | Name | Adds | SPEC |
|---|---|---|---|
| **M6** | Ship combat | Guns, hardpoints, gunners, damage, pirates and patrols as fighting ships | 15.2 |
| **M7** | Fights on deck | Real-time fights on deck plans; boarding both ways; derelicts; stations as plans | 15.3 |
| **M8** | Passengers | Passengers as people on the deck | 7.4 |
| **M9** | More | Ship classes, refits at a yard with the ship builder, backgrounds, scenarios, bounty and escort jobs | 4.4, 7.1, 8.9, 8.12 |

Noted for phase 2 (the user, 2026-11-30): supplies kept somewhere for real (SPEC 8.7): a galley fire burns the rations, a vented stores room spoils them, the cook fetches from the stores. Today they are only drawn where they are kept.
| **M10** | Site maps | Off-ship fights on small maps | 15.4 |

## 19.3 Working through a milestone
The user clears context often. Whatever is not in the docs is lost, so the docs are kept current **as the work goes**, and kept small so a fresh session reads little.

**[TODO.md](../TODO.md) is the hand-off and the checklist.**
- **Hand-off notes** at the top, ten lines at most: what was just finished, what is half-done and in what state, and the exact next step. **Update them after every task**, not only at the end of a session.
- **The current milestone is a checklist** (`- [ ]`), written before any of its code. Each item is something one session can finish and test, with the SPEC sections it needs. Tick an item (`- [x]`) when it works and is tested. Mark the one in progress.
- Ticked items stay until the milestone is done, so progress is visible. Then the milestone collapses to one line with its date.
- Later milestones stay as one line each until they are current.
- A **playtest queue** lists what needs the user's eyes, with how to see it.
- New tasks and follow-ups found along the way go on the list at once.

**[MAP.md](../MAP.md) is where it lives** (2026-12-07): one entry a milestone or item, in the order built, with its files and its FEATURES sections. It was `CLAUDE.md`'s Status until that paragraph passed 16,000 characters and every session, and every agent of an orchestrated build, loaded it whole. `CLAUDE.md` keeps the rules and a few lines of status; a thing built adds an entry to the map, and to `CLAUDE.md` only a rule the code now relies on (its *Kept true* list).

**[FEATURES.md](../FEATURES.md) is what has been built**, filed by game system, with a contents list at the top. Each entry: a tag line (milestone · commit or `uncommitted` · `playtest: pending/approved/n/a` · SPEC sections), two or three lines on what it does, the key files and symbols, tuning values, and anything that bit (**Gotcha:**). Write the entry in the same session the item is ticked.

**Keep both small.** Notes, not narrative: no history of how something came to be, no restating the spec, no code that the file itself shows. If FEATURES.md passes about 300 lines, split it by system into `docs/features/` with an index, as the spec is split.

**A session starts** with the hand-off notes, then only the spec sections and FEATURES entries the next item names.
