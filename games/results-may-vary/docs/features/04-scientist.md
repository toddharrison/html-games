# 4. The scientist

## Driving the scientist
`early look E5` · `uncommitted` · `playtest: pending` · SPEC 7.1–7.3, 8.2, 18.4, 18.5

A and D walk, W and S climb; a click walks by the shortest way over floors and ladders; a held key cancels the walk. No jumping. Walking off an edge falls, seen. E or a click uses what is in front; clicked from afar, the scientist walks there and uses it on arrival.
- `sim/scientist.ts`: `ScientistState` (`body`, `hand`, `at`, plus `drive`: the held key, `{ c: 'move' | 'climb', dir }` or null; `walk`: `{ path, use }`, the cells still to reach as `y * w + x`, and the fixture to use on arrival). `applyScientist` (`move`, `climb`, `stop`, `goto`, `use`; all refused while asleep), `tickScientist`.
  - `move` / `climb` set `drive` and clear `walk`; refused if that key is already the one driving. `stop` clears `drive`; refused if none. `goto` is refused unless a path exists; with `use`, the fixture must be usable and (x, y) its use cell. To where the feet already are: with `use` it uses at once, else it only cancels a walk or a key (refused if there is neither).
  - `use` (the fixture given, or the lowest-id usable fixture whose use cell the feet are in: "in front" is standing at it). Refused unless standing at its use cell on a floor, the fixture is in `USABLE`, and the scientist isn't already working there. Steps onto the use cell's centre. Workbench or console: `at` = its id. Bed: asleep (below).
  - `at` is cleared the moment the body's position changes (walking, climbing, falling), not by a key pushing against a wall.
- `sim/walk.ts`: the steps every body takes. `walkRate(speed)`, `LADDER_RATE`, `supported`, `walkStep` (stops flush against rock), `climbStep` (on the ladder's column, between its top and bottom standing places), `ladderHolding`, `climbs(b)`; `tickBodies`: falls for every body not asleep, held fast, or in the rack, and pacing or wandering for the kept and the loose.
- `sim/path.ts`: `findPath(s, from, to, { h, climbs, speed })` → cell indices or null. Dijkstra, integer costs (a cell walked costs `LADDER_RATE`, a cell climbed the body's `walkRate`, so the ratio is the times'), ties to the lower cell index. Only a species that climbs uses ladders (or stands over a shaft's top); four-legged bodies walk floors.
- **Rates** *(tuning)*: walking `max(25, 100 + 25 × (speed − 4))` mm a tick (human 100, rat 125, boar 150); ladders 50 mm a tick; falling 250 mm a tick (5 cells a second at 1×; no harm yet).
- **Gotcha:** a body one cell wide stands on the cell under its centre only, so it drops into a gap one cell wide rather than walking over it; on falling it snaps to that column's centre. A wider body stands on any cell under it. Falls land on the first solid cell under any column the body covers (or a ladder, for a climber), so a body never ends inside rock; the grid's sides count as rock for walking.
- **Gotcha:** a body that shares a cell (a rat) is half a cell wide for walking and hover.
- **Gotcha:** a climber at rest on a ladder off any floor has `motion: 'climb'`; on a floor, `'still'`.

## The animals pacing
`early look E5` · `uncommitted` · `playtest: pending` · SPEC 8.8, 9.1

A body with `place` `pen` or `chamber` paces inside the room of that kind its feet are in; `loose` wanders the floors (anywhere it can walk without a drop); `rack` stays put; none moves while `asleep` or `heldFast`. Each at its own speed by the walking rate. One roll of `rng.roam` a tick per pacing body *(tuning)*: standing, 2 in 64 it turns and 3 in 64 it sets off; walking, 2 in 64 it stops and 1 in 64 it turns; it turns at rock, a drop, or its room's side.
- **Gotcha:** a penned body whose feet are in no room of its place's kind stands still. A loose body isn't kept to rooms (a door cell between rooms isn't in either).

## The clock, the bed, and the night
`early look E5` · `uncommitted` · `playtest: pending` · SPEC 4.3

- `sim/clock.ts`: `ticksPerSecond(clock, tick)` (20 × speed awake; `NIGHT_TICKS_PER_SECOND` 320 asleep; 20 asleep within `ALARM_HOLD`, 150 ticks = 30 game minutes, of `alarmAt`), `atNightPace`, `tickClock` (wakes the sleeper as the tick about to end makes it 06:00).
- Using the bed: `clock.asleep` and the body's `asleep` set, `motion: 'sleep'`, at the bed's use cell; every scientist command refused; wakes at the next 06:00 with the day turned, `motion: 'still'`. Speed commands still apply asleep (the strip shows the night).
- **Measured** (headless, 1366×768, the real base): asleep, 320 ticks a real second; at 4× by day, 80 ticks a second with frames at 16.7 ms (median, 95th, and max). A night from 10:33 to 06:00 took about 18 s.

## The page: keys, pointer, camera, strip, hover
`early look E2, E4, E5` · `uncommitted` · `playtest: pending` · SPEC 19.2, 19.3, 4.3, 18.4

- `platform/input.ts` `bindInput(canvas, handlers)`: keys through the package's `trackKeys` (edge-triggered; fields and Ctrl/Meta left alone). A, D, W, S are a stack of held keys: pressing sends its `move` or `climb`, letting go sends the one still held or `stop`. E use, Space pause, 1/2/3 speed 1×/2×/4×, N notebook, C follow, Home fit, arrows scroll, + and − (Equal, Minus, and the keypad's) zoom. Pointer through `bindPointer`: click, wheel zoom at the pointer, drag (right or middle anywhere; left only from open sky or rock), double-click, hover. `resync()` sends what the held keys say now.
- `platform/app.ts` `startRun`: as the core's entry, plus the loop at `ticksPerSecond` (a frame's ticks end where the pace changes), the pause (no ticks, no commands queued; letting go resyncs the held keys), the camera (fitted and refitted on resize, or followed, or where the player left it; never stored), clicks, the strip, hover, and the station papers. A station's paper opens when `at` changes to the workbench or the console (`openPaper`), and E or a click there while already working opens it again with no command.
  - A click on a usable fixture: `use` if standing at its use cell, else `goto` its use cell with `use`. Anywhere else: `goto` the clicked cell, or the floor one or two cells under it, or the place on top of clicked rock; nothing if none is standable.
- `ui/strip.ts` `makeStrip`: the day, the time, and the speed or *Paused*, or *Asleep; the night running fast* at the night pace (spans before the in-development notice).
- `ui/hover.ts` `hoverName(s, x, y)` and `makeHoverLabel`: a body (`core.body.<species>`, else `scientist.body.<species>`: the scientist is the applicant's name, the boar *Boar {n}*), else a fixture (`base.fixture.<kind>`), a room (`base.room.<kind>`), the sea (`island.sea`), rock (`island.rock.<kind>`). A key the table lacks gives no label. Unseen bodies are skipped.
- `render/overlay.ts` `thingAt(s, x, y)` (what the pointer is over, for the outline, the name, and the click), and the overlay: the hovered body, fixture, or cell outlined; a chevron over the walk's goal.
- Text: `content/text/scientist.ts` (`scientist.strip.*`, `scientist.body.*`).
- **Gotcha:** a pointer press that starts while a paper is open (checked in the window's capture phase) is never a walk: clicks outside a paper are the papers module's.
- **Gotcha:** the page's keys stay live while a paper is open (the cutaway goes on behind it); keys typed in a paper's field are not the page's.
- **Gotcha:** the camera is not remembered across reloads (a reload returns to the form).
