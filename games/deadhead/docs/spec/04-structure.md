# 4. Structure

## 4.1 The loop
In port: sell, take jobs, buy cargo, refuel, hire, repair, hear rumours. Plot a course. In transit: carry out a plan of work and rest, and deal with what interrupts it. Arrive, face customs, get paid. Once a month the wages and the payment come due.

## 4.2 Three layers
| Layer | What it is | Drawn with |
|---|---|---|
| **Deck** | The ship's deck plans, always on screen in transit and available in port. Where incidents are played. | Canvas |
| **Map** | The sector (systems and lanes) and the system (ports and routes). Where a course is plotted. | Canvas |
| **Port** | Tabs of text and menus styled as paperwork: dock, market, jobs, bar, yard, office, lender, contacts. | DOM |

**Ashore** (2026-12-04, the user's playtest): from the airlock, or at a station by the boarding tube drawn from her collar, or landed by the open cargo doors and their ramps; a click on the tube or a ramp walks her there and opens the papers.

## 4.3 Time
- **Calendar:** 24-hour days, 30-day months, 12-month years. The 1st of each month is **payday**: wages and the mortgage payment are due (SPEC 7.3, 12.4).
- **Two paces**, one clock:

| Pace | Step | Used for | Speeds |
|---|---|---|---|
| **Action** | 0.1 game second | Incidents: faults, fire, contacts closing, inspections, anything urgent. People walk tile by tile. | Paused, 1×, 2×, 4× |
| **Lapse** | 1 game minute | The quiet hours of a trip or a layover, carried out from a plan (SPEC 10.3). People move between tasks; walking time is charged to the task. | 15 min, 30 min, or 1 h of game time per real second |

- The sim drops from lapse to action by itself when an incident starts, and pauses with an alert. The player returns to lapse when nothing urgent remains.
- **Pause** is free and unlimited in action pace; orders can be given while paused.
- **In port** the clock moves only when the player spends time: docking and undocking (2 h each), yard work, a layover plan (SPEC 10.8), or "pass time". Reading the port's tabs is free. Walking the deck in port runs at action pace with the calendar stopped, so it costs no time; an incident in port runs the clock as in flight.
- **Incident work is short** because action pace is real time: a field fix takes 30-90 s of work at 1× *(tuning)*. Long jobs (maintenance, overhauls, yard work) are lapse tasks with their time charged, never action-pace work.
- Systems are written against a step length in game seconds, so the same code runs at both paces. Things that need fine motion (walking, fire spreading, a chase) exist only in action pace; a hazard appearing is itself what forces action pace.

## 4.4 Modes
One sim; a mode is an end condition and a preset of the setup form (4.5).

| Mode | Start | Ends when | Phase |
|---|---|---|---|
| **Free and Clear** | Full mortgage (SPEC 7.3) | The mortgage is paid (a win; the player may fly on), or the captain dies, is repossessed, or draws a long sentence | 1 |
| **Open Sky** | Half the mortgage at a lower rate; missed payments bring collectors and impounds but never repossession | The captain dies or draws a long sentence | 1 (built M5b: half the bill of sale at 0.5%, 1,000 a month; the lien from the second miss, the lender's collectors at its home system's berths from the third; paying it off is no win) |
| **Scenarios** | A set start with a twist | Per scenario | 2 |

## 4.5 Starting a run: the setup
Before a run the player fills in **the lender's application**: a detailed form, in the game's paperwork style (SPEC 18.1), that tunes the whole experience. A mode (4.4) is a preset that fills the form in; every line can then be changed. *Sign as printed* at the top starts at once with the preset, and is there only while nothing on the form is filled in or changed (a name, a ship's name, any choice; the sector reference is the form's serial); filled in at all, the form is signed at its foot, *Sign form*, and signs exactly what is written. Signing writes the captain's name on the signature line in a hand, or a hurried scrawl if the name is left blank (the port names the captain after; the user, 2026-12-01). Each question's options stand one to a line, as empty rings with only the chosen one inked. Every new form, *Start over* included, is the form as printed with a new reference: nothing of the last run's is filled in, but whether to keep the shipper's instructions (4.5.1). The form's corner carries its edition in small print, the game's version (*Form 7-M. This printing: v0.1.0 abc1234*; the user, 2026-12-01).

| Part of the form | Options (preset value first where it matters) |
|---|---|
| **Applicant** | Captain's first and last names, apart (either blank, the port names it); background (SPEC 11.4) |
| **The ship** | The name she will carry; her class, from those unlocked (SPEC 16.2): Dray, Whippet, Sumpter, Hackney, Tun, Mule, and the Bullock once it is unlocked (8.9.1; the four new ones open from the first run, provisional). A class other than the Dray is hers if a lender in the sector holds one; else the Dray. A part of its own, apart from the applicant (the user, 2026-12-01) |
| **Sector** | Seed (random, shown, typeable); size (small 4–5 systems, standard 5–8, large 8–10); how settled (sparse, standard, crowded); length of history (100, 200, or 300 years; longer takes longer to generate); temper of its history (peaceful, mixed, war-torn); state at the start (as history left it, at peace, at war: SPEC 5.9) |
| **Terms** | Mortgage (none, half, full, crushing); interest; starting cash; repossession on or off; freight rates (lean, fair, generous); further credit (allowed, none: built); other creditors' rates (kind, as they come, hard: built, SPEC 7.3.1) |
| **Law** | How strict and how corrupt governments tend to be (each: lax, as generated, harsh); how fast charges travel |
| **Trouble** | Pirates (few, some, many); how fast the ship wears (gentle, standard, harsh); how often events come; how badly wounds go (forgiving, standard, harsh); fatigue on or off |
| **Crew** | How many answer a hiring notice; how difficult people are (easy-going, as they come, difficult) |
| **Help** | The shipper's instructions with the first job, or skip them (4.5.1; built); hints on or off; default lapse speed |
| **After the first run** | The same sector years later, or a fresh one (SPEC 16.3; built M5b as Part F, now G, with the mode as Part C's (now D's) first line, the unlocked crushing mortgage, and Part E (now F) Trouble's unlocked many pirates: SPEC 16.5) |

- **Permadeath is not on the form.** It is fixed in every mode.
- Each option says in a line what it changes. Defaults are the tested ones: the bot's reports (SPEC 17.7) are run on the presets.
- **Sector options are inputs to generation:** the same seed and the same form give the same sector. The form's choices are saved in `GameState` and shown as a short code beside the seed, so a setup can be shared.
- **How options work:** each is a multiplier or a switch on numbers the spec marks *(tuning)*, or a bias in generation. An option never adds a rule that exists nowhere else.
- A run whose form was changed from its preset is **custom**: the epitaph and the legacy say so, and unlocks (SPEC 16.2) are earned only on forms no gentler than a preset.
- The last form used is remembered (`deadhead/settings`).
- The form grows with the game: each milestone adds the options for the systems it builds (SPEC 19.1).

Signing leads to the generation screen (SPEC 5.2.8). The run then starts docked at the lender's port, alone, in a ship with a past of her own (SPEC 8.11), with half a tank, the starting cash (3,000 marks by preset, *tuning*), and one contact (SPEC 7.2).

### 4.5.1 The first job (SPEC 20, user 2026-11-30; details provisional)
- **A set contract is signed with the papers:** a delivery from the lender's port, its cargo already in the hold, to a port **chosen for its work**, so the first trip ends somewhere with more of it. The rule (deterministic, first that finds one): in reach on the first tank with the cargo aboard (leaving 10 units), a job board (size 2+), within 2 days at cruise, the biggest board, then a lender's desk, then the shortest trip (`work`); else the same at any distance (`far`); else any port in reach (`reach`); else the nearest (`nearest`). Every port has a hiring hall and a dock office that wires, so those always hold. The start itself needs a port with a board in its system (SPEC 5.7), so `work` or `far` always finds one (property-tested).
- **The cargo:** 20 t of a good the port has to spare, legal at both ends, the one the destination is shortest of; none, and it is a sealed packet. **The pay:** a set fee of 1,500 plus the freight (24 a ton-day), so 1,980-3,900 against the first bill of 3,000 *(tuning)*. The deadline is a haul's plus 3 days; the penalty a haul's.
- **It is signed for ashore:** the cargo is handed over when the captain stands at the airlock at its port, not at the berth (other jobs still deliver on docking).
- **The shipper's slip** (SPEC 18.6) lists the trip's steps and ticks each as the sim sees it done, in any order: the helm manned; the course plotted (or cast off) for the port; cast off; a watch bill set under way; a fault repaired (the first trip's scripted fault, SPEC 9.5); docked there; customs seen through (the declaration signed, SPEC 13.4; customs always look at a new master's first cargo while the slip is out, so the declaration, its answers, and the inspectors are seen once, a pencilled line on the paper saying what each is for); handed over (not while customs are about); the job board read ashore (opening the job board at any port ticks it: the user, 2026-12-05, "when i click on the job board it should be enough"; it had waited for the hand-over); a hand signed on. **The slip doesn't repeat the contract** (the user, 2026-12-05: "it should refer to the contracts held so the player gets used to that"): until the cargo is handed over, in place of the pay and the day due it says they are on the contract, in the clip on the desk, with a link that opens the contracts held (SPEC 18.6). The next step's hint is a pencil ring on the fixture or the control it needs. The slip can be put away (a corner shows; the captain's desk has it too); put away, the hints stop.
- **The postmaster's note** (SPEC 18.6, 7.6; the user, 2026-12-04): a second slip in the shipper's envelope, from the start port's post, teaching the mail on the same trip. It comes where both ends of the first job have a post office in each other's reach and the post runs between them (not across a war), and the post would give her sacks; the post then sets 4 sacks aside in the pigeonhole for the first job's port *(tuning)*, never in the hold. **Taking them is optional**: the note says take them or leave them, nothing is lost if she casts off without, and they wait for the next ship. Its steps, ticked as the sim sees them, in any order: the pigeonholes read ashore (the post office's tab; or sacks taken); sacks taken (any, the first remembered); those sacks handed over at their port (on docking, a line on the delivery receipt, SPEC 7.6). Its hints (the airlock, the *Post office* tab, Lapse under way) show only while it is picked up, so it never crowds the slip's; put away or binned like the slip. Skipped on the form, there is no note and nothing set aside.
- **Part E of the form, Help** (as printed since 2026-12-01: A the applicant, B the ship, C where you mean to work, D terms, E help, F trouble, G after the last captain): *keep the shipper's instructions*, or *skip them* (remembered in `deadhead/settings`; it changes no number, so the run is not custom). Skipped, the same contract is signed, with no slip and no hints.

## 4.6 Endings
| Ending | Cause |
|---|---|
| Free and clear | The last payment is made (Free and Clear only) |
| Dead | The captain dies (SPEC 11.5) |
| Repossessed | Three missed payments (Free and Clear only, SPEC 7.3) |
| Put away | A long sentence (SPEC 13.6) |
| Sold up | She sells her ship at a yard or a lot and goes ashore, every debt paid out of it (SPEC 8.10; provisional, Q99) |

Every ending shows the **epitaph** (SPEC 14.4) and writes the legacy record (SPEC 16).

## 4.7 Saving
- One run at a time, one slot, autosaved: on docking and undocking, when an incident ends, monthly on payday, and when the page is hidden.
- Permadeath: when a run ends, the legacy record is written and the save is deleted.
- Saves carry a version; an older save is migrated or, before 1.0, refused with a plain message (SPEC 17.5).
