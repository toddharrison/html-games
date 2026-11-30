# Don't Be a Deadhead

A browser roguelike about the captain of a worn, mortgaged freighter in a generated sector of space. **In development.**

## Premise
You fly a hauler with a payment due on her. Carry cargo, take jobs, make contacts, hire and fire a crew, keep the ship running, and stay ahead of the payment and the law. The ship is a deck plan you walk around: flying her, fixing her, and loading her are jobs done at particular places, and one person does one job at a time. A crew is how you do two things at once.

A *deadhead* is a run with an empty hold, and, among haulers, the captain who makes one. "Don't be a deadhead" is what every old hauler tells a new one.

The full design is in **[docs/SPEC.md](docs/SPEC.md)**.

## Status
Milestone M0, "the deck": one ship (the Dray, two decks, both on screen), one captain, and one short scripted trip between two ports. Walk the deck by clicking; climb the ladders; take the helm or leave her to the autopilot (10% slower); go to lapse to let the hours pass; deal with the drive's fault when it comes (the game drops to real time and pauses); repair it with a spare; dock at the far end. Pause, three speeds at each pace, hover text on everything, and an autosave that resumes the run.

Controls: click a floor tile to walk; click a station or a machine for what you can do there; Space pauses; 1, 2, 3 set the speed; L switches between real time and lapse (when under way with nothing wrong); Esc closes a menu. Every key has a button.

## Development
From the repo root: `npm run dev -w deadhead` to play, `npm test -w deadhead`, `npm run typecheck -w deadhead`, `npm run build -w deadhead`, and `npm run tour -w deadhead` (headless screenshots of the first flight in `renders/tour/`). TypeScript 7, Vite 8, Vitest 5, fast-check 4, Canvas 2D, no game framework. Work in progress is in [docs/TODO.md](docs/TODO.md); what is built is in [docs/FEATURES.md](docs/FEATURES.md).

## Inspirations
Space westerns and tramp-freighter stories: a broke captain, a ship held together with borrowed parts, a frontier the law reaches unevenly. An homage to the genre and an original work: its sector, ships, people, and slang are its own.
