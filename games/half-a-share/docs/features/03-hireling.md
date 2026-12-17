# The hireling

## Who they are, and the body
M0 item 7 · uncommitted · playtest: pending · SPEC 6.1, 6.2, 6.5, 10.2

- **Made from the seed** (no town yet): `src/sim/hireling.ts` `rollHireling` on the `hireling` stream: each attribute 3 + 0–2 (`TOWNSFOLK`), a background (`src/content/hireling.ts` `BACKGROUNDS`) tilting one attribute +2 and starting one trade skill at practised. `placeHireling` puts body 0 a step in from the mouth with the kit (`content/items.ts` `KIT`): a lit torch in the left hand, knife, chalk, flint, candle on the belt, two torches, rope, bread, water, and the party's sack (`party: true`) in the pack. `GameState.hireling { body, background, skills }`.
- **Bodies** (`src/sim/body.ts`, every body by the same rules): `Body { id, x, y, px, py, fx, fy, attrs, wounds, blood, breath, winded, fear, feared, rest, puffed, order, down, dead }` in `GameState.bodies`. Numbers in `src/content/body.ts` (`ATTRIBUTES`, `SKILLS`, `TRAINING`, `PLACES`, `GRADE`, `BODY`, `FEAR`, `COST`, `WEAK_HOLDS`).
- **Wounds with places** (`hurt`): a graze bleeds 1 a turn for 4 turns; a wound 1 a turn and a grave wound 3 until bound (the body doubles it); blood 100, none is death. An arm: a wound weakens the hand (nothing over 1 kg in it, a heavy thing drops), a grave wound makes it useless and drops what it held. The head: a wound dazes (every action +1 turn), a grave wound knocks them out cold. The body: grave is down. A leg: a wound slows a step +1, a grave wound makes it a crawl (4 turns). Two wounds (a wound or worse) down a hireling, three if hardy (endurance 7+). Down or dead drops both hands. A wound stops a standing order and is a `hurt` event.
- **Breath:** 6 + endurance × 2. A heavy step costs breath a turn (twice as fast when shaking); at none, winded (every action +1 turn) until back to half; a turn that costs none gives 1 back.
- **Fear** 0–100, from causes (`frighten`, scaled by nerve: nerve 5 takes it as given); a wound gives 15, 30, or 50. Passes 4 a turn with no new cause. Shown, never taking the hands away (`fearShown`: uneasy, shaking from 30, terrified from 70): shaking doubles breath lost; terrified, every action +1 turn. The figure trembles when shaking.
- **Gotcha:** no cause of fear but a wound exists yet (the light failing, a thing from the dark, someone falling: items 8, 9, 11). Training's practice marks, knacks, and burdens are M1's. Binding is item 11's.

## Hands, belt, pack, load
M0 item 7 · uncommitted · playtest: pending · SPEC 6.3

- Items (`GameState.items`, id order, never removed): `{ id, kind, at, lit, party }`, `at` a hand (0 left, 1 right), the belt, the pack, or the floor. `content/items.ts` `ITEMS` (weight in grams, belt or not, the flame it is), `BELT_HOLDS` 4.
- Load: hands and belt at weight, the pack less 10% a step of packing; capacity 3 kg + 3 kg a point of strength; **heavy at 75%**: a step takes 2 turns and costs breath. With the kit (about 9.6 kg) a hireling of strength 3 or less is heavy.
- Commands (`src/sim/commands.ts`): `swap`, `drop`, `take` (from the floor here or a step away, into a free hand: the right first), `stow` (belt if it goes there and there's room, else the pack; never a lit flame), `draw` (belt 1 turn; pack 3 less packing, at least 1).

## Actions, walking, orders
M0 item 7 · uncommitted · playtest: pending · SPEC 5.1, 5.2, 6.4

- An action begins when given and takes its turns (`begin`: its cost plus `slowness`); the body acts again at `rest` 0, and every other command but `stop` is refused till then (`canAct`). `hirelingBusy` (an action under way, or an order) tells the turn clock turns are wanted.
- Walking (`src/sim/walk.ts`): a step to any of the eight neighbours, never round a corner of rock (`canStep`); `wayTo` by core's `dijkstra` (straight 2, diagonal 3). Orders played a step a turn in each turn (`playOrder`): `goto` (a click) ends with the step that arrives, or with a `stopped` event when there is no way; `follow` keeps within a step of its body.
- The turn (`src/sim/step.ts`): events cleared, each free body's order on a step, each body's turn (`tickBody`: rest, bleeding, breath, fear), the count.
- **The page** (`src/platform/app.ts`): arrows or WASD step, Q E Z C the diagonals, a direction still held when a step is done walks on (a tap is one step), `.` waits, Escape stops, X changes hands, a click walks there; a command waits until the hireling can act. Steps tapped while one is walked are walked after it, at one even speed (up to `AHEAD` of them, a little faster when more than one waits); any other command, or a wound, clears them. One refused (a step into rock, a click on rock in sight) costs no turn in turns. Running drops to turns when the hireling is hurt. `window.halfShare`: `state`, `send`, `advance`, `still`, `seenAt`, `drawn` (where the hireling and the view are drawn), `check`.
- **The light** (`src/sim/light.ts`): `flames(s)` (every lit flame, a held one where its holder stands), `fieldOf(s)` (with the level's glows). `sightOf(s, body)` (the tiles with no rock between), `seen(field, sight, i)`: lit and in sight, the one rule for what is known. Drawn: a held flame where its holder is drawn, moving between tiles with the turn.
- **Drawn** (`src/render/bodies.ts`): [04-look.md](04-look.md).
- **Gotcha:** a step moves a body when it is given, before the turn runs. `px`, `py`, `moved`, `stride` remember the tile it left, the turn, and how long the step takes; `strideDone(s, body, alpha)` is how far along it is drawn. Nothing else may reset them (found 2026-12-17: the turn did, so steps by key jumped).
- **Gotcha:** `goto` finds its way over the whole level, ground never seen included. What the hireling knows is the map's (M1); until then a click into the dark leads them there.
