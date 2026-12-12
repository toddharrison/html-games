# 10. Harm, fights, and minds

## Harm and what follows from it
`M0` · `uncommitted` · `playtest: pending` · SPEC 7.2, 7.6, 7.7, 8.3, 8.7, 4.6

Every body has harm 0–100 and SPEC 7.7's states (`content/harm.ts` `HARM`: hurt 30, badly 60, down 90, dead 100). `sim/harm.ts` `hurt(s, b, n, cause)` and `heal(s, b, n)` are the only way harm changes, and everything that follows from it is worked out in them:
- **Hurt** (any harm): wakes a sleeping body (the scientist's night ends: SPEC 7.6); the driven body's station work is broken off (`scientist.at` cleared).
- **Pace** (`sim/walk.ts` `walkPace`, `climbPace`, `PACE` *(tuning)*): hurt walks at three-quarters; badly hurt walks and climbs at half. **For every body** *(provisional)*: SPEC 7.7 gives the table for the scientist, and 8.3 says every rule reads only a body's numbers.
- **Badly hurt:** the driven body can't `use` the workbench or the console (nor `goto` one with `use`); the bed it may.
- **Down** (90–99): `motion: 'down'`, lying where it is; the driven body's held key and walk are dropped and every scientist command is refused; a ladder holds no one down (they fall off it). The scientist's line: *"{name} collapsed and lay still."* It rises at 89 once 2 game hours (600 ticks, counting the tick it was harmed) pass with no harm (`tickHarm`). Nothing mends while down.
- **Dead** (100): lies where it died (`motion: 'down'`), never moves, takes no more harm, and `heal` does nothing to it. Every death writes a notebook line by its cause (`body.dead.<cause>`; a blow names who struck). **The scientist is killed** when body 0 dies, or the body holding the scientist's mind does (either of a swapped pair, with a second phrase saying whose mind was where): `GameState.ending` = `{ kind: 'killed', tick }`, the hand's keys, walk, and station cleared, every scientist command refused after.
- **Falls** (`sim/walk.ts` `fall`, `FALLS`): a body records where its fall began (`Body.fallFrom`); landing after more than 2 cells, a body over 1 kg takes (cells − 2) × (2 + mass ÷ 50 kg, rounded down): the scientist 3 a cell (4 cells: 6), the 100 kg boar 4, a rat none.
- **Mending** (`tickHarm`, `MENDING` *(tuning)*): the scientist's own body (body 0) 3 on each game hour asleep in bed, 1 awake; every other body 1 on each fifth of a game day (5 a day). Not built: SPEC 16.1's 2 a day working (no body works yet).
- Sources built here: falls and blows. Heat, cold, wither, spark, and scald come through the same `hurt` from the hand packet's effects.
- **Carried in hand** (`place: 'carried'`): takes no fall harm (`tickBodies` leaves it alone) and joins no fight (not a stranger, not moved by a mind).
- Files: `src/sim/harm.ts` (`harmState`, `lying`, `named`, `hurt`, `heal`, `tickHarm`), `src/content/harm.ts` (`HARM`, `PACE`, `MENDING`, `FALLS`), `src/content/text/body.ts` (`body.*`); `Body.hurtAt` (the tick of the last harm), `Body.fallFrom`. Tests: `tests/harm.test.ts`.
- **Rising at 89 for every body** *(provisional)*: SPEC 16.1 has a body left alone "get up with its harm"; it is read as 7.7's 89, so `harmState` stays a function of harm alone. A body that was in a fight (`fight.struckBy` set) gets up broken and runs.
- **Gotcha:** mending is on the clock's hour (`tick % 300 === 0`), after the tick's exchange: a blow landing on the hour reads 1 less than it struck.
- **Gotcha:** "station times half as long again" while hurt is not built here: the workbench and console count their work in `sim/hook/` (the hand packet's), which would read `harmState(driven)`.

## The fight rule
`M0` · `uncommitted` · `playtest: pending` · SPEC 16.1, 16.6, 11.8

`src/sim/fight.ts` `tickFights`, on every tick that is a multiple of 10 (2 game minutes), rolled on the `fights` stream. Each body with a mind of its own (below) that is not broken, down, asleep, or held fast strikes one foe whose box touches its own: the one that last struck at it, else the nearest (`sim/minds.ts` `foeOf`). Foes are picked first, so one exchange's strikes are as at once. *(tuning, `content/fights.ts` `FIGHTS`)*
- **To hit** (`toHit`): 50% + 5% × (speed − target's speed), +20% on a target down or asleep, kept to 10–90%. One roll `nextInt(fights, 100) < toHit`.
- **Harm** (`blowHarm`): ⌊20 × strength ÷ target's mass⌋ + weapon − armour, × spread (`50 + 10 × nextInt(fights, 11)`, so 50–150% in steps of 10, each even odds), rounded down, at least 1; rolled only on a hit. It lands through `hurt(…, 'blow')` and makes a `blow` noise at the struck body (`body` its id). The worked example's numbers hold (`tests/fight.test.ts`): 40% (no post) and 60% to hit; 87 × spread (43–130) and 12 × spread (6–18).
- **Breaking:** at the end of the exchange, a body in it with harm ≥ 10 × nerve breaks (`fight.broken`): it strikes no more and runs from what struck it; only a faster body may strike it. Broken ends when it mends below 10 × nerve. **The driven body never breaks** and never strikes: the scientist's weapon is the carried device (the hand packet's).
- **Down** at 90 (harm's). A striker of temper 7+ strikes a down foe again (+20%) until it dies; one of temper 6 or less stands over it. **Left** 2 game hours, it gets up (above).
- A strike at the driven body, hit or miss, breaks off its station work.
- **Lines** (notebook, `trial: null`): *"{who} attacked {whom}."* when a body first strikes at another; *"{who} broke off and ran."*; the death lines above. No other place holds them: the strip or a tag may show the last.
- **What the screens read**, on each body's `fight` (`sim/body.ts` `Fight`), plain:
  - `strike: { tick, target, hit }`: its last strike. A lunge toward `target` at `tick` (one every 10 ticks while it fights).
  - `hitAt`: the tick it was last hit. The outline flashes then.
  - `broken`: turned to run; it walks away from `struckBy` (its `facing` is the way it runs).
  - `motion: 'down'`: lying flat; down or dead by `harmState` (dead at 100).
  - `struckBy`: the body that last struck at it.
- Not built: the post's +10%, nets, shots and range, the ladder's −20% (no striker can be on one in M0), broken and cornered counting as down, taken (no hauler), nerve and temper moved by fights (SPEC 8.5).
- **Gotcha:** the breakout (`sim/hook/breakout.ts`) stands the grown boar just past the breach, which on the scene seeds is touching the scientist at the console. It bolts (below), so there is no fight at once. Once its hour is over, its temper (7) takes over: if it wanders back within notice (8 cells), it charges. On seeds `wrong`, `wrong-a`–`wrong-c`, with the scientist standing still, the boar was 9–18 cells off at the bolt's end and came back 220–500 ticks later; the scientist was then killed or downed in 2–3 exchanges (57 a blow × spread at 60% to hit; the boar, speed 6, outruns the scientist, 4). Reported, not tuned.

## Minds of their own
`M0` · `uncommitted` · `playtest: pending` · SPEC 8.5, 11.8, 16.1, 16.2, 7.7

`src/sim/minds.ts`: what a body nobody drives does out in the base: a loose body, and the scientist's own body while another mind holds it (`ownMind`). Kept bodies pace as before; `sim/walk.ts` `tickBodies` asks `intent` each tick and walks it (steps in stride, never a drop), or lets it wander on `roam`. *(provisional, SPEC 8.5's bands with no food or hiding place built)*:
- It strikes back at the body that last struck at it, whatever its temper.
- **Temper 7+** (the boar's own, or enraged) goes for the nearest stranger it notices and attacks it.
- **Temper 3 or less** runs from the nearest standing stranger it notices (a lab rat runs from the scientist).
- **4–6**, or nothing noticed: it wanders.
- **Bolting** *(provisional, SPEC 11.8, the director's)*: a subject that breaks out of the chamber bolts for 1 game hour (`FIGHTS.boltTicks`, 300 ticks). The breakout sets `Body.boltUntil` (`sim/hook/breakout.ts`). Bolting, it runs from the nearest body it notices (down ones too), whatever its temper, and strikes only back at what strikes it; it neither attacks nor stands over anyone. After that its temper takes over. The notebook says nothing of it.
- A stranger is any other body free or loose, not dead (never one in the rack, the pen, the chamber, or the hand).
- **Noticing** (`notices`, part of SPEC 16.2): feet within 2 rows, within max(sight × 2, smell) cells, no rock or stuck door between them along the higher row. Rooms count as lit; hearing isn't used. Reach (`touching`): the boxes meet at an edge or corner, or overlap.
- Tests: `tests/minds.test.ts`.

## A mind swapped: driving
`M0` · `uncommitted` · `playtest: pending` · SPEC 7.7, 8.3, 11.8

Built from the fields the swap sets (the hand packet makes and unmakes it): `scientist.body` is the driven body, body 0's `mind` names it, its `mind` is 0, wits, temper, and nerve exchanged.
- **The player in a rat** (`sim/scientist.ts`): it walks and takes a goto at its own pace and box (a rat steps nothing and takes no ladder); `climb` is refused for a body that doesn't climb; `use` (any fixture, the bed too) is refused without hands (body plan `upright`), so no station: the hook's commands, which need `at`, follow. Shut in the rack, carried, or held fast, it doesn't walk. It never strikes and never breaks. The notebook below wits 4 is the screens' to refuse (the scientist's mind keeps its wits 8 in a rat).
- **The scientist's own body** with the other mind acts as that mind would: it is a body with a mind of its own (above) by the exchanged temper, so with a rat's mind (temper 2) it runs from what it notices (the player's rat included) and otherwise wanders the floors; it strikes back if struck. It never climbs or uses anything.
- **What keeps the player's rat from being lost:** nothing in M0 carries or shuts it away but the player (the scientist's body never picks anything up); the swap passes by itself (the hand packet's); and if either body dies while swapped the scientist is dead and the run ends.
