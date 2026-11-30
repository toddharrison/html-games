# Deadhead — TODO

The hand-off between sessions and the checklist. Rules: SPEC 19.3. Update the hand-off notes after every task.

## Hand-off notes
- **Done:** M1a, every item below (2026-11-30, `aae101b`). FEATURES §12-16. deadhead: 269 tests, typecheck, build, tour (20 shots in `renders/tour/`), sweep (1,000 default sectors and 243 of every form) all pass. Goldens `9e648655` / `2d67f086`. The user's "ships land" decision is in (SPEC 5.4).
- **Waiting on the user:** reading chronicles from several seeds (playtest queue) before M1b; Q18-Q20; the provisional M1a rows at the top of `spec/20-decisions.md`.
- **Next:** M1s (the ships), which doesn't wait on the chronicles: write its checklist first (SPEC 19.1 M1s, [ships.md](ships.md)). M1b only once the user has read the chronicles. Collapse M1a to one line when the user accepts it.

## M1a: the sector
Read for all of it: SPEC 5 (`05-sector.md`, `05-history.md`), 17.3, 17.6. Per item, the sections named. The rule: depth and causes before speed; nothing in the present is dealt from a table without a cause in the chronicle. Tests use short histories (`years` about 40).

- [x] 1. **Sector types, maths, geography.** `sim/math.ts` (integer square root, clamps); `sim/sector/types.ts` (plain JSON); systems placed on a 2D map, lanes 1–3 per system into one connected graph (8–20 days), bodies 3–7 per system with kinds and resources, beacons, one distance per pair of places (0.5–6 days). `geography` stream only. (SPEC 5.1, 17.3)
- [x] 2. **Names.** 2–3 naming cultures per sector from syllable tables in `content/names.ts`, daughter cultures that drift with distance; people, places, systems, ships (word list), governments and companies from templates; a deny list from SPEC 3.4; generated names join `tests/originality.test.ts`. `names` stream. (SPEC 5.6, 5.2.2 cultures, 3.3, 3.4)
- [x] 3. **The chronicle and the year.** Entries (year, month, kind, slots with refs, causes, fame); `record()` refuses an entry without causes (the landing alone has none); the landing; the year in SPEC 5.2.3's order; a sliced generator (start, step, finish) and `generateSector` straight through; the `years` option. (SPEC 5.2.3, 5.2.4, 5.2.7, 17.8)
- [x] 4. **Places and the economy.** Population, capacity, food, industries from resources (SPEC 6.2's eleven), wealth; finds by prospectors, lanes charted; colonies and stations founded for a reason (crowding, a find, a beacon, a crossroads, exile, refuge) by a named person or organisation, with a ship of note carrying settlers; booms, busts, depletion, famine, abandonment, renaming. (SPEC 5.2.2, 5.2.3 steps 1 and 3, 5.4, 6.2)
- [x] 5. **People of note.** Births in families, traits, trades, offices and succession by polity kind (heirs, elections, boards, coups), marriages, friends, rivals and grudges with causes, deaths of every kind; the living as the cast. (SPEC 5.2.2, 5.2.3 step 2, 5.2.5)
- [x] 6. **Polities and organisations.** Polities form (the landing, secession, coup, a league of free ports, a company's charter, an exodus), tax, legislate (each law with its cause), charter, claim, ally, embargo, split, fall; companies, lenders, congregations, ruling houses, unions, pirate bands: founded by a person, grow, feud, buy influence, are outlawed or go broke. (SPEC 5.2.3 step 4, 5.3)
- [x] 7. **Conflict and chance.** Incidents from quarrels with causes, wars as campaigns of named battles at places with named commanders and ships, blockades and famine, conquest, terms and war debt, risings, raids, plague, blight, strikes, wrecks. (SPEC 5.2.3 steps 5–6, 5.9)
- [x] 8. **Ships of note.** Built at named yards, owners, captains, names carried, voyages, accidents and refits, capture, loss and wrecks where it happened, loans and repossession. (SPEC 5.2.2, 8.11)
- [x] 9. **The present.** Governments (kind, strictness, corruption, reach, law table, relations, each citing causes), ports (size, owner, industries, authority, a description from its past), live conflicts, validation and the derived reseed, the setup's biases (size, settled, history length, temper, state at start), the start: a lender's port and the Dray in her hands, her components' condition from her past. (SPEC 4.5 sector part, 5.3, 5.4, 5.7, 5.9, 8.11)
- [x] 10. **`npm run sector`.** Print a sector (summary, governments and laws, ports, the chronicle); `--why <name>` the chain of causes; `--life <name>` one person's or ship's entries. (SPEC 5.2.9, 17.6)
- [x] 11. **Property tests and the sweep.** Over many short-history seeds: cause links resolve and point back in time, nobody acts before birth or after death, every present law, border, and relation cites a cause, every office has a holder, ships in one place, SPEC 5.7's rules; one full-length generation with a timeout; `npm run sweep` (1,000 sectors: failures and spread). (SPEC 5.2.9, 5.7, 17.6)
- [x] 12. **The run starts in the sector.** `GameState` carries the setup and the sector; `newGame` from them; the first flight goes from the lender's port to a real port in her system; the year, the places, and the ship from the sector; save schema 2; goldens regenerated (old → new reported). (SPEC 4.5, 8.11, 17.4, 17.5)
- [x] 13. **The setup form, first parts.** The lender's application as paperwork: applicant (name, background, the ship's name, class) and sector (seed, size, settled, history, temper, state at start); *Sign here* with the preset; the short code beside the seed; the last form in `deadhead/settings`. (SPEC 4.5, 11.4, 18.1, 18.6)
- [x] 14. **The generation screen.** Generation in slices; the map filling as places are founded and borders move, the year counting up, headlines scrolling; ends on the present day and the captain's arrival. (SPEC 5.2.8, 17.8)
- [x] 15. **The map.** A panel (M): systems, lanes and their days, owners' borders; a system's bodies and ports; hover names. (SPEC 4.2, 5.1, 18.2, 18.3)
- [x] 16. **The almanac.** The gazetteer (A): by place, polity, person, ship; each government's kind and published laws; port descriptions; the well-known entries, each with its causes a click away. (SPEC 5.8, 5.2.4, 18.6)
- [x] 17. **The logbook.** At the captain's desk: the bill of sale and the lender's summary of her past. (SPEC 8.11, 18.6)
- [x] 18. **Tour and docs.** `npm run tour` through the form and generation; FEATURES entries; README; root checks (test, typecheck, build).

## Follow-ups
- Day 1 is the 1st, so the run starts on payday ("Payday today"). Start off payday, or skip the first, when payday does something (M1b).
- Docking and undocking take 2 h each (SPEC 4.3): not modelled; casting off is instant (M1b, with the port).
- Repairs roll no Mechanics check (SPEC 11.2), and there is no jury-rig, maintenance, or ceiling loss (M2/M3).
- Doors can't be shut (SPEC 8.1; M3). Lifts work in the format and pathfinding but no ship has one.
- `npm run bot` (SPEC 17.7) doesn't exist yet (M1b).
- Found in M1a: the monthly history step in play (SPEC 5.5) is M1b; the captain's background past, edge, and first contact (SPEC 11.4) are M2/M5; the previous owner's margin notes in the gazetteer (SPEC 18.6) and the last captain's notes as hints are not built; festivals exist only as Founding Day in port descriptions; port governors aren't modelled (contacts and officials come from the living cast in M5); news delay by distance (SPEC 5.8) waits for the monthly step.
- Found in M1a: the top bar now wraps to two rows at 1366 px (Map, Gazetteer, Logbook buttons).
- Found in M1a: the system map's labels overlap where ports crowd one body or a lane marker sits close (e.g. `tour-1`, the Valona system: Marano 20d, Vala Tanks, The Valona Gate).
- The top bar overflows at 1366 px wide: the resume note ("You pick up where you…") is cut off at the right edge.

## Later (one line each until current)
- **M0** The deck (2026-11-29, `f6c711d`).
- **M1s** The ships (SPEC 19.1): the 2026-11-29 ship design pass. Write its checklist first; build the ship builder before redrawing the three plans. The approved sketches and the pass's notes are in [ships.md](ships.md).
- **M1b** The trade
- **M2** Crew
- **M3** Upkeep
- **M4** Law and trouble
- **M5** A living sector
- **Phase 2** M6–M10, each after a design pass (SPEC 19.2)

## Playtest queue
- **M1a, chronicles (before M1b).** `npm run sector -w deadhead -- <seed>` prints a sector (add `--brief` for no chronicle, `--fame 2` for the well-known entries only); `--why "<name>"` the chain behind a person, place, polity, concern, or ship; `--life "<name>"` one life. Try seeds `first-landing`, `s3`, `c7`, `tour-1`, and the form's options (`--temper warTorn --start war`, `--size large --years 300`). Judge: do two seeds tell different stories? Do the causes make sense? Names?
- **M1a, the page.** `npm run dev -w deadhead`: the application (sign, or fill in Part B), the clerk's screen (watch or skip), then M for the chart (click a system, then a port), A for the gazetteer (Governments, a government, *why?*), and the desk's *Read the logbook*. Judge: the form's feel and length, the watch's pace (Q19), what the gazetteer should hold back.
- **M0, the deck and the first flight.** `npm run dev -w deadhead`, open the page. Click around the deck (both decks; climb by clicking a tile on the other deck); hover things. Click the helm (bridge, top of the upper deck), "Cast off for Pell's Rest"; once under way press Lapse (or L). The drive's fault pauses the game: click the drive (engine room, bottom of the lower deck), "Repair it", press Go on (Space). Back at the helm, Lapse to the dock. Reload the page to see it resume. Judge: the look (worn enough? tiles big enough?), walking pace, the repair's length in real time (Q16), and whether lapse as a toggle is enough for now.
