# 9. Play on the deck

How the deck is played in action pace (SPEC 4.3). Controls are in SPEC 18.3.

## 9.1 Moving
- People walk the grid at 1.5 m/s *(tuning)*, four directions and diagonals, by the shortest path through open doors and up and down ladders. Two people can pass in a corridor.
- The captain goes where the player clicks. Crew go where their task or order sends them.
- **Standing room** (the user, 2026-12-05: "people should avoid ending on the same space as another person, but can pass through their space"). People walk through each other, but no two come to rest on one tile: a walk onto someone stops beside them (the nearest free tile within 6, never a door or a ladder *(tuning; `STAND`)*), a hand whose post someone else is working stands by beside it and takes it when it is free, and two found at rest on one tile are parted, the one with nothing to do stepping aside (`sim/standing.ts`).

## 9.2 Tasks
Everything anyone does is a **task**: a place, a kind, and an amount of work.
- A person has one task at a time. Starting another drops the first; work already done on a repair stays done.
- Work is measured in minutes at an ordinary pace. A person's rate is 0.6× at skill 0 rising evenly to 1.6× at skill 5 (SPEC 11.1), less when tired (SPEC 10.6) or hurt.
- **Manning a station** is a task with no end: its effect lasts while the person stands there.
- Tasks that can fail roll a check when they finish (SPEC 11.2).

## 9.3 Stations
A station is a fixture where a job is done, used from one of its use spots (SPEC 8.2). What a person at each does; unmanned, it does the least it can.

| Station | Skill | Manned | Unmanned |
|---|---|---|---|
| Helm | Piloting | Full speed; can manoeuvre in a chase (SPEC 10.7); hears the bridge alarms | Autopilot: holds course, adds 10% to the trip, can't manoeuvre |
| Sensors and comms | Piloting to see, Talking to speak | Double detection range; hails, bluffs, wires | Alarms only, at short range; nobody answers a hail |
| Engine board (the engine console) | Mechanics | Exact conditions, tells caught early, less fuel burned, can overburn | Bands only; tells missed |
| Hold | none | Load, shift, hide, or dump cargo (minutes per ton) | Nothing |
| Stove | Cooking | Meals that lift mood (SPEC 12.3) | Cold rations |
| Cot | Medicine | Treats the patient (SPEC 11.5) | The patient rests |
| Captain's desk | none | Accounts, charts, a talk with a crew member | Nothing |

## 9.4 Orders and initiative
- The player gives a crew member an **order**: go here, do this task, man this station, stand down. An order holds until it's done or replaced.
- Each crew member has a **post**, their usual station, and returns to it when they have no order.
- **Initiative:** crew deal with trouble in their own trade without being told, at a delay and with a reliability set by their temperament (SPEC 12.2). A dutiful mechanic is on a fault in moments; a lazy one finishes their coffee.
- **Refusal:** a crew member may refuse an order that crosses one of their lines (SPEC 12.2) or when their mood and loyalty are low. They say why.

## 9.5 Incidents
An incident is anything that needs action pace. Each has a cause, a clock, and more than one answer.

| Incident | From | Typical answers |
|---|---|---|
| Fault | SPEC 8.5 | Repair, jury-rig, shut the part down and limp |
| Fire, vacuum | SPEC 8.8 | Fight it, seal it, vent it |
| Contact | SPEC 10.7 | Run, hide the cargo, talk, heave to |
| Inspection | SPEC 13.4 | Comply, bluff, bribe, stall |
| Someone hurt or sick | Events, hazards | Carry them to the cot, treat them |
| Trouble among the crew | SPEC 12.3 | Go and talk, give an order, let it play out |
| An event that needs the deck | SPEC 14.1 | Per event |

The alert names the incident, where it is, and how long there is. When no incident remains, the player returns to the plan (SPEC 10.4).

The first trip's drive fault (M0's scripted fault) stays, and is the shipper's slip's fifth step, *deal with whatever breaks* (SPEC 4.5.1): its hint rings the part at fault.

## 9.6 What the player sees
The player sees the whole ship, as a plan. What the captain *knows* about it depends on who is where: exact conditions and tells need the engine console manned, contacts are seen sooner with the sensors manned, and a fire in a room nobody is in is found by the alarm, later. Crew say what they notice, in their own voice (SPEC 12.6).

## 9.7 As built at M2 (provisional, SPEC 20 2026-11-30)
- The roster selects who deck clicks give orders to (a UI choice, not state). A crew member's walk, station, or repair is an **order**: it holds over the watch bill until done or stood down; with none, they follow the bill in lapse, else go back to their **post**.
- **Initiative** on a fault: a hand with Mechanics 2+ goes to it after 20 s × their `initiative` (dutiful 30%, steady 70%, cautious 120%, lazy 400%), 30 s more if asleep (the alarm); they leave it to someone else at their `skips` chance (lazy 50%) plus 20% if mood and loyalty together are under 80. A second pair of hands on a repair adds 10% to its check (SPEC 11.2).
- **Refusal:** an order is refused when mood + loyalty is under 50 + their traits' `refuse` (proud +15, vain and hot-tempered +10, dutiful −20, steady −10). The refusal is said and logged; the command stands, refused in the world. Lines are crossed by jobs and deals, not by deck orders, until M4.
