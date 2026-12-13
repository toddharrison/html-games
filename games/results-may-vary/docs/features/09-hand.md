# 9. The hand

In the sim only: what the scientist carries, firing a device from the hand, and an emitter's switch. The trial it makes and what it does to cells and doors are the hook's ([05-hook.md](05-hook.md): The trial outside the chamber, Cells and doors). The screens for the hand (keys, the pointer, the beam drawn) come later.

## Carrying
`M0` · `30d1b39` · `playtest: pending` · SPEC 7.4, 19.3

- `scientist.hand` holds one thing: a device (`where: 'hand'`) or one small body (`place: 'carried'`). `sim/hook/held.ts`: `driven`, `canAct`, `bodyInHand`, `carry`, `setDown`, `letGo` (reads no laws: the screens may import it).
- **Reach:** the cell the feet are in and the one in front, on the same row. A device set down lies on the floor (`where: 'floor'`, `at` the feet's cell). A body is taken from the rat rack or the pen any time, from anywhere else only if it is asleep, held fast, down, or dead, and only if it weighs 10 kg or less (never the driven body).
- **A carried body** is kept at the hand's height (its feet a cell above the driven body's), facing as it faces, every tick (`carry`, in `tickHand`). Set down it goes into the rack only if the rack is in reach and the body shares a cell (a rat; a bigger body is never put in a rack, SPEC 8.8), into the pen if the feet are in it, else onto the floor, loose; down if it was down or dead, else still.
- **Letting go** (`letGo`): spark on the driven body drops what is in hand at the feet (a device on the floor, a body loose).
- At the console a body in hand is loaded as the subject with the console's own `load` (5 minutes); the console sheet shows "Load ..., from the hand". Released, it goes where any subject goes (05-hook.md, A trial: its rack only if it shares a cell, else the pen if the pen can take it, else nowhere). The workbench's `pickup` and `putdown` stay as they were, at once.

## The commands
`M0`, M0 item 13 · `30d1b39`, item 13 `448ca14` · `playtest: pending` · SPEC 7.4, 19.3

Each is a job of the hands held in `hook.hand` (`{ job, done, need, x, y, driven }`, `sim/hook/hand.ts`): done when its time is up, if the scientist stood still for it; **dropped, nothing done,** if they move, the body they drive changes, or they can no longer act. One at a time. Each re-checks what it needs when it finishes.

| Command | Time at 1× | Refused (changing nothing) when |
|---|---|---|
| `{ c: 'take', device: n }` | 1 s (20 ticks) | the hand is full; not standing on a floor (on a ladder, falling); Device n not lying on the floor in reach |
| `{ c: 'take', body: id }` | 5 s (100) | the hand is full; not on a floor; the body is the driven one, over 10 kg, out of reach, or loose and not asleep, held fast, down, or dead |
| `{ c: 'take' }` (as G) | 1 s or 5 s | the hand is full; not on a floor; neither a device lying at the feet nor a body that may be taken there |
| `{ c: 'drop' }` | 1 s, a body 5 s | the hand is empty; not on a floor |
| `{ c: 'exchange', device: n }` | 2 s (40) | no device in hand; not on a floor; Device n not lying in reach. The one in hand is left where the other lay |
| `{ c: 'dial', n? }` | 1 s (20) | no device in hand; `n` not 1–3 or already the dial. With no `n` it turns one on (1→2→3→1) |
| `{ c: 'fire', at?: { x, y } \| 'self' }` | 1 s (20) | no device in hand; **its sources feed no barrel at its dial** (`trial.ts` `firingEnds`: it has no barrel, an emitter being switched, never fired; or its sources are empty, or what they give strikes no core that reaches a barrel); a pointed cell off the grid, the hand's own cell, or over 12 cells away |
| `{ c: 'switch', device?: n }` | 1 s (20) | Device n has no dish; it is neither in hand nor lying on the floor in reach (so: in the mount, on the bench, broken, apart); to go on, its sources feed the dish nothing at its dial (`emitter.ts` `canPulse`). With no `device`: the one in hand if it has a dish, else the first lying in reach that has; none, refused |
| `{ c: 'load', body }` (console) | 5 min | as before, and a carried body may be loaded; a dead one may not |
| `{ c: 'dismantle', device: n }` (workbench) | 1 h | not at the workbench; the bench busy; Device n not lying on the bench; can't act |

**Every one is also refused** while a job of the hands is under way, while the scientist can't act (asleep, the driven body down or dead, or a body with no hands: only the upright plan has them), and once the run has ended (`s.ending`).

## Firing from the hand
`M0`, M0 item 13 · `30d1b39`, item 13 `448ca14`; second pass (the draw) uncommitted · `playtest: pending` · SPEC 7.4, 10.1, 10.6, 11.6

- `sim/hook/ray.ts`. From the hand's cell (the feet's column, a row up for a body two or more cells tall), along a Bresenham line toward any cell and on past it; each barrel reaches its own 8 cells (the larger of across and down), and 1 more and its volume (2 to 4) for each inlet that raises its reach. It stops at the first body (not the one firing, not one in hand; the lowest id where several share a cell), solid or water cell, or door jammed shut; a pointed target ends it at that cell, or where the barrel's reach ends short of it.
- **The aim** (`aimAt`): `'self'`; else the cell pointed at, up to 12 cells off (as far as a use is seen: a reach raised by a feed is found by trying, and the screens never know it); else the nearest body in front on the scientist's floor row within a ray's plain 8 cells; else the cell in front at head height. `render/overlay.ts` `pointing` mirrors it: a click fires only a device with a barrel, at a body, a door, or a solid or water cell within 12 cells.
- **The use** (`useDevice`, `sim/hook/trial.ts`): the dial is the dose, and each inlet asks it in measures of its line's sources, drawn once (05-hook.md, A trial: a phial gives 1 at any dial, a full pack the dial); **every barrel its sources feed fires along the aimed line**, each traced again as it fires and each a landing of its own; **a dish beside a barrel, if fed, pulses once round the holder** (the hand's cell; the holder is in its field); checked again as the shot is made, and not made if no barrel is fed by then; a `fire` noise at the hand unless it misfired; one trial and its line (05-hook.md). `hook.beam` keeps the last beam from the hand (`device`, `from`, `to`: where the first barrel's stopped, `tick`) for the screens.
- **The switch** (`throwSwitch`, `sim/hook/emitter.ts`): on or off; on, it pulses at once and by the hour where it is, the hand included (05-hook.md, The emitter).
- Seen: the scientist sees within 12 cells on a clear line, awake and not down (`seesCell`, `sees`).

## Tuning
`content/hook.ts` `HOOK` (all *(tuning)*): `handTicks` 20 (take or drop a device), `exchangeTicks` 40, `bodyTicks` 100, `dialTicks` 20, `fireTicks` 20, `switchTicks` 20, `carryMax` 10,000 g, `rayReach` 8 cells (F's own aim; a barrel's reach is `content/bench.ts` `FORMS.ray.reach` and what its feeds add), `seeReach` 12 cells (seen, and pointed at).

## Placeholders
- The dial, fire, and switch times are the briefs' (1 s each), not yet in SPEC 19.3's table *(provisional)*.
- No keys, pointer, or drawing for any of it yet: the commands exist only for the sim, tools, and tests.

- **Gotcha:** a job of the hands is dropped by any change of the driven body's position, even a fall of a millimetre: issue it standing still.
- **Gotcha:** `take` with neither a device nor a body picks the device at the feet first, then a body whose feet are in the feet's column.
- **Gotcha:** the hand's `fire` and the console's `trial` share the trial numbers and `hook.trials`; anything that wants the chamber's last trial filters `from === 'chamber'` (the console sheet and `render/effects.ts` do).
- **Gotcha:** a switch's reach is the hand's: an emitter on the workbench or in the mount can't be switched. Take it up (it stays on in the hand), or switch it before setting it down.
- **Gotcha:** an emitter that is on pulses round whoever carries it, the carrier included, every hour.
