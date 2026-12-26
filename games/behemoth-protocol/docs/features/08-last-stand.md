# 8. Last stand

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Immobilized last stand
`M1` · `initial` · `playtest: approved` · SPEC §5.1, §15 "Last stand"
Zero treads freeze the frame, stop the defenders and the alert clock (the M1 spawner, at the time), and send escalating waves (drawn from the battle's doctrine mix since M3); every unit besieges the hull. HUD wave/next/held readout; the center message moves to the top of the field; the death message adds time held + waves.
- `sim/lastStand.ts` starts when `b.immobilized` (world step, before the frame); `LAST_STAND` in tuning.ts. `wavePlacement`: infantry infiltrate concealing forest on screen beyond the reveal radius; vehicles come in from the frame's ends.
- `enemies.ts` swaps every behavior for `ai/besiege.ts` (per-unit `siege` ring; `joinSiege` on start and on spawn). Besiegers route like everyone else through `ai/nav.ts` (this used a BFS flow field, `ai/flow.ts`, until the shared navigation replaced it). `aroundHull` keeps targets off the hull, and `moveEnemy` treats the stopped hull as solid (`stoppedHull`), which took crush kills from ~10/min to 0.
- Pacing (bot, healthy except treads): autos only 49–65 s; all triggers 78–95 s.

## Last stand from all sides
`M1` · `initial` · `playtest: approved` · SPEC §5.1, §15 "Last stand"
The camera eases back to center the hull (`centerFrame` in sim/frame.ts, `centerRate`): the one backward scroll. `entryPoint(w, def, side)` places wave units by `LAST_STAND.sides` weights (on a river battle a unit that cannot cross the channel comes across the land side's edge from either side, FEATURES §3 "Land units keep to the land side"); flank units start `flankDistance` beyond the field edge, `moveEnemy`'s clamp lets them move only inward until they're on the field, and the fire gate also needs the center on the field. Threat arrows show on the left/right edges. Autos-only bot: 59–74 s (waves 5–7).

---

## Last stand pace: waves sooner and bigger
`M5` · `1106105` · `playtest: approved` · SPEC §5.1, §15 "Last stand pace", §16 Q47
In the last stand the waves now accelerate and each is half as big again (the user, 2026-11-29: "during the last stand enemies come faster (accellerating)", then "and increase each waves budget"; the numbers are mine).
- `LAST_STAND` in `src/content/tuning.ts`: `interval` 14, `intervalRatio` 0.85, `minInterval` 3 (were a 1 s shrink per wave down to 7 s); `budget` 6 and `budgetGrowth` 3 (were 4 and 2). `waveInterval(wave)` in `src/sim/lastStand.ts`: the first wave 4 s in, the next 14 s later, each gap 85% of the last (11.9, 10.1, 8.6, 7.3, 6.2, 5.3, 4.5, 3.8, 3.2), then every 3 s from the eleventh wave, 79 s in.
- **The 30 live-threat ceiling is unchanged**, so once the field is full a wave only tops it up, and one that finds it full brings nothing. Such a wave shows no banner (`TopDownBattleScene`), and the wave horn (`WaveHorn` in `audio/cues.ts`, `WAVE_HORN_GAP` 6 s) sounds only for a wave that brought something and never within 6 s of the last horn: at a wave every 3 s it would be one long horn, and each horn holds the music down for a second and a half.
- **Autopilot** (stock Class II, the bot fights 30 s, loses its treads, and holds out; scratch script, not checked in):

  | | Held (mean) | Waves | Units sent | The field first full |
  |---|---|---|---|---|
  | As it was (12 stands) | 84 s | 7.9 | 56 | |
  | Faster waves alone (24) | 73 s | 9.2 | 54 | 61 s |
  | **Faster and half as big again (24): built** | **62 s** | 6.8 | 49 | 51 s |
  | Faster and twice as big (24) | 55 s | 5.5 | 47 | 42 s |
  | Built, with the ceiling at 40 (24) | 61 s | 6.4 | 56 | 55 s |

  The stand is a quarter shorter. Before, the first four or five waves often arrived to an empty field (the last one already dead). The ceiling is where the acceleration stops being felt, and the Behemoth is gone about ten seconds after reaching it on average, which is why raising it changes little.
- **I read "come faster" as the waves arriving sooner**, not the units moving faster (SPEC §16 Q47 asks).
- **Gotcha:** the sim still sends a `wave` event for a wave that brought nothing, and `lastStand.wave` still counts it (the run summary's "held out against N waves" includes them): the schedule and the budgets step by it.
