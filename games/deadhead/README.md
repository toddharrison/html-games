# Don't Be a Deadhead

A browser roguelike about the captain of a worn, mortgaged freighter in a generated sector of space. **In development.**

## Premise
You fly a hauler with a payment due on her. Carry cargo, take jobs, make contacts, hire and fire a crew, keep the ship running, and stay ahead of the payment and the law. The ship is a deck plan you walk around: flying her, fixing her, and loading her are jobs done at particular places, and one person does one job at a time. A crew is how you do two things at once.

A *deadhead* is a run with an empty hold, and, among haulers, the captain who makes one. "Don't be a deadhead" is what every old hauler tells a new one.

The full design is in **[docs/SPEC.md](docs/SPEC.md)**.

## Status
Milestones M0, M1a, M1s, and M1b. Each run begins with the lender's application: who you are, and the sector you mean to work (its size, how settled, how long and how violent its history, and how it stands now). A clerk then reads you the sector's history as it is made: one founding landing and a century or three of colonies, governments, companies, lenders, congregations, unions, pirate bands, wars, plagues, and ships of note, every event with its causes. The run starts in the Dray the lender holds, a used ship with a past of her own. The chart (M), the gazetteer (A: ports, governments and their laws, people, ships, each entry's causes a click away), and the logbook at the captain's desk show what you know.

On board: one captain and the Dray's two decks, both on screen: a squat, crammed hauler with a two-deck hold under a gallery, wings, lift engines, radiators, and seventeen systems to keep running. The view fits the whole ship and zooms and scrolls.  Walk the deck by clicking; climb the ladders; take the helm or leave her to the autopilot (10% slower); deal with the drive's fault when it comes (the game drops to real time and pauses); repair it with a spare. In port the calendar stands still while you walk; go ashore through the airlock to the dock office (fuel, rations, passing time, the news), the market board (prices that move as you trade, and those you remember from elsewhere), the job board (hauls, packets, and passengers), and the lender (the mortgage, the post, the shoebox). Plot a course on the chart, beacon to beacon across the lanes, at an economy, cruise, or hard burn; chalk up a watch bill for the trip and let it play out in lapse; the odd event asks you to choose. Pay 3,000 a month, miss three and the lender takes her back; pay it all and she is yours, free and clear. History goes on month by month around you. Pause, three speeds at each pace, hover text on everything, and an autosave that resumes the run.

Controls: click a floor tile to walk; click a station or a machine for what you can do there; the wheel (or pinch, or + and -) zooms, a right or middle drag (or a drag on empty space, or the arrow keys) pans, Home fits the ship; Space pauses; 1, 2, 3 set the speed; L switches between real time and lapse (when under way with nothing wrong); M the chart; A the gazetteer; Esc closes a menu or a panel. Every key has a button.

## Development
From the repo root: `npm run dev -w deadhead` to play, `npm test -w deadhead`, `npm run typecheck -w deadhead`, `npm run build -w deadhead`, `npm run tour -w deadhead` (headless screenshots in `renders/tour/`), `npm run sector -w deadhead -- <seed>` (print a sector's history; `--why <name>`, `--life <name>`), `npm run sweep -w deadhead` (1,000 sectors checked), `npm run bot -w deadhead` (a bot plays Free and Clear on many seeds and writes `renders/bot/report.txt`), and the ship builder at `/builder.html` on the dev server (edits `src/content/ships/`). TypeScript 7, Vite 8, Vitest 5, fast-check 4, Canvas 2D, no game framework. Work in progress is in [docs/TODO.md](docs/TODO.md); what is built is in [docs/FEATURES.md](docs/FEATURES.md).

## Inspirations
Space westerns and tramp-freighter stories: a broke captain, a ship held together with borrowed parts, a frontier the law reaches unevenly. An homage to the genre and an original work: its sector, ships, people, and slang are its own.
