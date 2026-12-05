# 5.11 The sky in motion

The user, 2026-12-04: *"i want the physical star system to be alive as well as the people groups and empires in the sector."* This answers Q59 (the sky stood as it was made): stars don't change in a lifetime, but everything round them moves, and space has weather. M5L's items 7 and 8; numbers are *(tuning)*; `content/sky.ts`.

## 5.11.1 Orbits
*Built (item 7).* `sim/orbits.ts`; `content/sky.ts` `MOTION`; no dice.
- Every body goes round its star: its year in days is its distance times the root of its distance over 18 (the square of the year as the cube of the distance), at least 30: an inner world at 150 comes round in about 100 days, an outer one at 1,100 in about 2,000. A moon goes round its world the same way, faster. Whole numbers from a sine table (SPEC 17.3).
- A place on a body goes with it. A station in open space or at a beacon holds its place; beacons hold still.
- Where everything is on a day follows from where it was as the run opened (`GameState.orbits`). The day's places are written into the sector, so the system map, the course, and every hull follow.
- **Distances are today's.** The hours between two ports of a system (5.1) are reckoned again every 5 days. A trip is flown at the distance on the day she casts off.
- The course slip says when two ports are next nearest, if waiting would save a tenth of the way: *nearest in 40 days, about 31 h between them against 52 h today*.
- **What it does:** a short hop one month is a long one the next, for hulls as for her; the board's deadlines and pay are set from the day's distance.

**Not yet:** the laid-in course bending to meet a moving port; a station going round with a body it isn't on; trade between two ports thinning when they are in opposition (lighters still move a fixed share).

## 5.11.2 Weather
*Built (item 8): three kinds.* `sim/weather.ts`; `content/sky.ts` `WEATHER`; rolls on the `weather` stream; `GameState.weather`. Weather has a cause, a place, a start, and an end.

| Weather | Cause | How often, how long | Does | Built |
|---|---|---|---|---|
| **A flare season** | A star that flares (5.10.2: red dwarfs, protostars, a giant that pulses) | 0.8% a day for each of its flare points; 1 to 3 days | Comms dead in its system (as in a field, 5.10.5); the flares off her hull (5.10.5) six times as often; hulls in its ports lie over | Yes |
| **A storm on a world** | A port on a world with air (an *entry* approach) | 0.4% a day; 2 to 6 days | No entry: no course may be laid for it; hulls bound there stand off until it blows out, and none lift | Yes |
| **A front on a lane** | A region the lane crosses (5.10.4) thickening | 0.3% a day; 15 to 40 days | The lane 1 to 3 days longer for hulls and for her; the chart's *slow* days say so; when it passes the lane is as it was | Yes |
| **A comet coming in** | A system's comets (5.10.3), years apart | Its path, a season | Ice for the taking: a rush (6.9.9); its tail a dust stretch across the inner system | Not yet |
| **A beacon dark** | Wear, a raid, a flare | One lane, until a tender comes | The lane shut to hulls without a pilot who has crossed it; she may cross at half speed | Not yet |

**Forecast:** the dock office lists the weather in its own system and the fronts on the lanes out of it, with the days each has to run.

**Not yet:** a storm she is already bound for (she lands as on any day; a rough entry's wear is in `WEATHER.storm.wear`, unused); the almanac's season; weather as news carried by hulls; a front thinning a lane; cover (5.10.5) changing with a front.
