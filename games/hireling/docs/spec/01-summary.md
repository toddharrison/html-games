# 1. Summary

**The Hireling** *(working title, Q1)* is a roguelike RPG about the person a party of adventurers hires to carry their things. You are not the hero. You are the porter and the torchbearer, signed on for half a share to follow four people with swords and spells into the Deep: carry the loot, hold the light, keep the map, tie the ropes, and stay out of the way when the fighting starts. They are the heroes, and they are people: proud, greedy, brave, scared, and not always kind to the help. They will send you ahead to see whether the floor holds. They may leave you behind when the roof comes down, short your pay at the table, or die and leave you alone four levels down with their gear and a torch that is burning low.

**You hold the light, and the light is the magic.** Nothing in the Deep can be seen except by a flame, and what the party sees is what your flame reaches. Magic in this world is drawn from living flame (SPEC 9.3): the party's caster never takes your torch, but draws on its light where it burns, so how close you stand and how bright it is decide how strong the spell is, and every spell eats some of your flame. Light is the hireling's resource to manage, and the game's key idea: drawn with care, with shadows, glow round corners, and a Deep that is sometimes beautiful (SPEC 12.1). Some things down there flee the light, and some come to it. The light makes you useful, and it makes you a target.

**Word passes from hireling to hireling.** Every hireling owns a cheap printed guidebook, *the Companion*, written in a confident, digressive voice that is right about most things and wildly wrong about some. Hirelings write in its margins what they learned. At the tavern there is a house copy chained to the hirelings' table, and what a hireling copies into it on their return reaches every hireling after them. What a hireling learned but never brought back stays in the margins of their own copy, in their pocket, wherever they died. Rumour at the table, chalk marks on the walls, and the bodies of those who went before are the rest of it (SPEC 11). That is how a later run knows more than an earlier one.

A run is one expedition: sign on, go down, come up, get paid. It lasts about thirty minutes. A hireling who survives can go down again with a better name and a fuller purse. One who dies is replaced by someone new at the hirelings' table, in the same town, over the same Deep, with the house copy a little fuller.

## 1.1 Facts

| | |
|---|---|
| Title | *The Hireling*, working title; candidates in Q1 |
| Genre | Roguelike RPG: a dungeon crawl from the porter's side of the party |
| Player | One hireling, driven directly. The party is not steered: it is followed, helped, lit, obeyed, disobeyed, or left (SPEC 2.3) |
| View | Top-down tiles. The dark is really dark: nothing is drawn outside a light (SPEC 12) |
| Pace | Turn-based by default, with running time a key away and switchable at any moment (SPEC 5; the user's call) |
| A run | One expedition, about 30 minutes *(tuning)*: the hiring, the descent, the way back, payday (SPEC 4) |
| Lasting | The world (a town over a Deep) lasts across runs; a hireling lasts until death, retirement, or taking up arms (SPEC 4.1) |
| Death | Permanent for the hireling. The world, the house copy, and what the hireling left in the Deep go on |
| Knowledge | What hirelings write down, mark, and tell each other: the Companion and its margins, the table, the marks, the dead (SPEC 11). No levels from killing |
| Magic | Drawn from living flame (SPEC 9). The party's, mostly; small hedge knacks for hirelings who learn them |
| World | Made by simulation: a cave cut by water, a mine dug into it and abandoned, something older below, creatures that came for reasons (SPEC 8) |
| Randomness | Seeded and deterministic: the same world seed and the same commands give the same game |
| Tone | Dry. The Companion's voice is the game's voice: an authoritative guide that digresses, disclaims, and is sometimes wrong (SPEC 12.4) |
| Platform | Desktop browsers, mouse and keyboard |
| Stack | TypeScript 7, Vite 8, Vitest 5, Canvas 2D with WebGL for the light, no game framework; `@html-games/core`, `@html-games/sound`, and a new shared `@html-games/light` (SPEC 13) |
| Slug, storage | `hireling` *(provisional, follows the title)*; `localStorage` keys start `hireling/` |

## 1.2 Inspirations

Old dungeon crawls and the tabletop habit of hiring help: the link-boys who carried torches for hire through city streets at night, the porters who carried the loads of expeditions and seldom appear in the accounts written of them, and miners' lore about bad air and the flame that warns of it (SPEC 8.4). The comic encyclopedic guidebook, as a voice (SPEC 3). The marks travellers once chalked on gateposts for the next one along.

From the repo's own games: Deadhead's crew of simulated people with tempers, opinions, and lines they won't cross (here they are your employers); Snowline's knowledge as progression; Results May Vary's interface as things in the world.
