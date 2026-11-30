# Deadhead — TODO

The hand-off between sessions and the checklist. Rules: SPEC 19.3. Update the hand-off notes after every task.

## Hand-off notes
- **Done:** M1s, every item below (2026-11-30, `e80dd16`). FEATURES §5-6, §8, §14 (goldens), §17 camera, §18 builder. deadhead: 328 tests, typecheck, build, tour (28 shots in `renders/tour/`, no page errors; the builder shows 0 problems on all three ships). Root test, typecheck, build pass; `builder.html` is not in `dist/`. Goldens `f686d65d` / `4fbe23e3` (M1a: `9e648655` / `2d67f086`). Save schema 3. Version 0.1.0.
- **User, 2026-11-30:** every provisional M0, M1a, and M1s row confirmed; the chronicles gate passed; Q16 and Q17 answered with starting values (SPEC 4.3, SPEC 20's newest block). Q18 and Q20 kept for now (discuss at playtest).
- **Next:** M1b, the trade. Write its checklist below first (SPEC 19.1's M1b row), then build it. Q16 makes the coolant repair 60 s (goldens move).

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

- Found in M1s: EVA pathing over the roof and superstructure, and docked or landed access to the belly, are M3 (SPEC 8.6); external fixtures have no use spots yet.
- Found in M1s: the Bullock side by side fits at about 12 px a tile at 1366 × 768 (the camera answers it; revisit when she is played, M3).
- Found in M1s: a fault names a component, not a fixture (SPEC 8.2 says from M3 it names one fixture); the repair goes to the component's first inside use spot.
- Found in M1s: the builder can't add a new ship to `PLANS` (`sim/plans.ts`); do it by hand. Its edits to a ship file drop hand-written comments below the file's header.
- Found in M1s: no cargo yet, so the hold is bare (M1b); hidden compartments are M4.
- Found in M1s: the builder's fit-all view uses only about half the canvas height (lots of empty margin); some room labels still sit over fixtures at the fitted view (e.g. the Dray's captain's cabin).

## Later (one line each until current)
- **M0** The deck (2026-11-29, `f6c711d`).
- **M1a** The sector (2026-11-29, `aae101b`).
- **M1s** The ships (2026-11-30, `e80dd16`).
- **M1b** The trade
- **M2** Crew
- **M3** Upkeep
- **M4** Law and trouble
- **M5** A living sector
- **Phase 2** M6–M10, each after a design pass (SPEC 19.2)

## Playtest queue
- **M1s, the ships.** `npm run dev -w deadhead`, start a run. Judge the Dray at the fitted view (squat? cramped? full of equipment? an interesting silhouette? readable at about 20 px?), then zoom (wheel, pinch, + -), pan (right or middle drag, drag on empty space, arrows), Home; the open hold under the gallery; the roof and radiators; the ship panel's 17 rows. Fly the first flight and, when the fault comes, zoom in on the bridge: the edge marker, then click the alert. The builder: `http://localhost:5173/builder.html` (`?ship=whippet`, `?ship=bullock`): paint, rooms, fixtures (Place, Shape, Use spots), decks, undo, save (it writes `src/content/ships/<id>.ts`). Judge the Whippet and the Bullock as drawn, and the fixes made to the sketches (SPEC 20, 2026-11-30).
- **M1a, chronicles.** `npm run sector -w deadhead -- <seed>` prints a sector (add `--brief` for no chronicle, `--fame 2` for the well-known entries only); `--why "<name>"` the chain behind a person, place, polity, concern, or ship; `--life "<name>"` one life. Try seeds `first-landing`, `s3`, `c7`, `tour-1`, and the form's options (`--temper warTorn --start war`, `--size large --years 300`). Judge: do two seeds tell different stories? Do the causes make sense? Names?
- **M1a, the page.** `npm run dev -w deadhead`: the application (sign, or fill in Part B), the clerk's screen (watch or skip), then M for the chart (click a system, then a port), A for the gazetteer (Governments, a government, *why?*), and the desk's *Read the logbook*. Judge: the form's feel and length, the watch's pace (Q19), what the gazetteer should hold back.
- **M0, the deck and the first flight.** `npm run dev -w deadhead`, open the page. Click around the deck (both decks; climb by clicking a tile on the other deck); hover things. Click the helm (bridge, top of the upper deck), "Cast off for Pell's Rest"; once under way press Lapse (or L). The drive's fault pauses the game: click the drive (engine room, bottom of the lower deck), "Repair it", press Go on (Space). Back at the helm, Lapse to the dock. Reload the page to see it resume. Judge: the look (worn enough? tiles big enough?), walking pace, the repair's length in real time (Q16), and whether lapse as a toggle is enough for now.
