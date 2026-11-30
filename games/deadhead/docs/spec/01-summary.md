# 1. Summary

**Don't Be a Deadhead** (short name **Deadhead**) is a roguelike about the captain of a worn freighter in a generated sector of space. You fly between worlds and stations, haul cargo, take jobs, make contacts, hire and fire a crew, keep the ship running, and stay ahead of the payment on it. The ship is a deck plan you walk around: flying it, fixing it, and loading it are jobs done at particular places, and one person does one job at a time. You can run the ship alone; a crew is how you do two things at once. Different governments, systems, and ports each keep their own account of what you've done.

A *deadhead* is a run with an empty hold, and, among haulers, the captain who makes one. It still burns fuel, still pays wages, and still brings the payment a day closer. "Don't be a deadhead" is what every old hauler in the sector tells a new one, and the whole game leans on it.

## 1.1 Facts

| | |
|---|---|
| Title | "Don't Be a Deadhead" (`package.json` `title`); "Deadhead" for short |
| Genre | Roguelike space-trading and crew-management game |
| Player | One captain, controlled directly; crew take orders |
| View | Top-down deck plans, every deck on screen at once; star map; port screens of text and menus |
| Time | Real time with pause on the deck; a planned time-lapse for the long hours of a trip (SPEC 4.3) |
| Death | Permanent, in every mode |
| Modes | *Free and Clear* (pay off the ship; a run of a few hours) and *Open Sky* (no ending) in phase 1; scenarios later. Each is a preset of a detailed setup form the player can tune (SPEC 4.5) |
| World | A sector of 5–8 star systems generated from a seed by simulating two centuries of its history, person by person and ship by ship. Its governments, laws, grudges, and wars come from that, and keep moving |
| Randomness | Seeded and deterministic: the same seed and the same commands give the same game |
| Tone | Wry and warm, with room for comedy |
| Look | Worn technology: a used, patched, hand-labelled future |
| Platform | Desktop browsers, mouse and keyboard |
| Stack | TypeScript 7, Vite 8, Vitest 5, fast-check 4, Canvas 2D for the deck and map, DOM for menus; no game framework; `@html-games/sound` |
| Slug, storage | `deadhead`; `localStorage` keys start `deadhead/` |
| Phases | Phase 1 (M0–M5): hauling, crew, upkeep, law. Phase 2 (M6–M10): ship combat, deck fights, passengers as people, more ships, site maps |

## 1.2 Inspirations

Space westerns and tramp-freighter stories: a broke captain, a ship held together with borrowed parts, a frontier that the law reaches unevenly. The game is an homage to the genre and an original work: its sector, governments, ships, people, and slang are its own (SPEC 3). The works it is closest to are named in SPEC 3; from *Cowboy Bebop* it takes a mood, not a thing: a crew living job to job, bounties, deadpan comedy with melancholy under it.
