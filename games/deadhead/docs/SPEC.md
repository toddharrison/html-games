# Don't Be a Deadhead — Game Specification (index)

The full title is **Don't Be a Deadhead**; the short name everywhere else is **Deadhead**, and the slug is `deadhead`.

Status: **draft 2, 2026-11-29.** M0, M1a, M1s, M1b, M1b's follow-up, M2, the first job, the playtest kit, M3 (upkeep), new debt, M4a (the law, death, the epitaph), M4b (other ships, chases, pirates, text fights, gear), and M5 (contacts, salvage, rumours, stories, politics monthly, the full event set, Open Sky, the legacy) are built (see [FEATURES.md](FEATURES.md)); the newest decisions are at the top of [spec/20-decisions.md](spec/20-decisions.md). The design was settled in one brainstorm (recorded in [spec/20-decisions.md](spec/20-decisions.md)); the build order is in [spec/19-milestones.md](spec/19-milestones.md), and the current work is in [TODO.md](TODO.md).

The spec is split **one file per section** in [spec/](spec/), so a session reads only what its task needs. Section numbers (`SPEC 8.4`, `Q7`) are what code comments and the other docs cite. Paths in the spec are relative to `games/deadhead/`. The repo-wide rules are in the root [CLAUDE.md](../../../CLAUDE.md).

**Phase 1** (M0–M5, with M1 in two parts) is a complete hauling and smuggling game. **Phase 2** (M6–M10) adds ship combat, fights on deck, passengers as people, and more. Sections marked *phase 2* are a frame to design against, not a final design: each gets a design pass with the user before its milestone starts.

## Where to look

| § | File | What it covers | Read it when |
|---|---|---|---|
| 1 | [spec/01-summary.md](spec/01-summary.md) | The pitch, the facts table | Once |
| 2 | [spec/02-pillars.md](spec/02-pillars.md) | The eight design pillars and what each rules out | Settling a design argument |
| 3 | [spec/03-originality.md](spec/03-originality.md) | What may not come from the inspirations; the banned-terms test | Writing any text, names, or content |
| 4 | [spec/04-structure.md](spec/04-structure.md) | The loop, the three layers, **time and its two paces (4.3)**, modes, **the setup form (4.5)**, **the first job and the shipper's slip (4.5.1)**, endings, saving | The game loop, the clock, saves, modes, run options, the tutorial |
| 5 | [spec/05-sector.md](spec/05-sector.md) | Geography, governments, ports, politics during play, names, validation, the almanac, **open hostility (5.9)** | Sector generation, politics, wars |
| 5.2 | [spec/05-history.md](spec/05-history.md) | **The history simulation:** what is simulated, the year, causes, what it leaves, scale and time, checking it | Any work on generation or the chronicle |
| 5.10 | [spec/05-sky.md](spec/05-sky.md) | **The sky:** stars born, living, and dying by their mass; bodies by their star; nebulae, clouds, dust, remnants, fields between the systems; what they do to a trip; how they are shown | Sector generation, the chart, transit, sight |
| 5.11 | [spec/05-motion.md](spec/05-motion.md) | **The sky in motion:** orbits and the day's distances, weather with causes (flares, storms, comets, fronts, a dark beacon) | Orbits, distances, weather, forecasts |
| 6 | [spec/06-economy.md](spec/06-economy.md) | Goods, production, prices, background traffic, what the captain knows, port services | Markets, prices, ports |
| 6.9 | [spec/06-fleet.md](spec/06-fleet.md) | **The fleet:** every ton in a hull that exists; voyages, hulls fitted out and laid up, the mail and news by hull, raiders and cutters, war on the lanes, boom and bust | Traffic, other ships, what moves without her |
| 7 | [spec/07-work.md](spec/07-work.md) | Jobs, contacts, debt (the mortgage; **new debt, 7.3.1**), passengers, reputation, **the mail (7.6)**, **the card table (7.7)** | Jobs, contacts, the mortgage, other creditors, gambling |
| 8 | [spec/08-ship.md](spec/08-ship.md); [spec/08-ship-upkeep.md](spec/08-ship-upkeep.md) (as built at M3) | Deck plans (tiles, roof, superstructure), rooms and fixtures, the 17 components, outside work, **wear and faults (8.4–8.6)**, supplies, hazards, ship classes, yards, **the ship's own history (8.11)**, the ship builder (8.12) | Anything about the ship |
| 9 | [spec/09-deck.md](spec/09-deck.md) | Play on the deck: movement, tasks, orders, crew initiative, what each station gives | Deck play, crew behaviour on deck |
| 10 | [spec/10-transit.md](spec/10-transit.md) | Plotting a course, **the planner (10.3)**, the time-lapse, watches, fatigue, contacts and chases (built: 15a) | Travel, the planner, chases |
| 11 | [spec/11-people.md](spec/11-people.md) | Skills, **the check (11.2)**, improvement, the captain and backgrounds, wounds, gear | Any skill check, the captain |
| 12 | [spec/12-crew.md](spec/12-crew.md) | Generating crew, personality, pay, mood and loyalty, hiring and firing, banter | Crew |
| 13 | [spec/13-law.md](spec/13-law.md); [spec/13-law-built.md](spec/13-law-built.md) (as built at M4a) | Authorities, laws, charges and standing, inspections, penalties, papers; **charges that travel, the declaration, the inspectors, bribes and bluffs, permits, forgeries, compartments, the impound, collectors (13a)** | Law |
| 14 | [spec/14-events.md](spec/14-events.md); [spec/14-living-built.md](spec/14-living-built.md) (as built at M5a) | **The event engine (14.1)**, rumours, stories, the run's log and the epitaph; **contacts and trust, their jobs, bad ideas, salvage, rumours, stories, politics monthly, the almanac (14a)** | Writing or running events, rumours, contacts |
| 15 | [spec/15-fights.md](spec/15-fights.md); [spec/15-trouble-built.md](spec/15-trouble-built.md) (as built at M4b) | Text fights (phase 1); ship combat, deck fights, site maps (*phase 2*); **contacts, the scope, chases, who comes alongside, text fights, gear, crew in hazards (15a)** | Any fight, the scope, pirates, patrols, gear |
| 16 | [spec/16-legacy.md](spec/16-legacy.md) | New Game Plus: unlocks, the same sector years later, tales; **as built at M5b (16.5)** | Legacy work |
| 17 | [spec/17-technical.md](spec/17-technical.md) | Stack, **layers (17.2)**, **determinism (17.3)**, commands and replays, saves, testing, the bot | Any code change (CLAUDE.md has the short form) |
| 18 | [spec/18-presentation.md](spec/18-presentation.md) | The look, screen layout, controls, the text's voice, sound, **the interface as things in the world (18.6)** | Rendering, UI, text, sound, designing any screen |
| 19 | [spec/19-milestones.md](spec/19-milestones.md) | M0–M10 (M1 is M1a and M1b) and what "done" means for each, **how work is tracked (19.3)** | Planning |
| 20 | [spec/20-decisions.md](spec/20-decisions.md) | Every decision, dated, newest first | Checking why something is the way it is |
| 21 | [spec/21-questions.md](spec/21-questions.md) | Open questions, each with the option taken for now | Raising a question (next number: Q105) or answering one |

## Numbers

Every number in the spec marked *(tuning)* is a starting value. Build it as written, measure it with the bot (SPEC 17.7), report what the bot found, and change it only when the user asks.

## Keeping it tidy

- A design decision made in conversation goes into the section file it changes **and** a dated row in [20-decisions.md](spec/20-decisions.md) (newest block first). A new question goes at the end of [21-questions.md](spec/21-questions.md) with the next number.
- **Keep docs small.** Each section file is about one thing, in tables and short rules, not essays. If one grows past about 120 lines, split it into `NN-name-part.md` files and add them to the table above. The same goes for TODO.md and FEATURES.md (SPEC 19.3).
- Bump the draft number and the status line above when a round of decisions lands.

## Draft history

- **The ship design pass (2026-11-29; into the spec 2026-11-30):** cramped squat ships with superstructure and external systems; fixtures; 17 components; the roof surface; EVA; the zoomable view (2.2, 8.1-8.3, 8.6, 8.9, 18.2); drawings in [ships.md](ships.md).
- **Draft 2 (2026-11-29):** the history simulation deepened and given its own file (5.2); the ship's own history (8.11); open hostility (5.9); the setup form (4.5); the interface as things in the world (18.6); M1 split in two.
- **Draft 1 (2026-11-29):** the whole design, from the first brainstorm.
